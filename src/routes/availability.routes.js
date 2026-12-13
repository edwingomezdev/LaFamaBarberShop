const express = require('express')

const router = express.Router()
const requestLimits = require('../middlewares/rateLimit.middleware')

const {
  obtenerDisponibilidad,
} = require('../controllers/availability.controller')

router.get('/', requestLimits.publicAvailability, obtenerDisponibilidad)

module.exports = router
