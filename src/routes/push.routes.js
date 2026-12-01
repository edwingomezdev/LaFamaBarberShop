const express = require('express')
const { z } = require('zod')
const router = express.Router()
const { verificarBarberoToken } = require('../middlewares/auth.middleware')
const pushService = require('../services/pushNotifications.service')

const subscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
})

router.get('/vapid-public-key', (_req, res) => {
  res.json({ enabled: Boolean(pushService.getPublicKey()), publicKey: pushService.getPublicKey() })
})

router.post('/barbero/subscription', verificarBarberoToken, async (req, res, next) => {
  try {
    const parsed = subscriptionSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Suscripción de notificaciones inválida' })
    await pushService.saveSubscription(req.barbero.barberoId, parsed.data)
    res.status(201).json({ enabled: true })
  } catch (error) { next(error) }
})

router.delete('/barbero/subscription', verificarBarberoToken, async (req, res, next) => {
  try {
    await pushService.removeSubscription(req.barbero.barberoId, req.body?.endpoint)
    res.json({ enabled: false })
  } catch (error) { next(error) }
})

module.exports = router
