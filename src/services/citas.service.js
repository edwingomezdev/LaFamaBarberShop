const prisma = require('../prisma')
const { createError } = require('../middlewares/error.middleware')
const availabilityEngine = require('../automation/availability/availability.engine')
const ventasService = require('./ventas.service')
const configuracionService = require('./configuracion.service')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')
const { maskPhoneForBarber } = require('../utils/phoneMask')
const BARBERO_PUBLIC_SELECT = require('../utils/barberoPublicSelect')
const scheduleLocks = require('./scheduleLocks.service')

const CITA_INCLUDE = {
  barbero: { select: BARBERO_PUBLIC_SELECT },
  usuario: {
    select: {
      id: true,
      nombre: true,
      email: true,
      telefono: true,
    },
  },
  servicios: {
    include: {
      servicio: true,
    },
  },
}
const CITA_INCLUDE_CON_VENTA = {
  ...CITA_INCLUDE,
  venta: { select: { total: true, itemsExtra: true } },
}
const CITA_INCLUDE_BARBERO = {
  barbero: { select: { id: true, nombre: true } },
  usuario: { select: { nombre: true, telefono: true } },
  servicios: { include: { servicio: true } },
}
const protegerDatosClienteBarbero = (cita) => {
  if (!cita?.usuario) return cita
  const { telefono, ...usuario } = cita.usuario
  return { ...cita, usuario: { ...usuario, telefonoParcial: maskPhoneForBarber(telefono) } }
}

const buscarReintentoDeReserva = async (db, { usuarioId, barberoId, fecha, hora, servicioIds }) => {
  const existente = await db.cita.findFirst({
    where: {
      usuarioId,
      barberoId: Number(barberoId),
      fecha: new Date(fecha),
      hora,
      estado: { in: ['PENDIENTE', 'CONFIRMADA', 'COMPLETADA'] },
    },
    include: CITA_INCLUDE,
  })
  if (!existente) return null
  const idsGuardados = existente.servicios.map((item) => item.servicioId).sort((a, b) => a - b)
  const idsSolicitados = [...servicioIds].map(Number).sort((a, b) => a - b)
  if (idsGuardados.length === idsSolicitados.length && idsGuardados.every((id, index) => id === idsSolicitados[index])) return existente
  throw createError(409, 'Ya existe una cita tuya en ese turno con otros servicios. Revisa Mis citas antes de volver a reservar.')
}

/**
 * Obtiene los servicios activos junto con sus componentes.
 */
const obtenerServiciosConComponentes = async (servicioIds) => {
  return prisma.servicio.findMany({
    where: {
      id: {
        in: servicioIds,
      },
      activo: true,
    },
    include: {
      componentes: {
        include: {
          componente: true,
        },
      },
    },
  })
}

/**
 * Valida que no existan servicios repetidos.
 */
const validarServiciosRepetidos = (servicioIds) => {
  const idsUnicos = new Set(servicioIds)

  if (idsUnicos.size !== servicioIds.length) {
    throw createError(
      400,
      'No puedes seleccionar el mismo servicio más de una vez'
    )
  }
}

/**
 * Comprueba que todos los servicios solicitados
 * existan y estén activos.
 */
const validarServiciosExistentes = (servicioIds, servicios) => {
  const encontrados = new Set(
    servicios.map((servicio) => servicio.id)
  )

  const faltantes = servicioIds.filter(
    (id) => !encontrados.has(id)
  )

  if (faltantes.length > 0) {
    throw createError(
      400,
      `Los siguientes servicios no están disponibles: ${faltantes.join(', ')}`
    )
  }
}

/**
 * Obtiene todos los componentes involucrados
 * en los servicios seleccionados.
 */
const obtenerComponentes = (servicios) => {
  const componentesMap = new Map()

  for (const servicio of servicios) {
    for (const relacion of servicio.componentes) {
      const componente = relacion.componente

      if (!componente.activo) {
        continue
      }

      componentesMap.set(componente.id, componente)
    }
  }

  return [...componentesMap.values()]
}

/**
 * Busca reglas PROHIBIR entre componentes
 * pertenecientes a servicios diferentes.
 *
 * Importante:
 * Los componentes internos de un mismo servicio
 * no se consideran incompatibles entre sí.
 *
 * Ejemplo:
 *
 * Servicio "Corte + Barba"
 * ├── CORTE
 * └── BARBA
 *
 * Es válido porque CORTE + BARBA forma parte
 * explícitamente del mismo servicio.
 *
 * Pero:
 *
 * Servicio "Corte"
 * +
 * Servicio "Afeitado Real"
 *
 * sí debe bloquearse porque CORTE y BARBA
 * pertenecen a servicios diferentes.
 */
const buscarReglasProhibidas = async (servicios) => {
  const paresComponentes = []

  for (let i = 0; i < servicios.length; i++) {
    const servicioA = servicios[i]

    for (let j = i + 1; j < servicios.length; j++) {
      const servicioB = servicios[j]

      for (const relacionA of servicioA.componentes) {
        const componenteA = relacionA.componente

        if (!componenteA?.activo) {
          continue
        }

        for (const relacionB of servicioB.componentes) {
          const componenteB = relacionB.componente

          if (!componenteB?.activo) {
            continue
          }

          paresComponentes.push({
            componenteId: componenteA.id,
            relacionadoId: componenteB.id,
          })

          paresComponentes.push({
            componenteId: componenteB.id,
            relacionadoId: componenteA.id,
          })
        }
      }
    }
  }

  if (paresComponentes.length === 0) {
    return []
  }

  return prisma.reglaComponente.findMany({
    where: {
      activo: true,
      tipo: 'PROHIBIR',
      OR: paresComponentes,
    },
    include: {
      componente: true,
      relacionado: true,
    },
  })
}

