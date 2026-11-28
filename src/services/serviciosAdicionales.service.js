const prisma = require('../prisma')
const { createError } = require('../middlewares/error.middleware')

const listar = () => prisma.servicioAdicional.findMany({
  where: { activo: true },
  orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
})

const listarAdmin = () => prisma.servicioAdicional.findMany({
  orderBy: [{ activo: 'desc' }, { orden: 'asc' }, { nombre: 'asc' }],
})

const crear = ({ nombre, descripcion, precio, orden }) => prisma.servicioAdicional.create({
  data: { nombre: nombre.trim(), descripcion: descripcion?.trim() || null, precio, orden: orden ?? 0 },
})

const actualizar = async (id, data) => {
  const servicio = await prisma.servicioAdicional.findUnique({ where: { id: Number(id) } })
  if (!servicio) throw createError(404, 'Servicio adicional no encontrado')
  return prisma.servicioAdicional.update({
    where: { id: servicio.id },
    data: {
      ...data,
      ...(data.nombre !== undefined ? { nombre: data.nombre.trim() } : {}),
      ...(data.descripcion !== undefined ? { descripcion: data.descripcion?.trim() || null } : {}),
    },
  })
}

const desactivar = async (id) => {
  const servicio = await prisma.servicioAdicional.findUnique({ where: { id: Number(id) } })
  if (!servicio) throw createError(404, 'Servicio adicional no encontrado')
  return prisma.servicioAdicional.update({ where: { id: servicio.id }, data: { activo: false } })
}

module.exports = { listar, listarAdmin, crear, actualizar, desactivar }
