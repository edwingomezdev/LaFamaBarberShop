const express = require('express')
const router = express.Router()
const requestLimits = require('../middlewares/rateLimit.middleware')
const {
  agendarCita,
  agendarCitaInvitado,
  obtenerCitas,
  misCitas,
  obtenerCita,
  cambiarEstado,
  cancelarCita,
  horasOcupadas,
  slotsDisponibles,
  agendaDeHoy,
  walkIn
} = require('../controllers/citas.controller')
const { verificarToken, verificarBarberoToken, verificarTokenFlexible, soloAdmin, permitirRoles } = require('../middlewares/auth.middleware')
const validate = require('../middlewares/validate.middleware')
const { citaSchema, citaInvitadoSchema, estadoSchema, reprogramarCitaSchema, finalizarBarberoSchema, noAsistenciaSchema } = require('../validators/citas.validator')
const prisma = require('../prisma')
const citasService = require('../services/citas.service')
const pushNotifications = require('../services/pushNotifications.service')
const { maskPhoneForBarber } = require('../utils/phoneMask')

// ── Rutas fijas primero (antes de /:id) ──

router.post('/invitado', requestLimits.booking, validate(citaInvitadoSchema), agendarCitaInvitado)
router.post('/', requestLimits.booking, verificarToken, validate(citaSchema), agendarCita)
router.get('/', verificarToken, soloAdmin, obtenerCitas)
router.get('/mis-citas', verificarToken, misCitas)
router.get('/activas', verificarToken, permitirRoles('ADMIN', 'RECEPCION'), async (_req, res, next) => {
  try { res.json(await citasService.listarActivasParaPersonal()) }
  catch (error) { next(error) }
})
router.get('/horas-ocupadas', requestLimits.publicAvailability, horasOcupadas)
router.get('/slots-disponibles', requestLimits.publicAvailability, slotsDisponibles)
router.get('/hoy', verificarToken, permitirRoles('ADMIN', 'RECEPCION'), agendaDeHoy)
router.post('/walk-in', verificarToken, permitirRoles('ADMIN', 'RECEPCION'), walkIn)
router.put('/:id/reprogramar', verificarToken, permitirRoles('CLIENTE', 'ADMIN', 'RECEPCION'), validate(reprogramarCitaSchema), async (req, res, next) => {
  try {
    const usuarioId = ['ADMIN', 'RECEPCION'].includes(req.usuario.rol) ? undefined : req.usuario.id
    const cita = await citasService.reprogramar({ id: req.params.id, ...req.body, usuarioId })
    void pushNotifications.notifyRescheduledAppointment(cita).catch((error) => {
      console.error('No se pudo notificar la reprogramación al barbero:', error)
    })
    res.json(cita)
  }
  catch (error) { next(error) }
})

router.get('/barbero/:barberoId/agenda', verificarTokenFlexible, async (req, res, next) => {
  try {
    const barberoId = Number(req.params.barberoId)
    const esBarberoPropio = req.barbero?.tipo === 'BARBERO' && Number(req.barbero.barberoId) === barberoId
    const esPersonal = ['ADMIN', 'RECEPCION'].includes(req.usuario?.rol)
    if (!esBarberoPropio && !esPersonal) {
      return res.status(403).json({ error: 'No puedes ver la agenda de otro barbero' })
    }
    res.json(await citasService.obtenerAgendaBarbero({
      barberoId,
      fecha: req.query.fecha,
      servicioId: req.query.servicioId,
    }))
  } catch (error) { next(error) }
})

router.get('/barbero/:barberoId', verificarBarberoToken, async (req, res) => {
  try {
    if (req.barbero.barberoId !== Number(req.params.barberoId)) {
      return res.status(403).json({ error: 'No puedes ver citas de otro barbero' })
    }

    const ahoraUTC = new Date()
    const ahoraBogota = new Date(ahoraUTC.getTime() - 5 * 60 * 60 * 1000)
    const hoy = new Date(Date.UTC(ahoraBogota.getUTCFullYear(), ahoraBogota.getUTCMonth(), ahoraBogota.getUTCDate()))
    const citas = await prisma.cita.findMany({
      where: {
        barberoId: Number(req.params.barberoId),
        // Mostrar citas desde hoy en adelante para que el barbero pueda
        // revisar también las reservas futuras recibidas por WhatsApp.
        fecha: { gte: hoy },
        // Se incluyen cancelaciones para que el panel del barbero detecte
        // el cambio y avise sin depender de que la cita siga en la agenda.
      },
      include: {
        usuario: { select: { nombre: true, telefono: true } },
        servicios: { include: { servicio: true } },
        venta: { select: { total: true, itemsExtra: true } },
      },
      orderBy: [{ fecha: 'asc' }, { hora: 'asc' }]
    })
    res.json(citas.map((cita) => {
      const { telefono, ...usuario } = cita.usuario || {}
      return { ...cita, usuario: { ...usuario, telefonoParcial: maskPhoneForBarber(telefono) } }
    }))
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: 'Error interno' })
  }
})

// Barbero cambia estado con token y solo sobre sus citas
router.put('/barbero/:citaId/estado', verificarBarberoToken, validate(finalizarBarberoSchema), async (req, res, next) => {
  try {
    const { estado } = req.body
    const estadosValidos = ['CONFIRMADA', 'COMPLETADA']
    if (!estadosValidos.includes(estado)) {
      return res.status(400).json({ error: 'Estado no válido' })
    }
    const actual = await prisma.cita.findUnique({ where: { id: Number(req.params.citaId) } })
    if (!actual) return res.status(404).json({ error: 'Cita no encontrada' })
    if (actual.barberoId !== req.barbero.barberoId) {
      return res.status(403).json({ error: 'No puedes modificar citas de otro barbero' })
    }

    if (estado === 'COMPLETADA') {
      const cita = await citasService.completarComoBarbero(
        actual.id,
        req.barbero.barberoId,
        req.body.servicioAdicionalIds,
      )
      return res.json(cita)
    }

    const cita = await prisma.cita.update({
      where: { id: actual.id },
      data: { estado, calendarSyncStatus: 'PENDIENTE', calendarSyncIntentos: 0, calendarSyncError: null }
    })
    res.json(cita)
  } catch (e) { next(e) }
})

router.put('/barbero/:citaId/no-asistio', verificarBarberoToken, validate(noAsistenciaSchema), async (req, res, next) => {
  try {
    const cita = await citasService.registrarInasistencia(req.params.citaId, req.barbero.barberoId, req.body.comentario)
    res.json(cita)
  } catch (error) { next(error) }
})

// ── Rutas con parámetro /:id al final ──
router.get('/:id', verificarToken, obtenerCita)
router.put('/:id/estado', verificarToken, permitirRoles('ADMIN', 'RECEPCION'), validate(estadoSchema), cambiarEstado)
router.delete('/:id', verificarToken, cancelarCita)

module.exports = router