/**
 * Busca reglas PROHIBIR entre dos grupos de componentes
 * pertenecientes a servicios diferentes.
 *
 * Esto evita bloquear un servicio compuesto válido.
 *
 * Ejemplo:
 *
 * Servicio A:
 *   CORTE + BARBA
 *
 * Servicio B:
 *   FACIAL
 *
 * No se evalúa CORTE + BARBA entre sí porque pertenecen
 * al mismo servicio.
 */
const buscarReglasProhibidasEntreServicios = async (
  componentesA,
  componentesB
) => {
  const componenteIdsA = componentesA.map(
    (componente) => componente.id
  )

  const componenteIdsB = componentesB.map(
    (componente) => componente.id
  )

  if (
    componenteIdsA.length === 0 ||
    componenteIdsB.length === 0
  ) {
    return []
  }

  return prisma.reglaComponente.findMany({
    where: {
      activo: true,
      tipo: 'PROHIBIR',

      OR: [
        {
          componenteId: {
            in: componenteIdsA,
          },
          relacionadoId: {
            in: componenteIdsB,
          },
        },
        {
          componenteId: {
            in: componenteIdsB,
          },
          relacionadoId: {
            in: componenteIdsA,
          },
        },
      ],
    },
    include: {
      componente: true,
      relacionado: true,
    },
  })
}

/**
 * Valida las reglas configuradas por el administrador.
 */
const validarCompatibilidad = async (servicios) => {
  const componentesPorServicio = servicios.map((servicio) => ({
    servicio,
    componentes: servicio.componentes
      .filter(({ componente }) => componente.activo)
      .map(({ componente }) => componente),
  }))

  /**
   * 1. Detectar componentes repetidos entre servicios diferentes.
   */
  for (let i = 0; i < componentesPorServicio.length; i++) {
    for (let j = i + 1; j < componentesPorServicio.length; j++) {
      const servicioA = componentesPorServicio[i]
      const servicioB = componentesPorServicio[j]

      for (const componenteA of servicioA.componentes) {
        const componenteRepetido = servicioB.componentes.find(
          (componenteB) => componenteB.id === componenteA.id
        )

        if (componenteRepetido) {
          throw createError(
            400,
            `El componente ${componenteA.nombre} ya está incluido en otro servicio seleccionado`
          )
        }
      }
    }
  }

  /**
   * 2. Detectar incompatibilidades entre servicios diferentes.
   */
  for (let i = 0; i < componentesPorServicio.length; i++) {
    for (let j = i + 1; j < componentesPorServicio.length; j++) {
      const servicioA = componentesPorServicio[i]
      const servicioB = componentesPorServicio[j]

      const reglasProhibidas =
        await buscarReglasProhibidasEntreServicios(
          servicioA.componentes,
          servicioB.componentes
        )

      if (reglasProhibidas.length === 0) {
        continue
      }

      const regla = reglasProhibidas[0]

      throw createError(
        400,
        `Los servicios seleccionados no son compatibles: ${regla.componente.nombre} no puede combinarse con ${regla.relacionado.nombre}`
      )
    }
  }
}

/**
 * Calcula la duración total de los servicios.
 */
const calcularDuracionTotal = (servicios) => {
  return servicios.reduce(
    (total, servicio) => total + servicio.duracion,
    0
  )
}

