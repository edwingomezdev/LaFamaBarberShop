import { useEffect, useState } from "react";
import Calendario from "../Calendario";
import { API, getImageUrl } from "../../services/api";
import { formatFechaCalendario } from "../../utils/fechaCalendario";
import "./ReservaModal.css";

const formatPrecio = (p) => '$' + Number(p).toLocaleString('es-CO');

const PASOS = ['Servicio', 'Barbero', 'Fecha y hora', 'Confirmar'];
const fechaParaApi = (date) => date
  ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  : '';
const PREGUNTAS_ASISTENTE = {
  1: '¿Qué servicio quieres reservar?',
  2: '¿Con qué barbero quieres atenderte?',
  3: '¿Qué día y hora te quedan bien? Te muestro solo espacios disponibles.',
  4: '¡Listo! Revisa los detalles y déjanos tu nombre y celular para confirmar.',
};

const AYUDA_PASO = {
  1: (count) => count ? `${count} servicio${count === 1 ? "" : "s"} elegido${count === 1 ? "" : "s"}. Pulsa «Siguiente» para escoger barbero.` : "Toca uno o más servicios para comenzar; puedes combinar varios.",
  2: "Elige un barbero y te llevaré al calendario con sus horarios.",
  3: "Selecciona un día y luego una hora disponible. Al elegirla, revisaremos tu cita.",
};

/**
 * Wizard de 4 pasos para reservar cita. Es un componente controlado:
 * todo el estado (servicios/barbero/fecha/hora/nota elegidos) vive en
 * el padre (LaFamaBarber) — este modal solo lo lee y dispara callbacks.
 * Así reutiliza exactamente la misma lógica de disponibilidad y el
 * mismo `reservar()` que ya existía, sin duplicar nada.
 */
