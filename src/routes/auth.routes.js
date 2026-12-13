const express = require('express')
const router = express.Router()
const { registro, crearPersonal, login, logout } = require('../controllers/auth.controller')
const validate = require('../middlewares/validate.middleware')
const { registroSchema, personalSchema, loginSchema, personalUpdateSchema } = require('../validators/auth.validator')
const { verificarToken, soloAdmin } = require('../middlewares/auth.middleware');
const requestLimits = require('../middlewares/rateLimit.middleware')
const prisma = require('../prisma')

/**
 * @swagger
 * /api/auth/registro:
 *   post:
 *     summary: Registrar un nuevo usuario
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre, email, password]
 *             properties:
 *               nombre:
 *                 type: string
 *                 example: Juan García
 *               email:
 *                 type: string
 *                 example: juan@gmail.com
 *               password:
 *                 type: string
 *                 example: "123456"
 *               telefono:
 *                 type: string
 *                 example: "300 123 4567"
 *     responses:
 *       201:
 *         description: Usuario creado exitosamente
 *       400:
 *         description: Email ya registrado o datos inválidos
 */
router.post('/registro', requestLimits.registration, validate(registroSchema), registro)
router.post('/personal', verificarToken, soloAdmin, validate(personalSchema), crearPersonal)

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Iniciar sesión
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *                 example: juan@gmail.com
 *               password:
 *                 type: string
 *                 example: "123456"
 *     responses:
 *       200:
 *         description: Login exitoso, retorna token JWT
 *       401:
 *         description: Credenciales incorrectas
 */
router.post('/login', requestLimits.login, validate(loginSchema), login)
router.post('/logout', logout)
router.get('/session', verificarToken, async (req, res, next) => {
  try {
    const usuario = await prisma.usuario.findUnique({
      where: { id: Number(req.usuario.id) },
      select: { id: true, nombre: true, email: true, telefono: true, rol: true },
    })
    if (!usuario) return res.status(401).json({ error: 'Sesión no válida' })
    res.setHeader('Cache-Control', 'no-store')
    res.json({ usuario })
  } catch (error) { next(error) }
})
router.get('/actividad', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit || 100)
    const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.trunc(rawLimit))) : 100
    const actividad = await prisma.$queryRaw`SELECT "actorUsuarioId", "actorRol", "actorBarberoId", "metodo", "ruta", "estadoHttp", "createdAt" FROM "RegistroActividad" ORDER BY "createdAt" DESC LIMIT ${limit}`
    res.setHeader('Cache-Control', 'no-store')
    res.json(actividad)
  } catch (error) { next(error) }
})

module.exports = router


const passport = require('../config/passport')
const { getAppBaseUrl } = require('../config/publicUrls')

// Google OAuth
router.get('/google',
  requestLimits.googleLogin,
  (req, res, next) => {
    if (!passport.googleOAuthEnabled) return res.status(503).json({ error: 'El inicio con Google no está configurado' })
    next()
  },
  passport.authenticate('google', { scope: ['profile', 'email'], state: true })
)

router.get('/google/callback',
  requestLimits.googleLogin,
  (req, res, next) => {
    if (!passport.googleOAuthEnabled) return res.status(503).json({ error: 'El inicio con Google no está configurado' })
    next()
  },
  passport.authenticate('google', { session: false, failureRedirect: `${getAppBaseUrl() || ''}/login?error=true` }),
  (req, res) => {
    const { token, usuario } = req.user
    const { setUserAuthCookie } = require('../utils/authCookies')
    setUserAuthCookie(res, token, usuario.rol)
    res.redirect(`${getAppBaseUrl() || '/'}#oauth=success`)
  }
)

