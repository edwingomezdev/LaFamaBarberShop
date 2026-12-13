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
const { verificarToken, verificarBarberoToken, verificarTokenFlexible, soloAdmin } = require('../middlewares/auth.middleware')
const authRateLimit = require('../services/authRateLimit.service')
const requestLimits = require('../middlewares/rateLimit.middleware')
const { setBarberAuthCookie } = require('../utils/authCookies')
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

const bloqueoHorarioSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  horaInicio: z.string().regex(formatoHora),
  horaFin: z.string().regex(formatoHora),
  servicioId: z.coerce.number().int().positive(),
  motivo: z.string().trim().max(160).optional(),
})

const puedeGestionarBloqueo = (req, barberoId) => {
  if (req.barbero?.tipo === 'BARBERO') return Number(req.barbero.barberoId) === Number(barberoId)
  return ['ADMIN', 'RECEPCION'].includes(req.usuario?.rol)
}

// Login barbero con PIN — debe ir ANTES de /:id
router.post('/login', requestLimits.barberLogin, async (req, res) => {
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
    req.auditActor = { rol: 'BARBERO', barberoId: barbero.id }

    const token = jwt.sign(
      { barberoId: barbero.id, tipo: 'BARBERO' },
      env.JWT_SECRET,
      { expiresIn: '12h' }
    )
    setBarberAuthCookie(res, token)
    res.json({
      mensaje: 'Acceso concedido',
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

// Revalida la sesión de cookie del barbero al abrir o recargar el panel.
router.get('/sesion', verificarBarberoToken, async (req, res, next) => {
  try {
    const barbero = await prisma.barbero.findUnique({
      where: { id: Number(req.barbero.barberoId) },
      select: { id: true, nombre: true, especialidad: true, activo: true },
    })
    if (!barbero?.activo) return res.status(401).json({ error: 'La sesión del barbero ya no está activa' })
    res.setHeader('Cache-Control', 'no-store')
    res.json({ barbero })
  } catch (error) { next(error) }
})

// Días de descanso — antes de /:id para que no choque con el genérico
router.get('/:id/dias-descanso', async (req, res, next) => {
  try {
    res.json(await require('../services/barberos.service').listarDiasDescanso(req.params.id))
  } catch (err) { next(err) }
})

// Los barberos consultan y administran únicamente sus propios bloqueos.
// Admin y Recepción pueden administrarlos para cualquier barbero.
router.get('/:id/bloqueos-horario', verificarTokenFlexible, async (req, res, next) => {
  try {
    if (!puedeGestionarBloqueo(req, req.params.id)) return res.status(403).json({ error: 'Solo puedes consultar tu propia agenda' })
    const fecha = req.query.fecha
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return res.status(400).json({ error: 'Indica una fecha válida' })
    res.json(await require('../services/barberos.service').listarBloqueosHorario(req.params.id, fecha))
  } catch (err) { next(err) }
})
router.post('/:id/bloqueos-horario', verificarTokenFlexible, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!puedeGestionarBloqueo(req, id)) return res.status(403).json({ error: 'Solo puedes bloquear tu propia agenda' })
    const validation = bloqueoHorarioSchema.safeParse(req.body)
    if (!validation.success) return res.status(400).json({ error: validation.error.issues[0]?.message || 'Datos del bloqueo inválidos' })
    if (req.barbero) {
      const config = await prisma.configuracion.findUnique({ where: { id: 1 }, select: { barberosPuedenBloquearHorarios: true } })
      if (!config?.barberosPuedenBloquearHorarios) return res.status(403).json({ error: 'La administración desactivó el bloqueo autónomo de horarios' })
    }
    res.status(201).json(await require('../services/barberos.service').crearBloqueoHorario(id, validation.data))
  } catch (err) { next(err) }
})
router.delete('/bloqueos-horario/:bloqueoId', verificarTokenFlexible, async (req, res, next) => {
  try {
    const bloqueoId = Number(req.params.bloqueoId)
    if (!Number.isInteger(bloqueoId) || bloqueoId < 1) return res.status(400).json({ error: 'Identificador inválido' })
    if (req.barbero) {
      const [bloqueo, config] = await Promise.all([
        prisma.bloqueoHorarioBarbero.findUnique({ where: { id: bloqueoId }, select: { barberoId: true } }),
        prisma.configuracion.findUnique({ where: { id: 1 }, select: { barberosPuedenBloquearHorarios: true } }),
      ])
      if (!bloqueo || bloqueo.barberoId !== Number(req.barbero.barberoId)) return res.status(403).json({ error: 'Solo puedes quitar tus propios bloqueos' })
      if (!config?.barberosPuedenBloquearHorarios) return res.status(403).json({ error: 'La administración desactivó el bloqueo autónomo de horarios' })
    } else if (!['ADMIN', 'RECEPCION'].includes(req.usuario?.rol)) {
      return res.status(403).json({ error: 'Acceso denegado' })
    }
    res.json(await require('../services/barberos.service').eliminarBloqueoHorario(bloqueoId))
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
