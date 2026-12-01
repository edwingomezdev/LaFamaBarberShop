// Campos del barbero aptos para respuestas de API; nunca incluir el hash del PIN.
module.exports = Object.freeze({
  id: true,
  nombre: true,
  especialidad: true,
  foto: true,
  activo: true,
  descripcion: true,
  orden: true,
  aceptaNuevasCitas: true,
  createdAt: true,
})
