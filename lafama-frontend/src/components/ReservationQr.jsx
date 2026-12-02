import "./ReservationQr.css";

export default function ReservationQr({ compact = false, hero = false }) {
  return (
    <aside className={`reservation-qr${compact ? " reservation-qr-compact" : ""}${hero ? " reservation-qr-hero" : ""}`} aria-label="Código QR para reservar">
      <img src="/qr-reservas-lafama.png" alt="Escanea el código QR para abrir las reservas de La Fama Barber" loading="lazy" />
      <div>
        <strong>Reserva desde tu celular</strong>
        <span>Escanea el QR con tu celular para elegir tu cita.</span>
      </div>
    </aside>
  );
}
