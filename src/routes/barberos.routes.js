const express = require('express')
const router = express.Router()
const prisma = require('../prisma')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const env = require('../config/env')
const {
  obtenerBarberos,
  obtenerBarbero,
  crearBarbero,
  actualizarBarbero,
  eliminarBarbero
} = require('../controllers/barberos.controller')
const { verificarToken, soloAdmin } = require('../middlewares/auth.middleware')
const authRateLimit = require('../services/authRateLimit.service')
const { z } = require('zod')

const formatoHora = /^([01]\d|2[0-3]):[0-5]\d$/
const horariosBarberoSchema = z.array(z.object({
  diaSemana: z.number().int().min(0).max(6),
  usaHorarioGeneral: z.boolean(),
  abierto: z.boolean(),
  horaApertura: z.string().regex(formatoHora).nullable().optional(),
  horaCierre: z.string().regex(formatoHora).nullable().optional(),
  pausaInicio: z.string().regex(formatoHora).nullable().optional(),
  pausaFin: z.string().regex(formatoHora).nullable().optional(),
})).length(7)
  .refine((items) => new Set(items.map((item) => item.diaSemana)).size === 7, 'Debe haber un horario para cada día')
  .refine((items) => items.every((item) => item.usaHorarioGeneral || !item.abierto || (item.horaApertura && item.horaCierre && item.horaApertura < item.horaCierre)), 'Revisa las horas de apertura y cierre')
  .refine((items) => items.every((item) => {
    if (item.usaHorarioGeneral || !item.abierto) return true
    const tieneInicio = Boolean(item.pausaInicio)
    const tieneFin = Boolean(item.pausaFin)
    if (tieneInicio !== tieneFin) return false
    if (!tieneInicio) return true
    return item.pausaInicio < item.pausaFin && item.pausaInicio >= item.horaApertura && item.pausaFin <= item.horaCierre
  }), 'La pausa debe quedar completa y dentro del horario de trabajo')

// Login barbero con PIN — debe ir ANTES de /:id
router.post('/login', async (req, res) => {
  try {
    const { barberoId, pin } = req.body
    const ip = req.ip || req.connection.remoteAddress

    if (!Number.isInteger(Number(barberoId)) || Number(barberoId) <= 0 || !/^\d{4}$/.test(String(pin || ''))) {
      return res.status(400).json({ error: 'Datos incompletos' })
    }

    const barbero = await prisma.barbero.findUnique({
      where: { id: Number(barberoId) },
      select: { id: true, nombre: true, especialidad: true, activo: true, pin: true },
    })

    if (!barbero || !barbero.activo) {
      return res.status(404).json({ error: 'Barbero no encontrado' })
    }

    if (!barbero.pin) {
      return res.status(401).json({ error: 'Este barbero no tiene PIN asignado' })
    }

    const rateLimitKey = authRateLimit.keyFor('barbero-login', ip, String(barbero.id))
    const minutosBloqueo = await authRateLimit.getBlockedMinutes(rateLimitKey)
    if (minutosBloqueo > 0) {
      return res.status(429).json({ error: `Demasiados intentos fallidos. Intenta de nuevo en ${minutosBloqueo} minuto(s)` })
    }

    const pinValido = await bcrypt.compare(pin, barbero.pin)
    if (!pinValido) {
      const attempt = await authRateLimit.registerFailure(rateLimitKey)
      if (attempt.blockedUntil) return res.status(429).json({ error: 'Demasiados intentos fallidos. Intenta de nuevo en 15 minutos' })
      return res.status(401).json({ error: 'PIN incorrecto' })
    }

    // Login exitoso — limpiar intentos
    await authRateLimit.clear(rateLimitKey)

    res.json({
      mensaje: 'Acceso concedido',
      token: jwt.sign(
        { barberoId: barbero.id, tipo: 'BARBERO' },
        env.JWT_SECRET,
        { expiresIn: '12h' }
      ),
      barbero: {
        id: barbero.id,
        nombre: barbero.nombre,
        especialidad: barbero.especialidad
      }
    })
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: 'Error interno' })
  }
})

// Rutas públicas
router.get('/', obtenerBarberos)

// Días de descanso — antes de /:id para que no choque con el genérico
router.get('/:id/dias-descanso', async (req, res, next) => {
  try {
    res.json(await require('../services/barberos.service').listarDiasDescanso(req.params.id))
  } catch (err) { next(err) }
})
router.get('/:id/horarios', verificarToken, soloAdmin, async (req, res, next) => {
  try { res.json(await require('../services/barberos.service').listarHorariosBarbero(req.params.id)) }
  catch (err) { next(err) }
})
router.put('/:id/horarios', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    const validation = horariosBarberoSchema.safeParse(req.body)
    if (!validation.success) return res.status(400).json({ error: validation.error.issues[0]?.message || 'Horarios inválidos' })
    res.json(await require('../services/barberos.service').actualizarHorariosBarbero(req.params.id, validation.data))
  } catch (err) { next(err) }
})
router.post('/:id/dias-descanso', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    res.status(201).json(await require('../services/barberos.service').crearDiaDescanso(req.params.id, req.body))
  } catch (err) { next(err) }
})
router.delete('/dias-descanso/:id', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    await require('../services/barberos.service').eliminarDiaDescanso(req.params.id)
    res.json({ mensaje: 'Día de descanso eliminado' })
  } catch (err) { next(err) }
})

// Reordenar — también antes de /:id
router.put('/reordenar', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    await require('../services/barberos.service').reordenar(req.body.orden)
    res.json({ mensaje: 'Orden actualizado' })
  } catch (err) { next(err) }
})

router.get('/:id', obtenerBarbero)

// Rutas solo admin
router.post('/', verificarToken, soloAdmin, crearBarbero)
router.put('/:id', verificarToken, soloAdmin, actualizarBarbero)
router.delete('/:id', verificarToken, soloAdmin, eliminarBarbero)

module.exports = router
