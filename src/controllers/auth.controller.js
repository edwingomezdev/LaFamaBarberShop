const authService = require('../services/auth.service')
const { setUserAuthCookie, clearAuthCookies } = require('../utils/authCookies')

const registro = async (req, res, next) => {
  try {
    const usuario = await authService.registro(req.body)
    req.auditActor = { id: usuario.id, rol: 'CLIENTE' }
    res.status(201).json({ mensaje: 'Usuario creado exitosamente', usuario })
  } catch (err) {
    next(err)
  }
}

const crearPersonal = async (req, res, next) => {
  try {
    const usuario = await authService.crearPersonal(req.body)
    res.status(201).json({ mensaje: 'Cuenta de personal creada exitosamente', usuario })
  } catch (err) {
    next(err)
  }
}

const login = async (req, res, next) => {
  try {
    const ip = req.ip || req.connection.remoteAddress
    const result = await authService.login({ ...req.body, ip })
    req.auditActor = { id: result.usuario.id, rol: result.usuario.rol }
    setUserAuthCookie(res, result.token, result.usuario.rol)
    res.json({ mensaje: 'Login exitoso', usuario: result.usuario })
  } catch (err) {
    next(err)
  }
}

const logout = (_req, res) => {
  clearAuthCookies(res)
  res.json({ mensaje: 'Sesión cerrada' })
}

module.exports = { registro, crearPersonal, login, logout }
