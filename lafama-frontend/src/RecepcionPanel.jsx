import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { API, AUTH_SESSION_MARKER } from "./services/api";

const formatPrecio = (p) => '$' + Number(p).toLocaleString('es-CO');
const fechaHoyBogota = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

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

const IconTijeras = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" />
    <line x1="20" y1="4" x2="8.12" y2="15.88" /><line x1="14.47" y1="14.48" x2="20" y2="20" />
    <line x1="8.12" y1="8.12" x2="12" y2="12" />
  </svg>
);

export default function RecepcionPanel() {
  const [token, setToken] = useState(localStorage.getItem('recepcion_token') || null);
  const [usuario, setUsuario] = useState(() => {
    const guardado = localStorage.getItem('recepcion_usuario');
    return guardado ? JSON.parse(guardado) : null;
  });
  const [tab, setTab] = useState('agenda');

  useEffect(() => {
    document.querySelector('.rp-content')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [tab]);
  const [agenda, setAgenda] = useState([]);
  const [cierreDelDia, setCierreDelDia] = useState(false);
  const [pendientes, setPendientes] = useState([]);
  const [caja, setCaja] = useState(null);
  const [productos, setProductos] = useState([]);
  const [barberos, setBarberos] = useState([]);
  const [servicios, setServicios] = useState([]);
  const [servicioAgendaId, setServicioAgendaId] = useState('');
  const [disponibilidadPorBarbero, setDisponibilidadPorBarbero] = useState({});
  const [errorDisponibilidad, setErrorDisponibilidad] = useState('');
  const [cobrandoId, setCobrandoId] = useState(null);
  const [extras, setExtras] = useState([]);
  const [metodoPago, setMetodoPago] = useState('EFECTIVO');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkInData, setWalkInData] = useState({ clienteNombre: '', clienteTelefono: '', barberoId: '', servicioIds: [], fecha: fechaHoyBogota(), hora: '', permitirSobrecupo: false });
  const [walkInSlots, setWalkInSlots] = useState([]);
  const [walkInSlotsLoading, setWalkInSlotsLoading] = useState(false);
  const [walkInSlotsError, setWalkInSlotsError] = useState('');
  const [cambiandoEstadoId, setCambiandoEstadoId] = useState(null);
  const [fechaAgenda, setFechaAgenda] = useState(() => {
    return fechaHoyBogota();
  });
  const prevAgendaRef = useRef([]);
  const prevSeguimientoRef = useRef(null);
  const primeraCargaRef = useRef(true);
  const disponibilidadRequestRef = useRef(0);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }), [token]);

  const mostrarToast = useCallback((msg, type = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const cargarDatos = useCallback(async () => {
    setLoading(true);
    try {
      const [resAgenda, resPendientes, resCaja, resProductos, resBarberos, resServicios, resSeguimiento, resCierre] = await Promise.all([
        fetch(`${API}/citas/hoy?fecha=${fechaAgenda}`, { headers }),
        fetch(`${API}/ventas/pendientes`, { headers }),
        fetch(`${API}/ventas/caja-del-dia`, { headers }),
        fetch(`${API}/productos`),
        fetch(`${API}/barberos`),
        fetch(`${API}/servicios`),
        fetch(`${API}/citas/activas`, { headers }),
        fetch(`${API}/configuracion/cierres/fecha/${fechaAgenda}`),
      ]);
      if (resAgenda.status === 401 || resAgenda.status === 403) {
        localStorage.removeItem('recepcion_token');
        localStorage.removeItem('recepcion_usuario');
        setToken(null);
        return;
      }
      const dataAgenda = await resAgenda.json();
      const seguimiento = resSeguimiento.ok ? await resSeguimiento.json() : [];
      const cierreInfo = resCierre.ok ? await resCierre.json() : { cerrado: false };

      // Solo avisamos de citas nuevas cuando estamos viendo el día de hoy,
      // ya que es el único día donde "nueva cita" tiene sentido operativo.
      const esHoy = fechaAgenda === fechaHoyBogota();
      if (!primeraCargaRef.current) {
        const prevIds = new Set(prevAgendaRef.current.map(c => c.id));
        const anteriores = new Map(prevAgendaRef.current.map(c => [c.id, c]));
        const nuevas = esHoy ? dataAgenda.filter(c => !prevIds.has(c.id)) : [];
        const canceladas = dataAgenda.filter(c => anteriores.has(c.id) && anteriores.get(c.id).estado !== 'CANCELADA' && c.estado === 'CANCELADA');
        const inasistencias = dataAgenda.filter(c => anteriores.has(c.id) && ['PENDIENTE', 'CONFIRMADA'].includes(anteriores.get(c.id).estado) && c.estado === 'NO_ASISTIO');
        if (nuevas.length > 0) {
          playNotificationSound();
          nuevas.forEach(c => mostrarToast(`Nueva cita: ${c.usuario?.nombre} · ${c.hora} · ${c.barbero?.nombre}`));
        }
        if (canceladas.length > 0) {
          playNotificationSound();
          canceladas.forEach(c => mostrarToast(`Cita cancelada: ${c.usuario?.nombre} · ${c.hora} · ${c.barbero?.nombre}`, 'error'));
        }
        if (inasistencias.length > 0) {
          playNotificationSound();
          inasistencias.forEach(c => mostrarToast(`No asistió: ${c.usuario?.nombre} · ${c.hora} · ${c.barbero?.nombre}`, 'error'));
        }
        const prevActivas = new Map((prevSeguimientoRef.current || []).map(c => [c.id, c]));
        const reprogramadas = seguimiento.filter(c => {
          const anterior = prevActivas.get(c.id);
          return anterior && (String(anterior.fecha).slice(0, 10) !== String(c.fecha).slice(0, 10) || anterior.hora !== c.hora);
        });
        reprogramadas.slice(0, 3).forEach(c => {
          playNotificationSound();
          mostrarToast(`Cita reprogramada: ${c.usuario?.nombre} · ${String(c.fecha).slice(0, 10)} · ${c.hora} · ${c.barbero?.nombre}`);
        });
      }
      prevAgendaRef.current = dataAgenda;
      prevSeguimientoRef.current = seguimiento;
      primeraCargaRef.current = false;

      setAgenda(dataAgenda);
      setCierreDelDia({ fecha: fechaAgenda, cerrado: Boolean(cierreInfo.cerrado) });
      setPendientes(await resPendientes.json());
      setCaja(await resCaja.json());
      setProductos(await resProductos.json());
      const barberosActualizados = await resBarberos.json();
      setBarberos(prev => prev.length === barberosActualizados.length
        && prev.every((barbero, index) => barbero.id === barberosActualizados[index]?.id
          && barbero.nombre === barberosActualizados[index]?.nombre
          && barbero.especialidad === barberosActualizados[index]?.especialidad
          && barbero.activo === barberosActualizados[index]?.activo)
        ? prev
        : barberosActualizados);
      setServicios(await resServicios.json());
    } catch {
      mostrarToast('Error cargando datos', 'error');
    } finally {
      setLoading(false);
    }
  }, [fechaAgenda, headers, mostrarToast]);

  useEffect(() => {
    primeraCargaRef.current = true;
    // La agenda se consulta al iniciar y luego se refresca en segundo plano.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (token) cargarDatos();
    const intervalo = setInterval(() => { if (token) cargarDatos(); }, 15000);
    return () => clearInterval(intervalo);
  }, [token, fechaAgenda, cargarDatos]);

  const servicioDisponibilidadId = servicioAgendaId || String(servicios[0]?.id || '');
  const agendaDisponibilidadKey = agenda.map(cita => `${cita.id}:${cita.estado}:${cita.hora}:${cita.barberoId}`).join('|');
  useEffect(() => {
    if (!token || !barberos.length || !servicioDisponibilidadId) {
      disponibilidadRequestRef.current += 1;
      return undefined;
    }
    const requestId = ++disponibilidadRequestRef.current;
    const params = new URLSearchParams({ fecha: fechaAgenda, servicioIds: servicioDisponibilidadId });
    Promise.all(barberos.map(async barbero => {
      try {
        const response = await fetch(`${API}/citas/slots-disponibles?barberoId=${barbero.id}&${params.toString()}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'No se pudo consultar disponibilidad');
        return [barbero.id, { horariosDisponibles: data, fechaConsulta: fechaAgenda, servicioConsulta: servicioDisponibilidadId }, null];
      } catch (error) {
        return [barbero.id, { fechaConsulta: fechaAgenda, servicioConsulta: servicioDisponibilidadId }, error.message || 'No se pudo consultar disponibilidad'];
      }
    })).then(resultados => {
      if (requestId !== disponibilidadRequestRef.current) return;
      const disponibilidad = Object.fromEntries(resultados.map(([id, data, error]) => [id, { ...data, error }]));
      setDisponibilidadPorBarbero(disponibilidad);
      setErrorDisponibilidad(resultados.some(([, , error]) => error)
        ? 'No se pudo actualizar la disponibilidad de uno o más barberos.'
        : '');
    });
    return () => { disponibilidadRequestRef.current += 1; };
  }, [token, barberos, fechaAgenda, servicioDisponibilidadId, agendaDisponibilidadKey]);

  const walkInServiceIds = walkInData.servicioIds.map(Number).sort((a, b) => a - b).join(',');
  useEffect(() => {
    if (!showWalkIn || !walkInData.barberoId || !walkInServiceIds) return undefined;

    const controller = new AbortController();
    const params = new URLSearchParams({ fecha: walkInData.fecha, servicioIds: walkInServiceIds });
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return null;
      setWalkInSlots([]);
      setWalkInSlotsLoading(true);
      setWalkInSlotsError('');
      return fetch(`${API}/citas/slots-disponibles?barberoId=${walkInData.barberoId}&${params}`, { signal: controller.signal });
    })
      .then(async response => {
        if (!response) return;
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'No se pudo consultar la disponibilidad');
        if (!Array.isArray(data)) throw new Error('La respuesta de disponibilidad no es válida');
        setWalkInSlots(data);
      })
      .catch(error => {
        if (error.name !== 'AbortError') setWalkInSlotsError(error.message || 'No se pudo consultar la disponibilidad');
      })
      .finally(() => {
        if (!controller.signal.aborted) setWalkInSlotsLoading(false);
      });

    return () => controller.abort();
  }, [showWalkIn, walkInData.barberoId, walkInData.fecha, walkInServiceIds]);

  const cambiarEstadoCita = async (citaId, estado) => {
    setCambiandoEstadoId(citaId);
    try {
      const res = await fetch(`${API}/citas/${citaId}/estado`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ estado }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      mostrarToast(estado === 'CONFIRMADA' ? 'Cita confirmada' : 'Cita finalizada, ya está lista para cobrar');
      cargarDatos();
    } catch (e) {
      mostrarToast(e.message || 'Error al actualizar', 'error');
    } finally {
      setCambiandoEstadoId(null);
    }
  };

  const abrirCobro = (venta) => {
    setCobrandoId(venta.id);
    setExtras([]);
    setMetodoPago('EFECTIVO');
  };

  const agregarExtra = () => setExtras([...extras, { descripcion: '', precio: 0 }]);
  const actualizarExtra = (i, campo, valor) => {
    const copia = [...extras];
    copia[i][campo] = campo === 'precio' ? Number(valor) : valor;
    setExtras(copia);
  };
  const quitarExtra = (i) => setExtras(extras.filter((_, idx) => idx !== i));

  const confirmarCobro = async () => {
    try {
      const res = await fetch(`${API}/ventas/${cobrandoId}/cobrar`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ metodoPago, extras: extras.filter(e => e.descripcion && e.precio > 0) }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      mostrarToast('Cobro registrado');
      setCobrandoId(null);
      cargarDatos();
    } catch (e) {
      mostrarToast(e.message || 'Error al cobrar', 'error');
    }
  };

  const [carritoProductos, setCarritoProductos] = useState([]);
  const [metodoPagoProducto, setMetodoPagoProducto] = useState('EFECTIVO');

  const agregarAlCarrito = (producto) => {
    const existe = carritoProductos.find(p => p.productoId === producto.id);
    if (existe) {
      setCarritoProductos(carritoProductos.map(p =>
        p.productoId === producto.id ? { ...p, cantidad: p.cantidad + 1 } : p
      ));
    } else {
      setCarritoProductos([...carritoProductos, {
        productoId: producto.id, nombre: producto.nombre, precio: producto.precio, cantidad: 1
      }]);
    }
  };

  const quitarDelCarrito = (productoId) =>
    setCarritoProductos(carritoProductos.filter(p => p.productoId !== productoId));

  const totalCarrito = carritoProductos.reduce((sum, p) => sum + p.precio * p.cantidad, 0);

  const confirmarVentaProductos = async () => {
    try {
      const res = await fetch(`${API}/ventas/productos`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          metodoPago: metodoPagoProducto,
          productos: carritoProductos.map(p => ({ productoId: p.productoId, cantidad: p.cantidad })),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      mostrarToast('Venta de producto registrada');
      setCarritoProductos([]);
      cargarDatos();
    } catch (e) {
      mostrarToast(e.message || 'Error al vender', 'error');
    }
  };

  const toggleServicioWalkIn = (id) => {
    setWalkInSlots([]);
    setWalkInSlotsLoading(false);
    setWalkInSlotsError('');
    setWalkInData(w => ({
      ...w,
      servicioIds: w.servicioIds.includes(id) ? w.servicioIds.filter(x => x !== id) : [...w.servicioIds, id],
      hora: '',
      permitirSobrecupo: false,
    }));
  };

  const registrarWalkIn = async () => {
    if (!walkInData.clienteTelefono) { mostrarToast('El teléfono del cliente es requerido', 'error'); return; }
    if (!walkInData.barberoId) { mostrarToast('Elige un barbero', 'error'); return; }
    if (!walkInData.servicioIds.length) { mostrarToast('Elige al menos un servicio', 'error'); return; }
    if (!walkInData.fecha || !walkInData.hora) { mostrarToast('Selecciona una fecha y una hora', 'error'); return; }
    if (!walkInSlots.includes(walkInData.hora) && !walkInData.permitirSobrecupo) { mostrarToast('El horario está ocupado. Autoriza el sobrecupo para continuar.', 'error'); return; }
    try {
      const res = await fetch(`${API}/citas/walk-in`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...walkInData, barberoId: Number(walkInData.barberoId) }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      mostrarToast(`Cita registrada para ${walkInData.fecha} a las ${walkInData.hora}`);
      setShowWalkIn(false);
      setWalkInData({ clienteNombre: '', clienteTelefono: '', barberoId: '', servicioIds: [], fecha: fechaHoyBogota(), hora: '', permitirSobrecupo: false });
      cargarDatos();
    } catch (e) {
      mostrarToast(e.message || 'Error al registrar', 'error');
    }
  };

  const login = async (email, password) => {
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error de login');
      if (data.usuario.rol !== 'ADMIN' && data.usuario.rol !== 'RECEPCION') {
        await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'same-origin' });
        throw new Error('Esta cuenta no tiene acceso al panel de recepción');
      }
      localStorage.setItem('recepcion_token', AUTH_SESSION_MARKER);
      localStorage.setItem('recepcion_usuario', JSON.stringify(data.usuario));
      setToken(AUTH_SESSION_MARKER);
      setUsuario(data.usuario);
      mostrarToast(`Bienvenido, ${data.usuario.nombre.split(' ')[0]}`);
    } catch (e) {
      mostrarToast(e.message, 'error');
    }
  };

  const salir = () => {
    mostrarToast('Sesión cerrada');
    fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    localStorage.removeItem('recepcion_token');
    localStorage.removeItem('recepcion_usuario');
    setTimeout(() => { setToken(null); setUsuario(null); }, 600);
  };

  if (!token) {
    return <LoginRecepcion onLogin={login} />;
  }

  const cobrando = pendientes.find(v => v.id === cobrandoId);
  const totalExtras = extras.reduce((sum, e) => sum + (Number(e.precio) || 0), 0);
  const agendasPorBarbero = barberos.map(barbero => ({
    barbero,
    citas: agenda.filter(cita => Number(cita.barberoId) === Number(barbero.id)).sort((a, b) => String(a.hora).localeCompare(String(b.hora))),
    disponibilidad: disponibilidadPorBarbero[barbero.id],
  }));
  const citasSinBarbero = agenda.filter(cita => !cita.barberoId).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));

  return (
    <div className="rp-layout staff-theme">
      <style>{estilos}</style>

      <header className="rp-topbar">
        <div className="rp-brand-wrap">
          <span className="rp-icon"><IconTijeras /></span>
          <div className="rp-brand">LA <span>FAMA</span> · RECEPCIÓN</div>
        </div>
        <div className="rp-topbar-right">
          <div className="rp-usuario">
            <span className="rp-usuario-avatar">{usuario?.nombre?.charAt(0).toUpperCase() || 'R'}</span>
            <span className="rp-usuario-nombre">{usuario?.nombre || 'Recepción'}</span>
          </div>
          <button className="rp-logout" onClick={salir}>SALIR</button>
        </div>
      </header>

      <div className="rp-stats">
        <div className="rp-stat">
          <span className="rp-stat-label">Citas del día</span>
          <span className="rp-stat-value">{agenda.length}</span>
        </div>
        <div className="rp-stat">
          <span className="rp-stat-label">Por cobrar</span>
          <span className="rp-stat-value rp-stat-warn">{pendientes.length}</span>
        </div>
        <div className="rp-stat">
          <span className="rp-stat-label">Caja de hoy</span>
          <span className="rp-stat-value rp-stat-ok">{caja ? formatPrecio(caja.totalGeneral) : '—'}</span>
        </div>
        <div className="rp-stat">
          <span className="rp-stat-label">Completadas</span>
          <span className="rp-stat-value">{agenda.filter(c => c.estado === 'COMPLETADA').length}/{agenda.length}</span>
        </div>
      </div>

      <nav className="rp-tabs">
        <button className={`rp-tab ${tab === 'agenda' ? 'active' : ''}`} onClick={() => setTab('agenda')}>
          <span className="staff-tab-icon" aria-hidden="true">📅</span><span>Agenda</span> {agenda.length > 0 && <span className="rp-badge">{agenda.length}</span>}
        </button>
        <button className={`rp-tab ${tab === 'pendientes' ? 'active' : ''}`} onClick={() => setTab('pendientes')}>
          <span className="staff-tab-icon" aria-hidden="true">💳</span><span>Cobros</span> {pendientes.length > 0 && <span className="rp-badge">{pendientes.length}</span>}
        </button>
        <button className={`rp-tab ${tab === 'productos' ? 'active' : ''}`} onClick={() => setTab('productos')}><span className="staff-tab-icon" aria-hidden="true">🛍️</span><span>Productos</span></button>
        <button className={`rp-tab ${tab === 'caja' ? 'active' : ''}`} onClick={() => setTab('caja')}><span className="staff-tab-icon" aria-hidden="true">▣</span><span>Caja</span></button>
      </nav>
      <div className="rp-walkin-toolbar">
        <button className="rp-btn-cobrar rp-btn-walkin" onClick={() => { setWalkInSlots([]); setWalkInSlotsLoading(false); setWalkInSlotsError(''); setWalkInData(w => ({ ...w, fecha: fechaHoyBogota(), hora: '', permitirSobrecupo: false })); setShowWalkIn(true); }} aria-label="Agendar cliente sin cita" title="Agendar cliente sin cita"><span aria-hidden="true">＋</span><span className="rp-walkin-label">Agendar sin cita</span></button>
      </div>

      <main className="rp-content">
        {tab === 'agenda' && (
          <div className="rp-agenda">
            <div className="rp-agenda-heading">
              <div><span className="rp-agenda-eyebrow">OPERACIÓN DEL DÍA</span><h1>Agenda de barberos</h1><p>Controla las citas de todo el equipo desde una sola vista.</p></div>
              <div className="rp-agenda-overview"><span><strong>{barberos.length}</strong> barberos</span><span><strong>{agenda.length}</strong> citas</span></div>
            </div>
            <div className="rp-agenda-toolbar">
              <label className="rp-agenda-filter" htmlFor="rp-agenda-date">Fecha de agenda<input id="rp-agenda-date" type="date" value={fechaAgenda} onChange={e => setFechaAgenda(e.target.value)} /></label>
              <label className="rp-agenda-filter" htmlFor="rp-agenda-service">Disponibilidad para<select id="rp-agenda-service" value={servicioDisponibilidadId} onChange={e => setServicioAgendaId(e.target.value)} disabled={!servicios.length}>
                {servicios.length === 0 && <option value="">Sin servicios activos</option>}
                {servicios.map(servicio => <option key={servicio.id} value={servicio.id}>{servicio.nombre} · {servicio.duracion} min</option>)}
              </select></label>
              <button className="rp-btn-secundario" onClick={() => setFechaAgenda(fechaHoyBogota())}>Hoy</button>
            </div>
            {errorDisponibilidad && <p className="rp-disponibilidad-alert" role="status">{errorDisponibilidad}</p>}
            {cierreDelDia?.fecha === fechaAgenda && cierreDelDia.cerrado && <div role="status" style={{ margin: '0 0 18px', padding: '14px 18px', border: '1px solid rgba(192,57,43,.45)', borderLeft: '4px solid #c0392b', borderRadius: 8, color: '#f0ece4', background: 'rgba(192,57,43,.12)' }}>📅 La barbería está cerrada en esta fecha. No se pueden agendar citas.</div>}
            {agenda.length === 0 && !loading && barberos.length === 0 && <p className="rp-empty">No hay citas agendadas para este día.</p>}
            {loading && <p className="rp-empty">Actualizando las agendas…</p>}
            {(barberos.length > 0 || citasSinBarbero.length > 0) && (
              <div className="rp-agenda-board" aria-label="Agendas de todos los barberos">
                {agendasPorBarbero.map(({ barbero, citas, disponibilidad }) => (
                  <section className="rp-barbero-agenda" key={barbero.id}>
                    <header className="rp-barbero-agenda-head">
                      <span className="rp-barbero-avatar">{barbero.nombre?.charAt(0)?.toUpperCase() || 'B'}</span>
                      <div><strong>{barbero.nombre}</strong><span>{barbero.especialidad || 'Barbero'}</span></div>
                      <span className="rp-barbero-count">{citas.length} {citas.length === 1 ? 'cita' : 'citas'}</span>
                    </header>
                    <div className="rp-barbero-agenda-list">
                      {citas.length === 0 && <p className="rp-agenda-empty">Sin citas para esta fecha</p>}
                      {citas.map(c => (
                        <article className={`rp-agenda-cita rp-agenda-cita-${String(c.estado).toLowerCase()}`} key={c.id}>
                          <div className="rp-agenda-cita-top"><time>{c.hora}</time><span className={`rp-estado rp-estado-${c.estado.toLowerCase()}`}>{c.estado === 'NO_ASISTIO' ? 'NO ASISTIÓ' : c.estado}</span></div>
                          <strong className="rp-agenda-cliente">{c.usuario?.nombre || 'Cliente'}</strong>
                          {c.usuario?.telefono && <span className="rp-agenda-cliente-tel">Celular: {c.usuario.telefono}</span>}
                          <span className="rp-agenda-servicio">{c.servicios.map(cs => cs.servicio.nombre).join(', ')}</span>
                          {c.notaNoAsistencia && <span className="rp-td-sub rp-no-show-note">{c.notaNoAsistencia}</span>}
                          <div className="rp-agenda-cita-action">
                            {c.estado === 'PENDIENTE' && <button className="rp-btn-mini" disabled={cambiandoEstadoId === c.id} onClick={() => cambiarEstadoCita(c.id, 'CONFIRMADA')}>Confirmar</button>}
                            {c.estado === 'CONFIRMADA' && <button className="rp-btn-mini rp-btn-mini-ok" disabled={cambiandoEstadoId === c.id} onClick={() => cambiarEstadoCita(c.id, 'COMPLETADA')}>Finalizar</button>}
                          </div>
                        </article>
                      ))}
                    </div>
                    <section className="rp-agenda-slots" aria-label={`Disponibilidad de ${barbero.nombre}`}>
                      <header className="rp-agenda-slots-head"><div><strong>Espacios libres</strong><span>{servicios.find(s => String(s.id) === servicioDisponibilidadId)?.nombre || 'Servicio seleccionado'}</span></div><b>{disponibilidad?.horariosDisponibles?.length ?? '—'}</b></header>
                      {disponibilidad?.fechaConsulta === fechaAgenda && disponibilidad?.servicioConsulta === servicioDisponibilidadId ? (
                        disponibilidad.error ? <p className="rp-slots-message">No se pudo consultar la disponibilidad.</p>
                          : disponibilidad.horariosDisponibles?.length ? <div className="rp-slot-list">{disponibilidad.horariosDisponibles.map(hora => <span className="rp-slot-chip" key={hora}>{hora}</span>)}</div>
                            : <p className="rp-slots-message">Sin turnos disponibles para este servicio y fecha.</p>
                      ) : servicioDisponibilidadId ? <p className="rp-slots-message">Consultando horarios…</p> : <p className="rp-slots-message">Selecciona un servicio para ver los horarios.</p>}
                    </section>
                  </section>
                ))}
                {citasSinBarbero.length > 0 && (
                  <section className="rp-barbero-agenda rp-barbero-agenda-unassigned">
                    <header className="rp-barbero-agenda-head"><span className="rp-barbero-avatar">?</span><div><strong>Sin asignar</strong><span>Requiere gestión</span></div><span className="rp-barbero-count">{citasSinBarbero.length}</span></header>
                    <div className="rp-barbero-agenda-list">{citasSinBarbero.map(c => <article className="rp-agenda-cita" key={c.id}><div className="rp-agenda-cita-top"><time>{c.hora}</time><span className={`rp-estado rp-estado-${c.estado.toLowerCase()}`}>{c.estado}</span></div><strong className="rp-agenda-cliente">{c.usuario?.nombre || 'Cliente'}</strong><span className="rp-agenda-servicio">{c.servicios.map(cs => cs.servicio.nombre).join(', ')}</span></article>)}</div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'pendientes' && (
          <div className="rp-grid">
            {pendientes.length === 0 && !loading && <p className="rp-empty">No hay citas pendientes de cobro.</p>}
            {pendientes.map(v => (
              <div key={v.id} className="rp-card">
                <div className="rp-card-head">
                  <strong>{v.cita?.usuario?.nombre}</strong>
                  <span>{v.cita?.barbero?.nombre}</span>
                </div>
                <ul className="rp-servicios">
                  {v.cita?.servicios.map(cs => (
                    <li key={cs.servicio.id}>{cs.servicio.nombre} — {formatPrecio(cs.servicio.precio)}</li>
                  ))}
                </ul>
                <div className="rp-total">{formatPrecio(v.subtotalServicios)}</div>
                <button className="rp-btn-cobrar" onClick={() => abrirCobro(v)}>Cobrar</button>
              </div>
            ))}
          </div>
        )}

        {tab === 'productos' && (
          <div className="rp-productos-layout">
            <div className="rp-productos-grid">
              {productos.map(p => (
                <button key={p.id} className="rp-producto-card" onClick={() => agregarAlCarrito(p)} disabled={p.stock <= 0}>
                  <span>{p.nombre}</span>
                  <span className="rp-producto-precio">{formatPrecio(p.precio)}</span>
                  <span className="rp-producto-stock">{p.stock > 0 ? `Stock: ${p.stock}` : 'Sin stock'}</span>
                </button>
              ))}
            </div>
            <aside className="rp-carrito">
              <h3>Carrito</h3>
              {carritoProductos.length === 0 && <p className="rp-empty">Agrega productos de la lista</p>}
              {carritoProductos.map(p => (
                <div key={p.productoId} className="rp-carrito-item">
                  <span>{p.nombre} x{p.cantidad}</span>
                  <span>{formatPrecio(p.precio * p.cantidad)}</span>
                  <button onClick={() => quitarDelCarrito(p.productoId)}>×</button>
                </div>
              ))}
              {carritoProductos.length > 0 && (
                <>
                  <div className="rp-carrito-total">Total: {formatPrecio(totalCarrito)}</div>
                  <select value={metodoPagoProducto} onChange={e => setMetodoPagoProducto(e.target.value)}>
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="TARJETA">Tarjeta</option>
                    <option value="TRANSFERENCIA">Transferencia</option>
                  </select>
                  <button className="rp-btn-cobrar" onClick={confirmarVentaProductos}>Confirmar venta</button>
                </>
              )}
            </aside>
          </div>
        )}

        {tab === 'caja' && caja && (
          <div className="rp-caja">
            <div className="rp-caja-total">
              <span>Total del día</span>
              <strong>{formatPrecio(caja.totalGeneral)}</strong>
            </div>
            <div className="rp-caja-desglose">
              <div>
                <h4>Por método de pago</h4>
                {Object.entries(caja.porMetodoPago).map(([metodo, monto]) => (
                  <div key={metodo} className="rp-caja-row"><span>{metodo}</span><span>{formatPrecio(monto)}</span></div>
                ))}
              </div>
              <div>
                <h4>Por barbero</h4>
                {Object.entries(caja.porBarbero).map(([nombre, monto]) => (
                  <div key={nombre} className="rp-caja-row"><span>{nombre}</span><span>{formatPrecio(monto)}</span></div>
                ))}
              </div>
            </div>
            <h4>Movimientos</h4>
            {caja.ventas.map(v => (
              <div key={v.id} className="rp-caja-row">
                <span>{v.cita ? v.cita.usuario?.nombre : 'Venta de producto'} · {v.metodoPago}</span>
                <span>{formatPrecio(v.total)}</span>
              </div>
            ))}
          </div>
        )}
      </main>

      {cobrando && (
        <div className="rp-modal-overlay" onClick={() => setCobrandoId(null)}>
          <div className="rp-modal" onClick={e => e.stopPropagation()}>
            <h3>Cobrar cita — {cobrando.cita?.usuario?.nombre}</h3>
            <div className="rp-modal-servicios">
              {cobrando.cita?.servicios.map(cs => (
                <div key={cs.servicio.id} className="rp-caja-row"><span>{cs.servicio.nombre}</span><span>{formatPrecio(cs.servicio.precio)}</span></div>
              ))}
            </div>

            <h4>Extras (anexados en el mostrador)</h4>
            {extras.map((extra, i) => (
              <div key={i} className="rp-extra-row">
                <input placeholder="Ej: Marcada de ceja" value={extra.descripcion} onChange={e => actualizarExtra(i, 'descripcion', e.target.value)} />
                <input type="number" placeholder="Precio" value={extra.precio || ''} onChange={e => actualizarExtra(i, 'precio', e.target.value)} />
                <button onClick={() => quitarExtra(i)}>×</button>
              </div>
            ))}
            <button className="rp-btn-secundario" onClick={agregarExtra}>+ Agregar extra</button>

            <div className="rp-modal-total">Total: {formatPrecio(cobrando.subtotalServicios + totalExtras)}</div>

            <select value={metodoPago} onChange={e => setMetodoPago(e.target.value)}>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TARJETA">Tarjeta</option>
              <option value="TRANSFERENCIA">Transferencia</option>
            </select>

            <div className="rp-modal-actions">
              <button className="rp-btn-secundario" onClick={() => setCobrandoId(null)}>Cancelar</button>
              <button className="rp-btn-cobrar" onClick={confirmarCobro}>Confirmar cobro</button>
            </div>
          </div>
        </div>
      )}

      {showWalkIn && (
        <div className="rp-modal-overlay" onClick={() => setShowWalkIn(false)}>
          <div className="rp-modal" onClick={e => e.stopPropagation()}>
            <h3>Cliente sin cita</h3>
            <p className="rp-hint">Agenda para hoy o para otra fecha. Si el horario aparece ocupado, recepción puede autorizar un sobrecupo; se respetan cierres, descansos y bloqueos. La cita queda <strong>CONFIRMADA</strong>.</p>
            <input placeholder="Nombre del cliente" value={walkInData.clienteNombre}
              onChange={e => setWalkInData(w => ({ ...w, clienteNombre: e.target.value }))} />
            <input placeholder="Teléfono (obligatorio)" value={walkInData.clienteTelefono}
              onChange={e => setWalkInData(w => ({ ...w, clienteTelefono: e.target.value }))} />

            <label style={{ fontSize: 12, opacity: 0.7 }} htmlFor="rp-walkin-date">Fecha de la cita</label>
            <input id="rp-walkin-date" type="date" min={fechaHoyBogota()} value={walkInData.fecha}
              onChange={e => { setWalkInSlots([]); setWalkInSlotsLoading(false); setWalkInSlotsError(''); setWalkInData(w => ({ ...w, fecha: e.target.value, hora: '', permitirSobrecupo: false })); }} />

            <label style={{ fontSize: 12, opacity: 0.7 }}>Barbero</label>
            <select value={walkInData.barberoId} onChange={e => { setWalkInSlots([]); setWalkInSlotsLoading(false); setWalkInSlotsError(''); setWalkInData(w => ({ ...w, barberoId: e.target.value, hora: '', permitirSobrecupo: false })); }}>
              <option value="">Selecciona un barbero</option>
              {barberos.map(b => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>

            <label style={{ fontSize: 12, opacity: 0.7 }}>Servicios</label>
            <div className="rp-servicios-check">
              {servicios.map(s => (
                <label key={s.id} className="rp-servicio-check">
                  <input type="checkbox" checked={walkInData.servicioIds.includes(s.id)} onChange={() => toggleServicioWalkIn(s.id)} />
                  {s.nombre} — {formatPrecio(s.precio)}
                </label>
              ))}
            </div>

            <label style={{ fontSize: 12, opacity: 0.7 }} htmlFor="rp-walkin-time">Hora de la cita</label>
            <input id="rp-walkin-time" type="time" step="900" value={walkInData.hora}
              onChange={e => setWalkInData(w => ({ ...w, hora: e.target.value, permitirSobrecupo: false }))} />
            <p className="rp-hint">Escribe la hora o selecciónala en la agenda disponible.</p>
            {walkInSlotsLoading && <p className="rp-slots-message" role="status">Consultando agenda…</p>}
            {walkInSlots.length > 0 && <section className="rp-walkin-agenda" aria-label="Agenda disponible">
              <header className="rp-walkin-agenda-head"><strong>Agenda disponible</strong><span>{walkInSlots.length} horarios</span></header>
              <p>Selecciona una hora libre para completar el campo.</p>
              <div className="rp-walkin-slot-grid">
                {walkInSlots.map(hora => <button type="button" key={hora} className={`rp-walkin-slot ${walkInData.hora === hora ? 'selected' : ''}`} aria-pressed={walkInData.hora === hora} onClick={() => setWalkInData(w => ({ ...w, hora, permitirSobrecupo: false }))}>{hora}</button>)}
              </div>
            </section>}
            {walkInSlotsError && <p className="rp-disponibilidad-alert" role="alert">{walkInSlotsError}</p>}
            {!walkInSlotsLoading && !walkInSlotsError && walkInData.barberoId && walkInData.servicioIds.length > 0 && !walkInSlots.length && <p className="rp-disponibilidad-alert" role="status">No hay horarios libres para esa fecha y combinación. Puedes elegir una hora manual y autorizar un sobrecupo si el barbero sí puede atender.</p>}
            {walkInData.hora && !walkInSlotsLoading && <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, lineHeight: 1.4 }}>
              <input type="checkbox" checked={walkInData.permitirSobrecupo} onChange={e => setWalkInData(w => ({ ...w, permitirSobrecupo: e.target.checked }))} />
              <span>Autorizar sobrecupo si este horario ya está ocupado. El servidor seguirá validando jornada, cierres, descansos y bloqueos.</span>
            </label>}

            <div className="rp-modal-actions">
              <button className="rp-btn-secundario" onClick={() => setShowWalkIn(false)}>Cancelar</button>
              <button className="rp-btn-cobrar" onClick={registrarWalkIn} disabled={walkInSlotsLoading || !walkInData.fecha || !walkInData.hora || (!walkInSlots.includes(walkInData.hora) && !walkInData.permitirSobrecupo)}>Registrar cliente</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className={`rp-toast ${toast.type}`}>{toast.msg}</div>}
    </div>
  );
}

function LoginRecepcion({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onLogin(email, password);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rp-login-page staff-theme">
      <style>{estilos}</style>
      <div className="rp-login-bg" />
      <div className="rp-login-box">
        <div className="rp-login-logo">LA <span>FAMA</span> BARBER</div>
        <div className="rp-login-tag">Panel Recepción</div>
        <div className="rp-login-title">Acceso Recepción</div>
        <p className="rp-login-sub">Ingresa tus credenciales para continuar</p>
        <form onSubmit={submit}>
          <label className="rp-field-label">Email</label>
          <input className="rp-login-input" type="email" placeholder="recepcion@lafama.com" value={email} onChange={e => setEmail(e.target.value)} required />
          <label className="rp-field-label">Contraseña (mínimo 12 caracteres)</label>
          <input className="rp-login-input" type="password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} required />
          <button type="submit" className="rp-btn-cobrar" style={{ width: "100%", padding: 14, marginTop: 24, fontSize: 13 }} disabled={loading}>
            {loading ? "Verificando..." : "Ingresar al Panel"}
          </button>
        </form>
        <button className="rp-login-back" onClick={() => window.location.href = "/"}>
          ← Volver a la página principal
        </button>
      </div>
    </div>
  );
}

const estilos = `
  :root { --rojo: #c0392b; --rojo-vivo: #e74c3c; --negro: #060606; --negro2: #0f0f0f; --negro3: #181818; --blanco: #f0ece4; --gris: #555; --gris2: #333; --oro: #d4a843; --verde: #27ae60; --verde-claro: #2ecc71; --azul: #2980b9; }
  .rp-layout, .rp-login-page { min-height: 100vh; min-height: 100dvh; width: 100%; overflow-x: hidden; padding-bottom: env(safe-area-inset-bottom); background: var(--negro); color: var(--blanco); font-family: 'Barlow', sans-serif; }
  .rp-layout button, .rp-layout input, .rp-layout select, .rp-login-page button, .rp-login-page input { font: inherit; }

  .rp-topbar { display: flex; justify-content: space-between; align-items: center; padding: 0 28px; height: 68px;
    background: linear-gradient(120deg, var(--negro2) 0%, #200a08 100%); border-bottom: 1px solid rgba(192,57,43,0.25); }
  .rp-brand-wrap { display: flex; align-items: center; gap: 12px; }
  .rp-icon { color: var(--rojo); display: flex; }
  .rp-brand { font-family: 'Bebas Neue', sans-serif; font-size: 20px; letter-spacing: 2px; }
  .rp-brand span { color: var(--rojo); }
  .rp-topbar-right { display: flex; align-items: center; gap: 16px; }
  .rp-usuario { display: flex; align-items: center; gap: 8px; }
  .rp-usuario-avatar { width: 30px; height: 30px; border-radius: 50%; background: var(--rojo); display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; }
  .rp-usuario-nombre { font-size: 12px; letter-spacing: 0.5px; color: rgba(255,255,255,0.85); }
  .rp-logout { background: none; border: 1px solid rgba(192,57,43,0.4); color: var(--blanco); padding: 8px 18px; font-family: 'Barlow Condensed', sans-serif !important; font-size: 12px; letter-spacing: 1.5px; cursor: pointer; transition: border-color .2s, color .2s; }
  .rp-logout:hover { border-color: var(--rojo); color: var(--rojo); }

  .rp-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; background: rgba(255,255,255,0.06); border-bottom: 1px solid rgba(255,255,255,0.06); }
  .rp-stat { background: var(--negro2); padding: 16px 24px; display: flex; flex-direction: column; gap: 4px; }
  .rp-stat-label { font-family: 'Barlow Condensed', sans-serif; font-size: 10px; letter-spacing: 2px; text-transform: uppercase; color: rgba(255,255,255,0.5); }
  .rp-stat-value { font-family: 'Bebas Neue', sans-serif; font-size: 28px; letter-spacing: 1px; }
  .rp-stat-warn { color: #d4a843; }
  .rp-stat-ok { color: #27ae60; }

  .rp-tabs { display: flex; gap: 8px; padding: 16px 28px; overflow-x: auto; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.06); }
  .rp-tab { background: var(--negro2); border: 1px solid rgba(255,255,255,0.08); color: var(--blanco); padding: 10px 20px; font-family: 'Barlow Condensed', sans-serif !important; font-size: 13px; letter-spacing: 1.2px; text-transform: uppercase; cursor: pointer; white-space: nowrap; display: flex; align-items: center; gap: 8px; transition: border-color .2s, color .2s, background .2s; }
  .rp-tab:hover { border-color: rgba(192,57,43,0.45); }
  .rp-tab.active { border-color: var(--rojo); color: var(--rojo); background: rgba(192,57,43,0.08); }
  .rp-badge { background: var(--rojo); color: var(--blanco); border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; font-size: 10px; }
  .rp-btn-walkin { margin-left: auto; }

  .rp-content { padding: 24px 28px; }
  .rp-empty { color: rgba(255,255,255,0.4); }
  .rp-hint { font-size: 12px; color: rgba(255,255,255,0.55); margin: -4px 0 4px; }

  .rp-agenda { display: flex; flex-direction: column; gap: 20px; }
  .rp-agenda-board { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); align-items: start; gap: 16px; }
  .rp-barbero-agenda { min-width: 0; overflow: hidden; border: 1px solid #dce4ed; border-radius: 14px; background: #fff; box-shadow: 0 6px 20px rgba(24,48,74,.07); }
  .rp-barbero-agenda-head { display: flex; align-items: center; gap: 10px; min-height: 68px; padding: 12px 14px; color: #17212b; background: linear-gradient(135deg,#f5f9fd,#e8f1fa); border-bottom: 1px solid #dce4ed; }
  .rp-barbero-agenda-head > div { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
  .rp-barbero-agenda-head strong { overflow: hidden; color: #17212b; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
  .rp-barbero-agenda-head > div > span { color: #647386; font-size: 10px; }
  .rp-barbero-agenda-head .rp-barbero-avatar { flex: 0 0 36px; width: 36px; height: 36px; color: #fff; background: #1769aa; }
  .rp-barbero-agenda-head .rp-barbero-count { margin-left: auto; padding: 5px 8px; border-radius: 999px; color: #145d99; background: #d9ebfa; font-size: 10px; font-weight: 700; white-space: nowrap; }
  .rp-barbero-agenda-list { display: flex; flex-direction: column; gap: 10px; max-height: min(68vh, 720px); overflow: auto; padding: 12px; }
  .rp-agenda-cita { display: flex; min-width: 0; flex-direction: column; gap: 6px; padding: 11px; border: 1px solid #e2e8f0; border-left: 3px solid #b7791f; border-radius: 10px; background: #fff; }
  .rp-agenda-cita-confirmada { border-left-color: #159447; }
  .rp-agenda-cita-completada { border-left-color: #1769aa; }
  .rp-agenda-cita-cancelada, .rp-agenda-cita-no_asistio { border-left-color: #c0392b; }
  .rp-agenda-cita-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .rp-agenda-cita-top time { color: #17212b; font-family: 'Bebas Neue',sans-serif; font-size: 19px; letter-spacing: .5px; }
  .rp-agenda-cliente { color: #17212b; font-size: 13px; }
  .rp-agenda-cliente-tel, .rp-agenda-servicio { color: #647386; font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; }
  .rp-agenda-cita-action { display: flex; justify-content: flex-end; padding-top: 3px; }
  .rp-agenda-empty { margin: 0; padding: 18px 10px; color: #7b8794; font-size: 12px; text-align: center; }
  .rp-barbero-agenda-unassigned { border-color: #e3b5b1; }
  .rp-barbero-agenda-unassigned .rp-barbero-agenda-head { background: #fff1f0; }
  .rp-barbero-agenda-unassigned .rp-barbero-avatar { background: #c0392b; }
  .rp-agenda-toolbar { display: flex; align-items: center; gap: 10px; font-size: 12px; color: rgba(255,255,255,0.6); }
  .rp-agenda-toolbar input[type="date"] { background: var(--negro2); border: 1px solid rgba(255,255,255,0.15); color: var(--blanco); padding: 8px 10px; font-size: 12px; }
  .rp-barbero-block { background: var(--negro2); border: 1px solid rgba(255,255,255,0.08); overflow: hidden; }
  .rp-barbero-header { display: flex; align-items: center; gap: 12px; padding: 14px 18px; background: var(--negro3); border-bottom: 1px solid rgba(255,255,255,0.06); }
  .rp-barbero-avatar { width: 34px; height: 34px; border-radius: 50%; background: var(--rojo); display: flex; align-items: center; justify-content: center; font-family: 'Bebas Neue', sans-serif; font-size: 16px; }
  .rp-barbero-nombre { font-size: 14px; letter-spacing: 0.5px; }
  .rp-barbero-especialidad { font-size: 11px; color: rgba(255,255,255,0.5); }
  .rp-barbero-count { margin-left: auto; font-size: 11px; color: rgba(255,255,255,0.5); }
  .rp-tabla { width: 100%; border-collapse: collapse; font-family: 'Barlow', sans-serif; font-size: 13px; }
  .rp-tabla th { text-align: left; padding: 10px 18px; font-family: 'Barlow Condensed', sans-serif; font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; color: var(--rojo); background: var(--negro3); border-bottom: 1px solid rgba(192,57,43,0.2); }
  .rp-tabla td { padding: 12px 18px; border-bottom: 1px solid rgba(255,255,255,0.04); vertical-align: top; }
  .rp-tabla tr:last-child td { border-bottom: none; }
  .rp-td-sub { font-size: 11px; color: rgba(255,255,255,0.45); margin-top: 2px; }
  .rp-td-hora { font-family: 'Bebas Neue', sans-serif; font-size: 16px; letter-spacing: 1px; white-space: nowrap; }
  .rp-td-servicios { color: rgba(255,255,255,0.75); max-width: 220px; }
  .rp-btn-mini { background: none; border: 1px solid rgba(52,152,219,0.5); color: #3498db; padding: 6px 12px; font-family: 'Barlow Condensed', sans-serif !important; font-size: 11px; letter-spacing: 0.7px; text-transform: uppercase; cursor: pointer; }
  .rp-btn-mini-ok { border-color: rgba(39,174,96,0.5); color: #27ae60; }
  .rp-btn-mini:disabled { opacity: 0.4; cursor: not-allowed; }

  .rp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
  .rp-card { background: var(--negro2); border: 1px solid rgba(255,255,255,0.08); padding: 18px; display: flex; flex-direction: column; gap: 10px; }
  .rp-card-head { display: flex; justify-content: space-between; font-size: 14px; }
  .rp-card-head span { color: rgba(255,255,255,0.5); }
  .rp-estado { font-size: 10px; letter-spacing: 1px; padding: 3px 8px; border: 1px solid rgba(255,255,255,0.2); white-space: nowrap; }
  .rp-estado-pendiente { color: #d4a843; border-color: rgba(212,168,67,0.4); }
  .rp-estado-confirmada { color: #3498db; border-color: rgba(52,152,219,0.4); }
  .rp-estado-completada { color: #27ae60; border-color: rgba(39,174,96,0.4); }
  .rp-estado-cancelada { color: #e74c3c; border-color: rgba(231,76,60,0.4); }
  .rp-estado-no_asistio { color: #ff5b5b; border-color: rgba(255,70,70,0.55); background: rgba(150,20,20,0.12); }
  .rp-no-show-note { color: #ff8c8c; white-space: pre-wrap; overflow-wrap: anywhere; max-width: 240px; margin-top: 5px; }
  .rp-servicios-check { display: flex; flex-direction: column; gap: 6px; max-height: 160px; overflow-y: auto; }
  .rp-servicio-check { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .rp-servicios { list-style: none; padding: 0; margin: 0; font-size: 12px; color: rgba(255,255,255,0.7); display: flex; flex-direction: column; gap: 4px; }
  .rp-total { font-size: 20px; font-weight: 700; }
  .rp-btn-cobrar { background: var(--rojo); color: var(--blanco); border: none; padding: 10px 16px; font-family: 'Barlow Condensed', sans-serif !important; font-size: 13px; letter-spacing: 1.2px; text-transform: uppercase; cursor: pointer; transition: background .2s, transform .2s; }
  .rp-btn-cobrar:hover { background: var(--rojo-vivo); transform: translateY(-1px); }
  .rp-btn-secundario { background: none; border: 1px solid rgba(255,255,255,0.2); color: var(--blanco); padding: 10px 16px; font-family: 'Barlow Condensed', sans-serif !important; font-size: 13px; letter-spacing: 1px; text-transform: uppercase; cursor: pointer; transition: border-color .2s, color .2s; }
  .rp-btn-secundario:hover { border-color: var(--oro); color: var(--oro); }
  .rp-productos-layout { display: grid; grid-template-columns: 1fr 300px; gap: 20px; }
  .rp-productos-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; align-content: start; }
  .rp-producto-card { background: var(--negro2); border: 1px solid rgba(255,255,255,0.08); padding: 14px; display: flex; flex-direction: column; gap: 6px; color: var(--blanco); cursor: pointer; text-align: left; }
  .rp-producto-card:disabled { opacity: 0.4; cursor: not-allowed; }
  .rp-producto-precio { color: var(--rojo); }
  .rp-producto-stock { font-size: 10px; color: rgba(255,255,255,0.4); }
  .rp-carrito { background: var(--negro2); border: 1px solid rgba(255,255,255,0.08); padding: 18px; display: flex; flex-direction: column; gap: 10px; align-self: start; }
  .rp-carrito-item { display: flex; justify-content: space-between; align-items: center; font-size: 12px; gap: 8px; }
  .rp-carrito-item button { background: none; border: none; color: var(--rojo); cursor: pointer; font-size: 16px; }
  .rp-carrito-total { font-size: 18px; font-weight: 700; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 10px; }
  .rp-caja { display: flex; flex-direction: column; gap: 20px; max-width: 700px; }
  .rp-caja-total { display: flex; justify-content: space-between; align-items: center; font-size: 16px; background: var(--negro2); padding: 20px; }
  .rp-caja-total strong { font-size: 28px; color: var(--rojo); }
  .rp-caja-desglose { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .rp-caja-row { display: flex; justify-content: space-between; font-size: 13px; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
  .rp-modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); display: flex; align-items: center; justify-content: center; z-index: 200; padding: 16px; }
  .rp-modal { background: var(--negro2); padding: 28px; width: 420px; max-width: 100%; display: flex; flex-direction: column; gap: 12px; max-height: 90vh; overflow-y: auto; }
  .rp-extra-row { display: grid; grid-template-columns: 1fr 100px 30px; gap: 6px; }
  .rp-extra-row input { background: var(--negro); border: 1px solid rgba(255,255,255,0.1); color: var(--blanco); padding: 8px; font-size: 12px; }
  .rp-extra-row button { background: none; border: none; color: var(--rojo); cursor: pointer; }
  .rp-modal-total { font-size: 20px; font-weight: 700; text-align: right; }
  .rp-modal select { background: var(--negro); border: 1px solid rgba(255,255,255,0.1); color: var(--blanco); padding: 10px; }
  .rp-modal input { background: var(--negro); border: 1px solid rgba(255,255,255,0.1); color: var(--blanco); padding: 10px; font-size: 13px; }
  .rp-modal-actions { display: flex; gap: 10px; justify-content: flex-end; }
  .rp-toast { position: fixed; bottom: 20px; right: 20px; background: var(--negro2); border-left: 4px solid var(--rojo); padding: 14px 20px; font-size: 13px; z-index: 300; }
  .rp-toast.error { border-left-color: #e74c3c; }
  .rp-login-page { display: flex; align-items: center; justify-content: center; position: relative; }
  .rp-login-bg { position: absolute; inset: 0; background: radial-gradient(ellipse 60% 60% at 50% 50%, rgba(192,57,43,0.08) 0%, transparent 70%); }
  .rp-login-box { background: var(--negro2); border: 1px solid rgba(192,57,43,0.2); padding: 52px 48px; width: 90%; max-width: 420px; position: relative; z-index: 2; }
  .rp-login-logo { font-family: 'Bebas Neue', sans-serif; font-size: 32px; letter-spacing: 3px; margin-bottom: 4px; }
  .rp-login-logo span { color: var(--rojo); }
  .rp-login-tag { font-family: 'Oswald', sans-serif; font-size: 10px; letter-spacing: 4px; text-transform: uppercase; color: var(--rojo); margin-bottom: 32px; }
  .rp-login-title { font-family: 'Bebas Neue', sans-serif; font-size: 28px; letter-spacing: 2px; margin-bottom: 6px; }
  .rp-login-sub { color: var(--gris); font-size: 13px; margin-bottom: 28px; font-weight: 300; }
  .rp-field-label { font-family: 'Barlow Condensed', sans-serif; font-size: 11px; letter-spacing: 2.5px; text-transform: uppercase; color: var(--rojo); margin-bottom: 8px; display: block; margin-top: 16px; }
  .rp-field-label:first-of-type { margin-top: 0; }
  .rp-login-input { width: 100%; background: var(--negro); border: 1px solid rgba(255,255,255,0.08); color: var(--blanco); padding: 12px 14px; font-family: 'Barlow', sans-serif; font-size: 14px; outline: none; transition: border-color 0.2s; margin-bottom: 4px; }
  .rp-login-input:focus { border-color: var(--rojo); }
  .rp-login-input::placeholder { color: rgba(255,255,255,0.2); }
  .rp-login-back { display: block; width: 100%; text-align: center; margin-top: 16px; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: var(--gris); background: none; border: none; cursor: pointer; font-family: 'Barlow Condensed', sans-serif !important; padding: 8px 0; }
  .rp-login-back:hover { color: var(--blanco); }

  @media (max-width: 900px) {
    .rp-stats { grid-template-columns: 1fr 1fr; }
  }
  @media (max-width: 768px) {
    .rp-layout button { touch-action: manipulation; }
    .rp-productos-layout { grid-template-columns: minmax(0, 1fr); }
    .rp-caja-desglose { grid-template-columns: 1fr; }
    .rp-topbar { height: auto; min-height: 64px; padding: 12px 14px; flex-wrap: wrap; gap: 10px; }
    .rp-brand-wrap { flex: 1 1 100%; min-width: 0; gap: 8px; }
    .rp-brand { font-size: 18px; letter-spacing: 1.5px; }
    .rp-topbar-right { width: 100%; justify-content: flex-end; }
    .rp-content { padding: 16px 12px; min-width: 0; }
    .rp-tabs { flex-wrap: wrap; padding: 12px; gap: 8px; }
    .rp-tab { flex: 1 1 calc(50% - 8px); min-width: 0; justify-content: center; padding: 10px 8px; font-size: 11px; white-space: normal; text-align: center; }
    .rp-btn-walkin { flex: 1 1 100%; width: 100%; margin: 0; }
    .rp-agenda-toolbar { flex-wrap: wrap; }
    .rp-agenda-toolbar label { flex: 1 1 100%; }
    .rp-agenda-toolbar input[type="date"] { flex: 1; min-width: 0; }
    .rp-barbero-block { overflow-x: auto; }
    .rp-tabla { min-width: 680px; font-size: 12px; }
    .rp-tabla th, .rp-tabla td { padding: 8px 10px; }
    .rp-grid, .rp-productos-grid { grid-template-columns: minmax(0, 1fr); }
    .rp-usuario-nombre { display: none; }
  }
  @media (max-width: 380px) {
    .rp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rp-stat { padding: 12px 10px; }
    .rp-stat-label { font-size: 9px; letter-spacing: 1px; }
    .rp-stat-value { font-size: 24px; }
    .rp-brand { font-size: 16px; }
    .rp-modal { padding: 20px 14px; }
    .rp-extra-row { grid-template-columns: minmax(0, 1fr) 80px 28px; }
  }
`;