export default function ReservaModal({
  onClose,
  servicios,
  barberos,
  loadingServicios,
  loadingBarberos,
  errorServicios,
  errorBarberos,
  onRetryCatalogs,
  selectedServicios,
  onToggleServicio,
  selectedBarbero,
  onSelectBarbero,
  selectedFecha,
  onSelectFecha,
  selectedHora,
  onSelectHora,
  slotsDisponibles,
  loadingSlots,
  nota,
  onNotaChange,
  totalPrecio,
  usuario,
  onConfirmar,
  onRequestLogin,
  onGoogleLogin,
  reservando = false,
  errorReserva = '',
  onClearError,
}) {
  const [step, setStep] = useState(() => !usuario && !selectedServicios.length && !selectedBarbero ? 0 : !selectedServicios.length ? 1 : !selectedBarbero ? 2 : 3);
  const [nombreContacto, setNombreContacto] = useState(usuario?.nombre || '');
  const [telefonoContacto, setTelefonoContacto] = useState(usuario?.telefono || '');
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [intentoConfirmar, setIntentoConfirmar] = useState(false);
  const [estadoCierreFecha, setEstadoCierreFecha] = useState(null);
  const telefonoDigitos = telefonoContacto.replace(/\D/g, '');
  const pendientesValidacion = [
    nombreContacto.trim().length < 2 && 'Escribe tu nombre.',
    (telefonoDigitos.length < 10 || telefonoDigitos.length > 15) && 'Ingresa un celular válido (10 a 15 dígitos).',
    !aceptaTerminos && 'Acepta los términos y la política de datos.',
  ].filter(Boolean);
  const erroresContacto = {
    nombre: nombreContacto.trim().length < 2 ? 'Escribe tu nombre para identificar la reserva.' : '',
    telefono: (telefonoDigitos.length < 10 || telefonoDigitos.length > 15) ? 'Ingresa un celular válido (10 a 15 dígitos).' : '',
    terminos: !aceptaTerminos ? 'Debes aceptar los términos y la política de datos.' : '',
  };

  useEffect(() => {
    const overflowAnterior = document.body.style.overflow;
    const cerrarConEscape = (event) => { if (event.key === 'Escape' && !reservando) onClose(); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', cerrarConEscape);
    return () => {
      document.body.style.overflow = overflowAnterior;
      window.removeEventListener('keydown', cerrarConEscape);
    };
  }, [onClose, reservando]);

  useEffect(() => {
    if (!selectedFecha) return undefined;
    const fecha = fechaParaApi(selectedFecha);
    const controller = new AbortController();
    fetch(`${API}/configuracion/cierres/fecha/${fecha}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (data) setEstadoCierreFecha({ fecha, cerrado: Boolean(data.cerrado) });
      })
      .catch((error) => {
        if (error.name !== 'AbortError') console.error('No se pudo consultar el cierre de la barbería:', error);
      });
    return () => controller.abort();
  }, [selectedFecha]);

  const puedeAvanzar = {
    1: selectedServicios.length > 0,
    2: !!selectedBarbero,
    3: !!selectedFecha && !!selectedHora && slotsDisponibles.includes(selectedHora) && !loadingSlots,
  };

  const cambiarNombre = (value) => { onClearError?.(); setNombreContacto(value); };
  const cambiarTelefono = (value) => { onClearError?.(); setTelefonoContacto(value); };
  const confirmar = () => {
    setIntentoConfirmar(true);
    if (pendientesValidacion.length) {
      requestAnimationFrame(() => document.querySelector('.rm-modal [aria-invalid="true"]')?.focus());
      return;
    }
    onConfirmar({ nombreContacto, telefonoContacto, aceptaRecordatoriosWhatsapp: false, aceptaTerminos });
  };

  return (
    <div className="rm-overlay" onClick={() => !reservando && onClose()}>
      <div className="rm-modal" role="dialog" aria-modal="true" aria-label="Reservar una cita" onClick={(e) => e.stopPropagation()}>
        <button className="rm-close" type="button" onClick={onClose} disabled={reservando} aria-label="Cerrar reserva">×</button>

        {step === 0 ? (
          <div className="rm-welcome">
            <span className="rm-welcome-mark">
              <img src="/la-fama-logo-reserva.png" alt="La Fama Barber All-Star" />
            </span>
            <p className="rm-chat-kicker">ASISTENTE DE RESERVAS</p>
            <h2>¡Hola! Te ayudo a encontrar tu cita.</h2>
            <p>Inicia sesión o crea tu cuenta para reservar y consultar el historial de tus visitas.</p>
            <button type="button" className="rm-btn-next" onClick={onRequestLogin}>INICIAR SESIÓN O CREAR CUENTA</button>
            <button type="button" className="rm-google-option" onClick={onGoogleLogin}>
              <span aria-hidden="true">G</span> Continuar con Google
            </button>
            <small>Tu historial queda asociado a tu cuenta. El barbero solo verá tu nombre y los últimos cuatro dígitos de tu teléfono.</small>
          </div>
        ) : <>
        <div className="rm-stepper">
          {PASOS.map((label, i) => {
            const n = i + 1;
            return (
              <div key={label} className={`rm-step ${step === n ? "active" : ""} ${step > n ? "done" : ""}`}>
                <span className="rm-step-num">{step > n ? "✓" : n}</span>
                <span className="rm-step-label">{label}</span>
              </div>
            );
          })}
        </div>

        <div className="rm-assistant-message">
          <span>ASISTENTE LA FAMA</span>
          {PREGUNTAS_ASISTENTE[step]}
        </div>

        <div className="rm-body">
          {step === 1 && (loadingServicios ? <p className="rm-empty" role="status">Cargando servicios…</p> : errorServicios ? <div className="rm-feedback" role="alert">{errorServicios}<button type="button" className="rm-retry" onClick={onRetryCatalogs}>Reintentar</button></div> : servicios.length === 0 ? <p className="rm-empty">Aún no hay servicios disponibles.</p> : (
            <div className="rm-list">
              {servicios.map((s) => {
                const sel = selectedServicios.some((x) => x.id === s.id);
                return (
                  <button key={s.id} type="button" className={`rm-row ${sel ? "selected" : ""}`} onClick={() => onToggleServicio(s)}>
                    <span className="rm-row-check">{sel ? "✓" : ""}</span>
                    <span className="rm-row-main">
                      <span className="rm-row-title">{s.nombre}</span>
                      <span className="rm-row-sub">{s.duracion} min</span>
                    </span>
                    <span className="rm-row-price">{formatPrecio(s.precio)}</span>
                  </button>
                );
              })}
            </div>
          ))}

          {step === 2 && (loadingBarberos ? <p className="rm-empty" role="status">Cargando barberos…</p> : errorBarberos ? <div className="rm-feedback" role="alert">{errorBarberos}<button type="button" className="rm-retry" onClick={onRetryCatalogs}>Reintentar</button></div> : barberos.length === 0 ? <p className="rm-empty">Aún no hay barberos disponibles.</p> : (
            <div className="rm-list">
              {barberos.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`rm-row ${selectedBarbero?.id === b.id ? "selected" : ""} ${b.aceptaNuevasCitas === false ? "unavailable" : ""}`}
                  disabled={b.aceptaNuevasCitas === false}
                  onClick={() => { onClearError?.(); onSelectBarbero(b); }}
                >
                  <span
                    className="rm-row-avatar"
                    style={{ backgroundImage: b.foto ? `url(${getImageUrl(b.foto)})` : "none" }}
                  >
                    {!b.foto && b.nombre.charAt(0)}
                  </span>
                  <span className="rm-row-main">
                    <span className="rm-row-title">{b.nombre}</span>
                    <span className="rm-row-sub">{b.aceptaNuevasCitas === false ? "Agenda temporalmente pausada" : b.especialidad}</span>
                  </span>
                  <span className="rm-row-check">{selectedBarbero?.id === b.id ? "✓" : ""}</span>
                </button>
              ))}
            </div>
          ))}

          {step === 3 && (
            <div className="rm-fecha-hora">
              <Calendario selected={selectedFecha} onSelect={onSelectFecha} />
              <label className="form-label">Hora disponible</label>
              <div className="times-grid">
                {!selectedFecha && <p className="rm-empty">Elige una fecha en el calendario</p>}
                {selectedFecha && loadingSlots && <p className="rm-empty" role="status">Buscando horarios disponibles…</p>}
                {selectedFecha && !loadingSlots && slotsDisponibles.length === 0 && (
                  <p className="rm-empty">{estadoCierreFecha?.fecha === fechaParaApi(selectedFecha) && estadoCierreFecha.cerrado
                    ? 'La barbería estará cerrada en esta fecha. Elige otro día para reservar.'
                    : 'No hay horarios disponibles ese día. Prueba con otra fecha.'}</p>
                )}
                {slotsDisponibles.map((t) => (
                  <button key={t} type="button" disabled={loadingSlots} className={`time-slot ${selectedHora === t ? "selected" : ""}`} onClick={() => { onClearError?.(); onSelectHora(t); }}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="rm-resumen">
              <div className="summary-row"><span className="summary-key">Servicios</span><span className="summary-val">{selectedServicios.map((s) => s.nombre).join(", ")}</span></div>
              <div className="summary-row"><span className="summary-key">Barbero</span><span className="summary-val">{selectedBarbero?.nombre}</span></div>
              <div className="summary-row"><span className="summary-key">Fecha</span><span className="summary-val">{formatFechaCalendario(selectedFecha, { weekday: "long", day: "numeric", month: "long" })}</span></div>
              <div className="summary-row"><span className="summary-key">Hora</span><span className="summary-val">{selectedHora}</span></div>
              <div className="rm-contact-fields">
                <label htmlFor="rm-nombre">Tu nombre
                  <input id="rm-nombre" className={`form-input ${intentoConfirmar && erroresContacto.nombre ? 'rm-invalid' : ''}`} autoComplete="name" placeholder="Nombre y apellido" value={nombreContacto} maxLength={120} aria-invalid={intentoConfirmar && !!erroresContacto.nombre} aria-describedby="rm-nombre-error" onChange={(event) => cambiarNombre(event.target.value)} />
                  {intentoConfirmar && erroresContacto.nombre && <small id="rm-nombre-error" className="rm-field-error" role="alert">{erroresContacto.nombre}</small>}
                </label>
                <label htmlFor="rm-celular">Tu celular <span className="rm-required">Obligatorio para identificar tu cita</span>
                  <input id="rm-celular" className={`form-input ${intentoConfirmar && erroresContacto.telefono ? 'rm-invalid' : ''}`} type="tel" inputMode="tel" autoComplete="tel" placeholder="+57 300 123 4567" value={telefonoContacto} maxLength={20} aria-invalid={intentoConfirmar && !!erroresContacto.telefono} aria-describedby="rm-celular-error" onChange={(event) => cambiarTelefono(event.target.value)} />
                  {intentoConfirmar && erroresContacto.telefono && <small id="rm-celular-error" className="rm-field-error" role="alert">{erroresContacto.telefono}</small>}
                </label>
                {usuario && <small>Esta cita se guardará en el historial de tu cuenta.</small>}
              </div>
              <textarea
                className="form-input"
                placeholder="Nota para el barbero (opcional)"
                rows={3}
                maxLength={500}
                value={nota}
                onChange={(e) => { onClearError?.(); onNotaChange(e.target.value); }}
                style={{ resize: "none", marginTop: 16 }}
              />
              <p className="rm-calendar-hint">Al confirmar podrás añadir la cita a Google Calendar para que te recuerde según la configuración de tu cuenta.</p>
              <label className={`legal-consent ${intentoConfirmar && erroresContacto.terminos ? 'rm-legal-invalid' : ''}`}>
                <input type="checkbox" aria-invalid={intentoConfirmar && !!erroresContacto.terminos} checked={aceptaTerminos} onChange={(event) => { onClearError?.(); setAceptaTerminos(event.target.checked); }} />
                <span>Leí y acepto los <a href="/terminos" target="_blank" rel="noreferrer">Términos del servicio</a> y la <a href="/privacidad" target="_blank" rel="noreferrer">Política de tratamiento de datos</a>.</span>
              </label>
              {intentoConfirmar && erroresContacto.terminos && <p className="rm-field-error rm-terms-error" role="alert">{erroresContacto.terminos}</p>}
              <p className="rm-phone-purpose">Usamos el celular para asociar la reserva y contactarte sobre esta cita.</p>
              <div className="summary-total">
                <span className="summary-total-label">Total</span>
                <span className="summary-total-val">{formatPrecio(totalPrecio)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="rm-actions">
          {step > 1 && <button className="rm-btn-back" onClick={() => setStep(step - 1)}>Atrás</button>}
          {step < 4 && <p className="rm-step-hint" aria-live="polite">{step === 1 ? AYUDA_PASO[1](selectedServicios.length) : AYUDA_PASO[step]}</p>}
          {step >= 1 && step <= 3 && <button type="button" className="rm-btn-next" disabled={!puedeAvanzar[step]} onClick={() => { onClearError?.(); setStep(step + 1); }}>
            {step === 1 ? 'Siguiente: elegir barbero' : step === 2 ? 'Siguiente: elegir horario' : 'Siguiente: confirmar cita'}
          </button>}
          {step === 4 && (
            <button type="button" className="btn-reservar" style={{ marginTop: 0 }} disabled={reservando} onClick={confirmar}>
              {reservando ? 'ENVIANDO RESERVA…' : 'CONFIRMAR CITA'}
            </button>
          )}
        </div>
        {step === 4 && pendientesValidacion.length > 0 && <p className="rm-validation-hint" aria-live="polite">Para confirmar: {pendientesValidacion.join(' ')}</p>}
        {step === 4 && errorReserva && <p className="rm-feedback rm-submit-error" role="alert">{errorReserva}</p>}
        </>}
      </div>
    </div>
  );
}
