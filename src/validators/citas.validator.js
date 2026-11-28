const { z } = require('zod')

const citaSchema = z.object({
  barberoId: z.number({ invalid_type_error: 'barberoId debe ser un número' }),
  fecha: z.string().min(1, 'La fecha es requerida'),
  hora: z.string().min(1, 'La hora es requerida'),
  servicioIds: z.array(z.number()).min(1, 'Debes seleccionar al menos un servicio'),
  nota: z.string().optional(),
  telefonoContacto: z.string().trim().max(24).optional(),
  aceptaRecordatoriosWhatsapp: z.boolean().optional(),
  aceptaTerminos: z.literal(true, 'Debes aceptar los términos y la política de datos antes de reservar'),
})

const citaInvitadoSchema = citaSchema.extend({
  nombreContacto: z.string().trim().min(2, 'Escribe tu nombre').max(120, 'El nombre es demasiado largo'),
  telefonoContacto: z.string().trim().min(10, 'Escribe un teléfono válido').max(24, 'El teléfono es demasiado largo'),
})

const reprogramarCitaSchema = z.object({
  fecha: z.string().min(1, 'La fecha es requerida'),
  hora: z.string().min(1, 'La hora es requerida'),
})

const estadoSchema = z.object({
  estado: z.enum(['PENDIENTE', 'CONFIRMADA', 'CANCELADA', 'COMPLETADA'], {
    errorMap: () => ({ message: 'Estado inválido' })
  })
})

module.exports = { citaSchema, citaInvitadoSchema, estadoSchema, reprogramarCitaSchema }
