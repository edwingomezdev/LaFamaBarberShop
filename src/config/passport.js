const passport = require('passport')
const GoogleStrategy = require('passport-google-oauth20').Strategy
const prisma = require('../prisma')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')
const { getGoogleLoginCallbackUrl } = require('./publicUrls')

const googleOAuthEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

if (googleOAuthEnabled) passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: getGoogleLoginCallbackUrl()
}, async (accessToken, refreshToken, profile, done) => {
  try {
    const email = profile.emails[0].value
    const nombre = profile.displayName

    // Buscar si ya existe el usuario
    let usuario = await prisma.usuario.findUnique({ where: { email } })

    // Si no existe lo crea
    if (!usuario) {
      usuario = await prisma.usuario.create({
        data: {
          nombre,
          email,
          // Nunca se almacena una contraseña de marcador en texto plano.
          password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12),
          rol: 'CLIENTE'
        }
      })
    }

    // Generar token JWT
    const token = jwt.sign(
      { id: usuario.id, email: usuario.email, rol: usuario.rol },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    const usuarioPublico = { id: usuario.id, nombre: usuario.nombre, email: usuario.email, telefono: usuario.telefono || null, rol: usuario.rol }
    return done(null, { usuario: usuarioPublico, token })
  } catch (e) {
    return done(e, null)
  }
}))

passport.serializeUser((user, done) => done(null, user))
passport.deserializeUser((user, done) => done(null, user))

module.exports = passport
module.exports.googleOAuthEnabled = googleOAuthEnabled