const normalizarNota = (nota) => {
  if (typeof nota !== 'string') return undefined
  const limpia = nota
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((linea) => linea.replace(/[\t ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return limpia || null
}

/**
 * Agenda una nueva cita.
 */
const agendar = async ({
  barberoId,
  fecha,
  hora,
  servicioIds,
  nota,
  usuarioId,
  telefonoContacto,
  aceptaRecordatoriosWhatsapp = false,
  aceptaTerminos = false,
}) => {
  const barberoIdNumber = Number(barberoId)

  if (!Number.isInteger(barberoIdNumber)) {
    throw createError(
      400,
      'barberoId no es válido'
    )
  }

  if (!fecha || !hora) {
    throw createError(
      400,
      'fecha y hora son requeridos'
    )
  }

  if (!Array.isArray(servicioIds) || servicioIds.length === 0) {
    throw createError(
      400,
      'Debes seleccionar al menos un servicio'
    )
  }

  const servicioIdsNumber = servicioIds.map(Number)

  if (
    servicioIdsNumber.some(
      (id) => !Number.isInteger(id) || id <= 0
    )
  ) {
    throw createError(
      400,
      'Uno o más IDs de servicio no son válidos'
    )
  }

  validarServiciosRepetidos(servicioIdsNumber)
  nota = normalizarNota(nota)

  /*
   * 1. Verificar barbero.
   */
  const barbero = await prisma.barbero.findUnique({
    where: {
      id: barberoIdNumber,
    },
    select: { id: true, activo: true },
  })

  if (!barbero) {
    throw createError(
      404,
      'Barbero no encontrado'
    )
  }

  if (!barbero.activo) {
    throw createError(
      400,
      'El barbero seleccionado no está disponible'
    )
  }

  /*
   * 2. Obtener servicios y componentes.
   */
  const servicios =
    await obtenerServiciosConComponentes(
      servicioIdsNumber
    )

  validarServiciosExistentes(
    servicioIdsNumber,
    servicios
  )

  /*
   * 3. Validar reglas configuradas por el administrador.
   */
  await validarCompatibilidad(servicios)

  /*
   * 4. Calcular duración total.
   *
   * Ejemplo:
   *
   * Corte Clásico      = 45 min
   * Limpieza Facial    = 60 min
   * ----------------------------
   * Total              = 105 min
   */
  const duracionTotal =
    calcularDuracionTotal(servicios)

  /*
   * 5. Consultar disponibilidad.
   */
  const slotsDisponibles =
    await availabilityEngine.getAvailableSlots(
      barberoIdNumber,
      fecha,
      duracionTotal,
      { stepMinutes: 15 }
    )

  if (!slotsDisponibles.includes(hora)) {
    throw createError(
      400,
      `El horario ${hora} no está disponible para los servicios seleccionados`
    )
  }

  /*
   * 6. Crear la cita.
   */
  const telefono = String(telefonoContacto || '').replace(/[^\d+]/g, '')
  if (aceptaRecordatoriosWhatsapp && !telefono) {
    throw createError(400, 'Escribe un teléfono para recibir recordatorios por WhatsApp')
  }
  if (telefono && telefono.replace(/\D/g, '').length < 10) {
    throw createError(400, 'El teléfono de WhatsApp no parece válido')
  }

  return prisma.$transaction(async (tx) => {
    // Serializa reservas del mismo barbero y fecha para evitar que dos
    // solicitudes simultáneas ocupen el mismo espacio.
    await scheduleLocks.lockBookingWindow(tx, barberoIdNumber, fecha)
    const repetida = await buscarReintentoDeReserva(tx, { usuarioId, barberoId: barberoIdNumber, fecha, hora, servicioIds: servicioIdsNumber })
    if (repetida) return repetida
    const disponibilidadActual = await availabilityEngine.getAvailableSlots(
      barberoIdNumber,
      fecha,
      duracionTotal,
      { stepMinutes: 15, db: tx }
    )
    if (!disponibilidadActual.includes(hora)) {
      throw createError(409, 'Ese horario acaba de ocuparse; elige otro espacio disponible')
    }
    if (telefono || aceptaRecordatoriosWhatsapp) {
      await tx.usuario.update({
        where: { id: usuarioId },
        data: {
          ...(telefono ? { telefono } : {}),
          aceptaRecordatoriosWhatsapp: Boolean(aceptaRecordatoriosWhatsapp),
        },
      })
    }
    return tx.cita.create({
      data: {
        usuarioId,
        barberoId: barberoIdNumber,
        fecha: new Date(fecha),
        hora,
        nota,
        aceptaTerminosAt: aceptaTerminos ? new Date() : null,
        versionLegal: aceptaTerminos ? '2026-11-27' : null,
        calendarSyncStatus: 'PENDIENTE',
        servicios: { create: servicioIdsNumber.map((servicioId) => ({ servicio: { connect: { id: servicioId } } })) },
      },
      include: CITA_INCLUDE,
    })
  })
}

/**
 * Reserva de prueba para clientes sin cuenta. Crea una identidad interna
 * sin contraseña conocida para mantener intacta la relación Cita -> Usuario.
 * En producción el endpoint queda apagado salvo habilitación explícita.
 */
const agendarInvitado = async ({ nombreContacto, telefonoContacto, ...datosCita }) => {
  const nombre = String(nombreContacto || '').trim()
  const digitosIngresados = String(telefonoContacto || '').replace(/\D/g, '')
  if (nombre.length < 2 || nombre.length > 120) throw createError(400, 'Escribe un nombre válido')
  if (digitosIngresados.length < 10 || digitosIngresados.length > 15) throw createError(400, 'Escribe un teléfono válido')
  const digitos = digitosIngresados.length === 10 ? `57${digitosIngresados}` : digitosIngresados
  const telefono = `+${digitos}`
  const emailInvitado = `invitado-${digitos}@guest.lafama.local`
  let cliente = await prisma.usuario.findUnique({ where: { email: emailInvitado } })
  let creado = false

  if (!cliente) {
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
    cliente = await prisma.usuario.create({
      data: { nombre, email: emailInvitado, password: passwordHash, telefono, rol: 'CLIENTE' },
    })
    creado = true
  }

  try {
    const cita = await agendar({ ...datosCita, usuarioId: cliente.id, telefonoContacto: telefono })
    if (!creado && cliente.nombre !== nombre) {
      await prisma.usuario.update({ where: { id: cliente.id }, data: { nombre } })
      cita.usuario.nombre = nombre
    }
    return cita
  } catch (error) {
    if (creado) await prisma.usuario.deleteMany({ where: { id: cliente.id, citas: { none: {} } } })
    throw error
  }
}

const listar = () =>
  prisma.cita.findMany({
    include: CITA_INCLUDE_CON_VENTA,
    orderBy: {
      fecha: 'asc',
    },
  })

const listarPorUsuario = (usuarioId) =>
  prisma.cita.findMany({
    where: {
      usuarioId,
    },
    include: {
      barbero: { select: BARBERO_PUBLIC_SELECT },
      servicios: {
        include: {
          servicio: true,
        },
      },
    },
    orderBy: {
      fecha: 'asc',
    },
  })

const listarActivasParaPersonal = () => prisma.cita.findMany({
  where: { estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
  include: CITA_INCLUDE,
  orderBy: [{ fecha: 'asc' }, { hora: 'asc' }],
})

const obtener = async (id) => {
  const cita = await prisma.cita.findUnique({
    where: {
      id: Number(id),
    },
    include: CITA_INCLUDE,
  })

  if (!cita) {
    throw createError(
      404,
      'Cita no encontrada'
    )
  }

  return cita
}

const cambiarEstado = async (id, estado) => {
  const cita = await prisma.$transaction(async (tx) => {
    const actual = await tx.cita.findUnique({ where: { id: Number(id) } })
    if (!actual) throw createError(404, 'Cita no encontrada')
    await scheduleLocks.lockAppointmentDates(tx, actual.id, actual.barberoId, [actual.fecha.toISOString().slice(0, 10)])
    if (!['PENDIENTE', 'CONFIRMADA'].includes(actual.estado)) {
      throw createError(409, `No se puede cambiar una cita ${actual.estado.toLowerCase()}`)
    }
    const result = await tx.cita.updateMany({
      where: { id: actual.id, estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
      data: { estado, calendarSyncStatus: 'PENDIENTE', calendarSyncIntentos: 0, calendarSyncError: null },
    })
    if (!result.count) throw createError(409, 'La cita cambió en otra solicitud. Actualiza la agenda e inténtalo de nuevo.')
    const updated = await tx.cita.findUnique({ where: { id: actual.id } })
    if (estado === 'COMPLETADA') await ventasService.crearVentaPendienteDeCita(updated.id, tx)
    return updated
  })
  return cita
}

const confirmarComoBarbero = async (id, barberoId) => prisma.$transaction(async (tx) => {
  const actual = await tx.cita.findUnique({ where: { id: Number(id) } })
  if (!actual) throw createError(404, 'Cita no encontrada')
  if (actual.barberoId !== Number(barberoId)) throw createError(403, 'No puedes modificar citas de otro barbero')
  await scheduleLocks.lockAppointment(tx, actual.id)
  const result = await tx.cita.updateMany({
    where: { id: actual.id, barberoId: Number(barberoId), estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
    data: { estado: 'CONFIRMADA', calendarSyncStatus: 'PENDIENTE', calendarSyncIntentos: 0, calendarSyncError: null },
  })
  if (!result.count) throw createError(409, 'La cita cambió en otra solicitud. Actualiza la agenda.')
  return tx.cita.findUnique({ where: { id: actual.id } })
})

const confirmarAsistenciaWhatsApp = async (id) => prisma.$transaction(async (tx) => {
  await scheduleLocks.lockAppointment(tx, id)
  const result = await tx.cita.updateMany({
    where: { id: Number(id), estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
    data: { respuestaAsistencia: 'ASISTIRE' },
  })
  if (!result.count) throw createError(409, 'La cita ya cambió de estado; no se puede confirmar asistencia.')
  return tx.cita.findUnique({ where: { id: Number(id) } })
})

/** Finaliza una cita desde el panel del barbero y registra los adicionales elegidos
 *  en la venta pendiente con su nombre y precio actuales como evidencia de caja. */
const completarComoBarbero = async (id, barberoId, servicioAdicionalIds = []) => {
  const citaId = Number(id)
  const idBarbero = Number(barberoId)
  const ids = [...new Set((servicioAdicionalIds || []).map(Number))]
  if (ids.some((extraId) => !Number.isInteger(extraId) || extraId <= 0)) {
    throw createError(400, 'Uno o más servicios adicionales no son válidos')
  }

  return prisma.$transaction(async (tx) => {
    const prelock = await tx.cita.findUnique({ where: { id: citaId }, select: { id: true, barberoId: true, fecha: true } })
    if (!prelock) throw createError(404, 'Cita no encontrada')
    await scheduleLocks.lockAppointmentDates(tx, prelock.id, prelock.barberoId, [prelock.fecha.toISOString().slice(0, 10)])
    const cita = await tx.cita.findUnique({
      where: { id: citaId },
      include: { servicios: { include: { servicio: true } } },
    })
    if (!cita) throw createError(404, 'Cita no encontrada')
    if (cita.barberoId !== idBarbero) throw createError(403, 'No puedes modificar citas de otro barbero')
    if (cita.estado !== 'CONFIRMADA') throw createError(409, 'Solo puedes finalizar una cita confirmada')

    const adicionales = ids.length
      ? await tx.servicioAdicional.findMany({ where: { id: { in: ids }, activo: true } })
      : []
    if (adicionales.length !== ids.length) throw createError(400, 'Uno o más servicios adicionales ya no están disponibles')

    const subtotalServicios = cita.servicios.reduce((total, cs) => total + Number(cs.servicio?.precio || 0), 0)
    const subtotalExtras = adicionales.reduce((total, item) => total + Number(item.precio || 0), 0)
    const existente = await tx.venta.findUnique({ where: { citaId: cita.id } })
    if (existente?.cobrado) throw createError(409, 'La venta de esta cita ya fue cobrada')

    if (existente) {
      if (adicionales.length) {
        await tx.ventaExtra.createMany({
          data: adicionales.map((item) => ({
            ventaId: existente.id,
            descripcion: item.descripcion ? `${item.nombre} · ${item.descripcion}` : item.nombre,
            precio: Number(item.precio),
          })),
        })
      }
      await tx.venta.update({
        where: { id: existente.id },
        data: {
          subtotalExtras: Number(existente.subtotalExtras || 0) + subtotalExtras,
          total: Number(existente.total || subtotalServicios) + subtotalExtras,
        },
      })
    } else {
      await tx.venta.create({
        data: {
          citaId: cita.id,
          barberoId: cita.barberoId,
          subtotalServicios,
          subtotalExtras,
          subtotalProductos: 0,
          total: subtotalServicios + subtotalExtras,
          cobrado: false,
          itemsExtra: adicionales.length ? {
            create: adicionales.map((item) => ({
              descripcion: item.descripcion ? `${item.nombre} · ${item.descripcion}` : item.nombre,
              precio: Number(item.precio),
            })),
          } : undefined,
        },
      })
    }

    const updated = await tx.cita.updateMany({
      where: { id: cita.id, estado: 'CONFIRMADA' },
      data: { estado: 'COMPLETADA', calendarSyncStatus: 'PENDIENTE', calendarSyncIntentos: 0, calendarSyncError: null },
    })
    if (!updated.count) throw createError(409, 'La cita cambió mientras se registraba. Actualiza la agenda.')
    return protegerDatosClienteBarbero(await tx.cita.findUnique({ where: { id: cita.id }, include: CITA_INCLUDE_BARBERO }))
  })
}

/** Marca que el cliente no se presentó. No crea ni modifica ninguna venta. */
const registrarInasistencia = async (id, barberoId, comentario) => {
  const citaId = Number(id)
  const idBarbero = Number(barberoId)
  return prisma.$transaction(async (tx) => {
    const prelock = await tx.cita.findUnique({ where: { id: citaId }, select: { id: true, barberoId: true, fecha: true } })
    if (!prelock) throw createError(404, 'Cita no encontrada')
    await scheduleLocks.lockAppointmentDates(tx, prelock.id, prelock.barberoId, [prelock.fecha.toISOString().slice(0, 10)])
    const cita = await tx.cita.findUnique({ where: { id: citaId } })
    if (!cita) throw createError(404, 'Cita no encontrada')
    if (cita.barberoId !== idBarbero) throw createError(403, 'No puedes modificar citas de otro barbero')
    if (!['PENDIENTE', 'CONFIRMADA'].includes(cita.estado)) throw createError(409, 'Esta cita ya no se puede marcar como inasistencia')

    const fechaLocal = cita.fecha.toISOString().slice(0, 10)
    const inicioCita = new Date(`${fechaLocal}T${String(cita.hora).slice(0, 5)}:00-05:00`)
    if (Number.isNaN(inicioCita.getTime()) || Date.now() < inicioCita.getTime() + 15 * 60 * 1000) {
      throw createError(409, 'Solo puedes marcar la inasistencia 15 minutos después de la hora de la cita')
    }

    const venta = await tx.venta.findUnique({ where: { citaId }, select: { id: true } })
    if (venta) throw createError(409, 'Esta cita ya tiene un registro de caja y no se puede marcar como inasistencia')

    const result = await tx.cita.updateMany({
      where: { id: citaId, estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
      data: { estado: 'NO_ASISTIO', notaNoAsistencia: comentario.trim(), calendarSyncStatus: 'PENDIENTE', calendarSyncIntentos: 0, calendarSyncError: null },
    })
    if (!result.count) throw createError(409, 'La cita cambió mientras se registraba. Actualiza la agenda.')
    const citaActualizada = await tx.cita.findUnique({ where: { id: citaId }, include: CITA_INCLUDE_BARBERO })
    return protegerDatosClienteBarbero(citaActualizada)
  })
}

const cancelar = async (id, usuarioId) => {
  const cita = await prisma.cita.findUnique({
    where: {
      id: Number(id),
    },
  })

  if (!cita) {
    throw createError(
      404,
      'Cita no encontrada'
    )
  }

  if (cita.usuarioId !== usuarioId) {
    throw createError(
      403,
      'No puedes cancelar una cita que no es tuya'
    )
  }

  if (!['PENDIENTE', 'CONFIRMADA'].includes(cita.estado)) {
    throw createError(409, 'Solo puedes cancelar una cita pendiente o confirmada')
  }
  const inicioCita = new Date(`${cita.fecha.toISOString().slice(0, 10)}T${cita.hora}:00-05:00`)
  if (inicioCita <= new Date()) throw createError(409, 'No puedes cancelar una cita que ya comenzó o terminó')

  return prisma.$transaction(async (tx) => {
    const fecha = cita.fecha.toISOString().slice(0, 10)
    await scheduleLocks.lockAppointmentDates(tx, cita.id, cita.barberoId, [fecha])
    const actual = await tx.cita.findUnique({ where: { id: cita.id } })
    if (!actual || actual.usuarioId !== usuarioId) throw createError(409, 'La cita cambió; actualiza Mis citas.')
    if (!['PENDIENTE', 'CONFIRMADA'].includes(actual.estado)) throw createError(409, 'Solo puedes cancelar una cita pendiente o confirmada')
    const inicioActual = new Date(`${actual.fecha.toISOString().slice(0, 10)}T${actual.hora}:00-05:00`)
    if (inicioActual <= new Date()) throw createError(409, 'No puedes cancelar una cita que ya comenzó o terminó')
    const updated = await tx.cita.updateMany({
      where: { id: cita.id, usuarioId, estado: { in: ['PENDIENTE', 'CONFIRMADA'] } },
      data: { estado: 'CANCELADA', calendarSyncStatus: 'PENDIENTE', calendarSyncIntentos: 0, calendarSyncError: null },
    })
    if (!updated.count) throw createError(409, 'La cita cambió en otra solicitud. Actualiza Mis citas.')
    return tx.cita.findUnique({ where: { id: cita.id } })
  })
}

const reprogramar = async ({ id, fecha, hora, usuarioId }) => {
  const cita = await prisma.cita.findUnique({ where: { id: Number(id) }, include: CITA_INCLUDE })
  if (!cita) throw createError(404, 'Cita no encontrada')
  if (usuarioId && cita.usuarioId !== usuarioId) throw createError(403, 'No puedes reprogramar una cita que no es tuya')
  if (!['PENDIENTE', 'CONFIRMADA'].includes(cita.estado)) throw createError(400, 'Esta cita ya no se puede reprogramar')
  if (usuarioId) {
    const fechaOriginal = new Date(cita.fecha).toISOString().slice(0, 10)
    const horaOriginal = String(cita.hora).slice(0, 5)
    const inicioCita = new Date(`${fechaOriginal}T${horaOriginal}:00-05:00`).getTime()
    if (Date.now() >= inicioCita - 20 * 60 * 1000) {
      throw createError(400, 'Puedes cambiar la hora hasta 20 minutos antes de la cita. Después de ese momento, solo puedes cancelarla.')
    }
  }
  const barbero = await prisma.barbero.findUnique({ where: { id: cita.barberoId }, select: { activo: true } })
  if (!barbero?.activo) throw createError(409, 'El barbero ya no está disponible para reprogramar esta cita')
  return prisma.$transaction(async (tx) => {
    const fechaOriginal = cita.fecha.toISOString().slice(0, 10)
    await scheduleLocks.lockAppointmentDates(tx, cita.id, cita.barberoId, [fechaOriginal, fecha])
    const actual = await tx.cita.findUnique({ where: { id: cita.id }, include: CITA_INCLUDE })
    if (!actual || !['PENDIENTE', 'CONFIRMADA'].includes(actual.estado)) throw createError(409, 'La cita cambió y ya no se puede reprogramar')
    if (usuarioId && actual.usuarioId !== usuarioId) throw createError(403, 'No puedes reprogramar una cita que no es tuya')
    if (usuarioId) {
      const fechaActual = actual.fecha.toISOString().slice(0, 10)
      const inicioActual = new Date(`${fechaActual}T${String(actual.hora).slice(0, 5)}:00-05:00`).getTime()
      if (Date.now() >= inicioActual - 20 * 60 * 1000) throw createError(400, 'Puedes cambiar la hora hasta 20 minutos antes de la cita. Después de ese momento, solo puedes cancelarla.')
    }
    const barberoActual = await tx.barbero.findUnique({ where: { id: actual.barberoId }, select: { activo: true } })
    if (!barberoActual?.activo) throw createError(409, 'El barbero ya no está disponible para reprogramar esta cita')
    const serviciosActuales = actual.servicios.map((cs) => cs.servicio)
    const disponibilidadActual = await availabilityEngine.getAvailableSlots(
      actual.barberoId,
      fecha,
      calcularDuracionTotal(serviciosActuales),
      { excludeAppointmentId: actual.id, stepMinutes: 15, db: tx }
    )
    if (!disponibilidadActual.includes(hora)) throw createError(409, 'Ese espacio acaba de ocuparse; elige otro')
    return tx.cita.update({
      where: { id: actual.id },
      data: {
        fecha: new Date(fecha), hora, estado: 'CONFIRMADA',
        respuestaAsistencia: 'SIN_RESPUESTA',
        recordatorioEnviadoAt: null, recordatorioIntentadoAt: null,
        recordatorioIntentos: 0, ultimoErrorRecordatorio: null,
        calendarSyncStatus: 'PENDIENTE',
        calendarSyncIntentos: 0,
        calendarSyncError: null,
      },
      include: CITA_INCLUDE,
    })
  })
}

/**
 * Agenda de un día específico (hora Bogotá), todos los barberos.
 * Si no se pasa `fecha`, usa el día de hoy. Es lo que ve
 * recepción/admin como tablero — a diferencia de `listar()` que
 * trae el historial completo sin filtrar.
 */
const listarPorFecha = (fechaStr) => {
  let year, month, day

  if (fechaStr) {
    [year, month, day] = fechaStr.split('-').map(Number)
    month -= 1
  } else {
    const ahoraBogota = new Date(Date.now() - 5 * 60 * 60 * 1000)
    year = ahoraBogota.getUTCFullYear()
    month = ahoraBogota.getUTCMonth()
    day = ahoraBogota.getUTCDate()
  }

  const inicio = new Date(Date.UTC(year, month, day))
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)

  return prisma.cita.findMany({
    where: { fecha: { gte: inicio, lt: fin } },
    include: CITA_INCLUDE_CON_VENTA,
    orderBy: { hora: 'asc' },
  })
}

/** Agenda diaria del barbero y los inicios de horario posibles para un servicio. */
const obtenerAgendaBarbero = async ({ barberoId, fecha, servicioId }) => {
  const idBarbero = Number(barberoId)
  if (!Number.isInteger(idBarbero) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) {
    throw createError(400, 'barberoId y fecha (YYYY-MM-DD) son requeridos')
  }

  const inicio = new Date(`${fecha}T00:00:00.000Z`)
  if (Number.isNaN(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== fecha) {
    throw createError(400, 'La fecha indicada no es válida')
  }
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)
  const diaSemana = inicio.getUTCDay()
  const [barbero, horarioGeneral, horarioPropio, descanso, cierreBarberia, bloqueosHorario, configuracion, citas] = await Promise.all([
    prisma.barbero.findUnique({ where: { id: idBarbero }, select: { id: true, nombre: true, activo: true, aceptaNuevasCitas: true } }),
    prisma.horarioAtencion.findUnique({ where: { diaSemana } }),
    prisma.horarioBarbero.findUnique({ where: { barberoId_diaSemana: { barberoId: idBarbero, diaSemana } } }),
    prisma.diaDescanso.findFirst({ where: { barberoId: idBarbero, fecha: { gte: inicio, lt: fin } } }),
    prisma.cierreBarberia.findUnique({ where: { fecha: inicio } }),
    prisma.bloqueoHorarioBarbero.findMany({ where: { barberoId: idBarbero, fecha: inicio }, orderBy: { horaInicio: 'asc' } }),
    prisma.configuracion.findUnique({ where: { id: 1 }, select: { barberosPuedenBloquearHorarios: true } }),
    prisma.cita.findMany({
      where: { barberoId: idBarbero, fecha: { gte: inicio, lt: fin }, estado: { in: ['PENDIENTE', 'CONFIRMADA', 'COMPLETADA', 'NO_ASISTIO'] } },
      include: CITA_INCLUDE_BARBERO,
      orderBy: { hora: 'asc' },
    }),
  ])

  const ventasDelDia = citas.length ? await prisma.venta.findMany({
    where: { citaId: { in: citas.map((cita) => cita.id) } },
    select: { citaId: true, total: true, itemsExtra: true },
  }) : []
  const ventasPorCita = new Map(ventasDelDia.map((venta) => [venta.citaId, venta]))
  const citasConVenta = citas.map((cita) => protegerDatosClienteBarbero({ ...cita, venta: ventasPorCita.get(cita.id) || null }))

  if (!barbero || !barbero.activo) throw createError(404, 'Barbero no disponible')
  const horario = horarioPropio && !horarioPropio.usaHorarioGeneral ? horarioPropio : horarioGeneral

  let servicio = null
  let horariosDisponibles = []
  if (servicioId) {
    servicio = await prisma.servicio.findFirst({
      where: { id: Number(servicioId), activo: true },
      select: { id: true, nombre: true, duracion: true },
    })
    if (!servicio) throw createError(404, 'Servicio no disponible')
    horariosDisponibles = await availabilityEngine.getAvailableSlots(
      idBarbero,
      fecha,
      servicio.duracion,
      { stepMinutes: 15 }
    )
  }

  return {
    fecha,
    barbero,
    horario: {
      abierto: horario?.abierto ?? true,
      apertura: horario?.horaApertura || '09:00',
      cierre: horario?.horaCierre || (diaSemana === 0 ? '16:00' : '21:00'),
    },
    aceptaNuevasCitas: barbero.aceptaNuevasCitas,
    pausa: horarioPropio && !horarioPropio.usaHorarioGeneral && horarioPropio.pausaInicio && horarioPropio.pausaFin
      ? { inicio: horarioPropio.pausaInicio, fin: horarioPropio.pausaFin }
      : null,
    descanso: descanso ? {
      motivo: descanso.motivo || null,
      horaInicio: descanso.horaInicio || null,
      horaFin: descanso.horaFin || null,
      diaCompleto: !descanso.horaInicio || !descanso.horaFin,
    } : null,
    bloqueosHorario,
    barberosPuedenBloquearHorarios: Boolean(configuracion?.barberosPuedenBloquearHorarios),
    cierreBarberia: cierreBarberia ? { cerrado: true, motivo: cierreBarberia.motivo || null } : { cerrado: false, motivo: null },
    servicio,
    horariosDisponibles,
    citas: citasConVenta,
  }
}

/**
 * Busca un cliente por teléfono. Si no existe, crea una cuenta
 * mínima automáticamente (sin que el cliente tenga que hacer nada
 * ni loguearse) para poder asociarle la cita, ya que Cita siempre
 * requiere un Usuario.
 */
const buscarOCrearClienteWalkIn = async ({ nombre, telefono }, db = prisma) => {
  if (!telefono) throw createError(400, 'El teléfono del cliente es requerido')

  await scheduleLocks.lockCustomerPhone(db, telefono)
  const existente = await db.usuario.findFirst({ where: { telefono } })
  if (existente) return existente

  const passwordAleatoria = crypto.randomBytes(16).toString('hex')
  const passwordHash = await bcrypt.hash(passwordAleatoria, 10)

  return db.usuario.create({
    data: {
      nombre: nombre || `Cliente ${telefono}`,
      email: `walkin-${telefono}-${Date.now()}@lafama.local`,
      password: passwordHash,
      telefono,
      rol: 'CLIENTE',
    },
  })
}

/**
 * Registra en el mostrador una cita futura o un cliente que llegó sin turno.
 * Recepción puede autorizar sobrecupo, pero siempre se respetan horarios,
 * cierres, pausas, descansos y bloqueos configurados.
 */
const agendarWalkIn = async ({ barberoId, servicioIds, clienteNombre, clienteTelefono, fecha, hora, permitirSobrecupo = false }) => {
  const barberoIdNumber = Number(barberoId)
  const servicioIdsNumber = (servicioIds || []).map(Number)

  if (!Number.isInteger(barberoIdNumber)) throw createError(400, 'barberoId no es válido')
  if (servicioIdsNumber.length === 0) throw createError(400, 'Debes seleccionar al menos un servicio')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(hora || ''))) {
    throw createError(400, 'Selecciona una fecha y hora disponible')
  }

  validarServiciosRepetidos(servicioIdsNumber)

  const fechaBogota = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
  if (fecha < fechaBogota) throw createError(400, 'No se pueden registrar citas para una fecha pasada')

  const barbero = await prisma.barbero.findUnique({ where: { id: barberoIdNumber }, select: { id: true, activo: true } })
  if (!barbero || !barbero.activo) throw createError(400, 'Barbero no disponible')

  const servicios = await obtenerServiciosConComponentes(servicioIdsNumber)
  validarServiciosExistentes(servicioIdsNumber, servicios)
  await validarCompatibilidad(servicios)

  if (await configuracionService.obtenerCierrePorFecha(fecha)) {
    throw createError(409, 'La barbería está cerrada en esta fecha; no se puede registrar una cita sin reserva')
  }

  const duracionTotal = calcularDuracionTotal(servicios)
  return prisma.$transaction(async (tx) => {
    await scheduleLocks.lockBookingWindow(tx, barberoIdNumber, fecha)

    const opcionesDisponibilidad = { stepMinutes: 15, ignoreAppointments: Boolean(permitirSobrecupo) }
    const espaciosDisponibles = await availabilityEngine.getAvailableSlots(
      barberoIdNumber,
      fecha,
      duracionTotal,
      { ...opcionesDisponibilidad, db: tx }
    )
    if (!espaciosDisponibles.includes(hora)) {
      throw createError(409, permitirSobrecupo
        ? 'Ese horario está fuera de las horas de trabajo, coincide con un descanso o bloqueo, o ya pasó. Elige otro.'
        : 'Ese espacio ya no está disponible. Actualiza la disponibilidad o autoriza el sobrecupo si el barbero puede atender.')
    }

    const cliente = await buscarOCrearClienteWalkIn({ nombre: clienteNombre, telefono: clienteTelefono }, tx)
    const repetida = await buscarReintentoDeReserva(tx, { usuarioId: cliente.id, barberoId: barberoIdNumber, fecha, hora, servicioIds: servicioIdsNumber })
    if (repetida) return repetida
    return tx.cita.create({
      data: {
        usuarioId: cliente.id,
        barberoId: barberoIdNumber,
        fecha: new Date(fecha),
        hora,
        estado: 'CONFIRMADA',
        nota: permitirSobrecupo
          ? 'Cliente registrado en mostrador por recepción con sobrecupo autorizado'
          : 'Cliente registrado en mostrador por recepción',
        calendarSyncStatus: 'PENDIENTE',
        servicios: { create: servicioIdsNumber.map(id => ({ servicio: { connect: { id } } })) },
      },
      include: CITA_INCLUDE,
    })
  })
}

const obtenerSlotsDisponibles = async ({ barberoId, fecha, servicioIds, excludeAppointmentId }) => {
  if (!barberoId || !fecha || !Array.isArray(servicioIds) || servicioIds.length === 0) {
    throw createError(400, 'barberoId, fecha y servicioIds son requeridos')
  }

  const servicios = await obtenerServiciosConComponentes(servicioIds)
  validarServiciosExistentes(servicioIds, servicios)

  const duracionTotal = calcularDuracionTotal(servicios)

  return availabilityEngine.getAvailableSlots(barberoId, fecha, duracionTotal, { excludeAppointmentId, stepMinutes: 15 })
}

const horasOcupadas = async ({
  barberoId,
  fecha,
}) => {
  if (!barberoId || !fecha) {
    throw createError(
      400,
      'barberoId y fecha son requeridos'
    )
  }

  const citas = await prisma.cita.findMany({
    where: {
      barberoId: Number(barberoId),
      fecha: new Date(fecha),
      estado: {
        not: 'CANCELADA',
      },
    },
    select: {
      hora: true,
    },
  })

  return citas.map((cita) => cita.hora)
}

module.exports = {
  agendar,
  agendarInvitado,
  listar,
  listarPorFecha,
  listarPorUsuario,
  listarActivasParaPersonal,
  obtenerAgendaBarbero,
  obtener,
  cambiarEstado,
  confirmarComoBarbero,
  confirmarAsistenciaWhatsApp,
  completarComoBarbero,
  registrarInasistencia,
  cancelar,
  reprogramar,
  horasOcupadas,
  obtenerSlotsDisponibles,
  agendarWalkIn,
}
