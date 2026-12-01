const crypto = require('crypto')
const prisma = require('../prisma')
const env = require('../config/env')

const MAX_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000
const BLOCK_MS = 15 * 60 * 1000

const keyFor = (scope, ip, identity = '') => {
  const value = `${scope}|${ip || 'unknown'}|${identity}`
  const digest = crypto.createHmac('sha256', env.JWT_SECRET).update(value).digest('hex')
  return `${scope}:${digest}`
}

const getBlockedMinutes = async (key) => {
  const entry = await prisma.authRateLimit.findUnique({ where: { key }, select: { blockedUntil: true } })
  if (!entry?.blockedUntil || entry.blockedUntil <= new Date()) return 0
  return Math.ceil((entry.blockedUntil.getTime() - Date.now()) / 60000)
}

const registerFailure = async (key) => {
  const now = new Date()
  const cutoff = new Date(now.getTime() - WINDOW_MS)
  const newBlockUntil = new Date(now.getTime() + BLOCK_MS)
  const [entry] = await prisma.$queryRaw`
    INSERT INTO "AuthRateLimit" ("key", "attempts", "windowStartedAt", "blockedUntil", "updatedAt")
    VALUES (${key}, 1, ${now}, NULL, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE
        WHEN "AuthRateLimit"."windowStartedAt" <= ${cutoff} THEN 1
        ELSE "AuthRateLimit"."attempts" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "AuthRateLimit"."windowStartedAt" <= ${cutoff} THEN ${now}
        ELSE "AuthRateLimit"."windowStartedAt"
      END,
      "blockedUntil" = CASE
        WHEN "AuthRateLimit"."windowStartedAt" <= ${cutoff} THEN NULL
        WHEN "AuthRateLimit"."attempts" + 1 >= ${MAX_ATTEMPTS} THEN ${newBlockUntil}
        ELSE NULL
      END,
      "updatedAt" = ${now}
    RETURNING "attempts", "blockedUntil"
  `
  return entry
}

const clear = (key) => prisma.authRateLimit.deleteMany({ where: { key } })

const cleanup = () => prisma.authRateLimit.deleteMany({
  where: { updatedAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
})

module.exports = { keyFor, getBlockedMinutes, registerFailure, clear, cleanup }
