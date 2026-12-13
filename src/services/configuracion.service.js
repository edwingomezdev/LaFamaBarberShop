const prisma = require('../prisma')
const { createError } = require('../middlewares/error.middleware')

// Fila única (id fijo 1). Si no existe todavía, se crea con los
// valores por defecto la primera vez que se pide.
const obtener = async () => {
  const existente = await prisma.configuracion.findUnique({ where: { id: 1 } })
  if (existente) return existente
  return prisma.configuracion.create({ data: { id: 1 } })
}

const actualizar = async (data) => {
  await obtener() // asegura que la fila exista antes de actualizarla
  return prisma.configuracion.update({
    where: { id: 1 },
    data: {
      mostrarProductos: data.mostrarProductos,
      mostrarMembresias: data.mostrarMembresias,
      barberosPuedenBloquearHorarios: data.barberosPuedenBloquearHorarios,
    },
  })
}

const obtenerHorarios = () => prisma.horarioAtencion.findMany({ orderBy: { diaSemana: 'asc' } })

const inicioDeFecha = (fecha) => {
  if (fecha instanceof Date) return new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()))
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return null
  const inicio = new Date(`${fecha}T00:00:00.000Z`)
  return Number.isNaN(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== fecha ? null : inicio
}

const esFechaValida = (fecha) => Boolean(inicioDeFecha(fecha))

const obtenerHoyBogota = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())

const obtenerCierres = () => prisma.cierreBarberia.findMany({
  where: { fecha: { gte: inicioDeFecha(obtenerHoyBogota()) } },
  orderBy: { fecha: 'asc' },
  take: 100,
})

const obtenerCierrePorFecha = async (fecha) => {
  const inicio = inicioDeFecha(fecha)
  if (!inicio) return null
  return prisma.cierreBarberia.findUnique({ where: { fecha: inicio } })
}

const guardarCierre = async ({ fecha, motivo }) => {
  const inicio = inicioDeFecha(fecha)
  if (!inicio) {
    throw createError(400, 'La fecha del cierre no es válida')
  }
  if (fecha < obtenerHoyBogota()) {
    throw createError(400, 'Solo puedes programar cierres para hoy o fechas futuras')
  }
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)
  const citasActivas = await prisma.cita.count({
    where: { fecha: { gte: inicio, lt: fin }, estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
  })
  if (citasActivas) {
    throw createError(409, `Hay ${citasActivas} cita(s) pendiente(s) o confirmada(s) en esa fecha. Reprograma o cancela esas citas antes de cerrar el día.`)
  }
  return prisma.cierreBarberia.upsert({
    where: { fecha: inicio },
    create: { fecha: inicio, motivo: motivo?.trim() || null },
    update: { motivo: motivo?.trim() || null },
  })
}

const eliminarCierre = async (id) => {
  const result = await prisma.cierreBarberia.deleteMany({ where: { id: Number(id) } })
  if (!result.count) {
    throw createError(404, 'No se encontró el cierre programado')
  }
  return { eliminado: true }
}

const actualizarHorarios = async (horarios) => prisma.$transaction(
  horarios.map((horario) => prisma.horarioAtencion.upsert({
    where: { diaSemana: horario.diaSemana },
    create: horario,
    update: { abierto: horario.abierto, horaApertura: horario.horaApertura, horaCierre: horario.horaCierre },
  }))
)

module.exports = {
  obtener, actualizar, obtenerHorarios, actualizarHorarios,
  obtenerCierres, obtenerCierrePorFecha, guardarCierre, eliminarCierre,
  esFechaValida,
}
