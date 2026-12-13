// ── 1. Variables de entorno (valida y aborta si faltan) ──────────────────────
const env = require('./config/env')

// ── 2. Dependencias externas ──────────────────────────────────────────────────
const express = require('express')
const cors = require('cors')
const path = require('path')
const fs = require('fs')
const uploadsDir = require('./config/uploads')
const swaggerUi = env.NODE_ENV === 'production' ? null : require('swagger-ui-express')
const session = require('express-session')
const prisma = require('./prisma')
const PrismaSessionStore = require('./services/prismaSessionStore')
const csrfProtection = require('./middlewares/csrf.middleware')


// ── 3. Config interna ─────────────────────────────────────────────────────────
const logger = require('./config/logger')
const passport = require('./config/passport')
const swaggerSpec = env.NODE_ENV === 'production' ? null : require('./swagger')
const { errorHandler } = require('./middlewares/error.middleware')


// ── 4. Rutas ──────────────────────────────────────────────────────────────────
const authRoutes      = require('./routes/auth.routes')
const serviciosRoutes = require('./routes/servicios.routes')
const barberosRoutes  = require('./routes/barberos.routes')
const citasRoutes     = require('./routes/citas.routes')
const imagenesRoutes  = require('./routes/imagenes.routes')
const promocionesRoutes = require('./routes/promociones.routes')
const productosRoutes = require('./routes/productos.routes')
const membresiasRoutes = require('./routes/membresias.routes')
const usuariosRoutes  = require('./routes/usuarios.routes')
const estilosCorteRoutes = require('./routes/estilosCorte.routes')
const automationRoutes = require('./routes/automation.routes')
const whatsappRoutes = require("./whatsapp/routes/whatsapp.routes");
const availabilityRoutes = require('./routes/availability.routes')
const ventasRoutes = require('./routes/ventas.routes')
const configuracionRoutes = require('./routes/configuracion.routes')
const calendarRoutes = require('./routes/calendar.routes')
const pushRoutes = require('./routes/push.routes')
const googleCalendar = require('./services/googleCalendar.service')
const enviarRecordatoriosCitas = require('./jobs/recordatoriosCitas.job')
const autoConfirmarCitasPendientes = require('./jobs/autoConfirmarCitas.job')
const authRateLimit = require('./services/authRateLimit.service')
const securityHeaders = require('./middlewares/securityHeaders.middleware')
const activityAudit = require('./middlewares/activityAudit.middleware')
const requestLimits = require('./middlewares/rateLimit.middleware')
const { cleanupExpiredActivity } = require('./services/activityAudit.service')



// ── 5. Jobs ───────────────────────────────────────────────────────────────────
const cancelarCitasPendientes   = require('./jobs/cancelarCitas.job')
const { verificarMembresiasVencidas } = require('./controllers/membresias.controller')

// ─────────────────────────────────────────────────────────────────────────────
const app = express()
const prismaSessionStore = new PrismaSessionStore({ prisma })

if (env.NODE_ENV === 'production') app.set('trust proxy', 1)
app.disable('x-powered-by')

// ── Middlewares globales ──────────────────────────────────────────────────────
const corsOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
app.use(cors({ origin: corsOrigins, credentials: true }))
app.use(securityHeaders)
app.use(express.json({
  verify: (req, res, buffer) => {
    req.rawBody = Buffer.from(buffer)
  },
}))
app.use(session({
  store: prismaSessionStore,
  secret: env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 15 * 60 * 1000,
  },
}))
app.use(passport.initialize())
app.use(passport.session())
app.use('/api', csrfProtection)
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return requestLimits.apiMutation(req, res, next)
  next()
})
app.use(activityAudit)

app.use((req, res, next) => {
    logger.debug({ method: req.method, url: req.path }, 'HTTP request')
    next();
});

// ── Archivos estáticos ────────────────────────────────────────────────────────
// Los nombres de archivo subidos son UUID únicos; cachearlos reduce descargas repetidas.
app.use('/uploads', express.static(uploadsDir, { maxAge: '1y', immutable: true }))

// ── Documentación ─────────────────────────────────────────────────────────────
if (env.NODE_ENV !== 'production') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec))
}

// ── Rutas de la API ───────────────────────────────────────────────────────────
app.use('/api/auth',       authRoutes)
app.use('/api/servicios',  serviciosRoutes)
app.use('/api/barberos',   barberosRoutes)
app.use('/api/citas',      citasRoutes)
app.use('/api/imagenes',   imagenesRoutes)
app.use('/api/promociones', promocionesRoutes)
app.use('/api/productos',  productosRoutes)
app.use('/api/membresias', membresiasRoutes)
app.use('/api/usuarios',   usuariosRoutes)
app.use('/api/estilos-cortes', estilosCorteRoutes)
app.use('/api/automation', automationRoutes)
app.use("/api/whatsapp", whatsappRoutes);
app.use('/api/availability', availabilityRoutes)
app.use('/api/ventas', ventasRoutes)
app.use('/api/configuracion', configuracionRoutes)
app.use('/api/calendar', calendarRoutes)
app.use('/api/push', pushRoutes)

