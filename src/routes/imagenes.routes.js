const express = require('express')
const router = express.Router()
const multer = require('multer')
const path = require('path')
const crypto = require('crypto')
const prisma = require('../prisma')
const uploadsDir = require('../config/uploads')
const { verificarToken, soloAdmin } = require('../middlewares/auth.middleware')
const {
  obtenerCarrusel,
  crearImagenCarrusel,
  actualizarImagenCarrusel,
  eliminarImagenCarrusel,
  actualizarImagenServicio,
  actualizarImagenEstiloCorte
} = require('../controllers/imagenes.controller')

// Configurar multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir)
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    cb(null, `${crypto.randomUUID()}${ext}`)
  }
})

const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const valid = /\.(jpe?g|png|webp)$/i.test(file.originalname) && /^image\/(jpeg|png|webp)$/.test(file.mimetype)
    valid ? cb(null, true) : cb(Object.assign(new Error('Solo se permiten imágenes JPG, PNG o WEBP'), { statusCode: 400 }))
  }
})

const uploadRitual = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    const image = /\.(jpe?g|png|webp)$/.test(ext) && /^image\/(jpeg|png|webp)$/.test(file.mimetype)
    const video = /\.(mp4|webm|mov)$/.test(ext) && /^(video\/(mp4|webm|quicktime))$/.test(file.mimetype)
    if (image || video) return cb(null, true)
    cb(Object.assign(new Error('Sube una imagen JPG/PNG/WEBP o un video MP4/WEBM/MOV'), { statusCode: 400 }))
  }
})

// Carrusel
router.get('/carrusel', obtenerCarrusel)
router.post('/carrusel', verificarToken, soloAdmin, upload.single('imagen'), crearImagenCarrusel)
router.put('/carrusel/:id', verificarToken, soloAdmin, actualizarImagenCarrusel)
router.delete('/carrusel/:id', verificarToken, soloAdmin, eliminarImagenCarrusel)

// Servicios
router.put('/servicios/:id', verificarToken, soloAdmin, upload.single('imagen'), actualizarImagenServicio)

// Estilos de cortes
router.put('/estilos-cortes/:id', verificarToken, soloAdmin, upload.single('imagen'), actualizarImagenEstiloCorte)

// Medios administrables de la sección Ritual
router.get('/ritual', async (req, res, next) => {
  try {
    const media = await prisma.ritualMedia.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
    res.json(media)
  } catch (error) { next(error) }
})

router.post('/ritual', verificarToken, soloAdmin, uploadRitual.single('archivo'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo antes de guardar' })
    const media = await prisma.ritualMedia.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
    const esVideo = req.file.mimetype.startsWith('video/')
    const campo = esVideo ? 'videos' : 'imagenes'
    if (media[campo].length >= (esVideo ? 6 : 3)) return res.status(400).json({ error: esVideo ? 'Máximo 6 videos' : 'Máximo 3 imágenes' })
    const updated = await prisma.ritualMedia.update({ where: { id: 1 }, data: { [campo]: [...media[campo], `/uploads/${req.file.filename}`] } })
    res.status(201).json(updated)
  } catch (error) { next(error) }
})

router.delete('/ritual/:tipo/:index', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    const campo = req.params.tipo === 'videos' ? 'videos' : req.params.tipo === 'imagenes' ? 'imagenes' : null
    const index = Number(req.params.index)
    if (!campo || !Number.isInteger(index) || index < 0) return res.status(400).json({ error: 'Medio inválido' })
    const media = await prisma.ritualMedia.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
    if (index >= media[campo].length) return res.status(404).json({ error: 'No se encontró el medio' })
    const values = [...media[campo]]
    values.splice(index, 1)
    const updated = await prisma.ritualMedia.update({ where: { id: 1 }, data: { [campo]: values } })
    res.json(updated)
  } catch (error) { next(error) }
})

// Foto barbero
router.put('/barberos/:id', verificarToken, soloAdmin, upload.single('imagen'), async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Barbero inválido' })
    const url = String(req.body.url || '').trim()
    if (!req.file && !url) return res.status(400).json({ error: 'Selecciona una foto o proporciona una URL válida' })
    if (!req.file && !/^https:\/\//i.test(url) && !url.startsWith('/uploads/')) {
      return res.status(400).json({ error: 'La URL debe usar HTTPS o una ruta /uploads/ válida' })
    }
    const fotoUrl = req.file ? `/uploads/${req.file.filename}` : url
    const barbero = await prisma.barbero.update({
      where: { id },
      data: { foto: fotoUrl }
    })
    res.json(barbero)
  } catch (e) { next(e) }
})

module.exports = router
