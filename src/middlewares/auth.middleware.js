const jwt = require('jsonwebtoken')
const prisma = require('../prisma')
const { USER_COOKIE, BARBER_COOKIE, getRequestToken } = require('../utils/authCookies')

const verificarToken = async (req, res, next) => {
  const token = getRequestToken(req, USER_COOKIE)

  if (!token) {
    return res.status(401).json({ error: 'Acceso denegado. Token requerido' })
  }

  let decoded
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET)
  } catch (error) {
    return res.status(401).json({ error: 'Token inválido o expirado' })
  }

  try {
    const usuarioActual = await prisma.usuario.findUnique({
      where: { id: Number(decoded.id) },
      select: { id: true, rol: true },
    })
    if (!usuarioActual || usuarioActual.rol !== decoded.rol) {
      return res.status(401).json({ error: 'La cuenta cambió o ya no está activa. Inicia sesión de nuevo.' })
    }
    req.usuario = { ...decoded, rol: usuarioActual.rol }
    next()
  } catch (error) {
    next(error)
  }
}

const verificarBarberoToken = async (req, res, next) => {
  const token = getRequestToken(req, BARBER_COOKIE)

  if (!token) {
    return res.status(401).json({ error: 'Acceso denegado. Token de barbero requerido' })
  }

  let decoded
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET)
  } catch (error) {
    const expirado = error.name === 'TokenExpiredError'
    res.setHeader('Cache-Control', 'no-store')
    return res.status(401).json({
      code: expirado ? 'SESSION_EXPIRED' : 'SESSION_INVALID',
      error: expirado ? 'La sesión del barbero expiró. Ingresa de nuevo con tu PIN.' : 'La sesión del barbero no es válida. Ingresa de nuevo con tu PIN.',
    })
  }
  if (decoded.tipo !== 'BARBERO' || !decoded.barberoId) {
    return res.status(403).json({ error: 'Acceso denegado. Se requiere sesion de barbero' })
  }

  try {
    const barberoActual = await prisma.barbero.findUnique({
      where: { id: Number(decoded.barberoId) },
      select: { id: true, activo: true },
    })
    if (!barberoActual?.activo) {
      return res.status(401).json({ error: 'La cuenta de barbero ya no está activa. Inicia sesión de nuevo.' })
    }
    req.barbero = decoded
    next()
  } catch (error) {
    next(error)
  }
}

const verificarTokenFlexible = async (req, res, next) => {
  const token = getRequestToken(req, USER_COOKIE) || getRequestToken(req, BARBER_COOKIE)

  if (!token) {
    return res.status(401).json({ error: 'Acceso denegado. Token requerido' })
  }

  let decoded
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET)
  } catch (error) {
    return res.status(401).json({ error: 'Token invalido o expirado' })
  }

  try {
    if (decoded.rol && decoded.id) {
      const usuarioActual = await prisma.usuario.findUnique({
        where: { id: Number(decoded.id) },
        select: { id: true, rol: true },
      })
      if (!usuarioActual || usuarioActual.rol !== decoded.rol) {
        return res.status(401).json({ error: 'La cuenta cambió o ya no está activa. Inicia sesión de nuevo.' })
      }
      req.usuario = { ...decoded, rol: usuarioActual.rol }
      req.barbero = null
    } else if (decoded.tipo === 'BARBERO' && decoded.barberoId) {
      const barberoActual = await prisma.barbero.findUnique({
        where: { id: Number(decoded.barberoId) },
        select: { id: true, activo: true },
      })
      if (!barberoActual?.activo) {
        return res.status(401).json({ error: 'La cuenta de barbero ya no está activa. Inicia sesión de nuevo.' })
      }
      req.usuario = null
      req.barbero = decoded
    } else {
      return res.status(403).json({ error: 'Acceso denegado' })
    }
    next()
  } catch (error) {
    next(error)
  }
}

const soloAdmin = (req, res, next) => {
  if (req.usuario.rol !== 'ADMIN') {
    return res.status(403).json({ error: 'Acceso denegado. Se requiere rol ADMIN' })
  }
  next()
}

const soloAdminOBarbero = (req, res, next) => {
  if (req.usuario?.rol === 'ADMIN' || req.barbero?.tipo === 'BARBERO') return next()
  return res.status(403).json({ error: 'Acceso denegado' })
}

// Middleware genérico: permite pasar solo a los roles indicados.
// Uso: permitirRoles('ADMIN', 'RECEPCION')
// Requiere que verificarToken (o verificarTokenFlexible) haya corrido antes
// para poblar req.usuario.
const permitirRoles = (...rolesPermitidos) => (req, res, next) => {
  if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
    return res.status(403).json({ error: 'Acceso denegado. No tienes permisos para esta acción' })
  }
  next()
}

module.exports = {
  verificarToken,
  verificarBarberoToken,
  verificarTokenFlexible,
  soloAdmin,
  soloAdminOBarbero,
  permitirRoles,
}
