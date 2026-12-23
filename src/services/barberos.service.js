const bcrypt = require('bcryptjs')
const prisma = require('../prisma')
const { createError } = require('../middlewares/error.middleware')
const BARBERO_PUBLIC_SELECT = require('../utils/barberoPublicSelect')
const availabilityEngine = require('../automation/availability/availability.engine')
const scheduleLocks = require('./scheduleLocks.service')

const PIN_REGEX = /^\d{4}$/

const hashPin = async (pin) => {
  if (!PIN_REGEX.test(pin)) throw createError(400, 'El PIN debe ser exactamente 4 dígitos numéricos')
  return bcrypt.hash(pin, 10)
}

const listar = () =>
  prisma.barbero.findMany({
    where: { activo: true },
    select: { id: true, nombre: true, especialidad: true, descripcion: true, foto: true, activo: true, aceptaNuevasCitas: true, orden: true, createdAt: true },
    orderBy: [{ orden: 'asc' }, { id: 'asc' }],
  })

const obtener = async (id) => {
  const barbero = await prisma.barbero.findUnique({ where: { id: Number(id) }, select: BARBERO_PUBLIC_SELECT })
  if (!barbero) throw createError(404, 'Barbero no encontrado')
  return barbero
}

const crear = async ({ nombre, especialidad, descripcion, foto, pin, orden, aceptaNuevasCitas }) => {
  if (!nombre || !especialidad) throw createError(400, 'Nombre y especialidad son obligatorios')
  const data = { nombre, especialidad, descripcion, foto, orden }
  if (typeof aceptaNuevasCitas === 'boolean') data.aceptaNuevasCitas = aceptaNuevasCitas
  if (pin) data.pin = await hashPin(pin)
  return prisma.barbero.create({ data, select: BARBERO_PUBLIC_SELECT })
}

const actualizar = async (id, { nombre, especialidad, descripcion, foto, activo, pin, orden, aceptaNuevasCitas }) => {
  const data = { nombre, especialidad, descripcion, foto, activo, orden }
  if (typeof aceptaNuevasCitas === 'boolean') data.aceptaNuevasCitas = aceptaNuevasCitas
  if (pin) data.pin = await hashPin(pin)
  return prisma.$transaction(async (tx) => {
    await scheduleLocks.lockBarberControl(tx, id)
    return tx.barbero.update({ where: { id: Number(id) }, data, select: BARBERO_PUBLIC_SELECT })
  })
}

const eliminar = (id) => prisma.$transaction(async (tx) => {
  await scheduleLocks.lockBarberControl(tx, id)
  return tx.barbero.update({ where: { id: Number(id) }, data: { activo: false } })
})

const reordenar = (orden) =>
  prisma.$transaction(
    orden.map(({ id, orden: pos }) =>
      prisma.barbero.update({ where: { id: Number(id) }, data: { orden: pos } })
    )
  )

// ── Días de descanso ──
const listarDiasDescanso = (barberoId) =>
  prisma.diaDescanso.findMany({
    where: { barberoId: Number(barberoId) },
    orderBy: { fecha: 'asc' },
  })

