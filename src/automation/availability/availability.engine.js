const appointmentsRepository = require("../repositories/appointments.repository");
const timeHelper = require("../helpers/time.helper");
const prisma = require("../../prisma");
const dateParser = require("../parsers/dateParser");

class AvailabilityEngine {

    calculateAppointmentDuration(appointment) {
        return appointment.servicios.reduce(
            (total, citaServicio) => {
                return total + Number(
                    citaServicio.servicio?.duracion || 0
                );
            },
            0
        );
    }

    getOccupiedIntervals(appointments) {
        return appointments
            .map((appointment) => {
                const start = timeHelper.toMinutes(
                    appointment.hora
                );

                const duration =
                    this.calculateAppointmentDuration(
                        appointment
                    );

                return {
                    start,
                    end: start + duration,
                    appointmentId: appointment.id,
                };
            })
            .filter(
                (interval) =>
                    interval.end > interval.start
            );
    }

    hasOverlap(
        requestedStart,
        requestedEnd,
        occupiedStart,
        occupiedEnd
    ) {
        return (
            requestedStart < occupiedEnd &&
            requestedEnd > occupiedStart
        );
    }

    isSlotAvailable(
        start,
        duration,
        occupiedIntervals
    ) {
        const end = start + duration;

        return !occupiedIntervals.some(
            (interval) =>
                this.hasOverlap(
                    start,
                    end,
                    interval.start,
                    interval.end
                )
        );
    }

    async getAvailableSlots(
        barberoId,
        fecha,
        duracion,
        options = {}
    ) {
        // No ofrecer fechas pasadas ni aceptar fechas de calendario inválidas.
        if (!dateParser.isValid(fecha) || fecha < dateParser.todayBogota()) return [];
        const db = options.db || prisma

        // Toda reserva desde la web pasa por este motor compartido.
        const { inicio, fin } = appointmentsRepository.getRangoDelDia(fecha);
        const diaSemana = new Date(`${fecha}T00:00:00.000Z`).getUTCDay();
        const [barbero, horarioGeneral, horarioPropio, descanso, cierreBarberia, bloqueos, appointments] = await Promise.all([
            db.barbero.findUnique({ where: { id: Number(barberoId) }, select: { activo: true, aceptaNuevasCitas: true } }),
            db.horarioAtencion.findUnique({ where: { diaSemana } }),
            db.horarioBarbero.findUnique({ where: { barberoId_diaSemana: { barberoId: Number(barberoId), diaSemana } } }),
            db.diaDescanso.findFirst({ where: { barberoId: Number(barberoId), fecha: { gte: inicio, lt: fin } } }),
            db.cierreBarberia.findUnique({ where: { fecha: inicio } }),
            db.bloqueoHorarioBarbero.findMany({ where: { barberoId: Number(barberoId), fecha: inicio } }),
            options.ignoreAppointments
                ? Promise.resolve([])
                : appointmentsRepository.getAppointments(Number(barberoId), fecha, options.excludeAppointmentId, db),
        ]);
        if (!barbero?.activo || !barbero.aceptaNuevasCitas) return [];
        if (cierreBarberia) return [];
        // Sin horas, el bloqueo de fecha cubre el día completo.
        if (descanso && (!descanso.horaInicio || !descanso.horaFin)) return [];

        const usaHorarioGeneral = !horarioPropio || horarioPropio.usaHorarioGeneral;
        const horario = usaHorarioGeneral ? horarioGeneral : horarioPropio;
        if (horario && !horario.abierto) return [];
        const horaApertura = horario?.horaApertura || "09:00";
        const horaCierre = horario?.horaCierre || (diaSemana === 0 ? "16:00" : "21:00");
        const occupiedIntervals = this.getOccupiedIntervals(appointments);
        const agregarBloqueo = (desde, hasta) => {
            if (!desde || !hasta) return;
            const start = timeHelper.toMinutes(desde);
            const end = timeHelper.toMinutes(hasta);
            if (end > start) occupiedIntervals.push({ start, end, appointmentId: null });
        };
        if (!usaHorarioGeneral) agregarBloqueo(horarioPropio.pausaInicio, horarioPropio.pausaFin);
        if (descanso?.horaInicio && descanso?.horaFin) agregarBloqueo(descanso.horaInicio, descanso.horaFin);
        for (const bloqueo of bloqueos) agregarBloqueo(bloqueo.horaInicio, bloqueo.horaFin);

        const slots = [];

        const start =
            timeHelper.toMinutes(horaApertura);

        const end =
            timeHelper.toMinutes(horaCierre);

               const ahoraBogota = new Date(Date.now() - 5 * 60 * 60 * 1000);
        const fechaSolicitada = new Date(fecha);
        const esHoy =
            ahoraBogota.getUTCFullYear() === fechaSolicitada.getUTCFullYear() &&
            ahoraBogota.getUTCMonth() === fechaSolicitada.getUTCMonth() &&
            ahoraBogota.getUTCDate() === fechaSolicitada.getUTCDate();
        const minutosAhora = esHoy
            ? ahoraBogota.getUTCHours() * 60 + ahoraBogota.getUTCMinutes()
            : -1;

        let current = start;

        while (current + duracion <= end) {

            if (
                current > minutosAhora &&
                this.isSlotAvailable(
                    current,
                    duracion,
                    occupiedIntervals
                )
            ) {
                slots.push(
                    timeHelper.toTime(current)
                );
            }

            current += Number(options.stepMinutes) > 0
                ? Number(options.stepMinutes)
                : duracion;
        }

        return slots;
    }
}

module.exports = new AvailabilityEngine();
