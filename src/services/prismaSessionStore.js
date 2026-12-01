const session = require('express-session')

const DEFAULT_TTL_MS = 15 * 60 * 1000

const getExpiresAt = (value, ttlMs) => {
  const cookieExpiry = value?.cookie?.expires
  if (cookieExpiry) {
    const parsedExpiry = new Date(cookieExpiry)
    if (Number.isFinite(parsedExpiry.getTime())) return parsedExpiry
  }
  return new Date(Date.now() + ttlMs)
}

class PrismaSessionStore extends session.Store {
  constructor({ prisma, ttlMs = DEFAULT_TTL_MS }) {
    super()
    this.prisma = prisma
    this.ttlMs = ttlMs
  }

  get(sid, callback) {
    const done = typeof callback === 'function' ? callback : () => {}
    this.prisma.serverSession.findUnique({ where: { sid } })
      .then(async (record) => {
        if (!record) return null
        if (record.expiresAt <= new Date()) {
          await this.prisma.serverSession.deleteMany({ where: { sid } })
          return null
        }
        return record.data
      })
      .then((storedSession) => done(null, storedSession))
      .catch(done)
  }

  set(sid, value, callback) {
    const done = typeof callback === 'function' ? callback : () => {}
    const expiresAt = getExpiresAt(value, this.ttlMs)

    if (expiresAt <= new Date()) return this.destroy(sid, done)

    let data
    try {
      data = JSON.parse(JSON.stringify(value))
    } catch (error) {
      done(error)
      return
    }

    this.prisma.serverSession.upsert({
      where: { sid },
      create: { sid, data, expiresAt },
      update: { data, expiresAt },
    }).then(() => done(null)).catch(done)
  }

  touch(sid, value, callback) {
    const done = typeof callback === 'function' ? callback : () => {}
    const expiresAt = getExpiresAt(value, this.ttlMs)

    this.prisma.serverSession.updateMany({
      where: { sid },
      data: { expiresAt },
    }).then(() => done(null)).catch(done)
  }

  destroy(sid, callback) {
    const done = typeof callback === 'function' ? callback : () => {}
    this.prisma.serverSession.deleteMany({ where: { sid } })
      .then(() => done(null))
      .catch(done)
  }

  pruneExpired() {
    return this.prisma.serverSession.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    })
  }
}

module.exports = PrismaSessionStore
