const pino = require('pino')
const env = require('./env')

const logger = pino({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  // Axios errors include their request config and body (which can contain OAuth
  // secrets/tokens). Never serialize the raw error object into production logs.
  serializers: {
    err: (error) => ({
      type: error?.name,
      code: error?.code,
      status: error?.status,
      statusCode: error?.statusCode,
    }),
  },
  transport:
    env.NODE_ENV !== 'production'
      ? { target: 'pino-pretty', options: { colorize: true, ignore: 'pid,hostname', translateTime: 'HH:MM:ss' } }
      : undefined,
})

module.exports = logger
