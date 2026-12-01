const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const prisma = require('../prisma')
const { createError } = require('../middlewares/error.middleware')
const env = require('../config/env')
const authRateLimit = require('./authRateLimit.service')

const registro = async ({ nombre, email, password, telefono, aceptaPoliticaDatos }) => {
  const existe = await prisma.usuario.findUnique({ where: { email } })
  if (existe) throw createError(400, 'El email ya está registrado')

  const passwordHash = await bcrypt.hash(password, 10)
  const usuario = await prisma.usuario.create({
    data: {
      nombre, email, password: passwordHash, telefono,
      aceptaPoliticaDatos: Boolean(aceptaPoliticaDatos),
      aceptaPoliticaDatosAt: aceptaPoliticaDatos ? new Date() : null,
      versionPoliticaDatos: aceptaPoliticaDatos ? '2026-11-27' : null,
    },
  })

  return { id: usuario.id, nombre: usuario.nombre, email: usuario.email }
}

const crearPersonal = async ({ nombre, email, password, telefono, rol }) => {
  const rolesPermitidos = ['ADMIN', 'RECEPCION', 'PRODUCTOS']
  if (!rolesPermitidos.includes(rol)) {
    throw createError(400, 'El rol de personal no es válido')
  }

  const existe = await prisma.usuario.findUnique({ where: { email } })
  if (existe) throw createError(400, 'El email ya está registrado')

  const passwordHash = await bcrypt.hash(password, 10)
  const usuario = await prisma.usuario.create({
    data: { nombre, email, password: passwordHash, telefono, rol },
  })

  return {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    telefono: usuario.telefono,
    rol: usuario.rol,
  }
}

const login = async ({ email, password, ip }) => {
  const rateLimitKey = authRateLimit.keyFor('login', ip)
  const minutosBloqueo = await authRateLimit.getBlockedMinutes(rateLimitKey)
  if (minutosBloqueo > 0) throw createError(429, `Demasiados intentos. Intenta en ${minutosBloqueo} minuto(s)`)

  const usuario = await prisma.usuario.findUnique({ where: { email } })
  const passwordValida = usuario && await bcrypt.compare(password, usuario.password)

  if (!usuario || !passwordValida) {
    const attempt = await authRateLimit.registerFailure(rateLimitKey)
    if (attempt.blockedUntil) throw createError(429, 'Demasiados intentos. Intenta de nuevo en 15 minutos')
    throw createError(401, 'Credenciales incorrectas')
  }

  await authRateLimit.clear(rateLimitKey)

  const expiresIn = usuario.rol === 'ADMIN' ? '24h' : '7d'
  const token = jwt.sign(
    { id: usuario.id, email: usuario.email, rol: usuario.rol },
    env.JWT_SECRET,
    { expiresIn }
  )

  return {
    token,
    usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, telefono: usuario.telefono, rol: usuario.rol },
  }
}

module.exports = { registro, crearPersonal, login }
