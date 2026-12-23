import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { API, AUTH_SESSION_MARKER } from "./services/api";
import { formatFechaCalendario } from "./utils/fechaCalendario";
import ReservationQr from "./components/ReservationQr";

const fechaHoyBogota = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date());
const puedeMarcarInasistencia = (cita, ahora = Date.now()) => {
  if (!cita || !["PENDIENTE", "CONFIRMADA"].includes(cita.estado)) return false;
  const fecha = new Date(cita.fecha).toISOString().slice(0, 10);
  const inicio = new Date(`${fecha}T${String(cita.hora).slice(0, 5)}:00-05:00`).getTime();
  return Number.isFinite(inicio) && ahora >= inicio + 15 * 60 * 1000;
};

const getImageUrl = (img) => {
  if (!img) return "";
  return img.startsWith("/") ? API.replace('/api', '') + img : img;
};

const urlBase64ToUint8Array = (value) => {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};



const apiFetch = async (path, options = {}) => {
  const res = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) window.dispatchEvent(new Event('barber-session-expired'));
  if (!res.ok) throw data;
  return data;
};

// ── SONIDO con Web Audio API (sin archivos externos) ──
const playNotificationSound = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();

    const notas = [523.25, 659.25, 783.99, 1046.50]; // Do Mi Sol Do
    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = "sine";
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.4, t + 0.05);
      gain.gain.linearRampToValueAtTime(0, t + 0.25);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  } catch {
    // El sonido es opcional y el navegador puede bloquear Web Audio.
  }
};

const playAlertSound = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.3].forEach(delay => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      osc.type = "square";
      const t = ctx.currentTime + delay;
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.linearRampToValueAtTime(0, t + 0.2);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  } catch {
    // El sonido es opcional y el navegador puede bloquear Web Audio.
  }
};



function ImageZoomModal({ item, onClose }) {
  const [zoom, setZoom] = useState({ x: 50, y: 50, scale: 1 });
  if (!item) return null;

  const moveZoom = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setZoom({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      scale: 2.35,
    });
  };

  return (
    <div className="zoom-modal" onClick={onClose}>
      <button className="zoom-close" onClick={onClose}>x</button>
      <div className="zoom-viewer" onClick={e => e.stopPropagation()}>
        <div
          className="zoom-image-area"
          onMouseMove={moveZoom}
          onMouseLeave={() => setZoom(z => ({ ...z, scale: 1 }))}
          style={{
            "--zoom-x": `${zoom.x}%`,
            "--zoom-y": `${zoom.y}%`,
            "--zoom-scale": zoom.scale,
          }}
        >
          <img src={item.img} alt={item.title} />
        </div>
        <div className="zoom-info">
          {item.sub && <div className="zoom-sub">{item.sub}</div>}
          <div className="zoom-title">{item.title}</div>
          {item.desc && <div className="zoom-desc">{item.desc}</div>}
        </div>
      </div>
    </div>
  );
}

