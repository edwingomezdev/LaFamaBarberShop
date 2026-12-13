require('dotenv/config')
const { z } = require('zod')

const hostedProduction = Boolean(process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_ENVIRONMENT || process.env.RENDER)
if (hostedProduction) process.env.NODE_ENV = 'production'
const nodeEnvironmentDefault = process.env.NODE_ENV || 'development'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default(nodeEnvironmentDefault),
  PORT: z.string().default('3000'),
  DATABASE_URL: z.string({ required_error: 'DATABASE_URL es requerida' }).min(1),
  JWT_SECRET: z.string({ required_error: 'JWT_SECRET es requerida' }).min(16, 'JWT_SECRET debe tener al menos 16 caracteres'),
  SESSION_SECRET: z.string({ required_error: 'SESSION_SECRET es requerida' }).min(16, 'SESSION_SECRET debe tener al menos 16 caracteres'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().url().optional(),
  GOOGLE_CALENDAR_CALLBACK_URL: z.string().url().optional(),
  FRONTEND_URL: z.string().url().optional(),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  META_APP_SECRET: z.string().optional(),
  UPLOADS_DIR: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_AUTOMATION_ENABLED: z.enum(['true', 'false']).default('false'),
  GRAPH_API_VERSION: z.string().default('v23.0'),
  WHATSAPP_REMINDER_TEMPLATE_NAME: z.string().optional(),
  WHATSAPP_REMINDER_LANGUAGE: z.string().default('es_CO'),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:danifergo5698@gmail.com'),
}).superRefine((values, context) => {
  if (values.NODE_ENV !== 'production') return

  for (const name of ['JWT_SECRET', 'SESSION_SECRET']) {
    if (values[name].length < 32) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: [name], message: 'En producción debe tener al menos 32 caracteres aleatorios' })
    }
  }
  if (values.JWT_SECRET === values.SESSION_SECRET) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['SESSION_SECRET'], message: 'Usa un secreto distinto al de JWT_SECRET' })
  }

  const origins = values.CORS_ORIGIN.split(',').map((value) => value.trim()).filter(Boolean)
  if (!origins.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['CORS_ORIGIN'], message: 'Configura al menos un origen HTTPS permitido' })
  }
  for (const origin of origins) {
    try {
      const parsed = new URL(origin)
      if (parsed.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) || parsed.pathname !== '/' || parsed.search || parsed.hash) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['CORS_ORIGIN'], message: 'En producción usa solo orígenes HTTPS exactos, sin rutas locales' })
      }
    } catch {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['CORS_ORIGIN'], message: 'Cada origen CORS debe ser una URL válida' })
    }
  }

  if (Boolean(values.GOOGLE_CLIENT_ID) !== Boolean(values.GOOGLE_CLIENT_SECRET)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['GOOGLE_CLIENT_ID'], message: 'Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET juntos' })
  }
  for (const name of ['GOOGLE_CALLBACK_URL', 'GOOGLE_CALENDAR_CALLBACK_URL', 'FRONTEND_URL']) {
    const value = values[name]
    if (!value) continue
    try {
      if (new URL(value).protocol !== 'https:') {
        context.addIssue({ code: z.ZodIssueCode.custom, path: [name], message: 'En producción esta URL debe usar HTTPS' })
      }
    } catch { /* zod ya valida el formato */ }
  }
})

const _parsed = envSchema.safeParse(process.env)

if (!_parsed.success) {
  const errors = (_parsed.error.issues || [])
    .map(e => `  - ${e.path.join('.')}: ${e.message}`)
    .join('\n')
  console.error(`\n❌ Variables de entorno inválidas:\n${errors}\n`)
  process.exit(1)
}

if (!process.env.NODE_ENV) process.env.NODE_ENV = _parsed.data.NODE_ENV

module.exports = _parsed.data
