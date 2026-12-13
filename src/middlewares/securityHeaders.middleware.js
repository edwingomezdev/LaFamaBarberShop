const env = require('../config/env')

const securityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')

  if (env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000')

    // The frontend bundles its own scripts. Inline styles are required by its
    // component styling; inline scripts and third-party scripts remain blocked.
    if (!req.path.startsWith('/api-docs')) {
      res.setHeader('Content-Security-Policy', [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob: https:",
        "connect-src 'self' https://*.googleapis.com https://accounts.google.com",
        "frame-src 'self' https://www.google.com https://maps.google.com",
        "worker-src 'self' blob:",
        'upgrade-insecure-requests',
      ].join('; '))
    }
  }

  next()
}

module.exports = securityHeaders
