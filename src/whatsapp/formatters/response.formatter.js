const MAX_LIST_ROWS = 10
const PAGE_SIZE = 9

const truncate = (value, max) => String(value || '').trim().slice(0, max)

const interactiveButtons = (body, buttons, fallbackText = body) => ({
    type: 'interactive',
    fallbackText,
    interactive: {
        type: 'button',
        body: { text: truncate(body, 1024) },
        action: {
            buttons: buttons.slice(0, 3).map(({ id, title }) => ({
                type: 'reply',
                reply: { id: truncate(id, 200), title: truncate(title, 20) },
            })),
        },
    },
})

const interactiveList = (body, rows, button = 'Elegir opción', fallbackText = body) => ({
    type: 'interactive',
    fallbackText,
    interactive: {
        type: 'list',
        body: { text: truncate(body, 1024) },
        action: {
            button: truncate(button, 20),
            sections: [{
                title: 'Opciones',
                rows: rows.slice(0, MAX_LIST_ROWS).map(({ id, title, description }) => ({
                    id: truncate(id, 200),
                    title: truncate(title, 24),
                    ...(description ? { description: truncate(description, 72) } : {}),
                })),
            }],
        },
    },
})

class ResponseFormatter {
    format(response) {
        if (!response) return 'Ha ocurrido un error.'

        const parts = []
        if (response.message) parts.push(response.message)
        let data = response.data
        // El inicio de reserva devuelve el resultado de getServices anidado.
        while (data && !Array.isArray(data) && data.data !== undefined) data = data.data

        if (response.ui?.type === 'buttons') {
            return interactiveButtons(parts.join('\n\n'), response.ui.buttons || [], parts.join('\n\n'))
        }

        if (Array.isArray(data) && data.length === 0) {
            return [...parts, 'No hay opciones disponibles en este momento. Por favor, intenta más tarde.'].filter(Boolean).join('\n\n')
        }

        if (Array.isArray(data) && data.every(item => typeof item === 'string')) {
            const page = Math.max(0, Number(response.ui?.page) || 0)
            const start = page * PAGE_SIZE
            const visibleSlots = data.slice(start, start + PAGE_SIZE)
            const rows = visibleSlots.map((time, index) => ({
                id: `TIME:${start + index}`,
                title: time,
            }))
            if (start + PAGE_SIZE < data.length) {
                rows.push({ id: `PAGE:SLOTS:${page + 1}`, title: 'Ver más horarios' })
            }
            const body = `${parts.join('\n\n')}\n\nSelecciona una hora. También puedes escribirla.`
            return interactiveList(body, rows, 'Ver horarios', `${body}\n${data.map((time, i) => `${i + 1}. ${time}`).join('\n')}`)
        }

        // Menú principal: botones nativos de WhatsApp.
        if (data?.options) {
            const body = `💈 *La Fama Barber*\n\n${data.welcome}`
            return interactiveButtons(body, [
                { id: 'MENU:BOOK', title: 'Reservar cita' },
                { id: 'MENU:SERVICES', title: 'Ver servicios' },
            ], `${body}\n\n1. Reservar cita\n2. Ver servicios\nResponde con el número.`)
        }

        if (Array.isArray(data)) {
            const isServices = data.some(item => item.precio !== undefined)
            const kind = isServices ? 'SERVICES' : 'BARBERS'
            const page = Math.max(0, Number(response.ui?.page) || 0)
            const start = page * PAGE_SIZE
            const visible = data.slice(start, start + PAGE_SIZE)
            const rows = visible.map((item, index) => {
                const description = isServices
                    ? [`$${Number(item.precio).toLocaleString('es-CO')} COP`, item.duracion ? `${item.duracion} min` : ''].filter(Boolean).join(' · ')
                    : (item.especialidad || '')
                return {
                    id: `${isServices ? 'SERVICE' : 'BARBER'}:${item.id}`,
                    title: item.nombre,
                    description,
                }
            })
            if (start + PAGE_SIZE < data.length) rows.push({ id: `PAGE:${kind}:${page + 1}`, title: 'Ver más opciones' })
            const heading = isServices ? '✂️ *Servicios disponibles*' : '💈 *Barberos disponibles*'
            const body = [parts.join('\n\n'), heading, 'Selecciona una opción. También puedes escribir el nombre.'].filter(Boolean).join('\n\n')
            const fallback = `${body}\n${data.map((item, index) => `${index + 1}. ${item.nombre}${isServices ? ` — $${Number(item.precio).toLocaleString('es-CO')} COP` : ''}`).join('\n')}`
            return interactiveList(body, rows, isServices ? 'Elegir servicio' : 'Elegir barbero', fallback)
        }

        if (data?.confirmationMessage) {
            const details = data
            return [...parts, `📋 *Resumen de tu cita*\nServicio: ${details.service}\nBarbero: ${details.barber}\nFecha: ${details.date}\nHora: ${details.time}\n\n${details.confirmationMessage}`].join('\n\n')
        }

        if (data?.suggestion) parts.push(data.suggestion)
        return parts.join('\n\n') || 'No hay información disponible.'
    }
}

module.exports = new ResponseFormatter()
