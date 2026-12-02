const prisma = require('../prisma')
const env = require('../config/env')
const webpush = require('web-push')
const logger = require('../config/logger')

const configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
if (configured) {
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY)
}

const getPublicKey = () => configured ? env.VAPID_PUBLIC_KEY : null

const saveSubscription = async (barberoId, subscription) => {
  if (!configured) throw Object.assign(new Error('Las notificaciones push aún no están configuradas'), { status: 503 })
  const endpoint = String(subscription?.endpoint || '')
  const p256dh = String(subscription?.keys?.p256dh || '')
  const auth = String(subscription?.keys?.auth || '')
  if (!endpoint.startsWith('https://') || !p256dh || !auth) {
    throw Object.assign(new Error('Suscripción de notificaciones inválida'), { status: 400 })
  }
  const host = new URL(endpoint).hostname.toLowerCase()
  const permittedHost = host === 'fcm.googleapis.com'
    || host.endsWith('.push.services.mozilla.com')
    || host === 'web.push.apple.com'
    || host.endsWith('.notify.windows.com')
    || host.endsWith('.push.apple.com')
  if (!permittedHost) throw Object.assign(new Error('Proveedor de notificaciones no permitido'), { status: 400 })
  return prisma.barberoPushSubscription.upsert({
    where: { endpoint },
    create: { barberoId, endpoint, p256dh, auth },
    update: { barberoId, p256dh, auth },
  })
}

const removeSubscription = async (barberoId, endpoint) => {
  if (!endpoint) return
  await prisma.barberoPushSubscription.deleteMany({ where: { barberoId, endpoint: String(endpoint) } })
}

const notifyNewAppointment = async (cita) => {
  if (!configured || !cita?.barberoId) return
  const subscriptions = await prisma.barberoPushSubscription.findMany({ where: { barberoId: cita.barberoId } })
  if (!subscriptions.length) return
  // Cita.fecha representa el día calendario guardado a medianoche UTC; usar
  // UTC evita que la fecha se muestre como el día anterior en Colombia.
  const fecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(cita.fecha))
  const servicios = (cita.servicios || []).map(({ servicio }) => servicio?.nombre).filter(Boolean).join(', ')
  const payload = JSON.stringify({
    title: 'Nueva cita · La Fama Barber',
    body: `${servicios || 'Servicio'} · ${fecha} a las ${cita.hora}`,
    url: '/barbero',
    tag: `cita-${cita.id}`,
  })
  await Promise.all(subscriptions.map(async (row) => {
    const subscription = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }
    try {
      await webpush.sendNotification(subscription, payload, { TTL: 60 * 60 })
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) {
        await prisma.barberoPushSubscription.deleteMany({ where: { id: row.id } })
      } else {
        logger.warn({ err: error, barberoId: cita.barberoId }, 'No se pudo enviar notificación push al barbero')
      }
    }
  }))
}

const notifyRescheduledAppointment = async (cita) => {
  if (!configured || !cita?.barberoId) return
  const subscriptions = await prisma.barberoPushSubscription.findMany({ where: { barberoId: cita.barberoId } })
  if (!subscriptions.length) return
  const fecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(cita.fecha))
  const payload = JSON.stringify({
    title: 'Cita reprogramada · La Fama Barber',
    body: `${cita.usuario?.nombre || 'Un cliente'} · ahora ${fecha} a las ${cita.hora}`,
    url: '/barbero',
    tag: `cita-reprogramada-${cita.id}`,
  })
  await Promise.all(subscriptions.map(async (row) => {
    try {
      await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, { TTL: 60 * 60 })
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) await prisma.barberoPushSubscription.deleteMany({ where: { id: row.id } })
      else logger.warn({ err: error, barberoId: cita.barberoId }, 'No se pudo avisar la reprogramación al barbero')
    }
  }))
}

module.exports = { getPublicKey, saveSubscription, removeSubscription, notifyNewAppointment, notifyRescheduledAppointment }
