const maskPhoneForBarber = (telefono) => {
  const digits = String(telefono || '').replace(/\D/g, '')
  return digits ? `•••• ${digits.slice(-4)}` : null
}

module.exports = { maskPhoneForBarber }
