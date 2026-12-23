/**
 * PostgreSQL advisory locks shared by every operation that can change a
 * barber's availability. Keys are stable across API replicas and survive
 * process restarts because the lock lives in PostgreSQL for the transaction.
 */
const dayOfWeek = (date) => new Date(`${date}T00:00:00.000Z`).getUTCDay()

const lockKeys = async (tx, keys) => {
  for (const key of [...new Set(keys)].sort()) {
    // Keep the historical key during rolling deployments so old and new
    // instances still serialize bookings for the same barber/date.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`
  }
}

const lockBookingWindow = (tx, barberId, date) => {
  const weekday = dayOfWeek(date)
  return lockKeys(tx, [
    `lafama:${Number(barberId)}:${date}`,
    `lafama:shop-date:${date}`,
    `lafama:shop-weekday:${weekday}`,
    `lafama:barber-control:${Number(barberId)}`,
    `lafama:barber-date:${Number(barberId)}:${date}`,
    `lafama:barber-weekday:${Number(barberId)}:${weekday}`,
  ])
}

const lockAppointmentDates = (tx, appointmentId, barberId, dates) => lockKeys(tx, [
  `lafama:appointment:${Number(appointmentId)}`,
  ...dates.flatMap((date) => [
    `lafama:${Number(barberId)}:${date}`,
    `lafama:barber-control:${Number(barberId)}`,
    `lafama:shop-date:${date}`,
    `lafama:shop-weekday:${dayOfWeek(date)}`,
    `lafama:barber-date:${Number(barberId)}:${date}`,
    `lafama:barber-weekday:${Number(barberId)}:${dayOfWeek(date)}`,
  ]),
])

const lockShopDate = (tx, date) => lockKeys(tx, [`lafama:shop-date:${date}`])
const lockShopWeekdays = (tx, weekdays = [0, 1, 2, 3, 4, 5, 6]) => lockKeys(tx, weekdays.map((day) => `lafama:shop-weekday:${day}`))
const lockBarberDate = (tx, barberId, date) => lockKeys(tx, [`lafama:barber-date:${Number(barberId)}:${date}`])
const lockBarberControl = (tx, barberId) => lockKeys(tx, [`lafama:barber-control:${Number(barberId)}`])
const lockCustomerPhone = (tx, phone) => lockKeys(tx, [`lafama:customer-phone:${String(phone || '').replace(/\D/g, '')}`])
const lockBarberWeekdays = (tx, barberId, weekdays = [0, 1, 2, 3, 4, 5, 6]) => lockKeys(tx, weekdays.map((day) => `lafama:barber-weekday:${Number(barberId)}:${day}`))
const lockAppointment = (tx, appointmentId) => lockKeys(tx, [`lafama:appointment:${Number(appointmentId)}`])

module.exports = { lockBookingWindow, lockAppointmentDates, lockShopDate, lockShopWeekdays, lockBarberDate, lockBarberWeekdays, lockBarberControl, lockCustomerPhone, lockAppointment }
