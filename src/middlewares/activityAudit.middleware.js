const crypto = require('crypto')
const prisma = require('../prisma')
const logger = require('../config/logger')
let auditFailureReported = false

const activityAudit = (req, res, next) => {
  if (!req.path.startsWith('/api/') || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (req.path === '/api/whatsapp/webhook') return next()

  res.once('finish', () => {
    const secret = process.env.SESSION_SECRET
    const ip = req.ip || req.socket?.remoteAddress || ''
    const ipHash = secret && ip ? crypto.createHmac('sha256', secret).update(ip).digest('hex') : null
    const route = req.path.slice(0, 180)
    const actorUsuarioId = Number.isInteger(req.usuario?.id) ? req.usuario.id : (Number.isInteger(req.auditActor?.id) ? req.auditActor.id : null)
    const actorRol = req.usuario?.rol || req.auditActor?.rol || (req.barbero?.tipo === 'BARBERO' ? 'BARBERO' : null)
    const actorBarberoId = Number.isInteger(req.barbero?.barberoId) ? req.barbero.barberoId : (Number.isInteger(req.auditActor?.barberoId) ? req.auditActor.barberoId : null)
    prisma.$executeRaw`INSERT INTO "RegistroActividad" ("actorUsuarioId", "actorRol", "actorBarberoId", "metodo", "ruta", "estadoHttp", "ipHash") VALUES (${actorUsuarioId}, ${actorRol}, ${actorBarberoId}, ${req.method.slice(0, 8)}, ${route}, ${res.statusCode}, ${ipHash})`
      .then(() => { auditFailureReported = false })
      .catch((error) => {
      // La auditoría no debe tumbar una operación que ya respondió al usuario.
        if (!auditFailureReported) {
          logger.warn({ errorName: error.name }, 'No se pudo guardar el registro de actividad')
          auditFailureReported = true
        }
      })
  })

  next()
}

module.exports = activityAudit
