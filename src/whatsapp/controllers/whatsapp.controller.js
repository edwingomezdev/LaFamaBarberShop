const metaConfig = require("../../config/meta.config");
const whatsappService = require("../services/whatsapp.service");
const automationService = require("../../services/automation.service");
const citasWhatsAppService = require('../../services/citasWhatsApp.service')
const responseFormatter = require("../formatters/response.formatter");
const crypto = require("crypto");
const prisma = require('../../prisma')
let lastEventCleanup = 0

const claimMessage = async (messageId) => {
    try {
        await prisma.whatsAppWebhookEvent.create({ data: { messageId, status: 'PROCESSING' } })
        return { action: 'process' }
    } catch (error) {
        if (error.code !== 'P2002') throw error
    }

    const existing = await prisma.whatsAppWebhookEvent.findUnique({ where: { messageId } })
    if (!existing) return claimMessage(messageId)
    if (existing.status === 'DONE') return { action: 'skip' }
    if (existing.status === 'READY_TO_SEND') return { action: 'send', response: existing.response }
    if (existing.status === 'SENDING' && Date.now() - existing.updatedAt.getTime() < 5 * 60 * 1000) return { action: 'skip' }
    if (existing.status === 'SENDING') {
        const reclaimed = await prisma.whatsAppWebhookEvent.updateMany({
            where: { messageId, status: 'SENDING', updatedAt: { lt: new Date(Date.now() - 5 * 60 * 1000) } },
            data: { status: 'READY_TO_SEND' },
        })
        if (reclaimed.count) return { action: 'send', response: existing.response }
        return { action: 'skip' }
    }
    if (existing.status === 'PROCESSING' && Date.now() - existing.updatedAt.getTime() < 5 * 60 * 1000) return { action: 'skip' }

    const claimed = await prisma.whatsAppWebhookEvent.updateMany({
        where: {
            messageId,
            OR: [
                { status: 'FAILED' },
                { status: 'PROCESSING', updatedAt: { lt: new Date(Date.now() - 5 * 60 * 1000) } },
            ],
        },
        data: { status: 'PROCESSING', response: null },
    })
    return claimed.count ? { action: 'process' } : { action: 'skip' }
}

const sendClaimedResponse = async (messageId, phone, response) => {
    const claimed = await prisma.whatsAppWebhookEvent.updateMany({
        where: { messageId, status: 'READY_TO_SEND' },
        data: { status: 'SENDING' },
    })
    if (!claimed.count) return
    try {
        if (response) await whatsappService.sendMessage(phone, response)
        await prisma.whatsAppWebhookEvent.update({ where: { messageId }, data: { status: 'DONE' } })
    } catch (error) {
        await prisma.whatsAppWebhookEvent.updateMany({
            where: { messageId, status: 'SENDING' },
            data: { status: 'READY_TO_SEND' },
        })
        throw error
    }
}

class WhatsAppController {

    async verify(req, res) {

        const mode = req.query["hub.mode"];
        const token = req.query["hub.verify_token"];
        const challenge = req.query["hub.challenge"];

        if (
            mode === "subscribe" &&
            token === metaConfig.verifyToken
        ) {
            console.log("✅ Webhook verificado");
            return res.status(200).send(challenge);
        }

        return res.sendStatus(403);

    }

