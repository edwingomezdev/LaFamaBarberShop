const express = require('express')
const multer = require('multer')
const path = require('path')
const crypto = require('crypto')
const prisma = require('../prisma')
const uploadsDir = require('../config/uploads')
const { verificarToken, soloAdmin } = require('../middlewares/auth.middleware')

const router = express.Router()
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
})
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(jpe?g|png|webp|gif)$/i.test(file.originalname)
      && /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)
    cb(ok ? null : Object.assign(new Error('Usa una imagen JPG, PNG, WEBP o GIF'), { statusCode: 400 }), ok)
  },
})

const parseDate = (value, endOfDay = false) => {
  if (!value) return null
  const parsed = new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}-05:00`)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

router.get('/', async (_req, res, next) => {
  try {
    const now = new Date()
    const items = await prisma.promocion.findMany({
      where: { activa: true, AND: [
        { OR: [{ iniciaAt: null }, { iniciaAt: { lte: now } }] },
        { OR: [{ finalizaAt: null }, { finalizaAt: { gte: now } }] },
      ] },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, titulo: true, descripcion: true, archivoUrl: true, ctaTexto: true, ctaUrl: true },
    })
    res.json(items)
  } catch (error) { next(error) }
})

router.get('/admin', verificarToken, soloAdmin, async (_req, res, next) => {
  try { res.json(await prisma.promocion.findMany({ orderBy: { createdAt: 'desc' } })) }
  catch (error) { next(error) }
})

router.post('/', verificarToken, soloAdmin, upload.single('archivo'), async (req, res, next) => {
  try {
    const titulo = String(req.body.titulo || '').trim()
    const descripcion = String(req.body.descripcion || '').trim()
    const ctaTexto = String(req.body.ctaTexto || 'Reserva tu cita').trim()
    const ctaUrl = String(req.body.ctaUrl || '#reservar').trim()
    const iniciaAt = parseDate(req.body.iniciaAt)
    const finalizaAt = parseDate(req.body.finalizaAt, true)
    if (!titulo || !descripcion || !req.file) return res.status(400).json({ error: 'Completa el título, el mensaje y selecciona una imagen o GIF.' })
    if ((req.body.iniciaAt && !iniciaAt) || (req.body.finalizaAt && !finalizaAt)) return res.status(400).json({ error: 'Revisa las fechas de vigencia.' })
    if (iniciaAt && finalizaAt && iniciaAt > finalizaAt) return res.status(400).json({ error: 'La fecha final debe ser posterior a la fecha inicial.' })
    if (ctaUrl !== '#reservar' && !ctaUrl.startsWith('/') && !/^https:\/\//i.test(ctaUrl)) return res.status(400).json({ error: 'El enlace debe ser una ruta interna, HTTPS o #reservar.' })
    const promocion = await prisma.promocion.create({ data: {
      titulo, descripcion, archivoUrl: `/uploads/${req.file.filename}`, ctaTexto, ctaUrl,
      activa: req.body.activa === 'true', iniciaAt, finalizaAt,
    } })
    res.status(201).json(promocion)
  } catch (error) { next(error) }
})

router.patch('/:id', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || !['boolean', 'undefined'].includes(typeof req.body.activa)) return res.status(400).json({ error: 'Solicitud inválida.' })
    const promocion = await prisma.promocion.update({ where: { id }, data: { activa: req.body.activa } })
    res.json(promocion)
  } catch (error) { next(error) }
})

router.delete('/:id', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Promoción inválida.' })
    await prisma.promocion.delete({ where: { id } })
    res.json({ ok: true })
  } catch (error) { next(error) }
})

module.exports = router
