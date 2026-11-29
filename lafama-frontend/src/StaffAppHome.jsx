import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "./styles/StaffAppHome.css";

const estaInstalada = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
const esIOS = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);

export default function StaffAppHome() {
  const [instalador, setInstalador] = useState(null);
  const [instalada, setInstalada] = useState(estaInstalada);
  const [mostrarAyuda, setMostrarAyuda] = useState(false);
  const ios = esIOS();

  useEffect(() => {
    const capturarInstalador = (event) => {
      event.preventDefault();
      setInstalador(event);
    };
    const instaladaEnEquipo = () => {
      setInstalada(true);
      setInstalador(null);
    };
    window.addEventListener("beforeinstallprompt", capturarInstalador);
    window.addEventListener("appinstalled", instaladaEnEquipo);
    return () => {
      window.removeEventListener("beforeinstallprompt", capturarInstalador);
      window.removeEventListener("appinstalled", instaladaEnEquipo);
    };
  }, []);

  const instalar = async () => {
    if (!instalador) {
      setMostrarAyuda(true);
      return;
    }
    await instalador.prompt();
    const resultado = await instalador.userChoice;
    if (resultado.outcome === "accepted") setInstalada(true);
    setInstalador(null);
  };

  return (
    <main className="staff-app-page">
      <section className="staff-app-card" aria-labelledby="staff-app-title">
        <img className="staff-app-logo" src="/BarberFL.png" alt="La Fama Barber" />
        <p className="staff-app-kicker">LA FAMA BARBER · ALL-STAR</p>
        <h1 id="staff-app-title">Agenda del equipo</h1>
        <p className="staff-app-copy">Entra a tu panel para consultar los turnos y reservas en tiempo real.</p>

        <div className="staff-app-links">
          <Link className="staff-app-link staff-app-link-primary" to="/barbero">Panel de barbero <span aria-hidden="true">→</span></Link>
          <Link className="staff-app-link" to="/recepcion">Panel de recepción <span aria-hidden="true">→</span></Link>
        </div>

        {!instalada && <button className="staff-app-install" type="button" onClick={instalar}>
          Instalar app en este dispositivo
        </button>}
        <Link className="staff-app-home" to="/">Volver a la página principal</Link>
      </section>

      {mostrarAyuda && <div className="staff-install-backdrop" role="presentation" onClick={() => setMostrarAyuda(false)}>
        <section className="staff-install-dialog" role="dialog" aria-modal="true" aria-labelledby="staff-install-title" onClick={(event) => event.stopPropagation()}>
          <button className="staff-install-close" type="button" onClick={() => setMostrarAyuda(false)} aria-label="Cerrar">×</button>
          <h2 id="staff-install-title">Instalar La Fama en {ios ? "iPhone" : "tu dispositivo"}</h2>
          {ios ? <ol>
            <li>Abre esta página en Safari.</li>
            <li>Toca el botón <strong>Compartir</strong> (cuadrado con flecha hacia arriba).</li>
            <li>Elige <strong>Añadir a pantalla de inicio</strong> y luego <strong>Añadir</strong>.</li>
          </ol> : <ol>
            <li>Abre el menú del navegador.</li>
            <li>Elige <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.</li>
          </ol>}
          <p>La agenda necesita conexión a internet para actualizar las reservas.</p>
          <button className="staff-install-ok" type="button" onClick={() => setMostrarAyuda(false)}>Entendido</button>
        </section>
      </div>}
    </main>
  );
}