    async receive(req, res) {

        let messageId;
        try {

            // Meta signs the exact raw JSON body with the app secret.
            if (!metaConfig.appSecret || !req.rawBody) {
                console.error("Webhook WhatsApp rechazado: falta META_APP_SECRET o el cuerpo original.");
                return res.sendStatus(503);
            }

            const signature = req.get("x-hub-signature-256") || "";
            const signatureHex = signature.startsWith("sha256=") ? signature.slice(7) : "";
            const receivedSignature = Buffer.from(signatureHex, "hex");
            const expectedSignature = crypto
                .createHmac("sha256", metaConfig.appSecret)
                .update(req.rawBody)
                .digest();

            if (
                receivedSignature.length !== expectedSignature.length ||
                !crypto.timingSafeEqual(receivedSignature, expectedSignature)
            ) {
                console.error("Webhook WhatsApp rechazado: firma inválida. Confirma que META_APP_SECRET sea de la misma app de Meta.");
                return res.sendStatus(401);
            }

            // La automatización solo procesa mensajes cuando está activada explícitamente.
            if (process.env.WHATSAPP_AUTOMATION_ENABLED !== 'true') {
                console.log('Webhook WhatsApp aceptado; respuestas automáticas desactivadas.');
                return res.sendStatus(200);
            }

            const values = (req.body?.entry || [])
                .flatMap(entry => entry.changes || [])
                .map(change => change.value || {});
            const messages = values.flatMap(value => value.messages || []);

            if (messages.length === 0) {
                const statuses = values.reduce((total, value) => total + (value.statuses?.length || 0), 0);
                console.log(`Webhook WhatsApp aceptado sin mensajes entrantes (${statuses} actualizaciones de estado). Revisa la suscripción al campo messages si esperabas un mensaje.`);
                return res.sendStatus(200);
            }

            if (Date.now() - lastEventCleanup > 24 * 60 * 60 * 1000) {
                lastEventCleanup = Date.now()
                void prisma.whatsAppWebhookEvent.deleteMany({
                    where: { createdAt: { lt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) }, status: { in: ['DONE', 'FAILED'] } },
                }).catch((error) => console.error('No se pudieron depurar eventos antiguos de WhatsApp:', error.message))
            }

            for (const message of messages) {
                messageId = message.id;
                let claim
                if (messageId) {
                    claim = await claimMessage(messageId)
                    if (claim.action === 'skip') continue
                    if (claim.action === 'send') {
                        await sendClaimedResponse(messageId, message.from, claim.response)
                        continue
                    }
                }

                const buttonPayload = message.interactive?.button_reply?.id
                    || message.interactive?.list_reply?.id
                    || message.button?.payload
                let reply
                if (buttonPayload) {
                    if (String(buttonPayload).startsWith('CITA_')) {
                        reply = await citasWhatsAppService.procesarBoton(message.from, buttonPayload)
                    } else {
                        const response = await automationService.handleInteractive(message.from, buttonPayload)
                        reply = response
                            ? responseFormatter.format(response)
                            : 'Esa opción ya venció. Escribe *hola* para comenzar de nuevo.'
                    }
                } else if (message.type === 'text') {
                    const text = message.text?.body?.trim() || ''
                    const context = await require('../../automation/conversation/conversation.manager').get(message.from)
                    const rescheduleReply = await citasWhatsAppService.continuarReprogramacion(message.from, context, text)
                    const response = rescheduleReply ? null : await automationService.chat({ phone: message.from, message: text })
                    reply = rescheduleReply || responseFormatter.format(response)
                } else {
                    console.log("Mensaje ignorado:", message.type)
                    if (messageId) await prisma.whatsAppWebhookEvent.update({ where: { messageId }, data: { status: 'DONE' } })
                    continue
                }
                if (messageId) {
                    await prisma.whatsAppWebhookEvent.update({
                        where: { messageId },
                        data: { status: reply ? 'READY_TO_SEND' : 'DONE', response: reply || undefined },
                    })
                }
                if (reply) {
                    if (messageId) await sendClaimedResponse(messageId, message.from, reply)
                    else await whatsappService.sendMessage(message.from, reply)
                    console.log("Respuesta automática de WhatsApp enviada.");
                }
            }

            return res.sendStatus(200);

        } catch (error) {

            if (messageId) {
                await prisma.whatsAppWebhookEvent.updateMany({
                    where: { messageId, status: 'PROCESSING' },
                    data: { status: 'FAILED' },
                }).catch(() => {})
            }
            console.error("Error procesando webhook WhatsApp:", error.response?.status || error.status || error.code || error.message);

            return res.sendStatus(500);

        }

    }

}

module.exports = new WhatsAppController();
