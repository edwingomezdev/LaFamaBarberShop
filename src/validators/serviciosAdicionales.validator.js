const { z } = require('zod')

const servicioAdicionalSchema = z.object({
  nombre: z.string().trim().min(2, 'Escribe un nombre de al menos 2 caracteres').max(80),
  descripcion: z.string().trim().max(240, 'La descripción no puede superar 240 caracteres').optional().nullable(),
  precio: z.number({ invalid_type_error: 'El precio debe ser un número' }).positive('El precio debe ser mayor a 0'),
  orden: z.number().int().nonnegative().optional(),
  activo: z.boolean().optional(),
})

module.exports = { servicioAdicionalSchema }
