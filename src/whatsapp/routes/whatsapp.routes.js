const express = require("express");

const router = express.Router();

const whatsappController =
    require("../controllers/whatsapp.controller");
const { verificarToken, soloAdmin } = require('../../middlewares/auth.middleware')

router.get('/status', verificarToken, soloAdmin, (req, res) => {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || ''
    res.json({
        accessTokenConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
        phoneNumberIdConfigured: Boolean(phoneNumberId),
        phoneNumberIdLooksValid: /^\d{8,20}$/.test(phoneNumberId),
        verifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
        appSecretConfigured: Boolean(process.env.META_APP_SECRET),
        automationEnabled: process.env.WHATSAPP_AUTOMATION_ENABLED === 'true',
        reminderTemplateConfigured: Boolean(process.env.WHATSAPP_REMINDER_TEMPLATE_NAME),
        graphApiVersion: process.env.GRAPH_API_VERSION || 'v23.0',
    })
})

router.get(
    "/webhook",
    whatsappController.verify
);

router.post(
    "/webhook",
    whatsappController.receive
);

module.exports = router;