// GET /api/usuarios — solo admin
router.get('/usuarios', verificarToken, soloAdmin, async (req, res) => {
  try {
    const [usuarios, citasPorCliente, visitasCompletadas] = await Promise.all([
      prisma.usuario.findMany({
      where: { rol: 'CLIENTE' },
      select: {
        id: true,
        nombre: true,
        email: true,
        telefono: true,
        createdAt: true,
        membresias: {
          where: { estado: 'ACTIVA' },
          include: { membresia: true },
          take: 1
        }
      },
      orderBy: { createdAt: 'desc' }
      }),
      prisma.cita.groupBy({ by: ['usuarioId'], _count: { _all: true } }),
      prisma.cita.groupBy({
        by: ['usuarioId'],
        where: { estado: 'COMPLETADA' },
        _count: { _all: true },
        _max: { fecha: true },
      }),
    ])
    const totalPorUsuario = new Map(citasPorCliente.map((grupo) => [grupo.usuarioId, grupo._count._all]))
    const visitasPorUsuario = new Map(visitasCompletadas.map((grupo) => [grupo.usuarioId, grupo]))
    res.json(usuarios.map((usuario) => {
      const visitas = visitasPorUsuario.get(usuario.id)
      return {
        ...usuario,
        citasRegistradas: totalPorUsuario.get(usuario.id) || 0,
        visitasCompletadas: visitas?._count._all || 0,
        ultimaVisita: visitas?._max.fecha || null,
      }
    }))
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: 'Error interno' })
  }
})

// Cuentas internas para los paneles de administración, recepción e inventario.
router.get('/personal', verificarToken, soloAdmin, async (req, res) => {
  try {
    const personal = await prisma.usuario.findMany({
      where: { rol: { in: ['ADMIN', 'RECEPCION', 'PRODUCTOS'] } },
      select: { id: true, nombre: true, email: true, telefono: true, rol: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    })
    res.json(personal)
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: 'Error interno' })
  }
})

// Editar una cuenta de personal existente (nombre/email/teléfono/rol,
// y opcionalmente la contraseña si se quiere resetear).
router.put('/personal/:id', verificarToken, soloAdmin, validate(personalUpdateSchema), async (req, res) => {
  try {
    const { nombre, email, telefono, rol, password } = req.body

    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Identificador de usuario inválido' })
    if (String(req.usuario?.id) === String(id) && rol && rol !== 'ADMIN') {
      return res.status(400).json({ error: 'No puedes quitarte tu propio acceso de administrador' })
    }

    if (rol && rol !== 'ADMIN') {
      const objetivo = await prisma.usuario.findUnique({ where: { id }, select: { rol: true } })
      if (objetivo?.rol === 'ADMIN') {
        const administradores = await prisma.usuario.count({ where: { rol: 'ADMIN' } })
        if (administradores <= 1) return res.status(400).json({ error: 'Debe quedar al menos un administrador activo' })
      }
    }

    const data = { nombre, email, telefono, rol }

    if (password) {
      if (password.length < 12 || password.length > 72) {
        return res.status(400).json({ error: 'La contraseña debe tener entre 12 y 72 caracteres' })
      }
      const bcrypt = require('bcryptjs')
      data.password = await bcrypt.hash(password, 12)
    }

    const actualizado = await prisma.usuario.update({
      where: { id: Number(req.params.id) },
      data,
      select: { id: true, nombre: true, email: true, telefono: true, rol: true, createdAt: true },
    })
    res.json(actualizado)
  } catch (e) {
    if (e.code === 'P2002') {
      return res.status(400).json({ error: 'Ese email ya está en uso' })
    }
    console.error(e)
    res.status(500).json({ error: 'Error interno' })
  }
})

// Eliminar una cuenta de personal. Si tiene ventas cobradas asociadas,
// Prisma bloquea el borrado por integridad referencial — en ese caso
// avisamos en vez de dejar caer un error genérico.
router.delete('/personal/:id', verificarToken, soloAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (String(req.usuario?.id) === String(id)) {
      return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta de administrador' })
    }
    const objetivo = await prisma.usuario.findUnique({ where: { id }, select: { id: true, rol: true } })
    if (!objetivo) return res.status(404).json({ error: 'No se encontró la cuenta' })
    if (objetivo.rol === 'ADMIN') {
      const administradores = await prisma.usuario.count({ where: { rol: 'ADMIN' } })
      if (administradores <= 1) return res.status(400).json({ error: 'Debe quedar al menos un administrador activo' })
    }
    await prisma.usuario.delete({ where: { id } })
    res.json({ mensaje: 'Cuenta eliminada' })
  } catch (e) {
    if (e.code === 'P2003') {
      return res.status(400).json({ error: 'Esta cuenta ya registró ventas/cobros y no se puede eliminar. Puedes editarla para desactivarla en su lugar.' })
    }
    console.error(e)
    res.status(500).json({ error: 'Error interno' })
  }
})
