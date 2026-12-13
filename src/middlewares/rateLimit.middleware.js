// Per-process request limits for endpoints that can be called without a session.
// Authentication also has a persistent failed-password limit in authRateLimit.service.
const buckets = new Map()
const MAX_BUCKETS = 20_000

const cleanup = () => {
  const now = Date.now()
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

const cleanupTimer = setInterval(cleanup, 60_000)
cleanupTimer.unref?.()

const rateLimit = ({ windowMs, max, scope, message = 'Demasiadas solicitudes. Intenta más tarde.' }) =>
  (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown'
    const key = `${scope}:${ip}`
    const now = Date.now()
    let bucket = buckets.get(key)

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= MAX_BUCKETS) cleanup()
      if (buckets.size >= MAX_BUCKETS) buckets.delete(buckets.keys().next().value)
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(key, bucket)
    }

    bucket.count = Math.min(bucket.count + 1, max + 1)
    const remaining = Math.max(0, max - bucket.count)
    res.setHeader('RateLimit-Limit', String(max))
    res.setHeader('RateLimit-Remaining', String(remaining))
    res.setHeader('RateLimit-Reset', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))))

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))))
      return res.status(429).json({ error: message })
    }

    next()
  }

module.exports = {
  apiMutation: rateLimit({ windowMs: 15 * 60 * 1000, max: 120, scope: 'api-mutation' }),
  booking: rateLimit({ windowMs: 60 * 60 * 1000, max: 20, scope: 'booking' }),
  login: rateLimit({ windowMs: 15 * 60 * 1000, max: 30, scope: 'login' }),
  barberLogin: rateLimit({ windowMs: 15 * 60 * 1000, max: 20, scope: 'barber-login' }),
  registration: rateLimit({ windowMs: 60 * 60 * 1000, max: 10, scope: 'registration' }),
  googleLogin: rateLimit({ windowMs: 15 * 60 * 1000, max: 30, scope: 'google-login' }),
  publicAvailability: rateLimit({ windowMs: 15 * 60 * 1000, max: 300, scope: 'public-availability' }),
}