const crearDiaDescanso = async (barberoId, { fecha, motivo, horaInicio, horaFin }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw createError(400, 'Indica una fecha válida')
  const [year, month, day] = fecha.split('-').map(Number)
  const fechaUTC = new Date(Date.UTC(year, month - 1, day))
  if (fechaUTC.toISOString().slice(0, 10) !== fecha) throw createError(400, 'La fecha indicada no existe')
  const formatoHora = /^([01]\d|2[0-3]):[0-5]\d$/
  if ((horaInicio && !horaFin) || (!horaInicio && horaFin)) throw createError(400, 'Para bloquear una franja debes indicar hora inicial y final')
  if (horaInicio && (!formatoHora.test(horaInicio) || !formatoHora.test(horaFin) || horaInicio >= horaFin)) {
    throw createError(400, 'La hora final debe ser posterior a la inicial')
  }

  try {
    return await prisma.$transaction(async (tx) => {
      await scheduleLocks.lockBookingWindow(tx, barberoId, fecha)
      const inicioDia = fechaUTC
      const finDia = new Date(inicioDia.getTime() + 24 * 60 * 60 * 1000)
      const citas = await tx.cita.findMany({
        where: { barberoId: Number(barberoId), fecha: { gte: inicioDia, lt: finDia }, estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
        include: { servicios: { include: { servicio: { select: { duracion: true } } } } },
      })
      const desde = horaInicio ? Number(horaInicio.slice(0, 2)) * 60 + Number(horaInicio.slice(3)) : 0
      const hasta = horaFin ? Number(horaFin.slice(0, 2)) * 60 + Number(horaFin.slice(3)) : 24 * 60
      const conflicto = citas.some((cita) => {
        const empieza = Number(cita.hora.slice(0, 2)) * 60 + Number(cita.hora.slice(3, 5))
        const duracion = cita.servicios.reduce((total, item) => total + Number(item.servicio?.duracion || 0), 0)
        return empieza < hasta && empieza + duracion > desde
      })
      if (conflicto) throw createError(409, 'Ese horario tiene citas pendientes o confirmadas. Reprográmalas o cancélalas antes de bloquearlo.')
      return tx.diaDescanso.create({
        data: { barberoId: Number(barberoId), fecha: fechaUTC, motivo, horaInicio: horaInicio || null, horaFin: horaFin || null },
      })
    })
  } catch (e) {
    if (e.code === 'P2002') throw createError(400, 'Ese barbero ya tiene ese día marcado como descanso')
    throw e
  }
}

const listarHorariosBarbero = (barberoId) => prisma.horarioBarbero.findMany({
  where: { barberoId: Number(barberoId) },
  orderBy: { diaSemana: 'asc' },
})

const actualizarHorariosBarbero = async (barberoId, horarios) => {
  const id = Number(barberoId)
  const existe = await prisma.barbero.findUnique({ where: { id }, select: { id: true } })
  if (!existe) throw createError(404, 'Barbero no encontrado')

  return prisma.$transaction(async (tx) => {
  await scheduleLocks.lockBarberWeekdays(tx, id, horarios.map((horario) => horario.diaSemana))
  const horariosPorDia = new Map(horarios.map((horario) => [horario.diaSemana, horario]))
  const hoyUtc = new Date()
  hoyUtc.setUTCHours(0, 0, 0, 0)
  const [globales, horariosActuales, citasFuturas] = await Promise.all([
    tx.horarioAtencion.findMany(),
    tx.horarioBarbero.findMany({ where: { barberoId: id } }),
    tx.cita.findMany({
      where: { barberoId: id, fecha: { gte: hoyUtc }, estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
      include: { servicios: { include: { servicio: { select: { duracion: true } } } } },
    }),
  ])
  const globalPorDia = new Map(globales.map((horario) => [horario.diaSemana, horario]))
  const actualPorDia = new Map(horariosActuales.map((horario) => [horario.diaSemana, horario]))
  const aMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
  const chocaConHorario = (horarioPropio, horarioGeneral, diaSemana, inicio, fin) => {
    const usaGeneral = !horarioPropio || horarioPropio.usaHorarioGeneral
    const horario = usaGeneral ? horarioGeneral : horarioPropio
    const apertura = horario?.horaApertura || '09:00'
    const cierre = horario?.horaCierre || (diaSemana === 0 ? '16:00' : '21:00')
    const chocaJornada = horario?.abierto === false || inicio < aMinutos(apertura) || fin > aMinutos(cierre)
    const chocaPausa = !usaGeneral && horario?.pausaInicio && horario?.pausaFin
      && inicio < aMinutos(horario.pausaFin) && fin > aMinutos(horario.pausaInicio)
    return Boolean(chocaJornada || chocaPausa)
  }
  for (const cita of citasFuturas) {
    const fecha = cita.fecha.toISOString().slice(0, 10)
    const diaSemana = cita.fecha.getUTCDay()
    const horarioNuevo = horariosPorDia.get(diaSemana)
    const horarioActual = actualPorDia.get(diaSemana)
    const inicioCita = aMinutos(cita.hora)
    const duracion = cita.servicios.reduce((total, item) => total + Number(item.servicio?.duracion || 0), 0)
    const finCita = inicioCita + duracion
    const chocaNuevo = chocaConHorario(horarioNuevo, globalPorDia.get(diaSemana), diaSemana, inicioCita, finCita)
    const chocaActual = chocaConHorario(horarioActual, globalPorDia.get(diaSemana), diaSemana, inicioCita, finCita)
    if (chocaNuevo && !chocaActual) {
      throw createError(409, `No se guardó el horario: ya hay una cita de ${cita.hora} el ${fecha}. Reprograma esa cita primero.`)
    }
  }

  return Promise.all(horarios.map((horario) => {
    const data = {
      usaHorarioGeneral: horario.usaHorarioGeneral,
      abierto: horario.abierto,
      horaApertura: horario.horaApertura || null,
      horaCierre: horario.horaCierre || null,
      pausaInicio: horario.pausaInicio || null,
      pausaFin: horario.pausaFin || null,
    }
    return tx.horarioBarbero.upsert({
      where: { barberoId_diaSemana: { barberoId: id, diaSemana: horario.diaSemana } },
      create: { barberoId: id, diaSemana: horario.diaSemana, ...data },
      update: data,
    })
  }))
  })
}

const eliminarDiaDescanso = (id) =>
  prisma.diaDescanso.delete({ where: { id: Number(id) } })

const hoyBogota = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())

const inicioFecha = (fecha) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw createError(400, 'Indica una fecha válida')
  const [year, month, day] = fecha.split('-').map(Number)
  const inicio = new Date(Date.UTC(year, month - 1, day))
  if (inicio.toISOString().slice(0, 10) !== fecha) throw createError(400, 'La fecha indicada no existe')
  if (fecha < hoyBogota()) throw createError(400, 'Solo puedes bloquear horarios de hoy o de fechas futuras')
  return inicio
}

