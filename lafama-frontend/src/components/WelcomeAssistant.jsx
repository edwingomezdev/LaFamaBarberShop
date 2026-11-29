import { useEffect, useState } from "react";
import "./WelcomeAssistant.css";

export default function WelcomeAssistant({ onReserve, onServices }) {
  const [open, setOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("lafama-welcome-shown")) return undefined;
    const timer = window.setTimeout(() => {
      setOpen(true);
      sessionStorage.setItem("lafama-welcome-shown", "1");
    }, 3500);
    return () => window.clearTimeout(timer);
  }, []);

  const close = () => setOpen(false);
  const reserve = () => { close(); onReserve(); };
  const services = () => { close(); onServices(); };

  return (
    <div className="welcome-assistant" aria-live="polite">
      {open && <section className="welcome-assistant-panel" aria-label="Asistente de La Fama Barber">
        <div className="welcome-assistant-heading">
          <span className="welcome-assistant-mark" aria-hidden="true">✂</span>
          <div><strong>La Fama Barber</strong><small>Asistente de bienvenida</small></div>
          <button type="button" className="welcome-assistant-close" onClick={close} aria-label="Cerrar asistente">×</button>
        </div>
        <p>¡Hola! Bienvenido a La Fama Barber. ¿Qué te gustaría hacer?</p>
        {showHelp ? <div className="welcome-assistant-help">
          Elige el servicio, selecciona tu barbero y consulta los horarios disponibles. Para reservar, inicia sesión o crea una cuenta; así podrás consultar el historial de tus visitas.
          <button type="button" className="welcome-assistant-text-button" onClick={() => setShowHelp(false)}>Volver a las opciones</button>
        </div> : <div className="welcome-assistant-actions">
          <button type="button" className="welcome-assistant-primary" onClick={reserve}>Reservar una cita</button>
          <button type="button" className="welcome-assistant-secondary" onClick={services}>Ver servicios</button>
          <button type="button" className="welcome-assistant-text-button" onClick={() => setShowHelp(true)}>¿Cómo funciona?</button>
        </div>}
      </section>}
      <button type="button" className="welcome-assistant-launcher" onClick={() => { setShowHelp(false); setOpen(value => !value); }} aria-label={open ? "Cerrar asistente" : "Abrir asistente de bienvenida"}>
        <span className="welcome-assistant-launcher-label">¿Te ayudo?</span><span className="welcome-assistant-launcher-icon" aria-hidden="true">✂</span>
      </button>
    </div>
  );
}