// ── LOGIN new──
function LoginScreen({ onLogin }) {
  const navigate = useNavigate();
  const [barberos, setBarberos] = useState([]);
  const [selectedBarbero, setSelectedBarbero] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingBarberos, setLoadingBarberos] = useState(true);

  useEffect(() => {
    let activo = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);

    fetch(`${API}/barberos`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("No se pudo cargar la lista de barberos");
        return response.json();
      })
      .then(data => {
        if (!activo) return;
        if (!Array.isArray(data)) throw new Error("La lista de barberos no tiene un formato válido");
        setBarberos(data);
        if (!data.length) setError("No hay barberos disponibles en este momento.");
      })
      .catch(() => {
        if (activo) setError("No pudimos cargar los barberos. Revisa tu conexión e inténtalo de nuevo.");
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (activo) setLoadingBarberos(false);
      });

    return () => {
      activo = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const submit = async () => {
    if (loading) return;
    if (!selectedBarbero) { setError("Selecciona tu nombre"); return; }
    if (!pin || pin.length !== 4) { setError("El PIN debe tener 4 dígitos"); return; }
    setError(""); setLoading(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${API}/barberos/login`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barberoId: Number(selectedBarbero), pin }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "PIN incorrecto"); return; }
      // Confirm that Safari actually accepted the HttpOnly cookie before
      // leaving the login screen. This avoids a successful PIN followed by
      // a reload that immediately sends the barber back to login.
      const sessionResponse = await fetch(`${API}/barberos/sesion`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const sessionData = await sessionResponse.json().catch(() => ({}));
      if (!sessionResponse.ok || !sessionData.barbero) {
        setError("El PIN fue aceptado, pero no se pudo guardar la sesión en este navegador. Abre la página en Safari y vuelve a intentarlo.");
        return;
      }
      onLogin(sessionData.barbero);
    } catch {
      setError(controller.signal.aborted ? "El servidor tardó demasiado en responder. Inténtalo otra vez." : "Error de conexión. Inténtalo otra vez.");
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  };

  return (
    <div className="login-wrap staff-theme">
      <div className="login-box">
        <div className="brand">LA <span>FAMA</span> BARBER</div>
        <div className="brand-tag">Pantalla de Barbero</div>
        <div className="login-title">Acceso Barbero</div>
        <p className="login-sub">Selecciona tu nombre e ingresa tu PIN</p>

        <label className="field-label">Tu nombre</label>
        <select
          className="input"
          value={selectedBarbero}
          onChange={e => setSelectedBarbero(e.target.value)}
          style={{ cursor: "pointer" }}
        >
          <option value="">— Elige tu nombre —</option>
          {barberos.map(b => (
            <option key={b.id} value={b.id}>{b.nombre} · {b.especialidad}</option>
          ))}
        </select>

        <label className="field-label">PIN de acceso</label>
        <input
          className="input"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={4}
          placeholder="••••"
          value={pin}
          onChange={e => setPin(e.target.value.replace(/\D/g, ""))}
          onKeyDown={e => e.key === "Enter" && submit()}
          style={{ fontSize: 28, letterSpacing: 12, textAlign: "center" }}
        />

        {error && <div className="error-msg">{error}</div>}

        <button className="btn-login" onClick={submit} disabled={loading || loadingBarberos || !barberos.length}>
          {loading ? "Verificando…" : loadingBarberos ? "Cargando barberos…" : barberos.length ? "Ver mis citas" : "Barberos no disponibles"}
        </button>

 <button
   onClick={() => navigate("/")}
   style={{
     display: "block",
     width: "100%",
     textAlign: "center",
     marginTop: 16,
     fontSize: 11,
     letterSpacing: 3,
     textTransform: "uppercase",
     color: "var(--gris)",
     background: "none",
     border: "none",
     cursor: "pointer",
     fontFamily: "'Barlow Condensed', sans-serif",
     padding: "8px 0"
   }}
 >
   ← Volver a la página principal
 </button>
      </div>
    </div>
  );
}

// ── MAIN ──
export default function BarberView() {
  const [barbero, setBarbero] = useState(() => {
    const b = localStorage.getItem("barbero");
    return b ? JSON.parse(b) : null;
  });
  const [citas, setCitas] = useState([]);
  const [citasCanceladas, setCitasCanceladas] = useState([]);
  const [agendaDia, setAgendaDia] = useState(fechaHoyBogota);
  const [agenda, setAgenda] = useState(null);
  const [agendaError, setAgendaError] = useState("");
  const [bloqueoError, setBloqueoError] = useState("");
  const [bloqueoSaving, setBloqueoSaving] = useState("");
  const [servicioAgendaId, setServicioAgendaId] = useState("");
  const [servicios, setServicios] = useState([]);
  const [serviciosAdicionales, setServiciosAdicionales] = useState([]);
  const [errorAdicionales, setErrorAdicionales] = useState("");
  const [citaParaFinalizar, setCitaParaFinalizar] = useState(null);
  const [adicionalesSeleccionados, setAdicionalesSeleccionados] = useState([]);
  const [finalizandoCita, setFinalizandoCita] = useState(false);
  const [errorFinalizar, setErrorFinalizar] = useState("");
  const [citaParaInasistencia, setCitaParaInasistencia] = useState(null);
  const [comentarioInasistencia, setComentarioInasistencia] = useState("");
  const [guardandoInasistencia, setGuardandoInasistencia] = useState(false);
  const [errorInasistencia, setErrorInasistencia] = useState("");
  const [estilosCortes, setEstilosCortes] = useState([]);
  const [zoomItem, setZoomItem] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [sessionToast, setSessionToast] = useState(null);
  const [nuevasCitas, setNuevasCitas] = useState(new Set());
  const [pushStatus, setPushStatus] = useState('checking');
  const [clock, setClock] = useState(new Date());
  const [refreshProgress, setRefreshProgress] = useState(0);
  const [activeTab, setActiveTab] = useState("citas");
  const prevCitasRef = useRef([]);
  const prevUpcomingCitasRef = useRef([]);
  const intervalRef = useRef(null);
  const progressRef = useRef(null);

  // Reloj
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const expireSession = () => {
      localStorage.removeItem('barber_token');
      localStorage.removeItem('barbero');
      setBarbero(null);
      setCitas([]);
      setSessionToast({ msg: 'La sesión expiró. Ingresa de nuevo con tu PIN.', icon: '🔒' });
    };
    window.addEventListener('barber-session-expired', expireSession);
    return () => window.removeEventListener('barber-session-expired', expireSession);
  }, []);

  // El perfil en localStorage solo evita parpadeos; la cookie del servidor
  // decide si el barbero sigue autenticado y activo.
  const storedBarberoId = barbero?.id;
  useEffect(() => {
    if (!storedBarberoId) return;
    let cancelled = false;
    fetch(`${API}/barberos/sesion`, { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Sesión vencida');
        return response.json();
      })
      .then(({ barbero: actual }) => {
        if (cancelled) return;
        if (Number(actual.id) !== Number(storedBarberoId)) throw new Error('La sesión no corresponde a este barbero');
        localStorage.setItem('barbero', JSON.stringify(actual));
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem('barber_token');
        localStorage.removeItem('barbero');
        setBarbero(null);
        setCitas([]);
        setSessionToast({ msg: 'La sesión expiró. Ingresa de nuevo con tu PIN.', icon: '🔒' });
      });
    return () => { cancelled = true; };
  }, [storedBarberoId]);

  const addToast = (cita, title = "✂ Nueva cita") => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, cita, title }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 6000);
  };

  const removeToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

  const loadCitas = useCallback(async (barberoId, isFirst = false) => {
    if (isFirst) {
      setLoading(true);
      setAgendaError("");
    }
    try {
      const params = new URLSearchParams({ fecha: agendaDia });
      if (servicioAgendaId) params.set("servicioId", servicioAgendaId);
      const data = await apiFetch(`/citas/barbero/${barberoId}/agenda?${params.toString()}`);
      const citasDelDia = data.citas || [];
      let proximasCitas = [];
      try {
        // También consulta fechas futuras para avisar si la cita no es del día abierto.
        proximasCitas = await apiFetch(`/citas/barbero/${barberoId}`);
      } catch {
        // La agenda del día sigue funcionando aunque falle la consulta de avisos.
      }

      // Detectar citas nuevas
      if (!isFirst && prevUpcomingCitasRef.current.length > 0) {
        const prevById = new Map(prevUpcomingCitasRef.current.map(c => [c.id, c]));
        const nuevas = proximasCitas.filter(c => !prevById.has(c.id));
        const confirmadas = proximasCitas.filter(c => prevById.get(c.id)?.estado === "PENDIENTE" && c.estado === "CONFIRMADA");
        const canceladas = proximasCitas.filter(c => ['PENDIENTE', 'CONFIRMADA'].includes(prevById.get(c.id)?.estado) && c.estado === "CANCELADA");
        const reprogramadas = proximasCitas.filter(c => {
          const anterior = prevById.get(c.id);
          return anterior && ['PENDIENTE', 'CONFIRMADA'].includes(anterior.estado)
            && (String(anterior.fecha).slice(0, 10) !== String(c.fecha).slice(0, 10) || anterior.hora !== c.hora);
        });

        if (nuevas.length > 0) {
          playNotificationSound();
          nuevas.forEach(c => {
            addToast(c);
            setNuevasCitas(prev => new Set([...prev, c.id]));

            // Notificación del navegador
            // Quitar el badge "nueva" después de 10s
            setTimeout(() => {
              setNuevasCitas(prev => { const s = new Set(prev); s.delete(c.id); return s; });
            }, 10000);
          });
        }

        confirmadas.forEach(c => {
          addToast(c, "✓ Cita confirmada");
          if (typeof Notification !== 'undefined' && Notification.permission === "granted") {
            new Notification("✓ Cita confirmada — La Fama Barber", {
              body: `${c.usuario?.nombre} · ${c.hora} · la cita quedó confirmada.`,
              icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>✂️</text></svg>"
            });
          }
        });

        canceladas.forEach(c => {
          addToast(c, "✕ Cita cancelada por el cliente");
          if (typeof Notification !== 'undefined' && Notification.permission === "granted") {
            new Notification("✕ Cita cancelada — La Fama Barber", {
              body: `${c.usuario?.nombre} · ${c.hora} · el espacio quedó libre.`,
            });
          }
        });

        reprogramadas.forEach(c => {
          addToast(c, "↻ Cita reprogramada por el cliente");
          if (typeof Notification !== 'undefined' && Notification.permission === "granted") {
            new Notification("↻ Cita reprogramada — La Fama Barber", {
              body: `${c.usuario?.nombre || 'Cliente'} · ${formatFechaCalendario(c.fecha)} · ${c.hora}`,
            });
          }
        });
      }

      prevUpcomingCitasRef.current = proximasCitas;
      setCitasCanceladas(proximasCitas.filter(c => c.estado === 'CANCELADA'));
      prevCitasRef.current = citasDelDia;
      setAgenda(data);
      setCitas(citasDelDia);
      setAgendaError("");
    } catch (error) {
      setAgendaError(error?.error || error?.message || "No se pudo cargar la agenda. Revisa tu conexión e inténtalo otra vez.");
      if (isFirst) {
        setAgenda(null);
        setCitas([]);
      }
    } finally {
      if (isFirst) setLoading(false);
    }
  }, [agendaDia, servicioAgendaId]);

  const bloquearEspacio = async (horaInicio) => {
    const servicio = servicios.find((item) => String(item.id) === String(servicioAgendaId));
    if (!servicio || !agenda?.barberosPuedenBloquearHorarios) return;
    const [horas, minutos] = horaInicio.split(':').map(Number);
    const totalMinutos = horas * 60 + minutos + Number(servicio.duracion);
    const horaFin = `${String(Math.floor(totalMinutos / 60)).padStart(2, '0')}:${String(totalMinutos % 60).padStart(2, '0')}`;
    setBloqueoSaving(horaInicio);
    setBloqueoError("");
    try {
      await apiFetch(`/barberos/${barbero.id}/bloqueos-horario`, {
        method: 'POST',
        body: JSON.stringify({ fecha: agendaDia, horaInicio, horaFin, servicioId: servicio.id }),
      });
      await loadCitas(barbero.id, false);
    } catch (error) {
      setBloqueoError(error.error || 'No se pudo bloquear ese espacio. Actualiza la agenda e inténtalo de nuevo.');
    } finally { setBloqueoSaving(""); }
  };

  const quitarBloqueo = async (bloqueoId) => {
    setBloqueoSaving(String(bloqueoId));
    setBloqueoError("");
    try {
      await apiFetch(`/barberos/bloqueos-horario/${bloqueoId}`, { method: 'DELETE' });
      await loadCitas(barbero.id, false);
    } catch (error) {
      setBloqueoError(error.error || 'No se pudo quitar el bloqueo.');
    } finally { setBloqueoSaving(""); }
  };

  // Cargar servicios
  useEffect(() => {
    fetch(`${API}/servicios`)
      .then(r => r.json())
      .then(data => {
        setServicios(data);
        if (data.length) setServicioAgendaId(actual => actual || String(data[0].id));
      })
      .catch(() => {});
  }, []);

  const cargarAdicionales = useCallback(async () => {
    try {
      const data = await apiFetch("/servicios/adicionales");
      setServiciosAdicionales(Array.isArray(data) ? data : []);
      setErrorAdicionales("");
    } catch (e) {
      setServiciosAdicionales([]);
      setErrorAdicionales(e.error || "No se pudo cargar el catálogo de adicionales.");
    }
  }, []);

  useEffect(() => {
    if (barbero) Promise.resolve().then(cargarAdicionales);
  }, [barbero, cargarAdicionales]);

  const loadEstilosCortes = useCallback(async () => {
    try {
      const data = await apiFetch("/estilos-cortes");
      setEstilosCortes(data);
    } catch {
      setEstilosCortes([]);
    }
  }, []);

  // Auto-refresh cada 30 segundos
  useEffect(() => {
    if (!barbero) return;

    // Consulta inicial de citas al identificar al barbero.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadCitas(barbero.id, true);
    loadEstilosCortes();

    // Barra de progreso
    let progress = 0;
    progressRef.current = setInterval(() => {
      progress += 100 / 30;
      if (progress >= 100) progress = 0;
      setRefreshProgress(progress);
    }, 1000);

    // Refresh
    intervalRef.current = setInterval(() => {
      loadCitas(barbero.id, false);
    }, 30000);

    return () => {
      clearInterval(intervalRef.current);
      clearInterval(progressRef.current);
    };
  }, [barbero, loadCitas, loadEstilosCortes]);

  const requestNotifPermission = async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('unsupported');
      return;
    }
    try {
      const perm = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushStatus(perm === 'denied' ? 'denied' : 'idle');
        return;
      }
      const keyResponse = await fetch(`${API}/push/vapid-public-key`);
      const keyData = await keyResponse.json();
      if (!keyResponse.ok || !keyData.enabled || !keyData.publicKey) {
        setPushStatus('unconfigured');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
      await apiFetch('/push/barbero/subscription', {
        method: 'POST',
        body: JSON.stringify(subscription),
      });
      setPushStatus('active');
    } catch (error) {
      console.error('No se pudo activar el aviso push:', error);
      setPushStatus('error');
    }
  };

  useEffect(() => {
    if (!barbero) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      const unsupportedTimer = window.setTimeout(() => setPushStatus('unsupported'), 0);
      return () => window.clearTimeout(unsupportedTimer);
    }
    let cancelled = false;
    Promise.all([
      fetch(`${API}/push/vapid-public-key`).then(response => response.json()),
      navigator.serviceWorker.ready.then(registration => registration.pushManager.getSubscription()),
    ])
      .then(async ([config, subscription]) => {
        if (cancelled) return;
        if (!config.enabled) { setPushStatus('unconfigured'); return; }
        if (!subscription) { setPushStatus('idle'); return; }
        await apiFetch('/push/barbero/subscription', { method: 'POST', body: JSON.stringify(subscription) });
        if (!cancelled) setPushStatus('active');
      })
      .catch(() => { if (!cancelled) setPushStatus('error'); });
    return () => { cancelled = true; };
  }, [barbero]);

 const cambiarEstado = async (citaId, estado) => {
  try {
    playAlertSound();
    await apiFetch(`/citas/barbero/${citaId}/estado`, {
      method: "PUT",
      body: JSON.stringify({ estado })
    });
    loadCitas(barbero.id, false);
  } catch (e) {
    addToast({ usuario: { nombre: e.error || "No se pudo actualizar la cita" }, hora: "", servicios: [] });
  }
};

  const abrirFinalizarCita = (cita) => {
    setCitaParaFinalizar(cita);
    setAdicionalesSeleccionados([]);
    setErrorFinalizar("");
    cargarAdicionales();
  };

  const finalizarCita = async () => {
    if (!citaParaFinalizar || finalizandoCita || errorAdicionales) return;
    setFinalizandoCita(true);
    setErrorFinalizar("");
    try {
      await apiFetch(`/citas/barbero/${citaParaFinalizar.id}/estado`, {
        method: "PUT",
        body: JSON.stringify({ estado: "COMPLETADA", servicioAdicionalIds: adicionalesSeleccionados }),
      });
      playAlertSound();
      setCitaParaFinalizar(null);
      loadCitas(barbero.id, false);
    } catch (e) {
      setErrorFinalizar(e.error || "No se pudo finalizar la cita. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setFinalizandoCita(false);
    }
  };

  const registrarInasistencia = async () => {
    const comentario = comentarioInasistencia.trim();
    if (!citaParaInasistencia || comentario.length < 5 || guardandoInasistencia) return;
    setGuardandoInasistencia(true);
    setErrorInasistencia("");
    try {
      await apiFetch(`/citas/barbero/${citaParaInasistencia.id}/no-asistio`, {
        method: "PUT",
        body: JSON.stringify({ comentario }),
      });
      setCitaParaInasistencia(null);
      setComentarioInasistencia("");
      loadCitas(barbero.id, false);
    } catch (e) {
      setErrorInasistencia(e.error || "No se pudo registrar la inasistencia. Inténtalo de nuevo.");
    } finally {
      setGuardandoInasistencia(false);
    }
  };
  const logout = async () => {
    // Desvincula la cuenta del servidor, pero conserva la suscripción del
    // navegador. Al volver a entrar, el efecto anterior la registra de nuevo y
    // no hay que pedir permiso otra vez.
    try {
      const registration = await navigator.serviceWorker?.ready;
      const subscription = await registration?.pushManager?.getSubscription();
      if (subscription) {
        await apiFetch('/push/barbero/subscription', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
      }
    } catch { /* cerrar sesión debe funcionar aunque no haya conexión */ }
    setSessionToast({ msg: 'Sesión cerrada', icon: '👋' });
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    localStorage.removeItem("barber_token");
    localStorage.removeItem("barbero");
    setTimeout(() => { setBarbero(null); setCitas([]); }, 700);
    clearInterval(intervalRef.current);
    clearInterval(progressRef.current);
  };
if (!barbero) {
    return (
      <>
        {sessionToast && (
          <div className="session-toast">{sessionToast.icon} {sessionToast.msg}</div>
        )}
        <LoginScreen onLogin={(b) => {
          localStorage.setItem("barber_token", AUTH_SESSION_MARKER);
          localStorage.setItem("barbero", JSON.stringify(b));
          setSessionToast({ msg: `Bienvenido, ${b.nombre.split(' ')[0]}`, icon: '✂️' });
          setBarbero(b);
        }} />
      </>
    );
  }

  const pendientes = citas.filter(c => c.estado === "PENDIENTE").length;
  const confirmadas = citas.filter(c => c.estado === "CONFIRMADA").length;
  const completadas = citas.filter(c => c.estado === "COMPLETADA").length;
  const ingresos = citas.filter(c => c.estado === "COMPLETADA")
    .reduce((s, c) => s + Number(c.venta?.total ?? c.servicios.reduce((x, sv) => x + (sv.servicio?.precio || 0), 0)), 0);

  const citasActivas = citas.filter(c => c.estado !== "CANCELADA");
  const agendaItems = [
    ...citasActivas.map(c => ({ tipo: "cita", hora: c.hora, cita: c })),
    ...(agenda?.horariosDisponibles || []).map(hora => ({ tipo: "libre", hora })),
    ...(agenda?.bloqueosHorario || []).map(bloqueo => ({ tipo: "bloqueo", hora: bloqueo.horaInicio, bloqueo })),
  ].sort((a, b) => a.hora.localeCompare(b.hora) || (a.tipo === "cita" ? -1 : 1));

  return (
    <>
     

      {/* TOPBAR */}
      <div className="screen staff-theme">
        <div className="topbar">
          <div className="topbar-left">
            <div className="topbar-brand">LA <span>FAMA</span></div>
            <div className="topbar-divider" />
            <div className="topbar-barbero">
              <div className="topbar-barbero-name">✂ {barbero.nombre}</div>
              <div className="topbar-barbero-esp">{barbero.especialidad}</div>
            </div>
            <div className="status-dot" title="Actualizando cada 30s" />
          </div>
          <div className="topbar-right">
            <div>
              <div className="topbar-clock">
                {clock.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </div>
              <div className="topbar-date">
                {clock.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}
              </div>
            </div>
            <button className="btn-logout" onClick={logout}>Salir</button>
          </div>
        </div>

        {/* TABS */}
        <div className="tabs-nav">
          <button
            className={`tab-btn ${activeTab === "citas" ? "active" : ""}`}
            onClick={() => setActiveTab("citas")}
          >
            <span className="staff-tab-icon" aria-hidden="true">📅</span><span className="staff-tab-label">Agenda</span>
          </button>
          <button
            className={`tab-btn ${activeTab === "catalogo" ? "active" : ""}`}
            onClick={() => setActiveTab("catalogo")}
          >
            <span className="staff-tab-icon" aria-hidden="true">✂️</span><span className="staff-tab-label">Cortes</span>
          </button>
        </div>

        {/* BANNER NOTIFICACIONES */}
        {activeTab === "citas" && <ReservationQr compact />}
        {activeTab === "citas" && ['idle', 'checking', 'unconfigured', 'denied', 'error'].includes(pushStatus) && (
          <div className="notif-banner">
            <span className="notif-banner-text">
              {pushStatus === 'unconfigured'
                ? 'Las notificaciones están listas en el panel, pero falta configurar las claves push del servidor.'
                : pushStatus === 'denied'
                  ? 'Las notificaciones están bloqueadas en el navegador. Permítelas desde los ajustes del sitio.'
                  : pushStatus === 'error'
                    ? 'No se pudieron activar las notificaciones. Revisa la conexión e inténtalo de nuevo.'
                    : 'Activa avisos en este dispositivo para enterarte de nuevas citas aunque la app esté en segundo plano.'}
            </span>
            {['idle', 'error'].includes(pushStatus) && <button className="btn-allow" onClick={requestNotifPermission}>Activar notificaciones</button>}
          </div>
        )}
        {activeTab === "citas" && pushStatus === 'active' && (
          <div className="notif-banner"><span className="notif-banner-text">🔔 Avisos de nuevas citas activos en este dispositivo.</span></div>
        )}

        {/* STATS */}
        {activeTab === "citas" && (
          <div className="stats-bar">
            <div className="stat-item">
              <div className="stat-num red">{citasActivas.length}</div>
              <div className="stat-lbl">Citas visibles</div>
            </div>
            <div className="stat-item">
              <div className="stat-num gold">{pendientes}</div>
              <div className="stat-lbl">Pendientes</div>
            </div>
            <div className="stat-item">
              <div className="stat-num" style={{ color: "var(--verde-claro)" }}>{confirmadas}</div>
              <div className="stat-lbl">Confirmadas</div>
            </div>
            <div className="stat-item">
              <div className="stat-num blue">{completadas}</div>
              <div className="stat-lbl">Completadas</div>
            </div>
            <div className="stat-item">
              <div className="stat-num" style={{ fontSize: 22, color: "var(--verde-claro)" }}>
                ${ingresos.toLocaleString("es-CO")}
              </div>
              <div className="stat-lbl">Ingresos registrados</div>
            </div>
          </div>
        )}

        {/* CONTENT */}
        <div className="content">
          {activeTab === "citas" && (
            <>
              <div className="content-header agenda-header">
                <div>
                  <div className="content-title">Agenda del día</div>
                  <div className="agenda-date-label">
                    {new Date(`${agendaDia}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  </div>
                </div>
                <div className="agenda-filters">
                  <label>Fecha<input aria-label="Fecha de agenda" type="date" value={agendaDia} onChange={e => setAgendaDia(e.target.value)} /></label>
                  <label>Servicio para ver espacios libres
                    <select value={servicioAgendaId} onChange={e => setServicioAgendaId(e.target.value)}>
                      {servicios.map(s => <option key={s.id} value={s.id}>{s.nombre} · {s.duracion} min</option>)}
                    </select>
                  </label>
                  <div className="refresh-info">
                    <span>Actualiza en {30 - Math.floor(refreshProgress * 30 / 100)}s</span>
                    <div className="refresh-bar"><div className="refresh-bar-fill" style={{ width: `${refreshProgress}%` }} /></div>
                  </div>
                </div>
              </div>

              {agendaError && agenda && (
                <div className="agenda-alert" role="status" aria-live="polite">
                  No se pudo actualizar la agenda. Se conserva la última información cargada.
                  <button type="button" onClick={() => loadCitas(barbero.id, true)}>Reintentar</button>
                </div>
              )}

              {citasCanceladas.length > 0 && (
                <div className="agenda-cancel-alert" role="status" aria-live="polite">
                  <strong>Turnos cancelados</strong>
                  <span>Estos espacios volvieron a quedar disponibles:</span>
                  {citasCanceladas.slice(0, 5).map(c => (
                    <div key={`cancelada-${c.id}`}>{c.usuario?.nombre || 'Cliente'} · {formatFechaCalendario(c.fecha)} · {c.hora}</div>
                  ))}
                </div>
              )}

              {agenda?.aceptaNuevasCitas === false && (
                <div className="agenda-alert" role="status">
                  Nuevas reservas pausadas. Las citas que ya tienes siguen en tu agenda.
                </div>
              )}

              {bloqueoError && <div className="agenda-alert" role="alert">{bloqueoError}</div>}

              {loading ? (
                <div className="loading"><div className="spinner" />Cargando agenda...</div>
              ) : agendaError && !agenda ? (
                <div className="agenda-load-error" role="alert">
                  <strong>No se pudo cargar el calendario</strong>
                  <span>{agendaError}</span>
                  <button type="button" className="btn-action" onClick={() => loadCitas(barbero.id, true)}>Reintentar</button>
                </div>
              ) : agenda?.cierreBarberia?.cerrado || agenda?.descanso?.diaCompleto || !agenda?.horario || agenda?.horario?.abierto === false ? (
                <div className="empty-state">
                  <div className="empty-icon">{agenda?.cierreBarberia?.cerrado ? "📅" : "🌙"}</div>
                  <div className="empty-title">{agenda?.cierreBarberia?.cerrado ? "Barbería cerrada" : agenda?.descanso?.diaCompleto ? "Día sin atención" : "Horario no configurado"}</div>
                  <p className="empty-sub">{agenda?.cierreBarberia?.motivo || agenda?.descanso?.motivo || "No hay horario de atención configurado para este día."}</p>
                </div>
              ) : agendaItems.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">✂️</div>
                  <div className="empty-title">Agenda libre</div>
                  <p className="empty-sub">No hay citas reservadas. Los horarios libres aparecerán al seleccionar un servicio.</p>
                </div>
              ) : (
                <>
                  <div className="agenda-summary">
                    <span>Atención {agenda?.horario?.apertura || "09:00"} – {agenda?.horario?.cierre || "21:00"}</span>
                    {agenda?.pausa && <span>Almuerzo {agenda.pausa.inicio} – {agenda.pausa.fin}</span>}
                    {agenda?.descanso?.horaInicio && <span>Bloqueo {agenda.descanso.horaInicio} – {agenda.descanso.horaFin}</span>}
                    {agenda?.bloqueosHorario?.length > 0 && <span>{agenda.bloqueosHorario.length} espacio(s) bloqueado(s)</span>}
                    <span>{citasActivas.length} citas</span>
                    <span>{agenda?.horariosDisponibles?.length || 0} inicios libres para {agenda?.servicio?.nombre || "el servicio elegido"}</span>
                  </div>
                  <div className="agenda-timeline">
                    {agendaItems.map((item) => {
                      if (item.tipo === "bloqueo") return (
                        <div className="agenda-entry agenda-entry-blocked" key={`bloqueo-${item.bloqueo.id}`}>
                          <div className="agenda-entry-time">
                            <span className="agenda-time-label">{item.bloqueo.horaInicio}</span>
                            {agenda?.barberosPuedenBloquearHorarios && <button type="button" role="switch" aria-checked="true" aria-label={`Habilitar turno de las ${item.bloqueo.horaInicio}`} title="Habilitar este turno" className="agenda-slot-control is-blocked" disabled={Boolean(bloqueoSaving)} onClick={() => quitarBloqueo(item.bloqueo.id)}>
                              <span className="agenda-slot-track"><span /></span><span className="agenda-slot-status">{bloqueoSaving === String(item.bloqueo.id) ? '…' : 'Bloqueado'}</span>
                            </button>}
                          </div>
                          <div className="agenda-entry-card" style={{ borderColor: 'rgba(192,57,43,.45)' }}>
                            <span className="agenda-entry-dot" style={{ background: 'var(--rojo)' }} />
                            <div><strong>Espacio bloqueado</strong><span>Hasta {item.bloqueo.horaFin}{item.bloqueo.motivo ? ` · ${item.bloqueo.motivo}` : ''}</span></div>
                          </div>
                        </div>
                      );
                      if (item.tipo === "libre") return (
                        <div className="agenda-entry agenda-entry-free" key={`free-${item.hora}`}>
                          <div className="agenda-entry-time">
                            <span className="agenda-time-label">{item.hora}</span>
                            {agenda?.barberosPuedenBloquearHorarios && <button type="button" role="switch" aria-checked="false" aria-label={`Bloquear turno de las ${item.hora}`} title="Bloquear este turno" className="agenda-slot-control is-available" disabled={Boolean(bloqueoSaving)} onClick={() => bloquearEspacio(item.hora)}>
                              <span className="agenda-slot-track"><span /></span><span className="agenda-slot-status">{bloqueoSaving === item.hora ? '…' : 'Disponible'}</span>
                            </button>}
                          </div>
                          <div className="agenda-entry-card">
                            <span className="agenda-entry-dot" />
                            <div><strong>Espacio libre</strong><span>Puede iniciar {agenda?.servicio?.nombre} · {agenda?.servicio?.duracion} min</span></div>
                            {!agenda?.barberosPuedenBloquearHorarios && <span className="agenda-entry-tag">DISPONIBLE</span>}
                          </div>
                        </div>
                      );

                      const c = item.cita;
                      const duracion = c.servicios?.reduce((sum, s) => sum + (s.servicio?.duracion || 0), 0) || 0;
                      const total = Number(c.venta?.total ?? c.servicios?.reduce((sum, s) => sum + (s.servicio?.precio || 0), 0) ?? 0);
                      const esNueva = nuevasCitas.has(c.id);
                      return (
                        <div className={`agenda-entry agenda-entry-booked agenda-entry-status-${String(c.estado || '').toLowerCase()} ${esNueva ? "agenda-entry-new" : ""}`} key={`cita-${c.id}`}>
                          <div className="agenda-entry-time">{c.hora}</div>
                          <div className="agenda-entry-card">
                            <span className="agenda-entry-dot" />
                            <div className="agenda-entry-details">
                              <strong>{c.usuario?.nombre || "Cliente"}{esNueva && <em> · NUEVA</em>}</strong>
                              <span>{c.servicios?.map(s => s.servicio?.nombre).join(" + ")} · {duracion} min</span>
                              {c.usuario?.telefonoParcial && <span>Celular: {c.usuario.telefonoParcial}</span>}
                              {c.nota && <span className="agenda-note">Nota: {c.nota}</span>}
                            </div>
                            <div className="agenda-entry-actions">
                              <span className={`badge badge-${c.estado}`}>{c.estado}</span>
                              {c.estado !== "NO_ASISTIO" && <strong>${total.toLocaleString("es-CO")}</strong>}
                              {c.estado === "NO_ASISTIO" && <strong className="agenda-no-show-zero">Sin cobro</strong>}
                              {c.estado === "PENDIENTE" && <button className="btn-action btn-completar" onClick={() => cambiarEstado(c.id, "CONFIRMADA")}>Confirmar</button>}
                              {c.estado === "CONFIRMADA" && <button className="btn-action btn-completar" onClick={() => abrirFinalizarCita(c)}>✓ Completar</button>}
                              {puedeMarcarInasistencia(c, clock.getTime()) && <button className="btn-action btn-no-asistio" onClick={() => { setCitaParaInasistencia(c); setComentarioInasistencia(""); setErrorInasistencia(""); }}>No asistió</button>}
                            </div>
                          </div>
                          {c.notaNoAsistencia && <div className="agenda-no-show-note">Observación de inasistencia: {c.notaNoAsistencia}</div>}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}

          {activeTab === "catalogo" && (
            <>
              <div className="content-header">
                <div>
                  <div className="content-title">Estilos de cortes</div>
                  <p className="cortes-catalogo-help">Aquí aparecen los estilos que el administrador cargue para el equipo.</p>
                </div>
              </div>

              {estilosCortes.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-title">Aún no hay estilos cargados</div>
                  <p className="empty-sub">El administrador puede agregar las referencias desde su panel.</p>
                </div>
              ) : (
                <div className="catalogo-grid">
                  {estilosCortes.map(estilo => (
                    <div key={estilo.id} className="corte-card">
                      <div
                        className="corte-imagen"
                        onClick={() => estilo.imagen && setZoomItem({
                          img: getImageUrl(estilo.imagen),
                          title: estilo.nombre,
                          sub: estilo.categoria || 'Referencia de corte',
                          desc: estilo.descripcion,
                        })}
                        style={estilo.imagen ? {
                          backgroundImage: `url(${getImageUrl(estilo.imagen)})`
                        } : {}}
                      >
                        {!estilo.imagen && '✂️'}
                      </div>

                      <div className="corte-content">
                        {estilo.categoria && <span className="corte-categoria">{estilo.categoria}</span>}
                        <h3 className="corte-nombre">{estilo.nombre}</h3>
                        {estilo.descripcion && <p className="corte-descripcion">{estilo.descripcion}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {citaParaFinalizar && (
        <div className="barber-extra-overlay" onClick={() => !finalizandoCita && setCitaParaFinalizar(null)}>
          <section className="barber-extra-modal" role="dialog" aria-modal="true" aria-labelledby="barber-extra-title" onClick={e => e.stopPropagation()}>
            <button className="barber-extra-close" type="button" onClick={() => setCitaParaFinalizar(null)} disabled={finalizandoCita}>×</button>
            <div className="barber-extra-eyebrow">CIERRE DEL TURNO</div>
            <h2 id="barber-extra-title">¿Qué adicionales realizaste?</h2>
            <p className="barber-extra-help">Selecciona los servicios extra para sumarlos a la cuenta de {citaParaFinalizar.usuario?.nombre || "tu cliente"}. Si no agregaste nada, continúa sin seleccionar.</p>
            <div className="barber-extra-list">
              {serviciosAdicionales.map(item => {
                const seleccionado = adicionalesSeleccionados.includes(item.id);
                return <label key={item.id} className={`barber-extra-option ${seleccionado ? "selected" : ""}`}>
                  <input
                    type="checkbox"
                    checked={seleccionado}
                    onChange={e => setAdicionalesSeleccionados(actual => e.target.checked ? [...actual, item.id] : actual.filter(id => id !== item.id))}
                  />
                  <span className="barber-extra-option-copy"><strong>{item.nombre}</strong>{item.descripcion && <small>{item.descripcion}</small>}</span>
                  <strong className="barber-extra-price">${Number(item.precio).toLocaleString("es-CO")}</strong>
                </label>;
              })}
              {errorAdicionales && <div className="barber-extra-empty" role="alert">{errorAdicionales} No finalices todavía: vuelve a cargar la lista antes de cerrar el turno. <button type="button" className="btn-action" onClick={cargarAdicionales}>Reintentar</button></div>}
              {!errorAdicionales && !serviciosAdicionales.length && <div className="barber-extra-empty">No hay adicionales activos. Puedes completar el turno; el admin los configura en Servicios → Adicionales al turno.</div>}
            </div>
            {(() => {
              const adicionalTotal = serviciosAdicionales.filter(item => adicionalesSeleccionados.includes(item.id)).reduce((sum, item) => sum + Number(item.precio), 0);
              const servicioTotal = citaParaFinalizar.servicios?.reduce((sum, item) => sum + Number(item.servicio?.precio || 0), 0) || 0;
              return <div className="barber-extra-totals">
                <div><span>Servicios agendados</span><strong>${servicioTotal.toLocaleString("es-CO")}</strong></div>
                <div><span>Adicionales</span><strong>${adicionalTotal.toLocaleString("es-CO")}</strong></div>
                <div className="barber-extra-grand-total"><span>Total del turno</span><strong>${(servicioTotal + adicionalTotal).toLocaleString("es-CO")}</strong></div>
              </div>;
            })()}
            {errorFinalizar && <div className="agenda-alert" role="alert">{errorFinalizar}</div>}
            <div className="barber-extra-actions">
              <button type="button" className="btn-action barber-modal-back" onClick={() => setCitaParaFinalizar(null)} disabled={finalizandoCita}>Volver</button>
              <button type="button" className="btn-action btn-completar" onClick={finalizarCita} disabled={finalizandoCita || Boolean(errorAdicionales)}>{finalizandoCita ? "Guardando…" : "Finalizar cita"}</button>
            </div>
          </section>
        </div>
      )}

      {citaParaInasistencia && (
        <div className="barber-extra-overlay" onClick={() => !guardandoInasistencia && setCitaParaInasistencia(null)}>
          <section className="barber-extra-modal barber-no-show-modal" role="dialog" aria-modal="true" aria-labelledby="barber-no-show-title" onClick={e => e.stopPropagation()}>
            <button className="barber-extra-close" type="button" onClick={() => setCitaParaInasistencia(null)} disabled={guardandoInasistencia}>×</button>
            <div className="barber-extra-eyebrow">REGISTRO DE INASISTENCIA</div>
            <h2 id="barber-no-show-title">¿El cliente no llegó?</h2>
            <p className="barber-extra-help">La cita quedará marcada en rojo y no generará cobro. Agrega una observación breve para administración y recepción.</p>
            <label className="barber-no-show-label" htmlFor="barber-no-show-comment">Comentario obligatorio</label>
            <textarea id="barber-no-show-comment" className="barber-no-show-textarea" value={comentarioInasistencia} onChange={e => setComentarioInasistencia(e.target.value.slice(0, 500))} minLength={5} maxLength={500} placeholder="Ej.: Se esperó 15 minutos; no se presentó ni respondió al contacto." rows={4} />
            <div className="barber-no-show-counter">{comentarioInasistencia.trim().length}/500 · mínimo 5 caracteres</div>
            {errorInasistencia && <div className="agenda-alert" role="alert">{errorInasistencia}</div>}
            <div className="barber-extra-actions">
              <button type="button" className="btn-action barber-modal-back" onClick={() => setCitaParaInasistencia(null)} disabled={guardandoInasistencia}>Volver</button>
              <button type="button" className="btn-action btn-no-asistio" onClick={registrarInasistencia} disabled={guardandoInasistencia || comentarioInasistencia.trim().length < 5}>{guardandoInasistencia ? "Guardando…" : "Registrar no asistió"}</button>
            </div>
          </section>
        </div>
      )}

      {/* TOASTS */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className="toast">
            <div className="toast-header">
              <span className="toast-title">{t.title}</span>
              <button className="toast-close" onClick={() => removeToast(t.id)}>✕</button>
            </div>
            <div className="toast-body">{t.cita.usuario?.nombre}</div>
            <div className="toast-sub">
              {t.cita.hora} · {t.cita.servicios?.map(s => s.servicio?.nombre).join(", ")}
            </div>
          </div>
        ))}
      </div>

      <ImageZoomModal item={zoomItem} onClose={() => setZoomItem(null)} />
    </>
  );
}