// ── Health check (para monitoreo de Railway/Render) ────────────────────────
// Antes vivía en '/', pero esa ruta ahora debe mostrar el sitio (React).
app.get('/health', (req, res) => {
  res.json({
    app: 'La Fama Barber Shop API',
    version: '1.0.0',
    status: 'ok',
    docs: `http://localhost:${env.PORT}/api-docs`,
  })
})

// ── Frontend (build de Vite) servido desde este mismo servidor ──────────────
// Solo se activa si existe el build (`npm run build` en lafama-frontend).
// En desarrollo local, si corres el frontend aparte con `npm run dev`,
// esta carpeta no existe y el backend simplemente no la sirve — nada se rompe.
const frontendDist = path.join(__dirname, '..', 'lafama-frontend', 'dist')
const frontendExiste = fs.existsSync(path.join(frontendDist, 'index.html'))

if (frontendExiste) {
  app.use(express.static(frontendDist))

  // Cualquier ruta que no sea /api, /uploads o /api-docs devuelve el
  // index.html del sitio, para que las rutas de React Router (ej. /productos,
  // /admin, /barbero) funcionen aunque el usuario recargue la página o
  // entre directo por la URL.
  app.get(/^(?!\/api|\/uploads|\/api-docs).*/, (req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'))
  })
} else {
  app.get('/', (req, res) => {
    res.json({
      app: 'La Fama Barber Shop API',
      version: '1.0.0',
      status: 'ok',
      docs: `http://localhost:${env.PORT}/api-docs`,
      nota: 'Frontend no compilado aún — corre npm run build en lafama-frontend para servirlo aquí.',
    })
  })
}

// ── Manejo de errores (siempre al final) ──────────────────────────────────────
app.use(errorHandler)

// ── Arranque ──────────────────────────────────────────────────────────────────
const PORT = Number(env.PORT)

// Railway y otros contenedores enrutan tráfico desde fuera del proceso;
// enlazar explícitamente a 0.0.0.0 permite que el proxy alcance Express.
app.listen(PORT, '0.0.0.0', () => {
  logger.info(`🚀 Servidor corriendo en http://localhost:${PORT}`)
  logger.info(`📖 Documentación en http://localhost:${PORT}/api-docs`)

  if (process.env.DISABLE_BACKGROUND_JOBS === 'true') {
    logger.warn('Trabajos automáticos desactivados por DISABLE_BACKGROUND_JOBS=true')
  } else {
  const runJobs = async () => {
    const results = await Promise.allSettled([
      cancelarCitasPendientes(),
      verificarMembresiasVencidas(),
    ])

    results.forEach((result) => {
      if (result.status === 'rejected') {
        logger.error({ err: result.reason }, 'Error ejecutando jobs programados')
      }
    })
  }
  runJobs()
  setInterval(runJobs, 30 * 60 * 1000)

  let appointmentJobsRunning = false
  const runAppointmentJobs = async () => {
    if (appointmentJobsRunning) return
    appointmentJobsRunning = true
    const results = await Promise.allSettled([googleCalendar.syncPending(), enviarRecordatoriosCitas()])
    results.forEach((result) => {
      if (result.status === 'rejected') logger.error({ err: result.reason }, 'Error ejecutando agenda, calendario o recordatorios')
    })
    appointmentJobsRunning = false
  }
  runAppointmentJobs()
  setInterval(runAppointmentJobs, 5 * 60 * 1000)

  let autoConfirmationRunning = false
  const runAutoConfirmation = async () => {
    if (autoConfirmationRunning) return
    autoConfirmationRunning = true
    try {
      await autoConfirmarCitasPendientes()
    } catch (error) {
      logger.error({ err: error }, 'Error confirmando citas pendientes automáticamente')
    } finally {
      autoConfirmationRunning = false
    }
  }
  runAutoConfirmation()
  setInterval(runAutoConfirmation, 60 * 1000)
  }
})

// El registro del limitador se limpia aunque se desactiven los trabajos del negocio.
const cleanupAuthRateLimits = () => {
  authRateLimit.cleanup().catch((error) => {
    logger.warn({ errorName: error.name }, 'No se pudieron limpiar los límites de autenticación vencidos')
  })
}
cleanupAuthRateLimits()
setInterval(cleanupAuthRateLimits, 60 * 60 * 1000)

const cleanupExpiredSessions = () => {
  prismaSessionStore.pruneExpired().catch((error) => {
    logger.warn({ errorName: error.name }, 'No se pudieron limpiar las sesiones vencidas')
  })
}
cleanupExpiredSessions()
setInterval(cleanupExpiredSessions, 60 * 60 * 1000)

const cleanupExpiredActivityLogs = () => {
  cleanupExpiredActivity().catch((error) => {
    logger.warn({ errorName: error.name }, 'No se pudo limpiar la bitácora vencida')
  })
}
cleanupExpiredActivityLogs()
setInterval(cleanupExpiredActivityLogs, 24 * 60 * 60 * 1000)

// ── Manejo de errores no capturados ──────────────────────────────────────────
process.on('uncaughtException', (err) => {
  logger.error({ err }, 'uncaughtException — cerrando proceso')
  process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'unhandledRejection — cerrando proceso')
  process.exit(1)
})
