const env = require('../config/env')
const { readCookie, USER_COOKIE, BARBER_COOKIE } = require('../utils/authCookies')

const configuredOrigins = [env.CORS_ORIGIN, env.FRONTEND_URL]
  .filter(Boolean)
  .flatMap((value) => value.split(','))
  .map((value) => {
    try { return new URL(value.trim()).origin } catch { return null }
  })
  .filter(Boolean)

const csrfProtection = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (!readCookie(req, USER_COOKIE) && !readCookie(req, BARBER_COOKIE)) return next()

  const requestOrigin = req.get('origin')
  if (!requestOrigin) return res.status(403).json({ error: 'Origen requerido para esta operación' })

  const allowedOrigins = new Set(configuredOrigins)
  if (req.get('host')) {
    const forwardedProtocol = req.get('x-forwarded-proto')?.split(',')[0]?.trim()
    const protocol = forwardedProtocol || req.protocol
    allowedOrigins.add(`${protocol}://${req.get('host')}`)
  }

  let normalizedOrigin
  try { normalizedOrigin = new URL(requestOrigin).origin } catch { normalizedOrigin = '' }
  if (!allowedOrigins.has(normalizedOrigin)) {
    return res.status(403).json({ error: 'Solicitud rechazada por protección CSRF' })
  }
  next()
}

module.exports = csrfProtection
