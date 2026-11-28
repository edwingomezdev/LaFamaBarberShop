const express = require('express')
const router = express.Router()
const {
  obtenerServicios,
  obtenerServicio,
  crearServicio,
  actualizarServicio,
  eliminarServicio
} = require('../controllers/servicios.controller')
const { verificarToken, verificarBarberoToken, soloAdmin } = require('../middlewares/auth.middleware')
const validate = require('../middlewares/validate.middleware')
const { servicioSchema } = require('../validators/servicios.validator')
const adicionalesService = require('../services/serviciosAdicionales.service')
const { servicioAdicionalSchema } = require('../validators/serviciosAdicionales.validator')

/**
 * @swagger
 * /api/servicios:
 *   get:
 *     summary: Obtener todos los servicios
 *     tags: [Servicios]
 *     responses:
 *       200:
 *         description: Lista de servicios
 */
router.get('/', obtenerServicios)

// Rutas fijas antes de /:id para que "adicionales" no se interprete como ID.
router.get('/adicionales/admin', verificarToken, soloAdmin, async (req, res, next) => {
  try { res.json(await adicionalesService.listarAdmin()) } catch (error) { next(error) }
})
router.get('/adicionales', verificarBarberoToken, async (req, res, next) => {
  try { res.json(await adicionalesService.listar()) } catch (error) { next(error) }
})
router.post('/adicionales', verificarToken, soloAdmin, validate(servicioAdicionalSchema), async (req, res, next) => {
  try { res.status(201).json(await adicionalesService.crear(req.body)) } catch (error) { next(error) }
})
router.put('/adicionales/:id', verificarToken, soloAdmin, validate(servicioAdicionalSchema.partial()), async (req, res, next) => {
  try { res.json(await adicionalesService.actualizar(req.params.id, req.body)) } catch (error) { next(error) }
})
router.delete('/adicionales/:id', verificarToken, soloAdmin, async (req, res, next) => {
  try { res.json(await adicionalesService.desactivar(req.params.id)) } catch (error) { next(error) }
})

/**
 * @swagger
 * /api/servicios/{id}:
 *   get:
 *     summary: Obtener un servicio por ID
 *     tags: [Servicios]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Servicio encontrado
 *       404:
 *         description: Servicio no encontrado
 */
router.get('/:id', obtenerServicio)

// Reordenar — antes de /:id PUT para que no choque con el genérico
router.put('/reordenar', verificarToken, soloAdmin, async (req, res, next) => {
  try {
    await require('../services/servicios.service').reordenar(req.body.orden)
    res.json({ mensaje: 'Orden actualizado' })
  } catch (err) { next(err) }
})

/**
 * @swagger
 * /api/servicios:
 *   post:
 *     summary: Crear un servicio (solo admin)
 *     tags: [Servicios]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nombre, precio, duracion]
 *             properties:
 *               nombre:
 *                 type: string
 *                 example: Corte Clásico
 *               descripcion:
 *                 type: string
 *                 example: Tijera y máquina
 *               precio:
 *                 type: number
 *                 example: 35000
 *               duracion:
 *                 type: integer
 *                 example: 45
 *     responses:
 *       201:
 *         description: Servicio creado
 *       403:
 *         description: Acceso denegado
 */
router.post('/', verificarToken, soloAdmin, validate(servicioSchema), crearServicio)
router.put('/:id', verificarToken, soloAdmin, actualizarServicio)
router.delete('/:id', verificarToken, soloAdmin, eliminarServicio)

module.exports = router
