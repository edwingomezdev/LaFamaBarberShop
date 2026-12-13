const { z } = require('zod')

const registroSchema = z.object({
  nombre: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  email: z.string().email('Email inválido'),
  password: z.string().min(12, 'La contraseña debe tener al menos 12 caracteres').max(72, 'La contraseña no puede superar 72 caracteres'),
  telefono: z.string().optional(),
  aceptaPoliticaDatos: z.literal(true, 'Debes aceptar la política de tratamiento de datos')
})

const personalSchema = z.object({
  nombre: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  email: z.string().email('Email inválido'),
  password: z.string().min(12, 'La contraseña debe tener al menos 12 caracteres').max(72, 'La contraseña no puede superar 72 caracteres'),
  telefono: z.string().optional(),
  rol: z.enum(['ADMIN', 'RECEPCION', 'PRODUCTOS']),
})

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'La contraseña es requerida')
})

const personalUpdateSchema = z.object({
  nombre: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(254).optional(),
  telefono: z.string().trim().max(32).optional(),
  rol: z.enum(['ADMIN', 'RECEPCION', 'PRODUCTOS']).optional(),
  password: z.string().max(72).optional().refine((value) => value === undefined || value === '' || value.length >= 12, 'La contraseña debe tener al menos 12 caracteres'),
}).refine((value) => Object.keys(value).length > 0, 'Indica al menos un campo para actualizar')

module.exports = { registroSchema, personalSchema, loginSchema, personalUpdateSchema }
