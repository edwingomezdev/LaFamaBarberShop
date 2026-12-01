const ZONA_NEGOCIO = 'America/Bogota';

export function fechaISOCalendario(valor) {
  if (typeof valor === 'string') {
    const fecha = valor.match(/^(\d{4}-\d{2}-\d{2})/);
    return fecha?.[1] || '';
  }

  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONA_NEGOCIO,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(valor);
  }

  return '';
}

export function formatFechaCalendario(valor, opciones = {}) {
  const fecha = fechaISOCalendario(valor);
  if (!fecha) return '';

  // Las citas se guardan como fecha calendario a medianoche UTC. Formatear
  // el día explícitamente en UTC evita que en Colombia aparezca el día previo.
  return new Date(`${fecha}T00:00:00.000Z`).toLocaleDateString('es-CO', {
    ...opciones,
    timeZone: 'UTC',
  });
}
