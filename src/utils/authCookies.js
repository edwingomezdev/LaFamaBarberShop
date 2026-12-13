const USER_COOKIE = 'lafama_auth'
const BARBER_COOKIE = 'lafama_barber'
const COOKIE_SESSION_MARKER = 'cookie-session'
const SECOND = 1000
const env = require('../config/env')

const cookieOptions = (maxAge) => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge,
})

const setUserAuthCookie = (res, token, role) => {
  const maxAge = role === 'ADMIN' ? 24 * 60 * 60 * SECOND : 7 * 24 * 60 * 60 * SECOND
  res.clearCookie(BARBER_COOKIE, cookieOptions())
  res.cookie(USER_COOKIE, token, cookieOptions(maxAge))
  res.setHeader('Cache-Control', 'no-store')
}

const setBarberAuthCookie = (res, token) => {
  res.clearCookie(USER_COOKIE, cookieOptions())
  res.cookie(BARBER_COOKIE, token, cookieOptions(12 * 60 * 60 * SECOND))
  res.setHeader('Cache-Control', 'no-store')
}

const clearAuthCookies = (res) => {
  res.clearCookie(USER_COOKIE, cookieOptions())
  res.clearCookie(BARBER_COOKIE, cookieOptions())
  res.setHeader('Cache-Control', 'no-store')
}

const readCookie = (req, name) => {
  const cookieHeader = req.headers.cookie || ''
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue
    const value = part.slice(separator + 1).trim()
    try { return decodeURIComponent(value) } catch { return value }
  }
  return null
}

const getRequestToken = (req, cookieName) => {
  const cookieToken = readCookie(req, cookieName)
  if (cookieToken) return cookieToken

  // Keep bearer auth only for local scripts and API development. Production
  // sessions must arrive in the Secure, HttpOnly cookies above.
  if (env.NODE_ENV !== 'production') {
    const authorization = req.headers.authorization || ''
    const [scheme, token] = authorization.split(' ')
    if (scheme?.toLowerCase() === 'bearer' && token && token !== COOKIE_SESSION_MARKER) return token
  }
  return null
}

module.exports = {
  USER_COOKIE,
  BARBER_COOKIE,
  COOKIE_SESSION_MARKER,
  setUserAuthCookie,
  setBarberAuthCookie,
  clearAuthCookies,
  readCookie,
  getRequestToken,
}
