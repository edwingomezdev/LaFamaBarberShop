const citasService = require('../services/citas.service')
const pushNotifications = require('../services/pushNotifications.service')

const agendarCita = async (req, res, next) => {
  try {
    const cita = await citasService.agendar({ ...req.body, usuarioId: req.usuario.id })
    void pushNotifications.notifyNewAppointment(cita).catch((error) => {
      console.error('No se pudo notificar la nueva cita al barbero:', error)
    })
    res.status(201).json(cita)
  } catch (err) { next(err) }
}

const agendarCitaInvitado = async (req, res, next) => {
  void req
  void next
  res.status(403).json({ error: 'Para reservar, inicia sesión o crea una cuenta. Así podremos guardar tu historial de citas.' })
}

const obtenerCitas = async (req, res, next) => {
  try {
    res.json(await citasService.listar())
  } catch (err) { next(err) }
}

const misCitas = async (req, res, next) => {
  try {
    res.json(await citasService.listarPorUsuario(req.usuario.id))
  } catch (err) { next(err) }
}

const obtenerCita = async (req, res, next) => {
  try {
    const cita = await citasService.obtener(req.params.id)
    const puedeVerTodas = ['ADMIN', 'RECEPCION'].includes(req.usuario?.rol)
    if (!puedeVerTodas && (req.usuario?.rol !== 'CLIENTE' || cita.usuarioId !== req.usuario.id)) {
      return res.status(404).json({ error: 'Cita no encontrada' })
    }
    res.json(cita)
  } catch (err) { next(err) }
}

const cambiarEstado = async (req, res, next) => {
  try {
    res.json(await citasService.cambiarEstado(req.params.id, req.body.estado))
  } catch (err) { next(err) }
}

const cancelarCita = async (req, res, next) => {
  try {
    await citasService.cancelar(req.params.id, req.usuario.id)
    res.json({ mensaje: 'Cita cancelada correctamente' })
  } catch (err) { next(err) }
}

const horasOcupadas = async (req, res, next) => {
  try {
    res.json(await citasService.horasOcupadas(req.query))
  } catch (err) { next(err) }
}

const agendaDeHoy = async (req, res, next) => {
  try {
    res.json(await citasService.listarPorFecha(req.query.fecha))
  } catch (err) { next(err) }
}

const walkIn = async (req, res, next) => {
  try {
    const cita = await citasService.agendarWalkIn(req.body)
    void pushNotifications.notifyNewAppointment(cita).catch((error) => {
      console.error('No se pudo notificar el turno al barbero:', error)
    })
    res.status(201).json(cita)
  } catch (err) { next(err) }
}

// Horarios REALES disponibles para agendar, calculados en el backend
// (fecha + barbero + duración de los servicios elegidos), respetando
// el horario del negocio, las citas ya ocupadas y la hora actual si
// la fecha es hoy. El frontend solo pinta esta lista, no la inventa.
const slotsDisponibles = async (req, res, next) => {
  try {
    const { barberoId, fecha, servicioIds } = req.query
    const idsServicios = (servicioIds || '')
      .split(',')
      .filter(Boolean)
      .map(Number)

    res.json(
      await citasService.obtenerSlotsDisponibles({
        barberoId: Number(barberoId),
        fecha,
        servicioIds: idsServicios,
      })
    )
  } catch (err) { next(err) }
}

module.exports = {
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
  walkIn,
}