const listarBloqueosHorario = async (barberoId, fecha) => {
  const inicio = inicioFecha(fecha)
  const config = await prisma.configuracion.findUnique({ where: { id: 1 }, select: { barberosPuedenBloquearHorarios: true } })
  return {
    habilitado: Boolean(config?.barberosPuedenBloquearHorarios),
    bloqueos: await prisma.bloqueoHorarioBarbero.findMany({
      where: { barberoId: Number(barberoId), fecha: inicio },
      orderBy: { horaInicio: 'asc' },
    }),
  }
}

const crearBloqueoHorario = async (barberoId, { fecha, horaInicio, horaFin, motivo, servicioId }) => {
  const inicio = inicioFecha(fecha)
  const formatoHora = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!formatoHora.test(horaInicio || '') || !formatoHora.test(horaFin || '') || horaInicio >= horaFin) {
    throw createError(400, 'Selecciona un intervalo de horas válido')
  }
  const barber = await prisma.barbero.findUnique({ where: { id: Number(barberoId) }, select: { id: true, activo: true } })
  if (!barber?.activo) throw createError(404, 'Barbero no disponible')
  const servicio = await prisma.servicio.findFirst({ where: { id: Number(servicioId), activo: true }, select: { id: true, duracion: true } })
  const duracion = Number(horaFin.slice(0, 2)) * 60 + Number(horaFin.slice(3))
    - Number(horaInicio.slice(0, 2)) * 60 - Number(horaInicio.slice(3))
  if (!servicio || servicio.duracion !== duracion) throw createError(400, 'El bloqueo debe corresponder a la duración del servicio seleccionado')
  return prisma.$transaction(async (tx) => {
    await scheduleLocks.lockBookingWindow(tx, barberoId, fecha)
    const slots = await availabilityEngine.getAvailableSlots(Number(barberoId), fecha, duracion, { stepMinutes: 15, db: tx })
    if (!slots.includes(horaInicio)) throw createError(409, 'Ese espacio ya no está libre o queda fuera de tu horario')
    const traslape = await tx.bloqueoHorarioBarbero.findFirst({
      where: { barberoId: Number(barberoId), fecha: inicio, horaInicio: { lt: horaFin }, horaFin: { gt: horaInicio } },
      select: { id: true },
    })
    if (traslape) throw createError(409, 'Ese intervalo ya tiene un bloqueo')
    return tx.bloqueoHorarioBarbero.create({
      data: { barberoId: Number(barberoId), fecha: inicio, horaInicio, horaFin, motivo: motivo?.trim() || null },
    })
  })
}

const eliminarBloqueoHorario = async (id) => prisma.$transaction(async (tx) => {
  const bloqueo = await tx.bloqueoHorarioBarbero.findUnique({ where: { id: Number(id) } })
  if (!bloqueo) throw createError(404, 'No se encontró ese bloqueo')
  const fecha = bloqueo.fecha.toISOString().slice(0, 10)
  await scheduleLocks.lockBookingWindow(tx, bloqueo.barberoId, fecha)
  const result = await tx.bloqueoHorarioBarbero.deleteMany({ where: { id: bloqueo.id } })
  if (!result.count) throw createError(409, 'El bloqueo cambió en otra solicitud. Actualiza la agenda.')
  return { eliminado: true }
})

module.exports = { listar, obtener, crear, actualizar, eliminar, reordenar, listarDiasDescanso, crearDiaDescanso, eliminarDiaDescanso, listarHorariosBarbero, actualizarHorariosBarbero, listarBloqueosHorario, crearBloqueoHorario, eliminarBloqueoHorario }
