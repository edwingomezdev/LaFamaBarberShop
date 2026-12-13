const prisma = require('../prisma')

const RETENTION_DAYS = 180

const cleanupExpiredActivity = async () => {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)
  return prisma.$executeRaw`DELETE FROM "RegistroActividad" WHERE "createdAt" < ${cutoff}`
}

module.exports = { cleanupExpiredActivity, RETENTION_DAYS }
