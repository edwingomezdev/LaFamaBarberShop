import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { FaWhatsapp, FaInstagram, FaMapMarkerAlt, FaCut, FaCalendarAlt, FaHome } from "react-icons/fa";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ReservaModal from "./components/ReservaModal";
import ReservationQr from "./components/ReservationQr";
import { API, AUTH_SESSION_MARKER } from "./services/api";
import { formatFechaCalendario } from "./utils/fechaCalendario";

const RITUAL_VIDEO_FALLBACKS = [
  new URL('./assets/videos/Barber_cutting_hair_cinematic_202607222004.mp4', import.meta.url).href,
  new URL('./assets/videos/Barberia_La_Fama_commercial_202607241700.mp4', import.meta.url).href,
];

const formatoHoraComercial = (valor) => {
  if (!valor || !/^\d{2}:\d{2}$/.test(valor)) return valor || '';
  const [hora, minuto] = valor.split(':').map(Number);
  return `${hora % 12 || 12}:${String(minuto).padStart(2, '0')} ${hora < 12 ? 'a. m.' : 'p. m.'}`;
};

gsap.registerPlugin(ScrollTrigger);


const SERVICIOS_IMGS = {
  'corte': 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=800&q=80',
  'barba': 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?w=800&q=80',
  'fade': 'https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=800&q=80',
  'afeitado': 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?w=800&q=80',
  'tratamiento': 'https://plus.unsplash.com/premium_photo-1661596299880-8b888ad975f7?q=80&w=870&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
  'default': 'https://images.unsplash.com/photo-1493256338651-d82f7acb2b38?w=800&q=80',
};

function getServicioImg(nombre) {
  const n = nombre.toLowerCase();
  if (n.includes('fade') || n.includes('degra')) return SERVICIOS_IMGS.fade;
  if (n.includes('barba')) return SERVICIOS_IMGS.barba;
  if (n.includes('afeitado')) return SERVICIOS_IMGS.afeitado;
  if (n.includes('tratamiento')) return SERVICIOS_IMGS.tratamiento;
  if (n.includes('corte')) return SERVICIOS_IMGS.corte;
  return SERVICIOS_IMGS.default;
}

function getImageUrl(img) {
  if (!img) return '';
  if (img.startsWith('/')) {
    const base = API.replace('/api', '');
    return `${base}${img}`;
  }
  return img;
}

async function fetchWithTimeout(url, timeoutMs = 12000, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
}

function BarberCardPhoto({ barbero, index }) {
  const source = getImageUrl(barbero.foto);
  const [failedSource, setFailedSource] = useState('');
  if (!source || failedSource === source) {
    return <div className="barbero-card-placeholder" aria-label={`Foto no disponible para ${barbero.nombre}`}>
      {['👨🏻', '👨🏽', '👨🏾'][index % 3]}
    </div>;
  }
  return <img className="barbero-card-bg" src={source} alt={`Foto de ${barbero.nombre}`} loading="lazy" decoding="async" onError={() => setFailedSource(source)} />;
}

function formatFechaLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fechaHoraCita(cita) {
  const fecha = String(cita.fecha).slice(0, 10);
  return new Date(`${fecha}T${cita.hora}:00-05:00`);
}

function calendarUtc(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function buildGoogleCalendarUrl(cita) {
  const start = fechaHoraCita(cita);
  const duracion = (cita.servicios || []).reduce((sum, item) => sum + Number(item.servicio?.duracion || 0), 0) || 45;
  const end = new Date(start.getTime() + duracion * 60_000);
  const servicios = (cita.servicios || []).map((item) => item.servicio?.nombre).filter(Boolean).join(', ');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Cita en La Fama Barber${servicios ? ` - ${servicios}` : ''}`,
    dates: `${calendarUtc(start)}/${calendarUtc(end)}`,
    details: `Barbero: ${cita.barbero?.nombre || 'Por confirmar'}${servicios ? `\nServicios: ${servicios}` : ''}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadAppointmentIcs(cita) {
  const start = fechaHoraCita(cita);
  const duracion = (cita.servicios || []).reduce((sum, item) => sum + Number(item.servicio?.duracion || 0), 0) || 45;
  const end = new Date(start.getTime() + duracion * 60_000);
  const servicios = (cita.servicios || []).map((item) => item.servicio?.nombre).filter(Boolean).join(', ');
  const escapeIcs = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
  const contenido = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//La Fama Barber//Reservas//ES', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:lafama-${cita.id}@lafamabarber`, `DTSTAMP:${calendarUtc(new Date())}`,
    `DTSTART:${calendarUtc(start)}`, `DTEND:${calendarUtc(end)}`,
    `SUMMARY:${escapeIcs(`Cita en La Fama Barber${servicios ? ` - ${servicios}` : ''}`)}`,
    `DESCRIPTION:${escapeIcs(`Barbero: ${cita.barbero?.nombre || 'Por confirmar'}${servicios ? `\\nServicios: ${servicios}` : ''}`)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([contenido], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `cita-la-fama-${cita.id}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getIcon(nombre) {
  const n = nombre.toLowerCase();
  if (n.includes('barba')) return '🪒';
  if (n.includes('fade') || n.includes('degra')) return '⚡';
  if (n.includes('tratamiento')) return '🌿';
  if (n.includes('afeitado')) return '💈';
  return '✂';
}
function formatPrecio(p) { return '$' + Number(p).toLocaleString('es-CO'); }
function formatFecha(d) { return formatFechaCalendario(d, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }); }

function Cursor() {
  const ref = useRef(null);
  useEffect(() => {
    const move = (e) => { if (ref.current) { ref.current.style.left = e.clientX - 5 + 'px'; ref.current.style.top = e.clientY - 5 + 'px'; } };
    window.addEventListener('mousemove', move);
    return () => window.removeEventListener('mousemove', move);
  }, []);
  return <div ref={ref} className="cursor" />;
}

function Toast({ msg, type, onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 3500); return () => clearTimeout(t); }, [onClose]);
  return <div className={`toast ${type}`}>{msg}</div>;
}

function ModalAuth({ onClose, onLogin }) {
  const [modo, setModo] = useState('login');
  const [form, setForm] = useState({ nombre: '', email: '', password: '', telefono: '' });
  const [aceptaPoliticaDatos, setAceptaPoliticaDatos] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError(''); setLoading(true);
    try {
      if (modo === 'registro') {
        const registro = await fetch(`${API}/auth/registro`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, aceptaPoliticaDatos }) });
        const registroData = await registro.json();
        if (!registro.ok) { setError(registroData.error || registroData.errores?.[0]?.mensaje || 'No se pudo crear la cuenta.'); return; }
      }
      const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email, password: form.password }) });
      const data = await r.json();
      if (!r.ok) { setError(data.error || data.errores?.[0]?.mensaje || 'No se pudo iniciar sesión.'); }
      else { localStorage.setItem('token', AUTH_SESSION_MARKER); localStorage.setItem('usuario', JSON.stringify(data.usuario)); onLogin(data.usuario, AUTH_SESSION_MARKER); onClose(); }
    } catch { setError('Error de conexión con el servidor'); }
    setLoading(false);
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <button className="modal-close" onClick={onClose}>×</button>
        <div className="modal-title">{modo === 'login' ? 'BIENVENIDO' : 'ÚNETE'}</div>
        <div className="modal-sub">{modo === 'login' ? 'Inicia sesión para agendar tu cita' : 'Crea tu cuenta en La Fama Barber'}</div>

        {/* Botón Google */}
        <button
          onClick={() => window.location.href = `${API.replace('/api', '')}/api/auth/google`}
          style={{
            width: '100%', background: 'none',
            border: '1px solid rgba(255,255,255,0.15)',
            color: 'var(--blanco)', padding: '13px',
            fontFamily: "'Oswald', sans-serif", fontSize: 13,
            letterSpacing: 2, textTransform: 'uppercase',
            cursor: 'pointer', marginBottom: 16,
            display: 'flex', alignItems: 'center',
            justifyContent: 'center', gap: 10, transition: 'border-color 0.2s'
          }}
          onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--rojo)'}
          onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          Continuar con Google
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
          <span style={{ fontSize: 11, color: 'var(--gris)', letterSpacing: 2 }}>O</span>
          <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
        </div>

        {error && <div className="alert">{error}</div>}
        {modo === 'registro' && <input className="form-input" placeholder="Nombre completo" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} />}
        <input className="form-input" placeholder="Email" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        <input className="form-input" placeholder="Contraseña (mínimo 12 caracteres)" type="password" minLength="12" maxLength="72" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
        {modo === 'registro' && <>
          <input className="form-input" placeholder="Teléfono (opcional)" value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} />
          <label className="legal-consent">
            <input type="checkbox" checked={aceptaPoliticaDatos} onChange={e => setAceptaPoliticaDatos(e.target.checked)} />
            <span>Leí y acepto la <a href="/privacidad" target="_blank" rel="noreferrer">Política de tratamiento de datos</a> y los <a href="/terminos" target="_blank" rel="noreferrer">Términos del servicio</a>.</span>
          </label>
        </>}
        <button className="btn-primary" style={{ width: '100%' }} onClick={submit} disabled={loading || (modo === 'registro' && !aceptaPoliticaDatos)}>{loading ? 'PROCESANDO...' : modo === 'login' ? 'ENTRAR' : 'CREAR CUENTA'}</button>
        <div className="modal-toggle">
          {modo === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button onClick={() => { setModo(modo === 'login' ? 'registro' : 'login'); setError(''); }}>{modo === 'login' ? 'Regístrate' : 'Inicia sesión'}</button>
        </div>
      </div>
    </div>
  );
}

const CAROUSEL_SLIDES = [
  {
    img: 'https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=1600&q=80',
    nombre: 'Fade Clásico',
    desc: 'El corte atemporal que nunca pasa de moda'
  },
  {
    img: 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=1600&q=80',
    nombre: 'Degradado Alto',
    desc: 'Precisión milimétrica en cada línea'
  },
  {
    img: 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?w=1600&q=80',
    nombre: 'Barba Estilizada',
    desc: 'Perfilado y arreglo profesional de barba'
  },
  {
    img: 'https://images.unsplash.com/photo-1493256338651-d82f7acb2b38?w=1600&q=80',
    nombre: 'Corte Texturizado',
    desc: 'Volumen y estilo para cabello grueso'
  },
  {
    img: 'https://images.unsplash.com/photo-1622296089863-eb7fc530daa8?w=1600&q=80',
    nombre: 'Skin Fade',
    desc: 'Degradado hasta la piel con acabado impecable'
  }
];

function TimedVideoStack({ sources = [], interval = 5000, className = '' }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const videoRefs = useRef([]);
  const stackRef = useRef(null);

  useEffect(() => {
    const stack = stackRef.current;
    if (!stack) return undefined;
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '160px' });
    observer.observe(stack);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || sources.length < 2) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % sources.length);
    }, interval);
    return () => clearInterval(timer);
  }, [visible, sources.length, interval]);

  const safeIndex = activeIndex < sources.length ? activeIndex : 0;

  useEffect(() => {
    const current = videoRefs.current[safeIndex];
    if (visible && current) {
      current.currentTime = 0;
      current.play().catch(() => { });
    }
  }, [safeIndex, visible]);

  return (
    <div ref={stackRef} className={`timed-video-stack ${className}`}>
      {sources.map((src, i) => (
        <video
          key={src}
          ref={(el) => (videoRefs.current[i] = el)}
          src={visible && i === safeIndex ? src : undefined}
          className={`timed-video ${i === safeIndex ? 'is-active' : ''}`}
          muted
          loop
          playsInline
          preload={visible && i === safeIndex ? 'metadata' : 'none'}
          autoPlay={visible && i === safeIndex}
        />
      ))}
    </div>
  );
}

function BarberExperience() {
  const sectionRef = useRef(null);
  const [ritualMedia, setRitualMedia] = useState({ imagenes: [], videos: [] });

  useEffect(() => {
    fetch(`${API}/imagenes/ritual`)
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data) setRitualMedia(data); })
      .catch(() => {});
  }, []);

  const ritualImage = (index) => ritualMedia.imagenes[index] ? getImageUrl(ritualMedia.imagenes[index]) : undefined;
  const ritualVideos = ritualMedia.videos.length ? ritualMedia.videos.map(getImageUrl) : RITUAL_VIDEO_FALLBACKS;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const ctx = gsap.context(() => {
      gsap.from('.experience-kicker, .experience-title, .experience-lead', {
        y: 28,
        opacity: 0,
        duration: 0.85,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: section,
          start: 'top 72%',
        },
      });

      gsap.from('.experience-hero-card, .experience-stack-card', {
        y: 54,
        opacity: 0,
        duration: 0.9,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.experience-grid',
          start: 'top 78%',
        },
      });

      gsap.to('.experience-img', {
        yPercent: -6,
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: 'top bottom',
          end: 'bottom top',
          scrub: true,
        },
      });

      gsap.fromTo('.experience-rule', { scaleX: 0 }, {
        scaleX: 1,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.experience-rule',
          start: 'top 86%',
        },
      });
    }, section);

    return () => ctx.revert();
  }, []);

  return (
    <section className="experience-section" ref={sectionRef}>
      <div className="experience-inner">
        <div className="experience-head">
          <div>
            <div className="experience-kicker">Experiencia La Fama</div>
            <h2 className="experience-title">RITUAL DE<br /><span>PRECISION</span></h2>
          </div>
          <p className="experience-lead">
            En nuestra barbería te escuchamos primero: hablamos sobre tu estilo, tu rutina y lo que quieres proyectar. Con diagnóstico personalizado y técnica cuidadosa te damos un corte que te queda cómodo, auténtico y fácil de llevar. Ven como eres, sal con la confianza de verte exactamente como quieres.  </p>
        </div>

        <div className="experience-grid">
          <article className="experience-hero-card">
            <div className="experience-img primary" style={ritualImage(0) ? { backgroundImage: `url("${ritualImage(0)}")` } : undefined} />
            <div className="experience-card-content">
              <div className="experience-card-num">01</div>
              <div className="experience-card-title">Diagnostico del estilo</div>
              <div className="experience-card-copy">Antes del corte se lee forma, textura y referencia para que el resultado tenga intencion.</div>
            </div>
          </article>

          <div className="experience-stack">
            <article className="experience-stack-card">
              <div className="experience-img secondary" style={ritualImage(1) ? { backgroundImage: `url("${ritualImage(1)}")` } : undefined} />
              <div className="experience-card-content">
                <div className="experience-card-num">02</div>
                <div className="experience-card-title">Tecnica limpia</div>
                <div className="experience-card-copy">Degradado, lineas y simetria trabajadas por capas.</div>
              </div>
            </article>

            <article className="experience-stack-card">
              <div className="experience-img tertiary" style={ritualImage(2) ? { backgroundImage: `url("${ritualImage(2)}")` } : undefined} />
              <div className="experience-card-content">
                <div className="experience-card-num">03</div>
                <div className="experience-card-title">Acabado final</div>
                <div className="experience-card-copy">Producto, peinado y detalle para salir listo.</div>
              </div>
            </article>

            {/* card de video */}
            <article className="experience-stack-card">
              <TimedVideoStack
                sources={ritualVideos}
                interval={10000}
                className="experience-img quaternary"
              />
              <div className="experience-card-content">
                <div className="experience-card-num">04</div>
                <div className="experience-card-title">Resultado en movimiento</div>
                <div className="experience-card-copy">Mira el antes y despues en video, directo desde el sillon.</div>
              </div>
            </article>
          </div>
        </div>

        <div className="experience-rule" />
      </div>
    </section>
  );
}

function HeroCarousel({ onReservar, onServicios }) {
  const [slides, setSlides] = useState(CAROUSEL_SLIDES);
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  const intervalRef = useRef(null);
  const progressRef = useRef(null);
  const DURATION = 15000;

  useEffect(() => {
    fetch(`${API}/imagenes/carrusel`)
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setSlides(data.map(img => ({
            img: getImageUrl(img.url),
            nombre: img.nombre,
            desc: img.descripcion || ''
          })));
        }
      })
      .catch(() => { });
  }, []);

  const goTo = (idx) => {
    setCurrent((idx + slides.length) % slides.length);
    setProgress(0);
  };

  const startAuto = useCallback(() => {
    clearInterval(intervalRef.current);
    clearInterval(progressRef.current);
    setProgress(0);
    let p = 0;
    progressRef.current = setInterval(() => {
      p += 100 / (DURATION / 100);
      if (p >= 100) p = 100;
      setProgress(p);
    }, 100);
    intervalRef.current = setInterval(() => {
      setCurrent(c => (c + 1) % slides.length);
      setProgress(0);
      p = 0;
    }, DURATION);
  }, [slides.length]);

  // El carrusel usa temporizadores y actualiza el progreso desde ellos.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    startAuto();
    return () => { clearInterval(intervalRef.current); clearInterval(progressRef.current); };
  }, [slides, startAuto]);

  const handleNav = (idx) => { goTo(idx); startAuto(); };

  return (
    <section className="hero">
      {slides.map((s, i) => (
        <div key={i} className={`carousel-slide ${i === current ? 'active' : ''}`}
          style={{ backgroundImage: `url(${s.img})` }} />
      ))}

      <div className="hero-content">
        <div className="hero-tag">Medellín · Est. 2025</div>
        <h1 className="hero-h1">EL ESTILO<br /><span className="red">NO SE</span><br />IMPROVISA</h1>
        <div className="hero-slogan">—LA FAMA BARBER<br /> All Stars —</div>
        <div className="hero-corte-label">
          Destacado: <span className="hero-corte-name">{slides[current]?.nombre}</span>
          <span style={{ color: 'var(--gris)', fontWeight: 300, fontSize: 12 }}>
            — {slides[current]?.desc}
          </span>
        </div>
        <div className="hero-actions">
          <button className="btn-primary" onClick={onReservar}>RESERVA AHORA</button>
          <button className="btn-secondary" onClick={onServicios}>VER SERVICIOS</button>
        </div>
      </div>

      <ReservationQr hero />

      <button className="carousel-arrow prev" onClick={() => handleNav(current - 1)}>‹</button>
      <button className="carousel-arrow next" onClick={() => handleNav(current + 1)}>›</button>

      <div className="carousel-counter">
        <div className="carousel-dots">
          {slides.map((_, i) => (
            <div key={i} className={`carousel-dot ${i === current ? 'active' : ''}`}
              onClick={() => handleNav(i)} />
          ))}
        </div>
      </div>

      <div className="hero-stats">
        <div className="stat"><div className="stat-num">15<span>+</span></div><div className="stat-label">Años de experiencia</div></div>
        <div className="stat"><div className="stat-num">1:1</div><div className="stat-label">Atención personalizada</div></div>
      </div>

      <div className="carousel-thumbs">
        {slides.map((s, i) => (
          <div key={i} className={`carousel-thumb ${i === current ? 'active' : ''}`}
            style={{ backgroundImage: `url(${s.img})` }}
            onClick={() => handleNav(i)} />
        ))}
      </div>

      <div className="carousel-progress" style={{ width: `${progress}%` }} />
    </section>
  );
}


export default function App() {
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState(null);
  const [token, setToken] = useState('');
  const [servicios, setServicios] = useState([]);
  const [barberos, setBarberos] = useState([]);
  const [promociones, setPromociones] = useState([]);
  const [horarioNegocio, setHorarioNegocio] = useState({
    laborables: { abierto: true, horaApertura: '09:00', horaCierre: '21:00' },
    domingo: { abierto: true, horaApertura: '09:00', horaCierre: '16:00' },
  });
  const [promocionActiva, setPromocionActiva] = useState(null);
  useEffect(() => {
    if (!promocionActiva) return undefined;
    const cerrarConEscape = event => { if (event.key === 'Escape') setPromocionActiva(null); };
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', cerrarConEscape);
    return () => {
      document.body.style.overflow = overflowAnterior;
      window.removeEventListener('keydown', cerrarConEscape);
    };
  }, [promocionActiva]);
  const [misCitas, setMisCitas] = useState([]);
  const [loadingSvcs, setLoadingSvcs] = useState(true);
  const [loadingBarbs, setLoadingBarbs] = useState(true);
  const [errorServicios, setErrorServicios] = useState('');
  const [errorBarberos, setErrorBarberos] = useState('');
  const [loadingCitas, setLoadingCitas] = useState(false);
  const [selectedServicios, setSelectedServicios] = useState([]);
  const [selectedBarbero, setSelectedBarbero] = useState(null);
  const [selectedFecha, setSelectedFecha] = useState(null);
  const [selectedHora, setSelectedHora] = useState('');
  const [slotsDisponibles, setSlotsDisponibles] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [nota, setNota] = useState('');
  const [showAuth, setShowAuth] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmData, setConfirmData] = useState(null);
  const [toast, setToast] = useState(null);
  const [vista, setVista] = useState('home');
  const [customerTheme, setCustomerTheme] = useState(() => localStorage.getItem('customer-theme') === 'light' ? 'light' : 'dark');
  const [miMembresia, setMiMembresia] = useState(null);
  const [showReservaModal, setShowReservaModal] = useState(false);
  const reservaTrasLoginRef = useRef(false);
  const [reservando, setReservando] = useState(false);
  const [errorReserva, setErrorReserva] = useState('');
  const [flippedServicios, setFlippedServicios] = useState(() => new Set());
  const [citaEditando, setCitaEditando] = useState(null);
  const [fechaReprogramacion, setFechaReprogramacion] = useState('');
  const [horasReprogramacion, setHorasReprogramacion] = useState([]);
  const [cargandoReprogramacion, setCargandoReprogramacion] = useState(false);

  const showToast = (msg, type = 'success') => setToast({ msg, type });
  const abrirReserva = () => { setErrorReserva(''); setShowReservaModal(true); };
  const cerrarReserva = useCallback(() => { setShowReservaModal(false); setErrorReserva(''); }, []);
  const seleccionarBarberoReserva = (barbero) => {
    setSelectedBarbero(barbero);
    setSelectedFecha(null);
    setSelectedHora('');
    setSlotsDisponibles([]);
    setErrorReserva('');
  };

  const cargarServicios = useCallback(async () => {
    setLoadingSvcs(true); setErrorServicios('');
    try {
      const response = await fetchWithTimeout(`${API}/servicios`);
      if (!response.ok) throw new Error('Respuesta no disponible');
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Formato de respuesta inválido');
      setServicios(data);
    } catch (error) {
      console.error('No se pudieron cargar los servicios:', error);
      setServicios([]); setErrorServicios('No pudimos cargar los servicios. Intenta de nuevo.');
    } finally { setLoadingSvcs(false); }
  }, []);

  const cargarBarberos = useCallback(async () => {
    setLoadingBarbs(true); setErrorBarberos('');
    try {
      const response = await fetchWithTimeout(`${API}/barberos`);
      if (!response.ok) throw new Error('Respuesta no disponible');
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Formato de respuesta inválido');
      setBarberos(data);
    } catch (error) {
      console.error('No se pudieron cargar los barberos:', error);
      setBarberos([]); setErrorBarberos('No pudimos cargar los barberos. Intenta de nuevo.');
    } finally { setLoadingBarbs(false); }
  }, []);

  const fetchMiMembresia = useCallback(async () => {
    try {
      const r = await fetch(`${API}/membresias/mi-membresia-detalle`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await r.json();
      setMiMembresia(data || null);
    } catch (error) {
      console.error('No se pudo cargar la membresía:', error);
    }
  }, [token]);

  const fetchMisCitas = useCallback(async () => {
    setLoadingCitas(true);
    try {
      const r = await fetch(`${API}/citas/mis-citas`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json();
      setMisCitas(Array.isArray(d) ? d : []);
    } catch (error) {
      console.error('No se pudieron cargar las citas:', error);
    } finally {
      setLoadingCitas(false);
    }
  }, [token]);

  useEffect(() => {
    // Google entrega una cookie HttpOnly; el fragmento solo indica éxito y no contiene JWT.
    const fragmentParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const googleSuccess = fragmentParams.get('oauth') === 'success';
    const restaurarUsuario = (usr) => {
      if (!usr) return;
      localStorage.setItem('token', AUTH_SESSION_MARKER);
      localStorage.setItem('usuario', JSON.stringify(usr));
      setToken(AUTH_SESSION_MARKER);
      setUsuario(usr);
      const abrirReservaTrasLogin = sessionStorage.getItem('reservaTrasLogin') === '1';
      sessionStorage.removeItem('reservaTrasLogin');
      if (abrirReservaTrasLogin) setShowReservaModal(true);
      sessionStorage.setItem('bienvenido', usr.nombre);
      if (usr.rol === 'ADMIN') navigate('/admin');
      else if (usr.rol === 'RECEPCION') navigate('/recepcion');
    };

    if (googleSuccess) {
      window.history.replaceState({}, '', '/');
      fetch(`${API}/auth/session`, { credentials: 'same-origin' })
        .then(response => response.ok ? response.json() : Promise.reject(new Error('No se pudo validar la sesión de Google')))
        .then(({ usuario: usr }) => restaurarUsuario(usr))
        .catch(() => showToast('No se pudo validar el inicio de sesión con Google', 'error'));
    } else {
      const t = localStorage.getItem('token');
      const u = localStorage.getItem('usuario');
      if (t === AUTH_SESSION_MARKER && u) {
        fetch(`${API}/auth/session`, { credentials: 'same-origin' }).then(async response => {
          if (!response.ok) throw new Error('Sesión vencida');
          const data = await response.json();
          if (data.usuario?.rol === 'ADMIN' || data.usuario?.rol === 'RECEPCION') {
            localStorage.removeItem('token');
            localStorage.removeItem('usuario');
            setToken('');
            setUsuario(null);
            return;
          }
          restaurarUsuario(data.usuario);
        }).catch(() => {
          localStorage.removeItem('token');
          localStorage.removeItem('usuario');
          setToken('');
          setUsuario(null);
        });
      }
      // Mostrar toast de bienvenida si viene de Google
      const nombre = sessionStorage.getItem('bienvenido');
      if (nombre) {
        setTimeout(() => showToast(`¡Bienvenido, ${nombre}! 👋`), 300);
        sessionStorage.removeItem('bienvenido');
      }
    }
    const cargaCatalogos = window.setTimeout(() => {
      cargarServicios();
      cargarBarberos();
    }, 0);
    fetch(`${API}/promociones`).then(r => r.ok ? r.json() : []).then(d => setPromociones(Array.isArray(d) ? d : [])).catch(() => setPromociones([]));
    fetch(`${API}/configuracion/horarios`)
      .then(response => response.ok ? response.json() : [])
      .then(rows => {
        if (!Array.isArray(rows)) return;
        const byDay = new Map(rows.map(row => [row.diaSemana, row]));
        setHorarioNegocio(current => ({
          laborables: byDay.get(1) || current.laborables,
          domingo: byDay.get(0) || current.domingo,
        }));
      })
      .catch(error => console.error('No se pudo cargar el horario de la barbería:', error));
    // Señales que deja el Navbar cuando te trae de otra página (ej. /productos)
    let vistaTimer;
    let authTimer;
    let reservaTimer;
    const scrollTarget = sessionStorage.getItem('scrollTarget');
    const targetVista = sessionStorage.getItem('targetVista');
    const openAuth = sessionStorage.getItem('openAuth');
    if (scrollTarget) {
      sessionStorage.removeItem('scrollTarget');
      setTimeout(() => document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth' }), 300);
    }
    if (targetVista) {
      sessionStorage.removeItem('targetVista');
      vistaTimer = window.setTimeout(() => setVista(targetVista), 0);
    }
    if (openAuth) {
      sessionStorage.removeItem('openAuth');
      authTimer = window.setTimeout(() => setShowAuth(true), 0);
    }
    if (new URLSearchParams(window.location.search).get('reservar') === '1') {
      reservaTimer = window.setTimeout(() => {
        setVista('home');
        setShowReservaModal(true);
      }, 0);
      window.history.replaceState({}, '', '/');
    }
    return () => {
      window.clearTimeout(cargaCatalogos);
      window.clearTimeout(vistaTimer);
      window.clearTimeout(authTimer);
      window.clearTimeout(reservaTimer);
    };
  }, [navigate, cargarServicios, cargarBarberos]);

  useEffect(() => {
    if (token) {
      // Carga las citas y membresía del cliente al iniciar su sesión.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchMisCitas();
      fetchMiMembresia();
    }
  }, [token, fetchMisCitas, fetchMiMembresia]);

  const toggleServicio = (s) => {
    setErrorReserva('');
    setSelectedServicios(prev => prev.find(x => x.id === s.id) ? prev.filter(x => x.id !== s.id) : [...prev, s]);
    setSelectedHora('');
    setSlotsDisponibles([]);
  };

  const seleccionarFechaReserva = (fecha) => {
    setErrorReserva('');
    setSelectedFecha(fecha);
    setSelectedHora('');
    setSlotsDisponibles([]);
  };

  const toggleFlip = (id) => setFlippedServicios(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const totalPrecio = selectedServicios.reduce((s, x) => s + x.precio, 0);

  const reservar = async ({ nombreContacto, telefonoContacto, aceptaRecordatoriosWhatsapp, aceptaTerminos } = {}) => {
    if (reservando) return false;
    if (!usuario || !token) { setErrorReserva('Inicia sesión o crea una cuenta para reservar y guardar tu historial.'); return false; }
    if (!selectedServicios.length) { setErrorReserva('Selecciona al menos un servicio.'); return false; }
    if (!selectedBarbero) { setErrorReserva('Elige un barbero.'); return false; }
    if (!selectedFecha || !selectedHora) { setErrorReserva('Selecciona una fecha y un horario disponible.'); return false; }
    if (String(nombreContacto || '').trim().length < 2) { setErrorReserva('Escribe tu nombre para continuar.'); return false; }
    const digitosTelefono = String(telefonoContacto || '').replace(/\D/g, '');
    if (digitosTelefono.length < 10 || digitosTelefono.length > 15) { setErrorReserva('Escribe un número de teléfono válido, con 10 a 15 dígitos.'); return false; }
    if (!aceptaTerminos) { setErrorReserva('Acepta los términos y la política de datos para continuar.'); return false; }
    setReservando(true);
    setErrorReserva('');
    try {
      const r = await fetchWithTimeout(`${API}/citas`, 25000, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ barberoId: selectedBarbero.id, fecha: formatFechaLocal(selectedFecha), hora: selectedHora, servicioIds: selectedServicios.map(s => s.id), nota, nombreContacto, telefonoContacto, aceptaRecordatoriosWhatsapp, aceptaTerminos })
      });
      const data = await r.json();
      if (!r.ok) { setErrorReserva(data.error || 'No pudimos confirmar la cita. Revisa el horario y vuelve a intentar.'); return false; }
      setConfirmData(data); setShowConfirm(true); setShowReservaModal(false); setSelectedServicios([]); setSelectedBarbero(null); setSelectedFecha(null); setSelectedHora(''); setNota('');
      if (usuario) fetchMisCitas();
      return true;
    } catch (error) {
      setErrorReserva(error.name === 'AbortError' ? 'El servidor está tardando en responder. Intenta de nuevo en unos segundos.' : 'No se pudo conectar. Revisa tu conexión e inténtalo otra vez.');
      return false;
    } finally {
      setReservando(false);
    }
  };

  const cancelarCita = async (id) => {
    if (!window.confirm('¿Quieres cancelar esta cita?')) return;
    try {
      const r = await fetch(`${API}/citas/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) { showToast('Cita cancelada'); fetchMisCitas(); }
      else showToast('Error al cancelar', 'error');
    } catch { showToast('Error de conexión', 'error'); }
  };

  const buscarHorasReprogramacion = async (cita, fecha) => {
    setCitaEditando(cita);
    setFechaReprogramacion(fecha);
    setHorasReprogramacion([]);
    if (!fecha) return;
    setCargandoReprogramacion(true);
    try {
      const ids = cita.servicios?.map((item) => item.servicio?.id).filter(Boolean).join(',') || '';
      const response = await fetch(`${API}/citas/slots-disponibles?barberoId=${cita.barberoId}&fecha=${fecha}&servicioIds=${ids}`);
      const slots = await response.json();
      setHorasReprogramacion(Array.isArray(slots) ? slots : []);
    } catch { setHorasReprogramacion([]); }
    finally { setCargandoReprogramacion(false); }
  };

  const guardarReprogramacion = async (cita, hora) => {
    try {
      const response = await fetch(`${API}/citas/${cita.id}/reprogramar`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fecha: fechaReprogramacion, hora }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo cambiar la cita');
      setCitaEditando(null); setFechaReprogramacion(''); setHorasReprogramacion([]);
      showToast('Cita reprogramada'); fetchMisCitas();
    } catch (error) { showToast(error.message || 'Error de conexión', 'error'); }
  };

  const slotsRequestRef = useRef(0);
  const fetchSlotsDisponibles = useCallback(async () => {
    const requestId = ++slotsRequestRef.current;
    if (!selectedBarbero || !selectedFecha || !selectedServicios.length) {
      setSlotsDisponibles([]);
      setLoadingSlots(false);
      return;
    }
    setLoadingSlots(true);
    try {
      const fecha = formatFechaLocal(selectedFecha);
      const servicioIds = selectedServicios.map(s => s.id).join(',');
      const r = await fetchWithTimeout(`${API}/citas/slots-disponibles?barberoId=${selectedBarbero.id}&fecha=${fecha}&servicioIds=${servicioIds}`, 12000);
      const data = await r.json();
      if (requestId === slotsRequestRef.current) setSlotsDisponibles(r.ok && Array.isArray(data) ? data : []);
    } catch {
      if (requestId === slotsRequestRef.current) setSlotsDisponibles([]);
    } finally {
      if (requestId === slotsRequestRef.current) setLoadingSlots(false);
    }
  }, [selectedBarbero, selectedFecha, selectedServicios]);

  useEffect(() => {
    // Cambiar disponibilidad invalida la hora previamente elegida.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedHora('');
    fetchSlotsDisponibles();
  }, [fetchSlotsDisponibles]);

  const logout = () => { fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'same-origin' }).catch(() => {}); localStorage.removeItem('token'); localStorage.removeItem('usuario'); setUsuario(null); setToken(''); setMisCitas([]); setVista('home'); showToast('Sesión cerrada'); };

  const tickerText = '✦ LA FAMA BARBER ✦ ALL STARS ✦ MEDELLÍN ✦ EST. 2025 ✦ CORTES DE ÉLITE ✦ LA FAMA BARBER ✦ ALL STARS ✦ MEDELLÍN ✦ EST. 2025 ✦ CORTES DE ÉLITE ✦ ';


  return (
    <>

      <div className="noise" />
      <Cursor />

      <Navbar
        usuario={usuario}
        miMembresia={miMembresia}
        onHome={() => setVista('home')}
        onMisCitas={() => setVista('citas')}
        onReservar={abrirReserva}
        onLogout={logout}
        onEntrar={() => setShowAuth(true)}
      />

      {vista === 'home' && (<>
        <HeroCarousel
          onReservar={abrirReserva}
          onServicios={() => document.getElementById('servicios')?.scrollIntoView({ behavior: 'smooth' })}
        />

        {promociones.length > 0 && <section className="promotion-section" aria-label="Promociones y novedades">
          <div className="promotion-heading"><span className="section-tag">La Fama · temporada</span><h2 className="section-title">NOVEDADES Y<br /><span style={{ color: 'var(--rojo)' }}>PROMOCIONES</span></h2></div>
          <div className="promotion-grid">{promociones.slice(0, 3).map(promo => <article className="promotion-card" key={promo.id} role="button" tabIndex={0} onClick={() => setPromocionActiva(promo)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setPromocionActiva(promo); } }} aria-haspopup="dialog" aria-label={`Ver promoción: ${promo.titulo}`}>
            <img className="promotion-media" src={getImageUrl(promo.archivoUrl)} alt={`Publicidad: ${promo.titulo}`} loading="lazy" />
            <div className="promotion-shade" />
            <div className="promotion-copy"><span className="promotion-kicker">PROMOCIÓN ESPECIAL</span><h3>{promo.titulo}</h3><p>{promo.descripcion}</p>
              <span className="promotion-cta">{promo.ctaTexto || 'Ver promoción'} <span aria-hidden="true">→</span></span>
            </div>
          </article>)}</div>
        </section>}

        <section className="qs-section" id="nosotros">
          <div className="qs-img" style={{ backgroundImage: "url('https://images.unsplash.com/photo-1585747860715-2ba37e788b70?w=1200&q=85')" }} />
          <div className="qs-text">
            <span className="section-tag">Bienvenido</span>
            <h2 className="section-title">QUIÉNES<br /><span style={{ color: 'var(--rojo)' }}>SOMOS</span></h2>
            <p className="qs-lead">
              La Fama Barber nació en Medellín con una idea simple: el estilo no se improvisa, se construye con técnica, tiempo y buena conversación. Somos un equipo de barberos —All Stars— que se especializó en fades, diseño de barba y cortes clásicos, para que cada visita se sienta menos como un trámite y más como un ritual.
            </p>
            <p className="qs-copy">
              No trabajamos en serie. Cada corte empieza escuchando qué quieres proyectar, y termina con un acabado que puedas mantener fácil en tu día a día. Por eso nuestros clientes vuelven.
            </p>
            <div className="qs-stats">
              <div className="qs-stat"><span className="qs-stat-num">15<b>+</b></span><span className="qs-stat-label">Años de oficio</span></div>
              <div className="qs-stat"><span className="qs-stat-num">1:1</span><span className="qs-stat-label">Atención personalizada</span></div>
              <div className="qs-stat"><span className="qs-stat-num">100<b>%</b></span><span className="qs-stat-label">A tu estilo</span></div>
            </div>
          </div>
        </section>

        <BarberExperience />

        <div className="ticker"><span className="ticker-inner">{tickerText}{tickerText}</span></div>

        <section className="section" id="servicios">
          <div className="section-header">
            <span className="section-tag">Lo que hacemos</span>
            <h2 className="section-title">NUESTROS<br /><span style={{ color: 'var(--rojo)' }}>SERVICIOS</span></h2>

          </div>
          {loadingSvcs ? <div className="loading"><div className="spinner" />Cargando servicios...</div> : errorServicios ? <div className="loading">{errorServicios} <button type="button" className="btn-secondary" onClick={cargarServicios}>Reintentar</button></div> : servicios.length === 0 ? <div className="loading">Aún no hay servicios disponibles.</div> :
            <div className="servicios-grid">
              {servicios.map(s => {
                const sel = selectedServicios.find(x => x.id === s.id);
                const flipped = flippedServicios.has(s.id);
                return (
                  <div key={s.id} className="servicio-flip-wrap">
                    <div className={`servicio-card ${flipped ? 'flipped' : ''}`} onClick={() => toggleFlip(s.id)}>
                      <div className="servicio-face servicio-face-front">
                        <div className="servicio-card-bg" style={{ backgroundImage: `url(${s.imagen ? getImageUrl(s.imagen) : getServicioImg(s.nombre)})` }} />
                        <div className="servicio-tag-top">{getIcon(s.nombre)} {s.duracion} min</div>
                        {sel && <div className="servicio-check">✓</div>}
                        <div className="servicio-card-content">
                          <div className="servicio-nombre">{s.nombre}</div>
                          <div className="servicio-footer">
                            <div className="servicio-precio">{formatPrecio(s.precio)}</div>
                            <div className="servicio-flip-hint">Ver detalle ↻</div>
                          </div>
                        </div>
                      </div>
                      <div className="servicio-face servicio-face-back">
                        <div>
                          <div className="servicio-nombre">{s.nombre}</div>
                          <div className="servicio-duracion" style={{ marginBottom: 12 }}>{s.duracion} minutos</div>
                          <p className="servicio-desc-back">{s.descripcion}</p>
                        </div>
                        <div className="servicio-back-footer">
                          <div className="servicio-precio">{formatPrecio(s.precio)}</div>
                          <button
                            type="button"
                            className={`servicio-select-btn ${sel ? 'selected' : ''}`}
                            onClick={(e) => { e.stopPropagation(); toggleServicio(s); }}
                          >
                            {sel ? '✓ Elegido' : 'Elegir'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          }
        </section>

        <section className="section" style={{ background: 'var(--negro2)' }}>
          <div className="section-header">
            <span className="section-tag">El equipo</span>
            <h2 className="section-title">NUESTROS<br /> <span style={{ color: 'var(--rojo)' }}>BARBEROS</span></h2>

          </div>
          {loadingBarbs ? <div className="loading"><div className="spinner" />Cargando barberos...</div> : errorBarberos ? <div className="loading">{errorBarberos} <button type="button" className="btn-secondary" onClick={cargarBarberos}>Reintentar</button></div> : barberos.length === 0 ? <div className="loading">Aún no hay barberos disponibles.</div> :
            <div className="barberos-grid">
              {barberos.map((b, i) => (
                <div key={b.id} className={`barbero-card ${selectedBarbero?.id === b.id ? 'selected' : ''} ${b.aceptaNuevasCitas === false ? 'no-booking' : ''}`} onClick={() => b.aceptaNuevasCitas !== false && setSelectedBarbero(b)} aria-disabled={b.aceptaNuevasCitas === false}>
                  <BarberCardPhoto barbero={b} index={i} />
                  <div className="barbero-selected-badge">✓</div>
                  {b.aceptaNuevasCitas === false && <span className="barbero-paused-badge">AGENDA PAUSADA</span>}
                  <div className="barbero-card-content">
                    <div className="barbero-esp-tag">{b.especialidad}</div>
                    <div className="barbero-nombre">{b.nombre}</div>
                    {b.descripcion && <div className="barbero-desc">{b.descripcion}</div>}
                  </div>
                </div>
              ))}
            </div>
          }
        </section>

        <section className="section booking-section booking-cta-section" id="booking">
          <div className="section-header">
            <span className="section-tag">Agenda tu turno</span>
            <h2 className="section-title">RESERVA<br /><span style={{ color: 'var(--rojo)' }}>TU CITA</span></h2>
          </div>

          <div className="booking-cta-box">
            {(selectedServicios.length > 0 || selectedBarbero) ? (
              <div className="booking-cta-resumen">
                {selectedServicios.length > 0 && <span>{selectedServicios.map(s => s.nombre).join(' + ')}</span>}
                {selectedBarbero && <span>con {selectedBarbero.nombre}</span>}
              </div>
            ) : (
              <p className="booking-cta-copy">Agenda en pocos pasos y guarda tu historial de visitas en tu cuenta.</p>
            )}
            <button className="btn-reservar" style={{ margin: 0 }} onClick={abrirReserva}>
              CONTINUAR CON TU RESERVA →
            </button>
          </div>
        </section>
      </>)}

      {vista === 'citas' && (
        <section className={`section customer-appointments customer-appointments--${customerTheme}`} style={{ paddingTop: '120px' }}>
          <div className="section-header">
            <span className="section-tag">Tu historial</span>
            <h2 className="section-title">MIS<br />CITAS</h2>
            <div className="customer-appointments-actions">
              <button type="button" className="customer-home-button" onClick={() => { setVista('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <FaHome aria-hidden="true" /> Volver al inicio
              </button>
              <button
                type="button"
                className="customer-theme-toggle"
                onClick={() => setCustomerTheme(current => {
                  const next = current === 'dark' ? 'light' : 'dark';
                  localStorage.setItem('customer-theme', next);
                  return next;
                })}
                aria-label={`Cambiar a modo ${customerTheme === 'dark' ? 'claro' : 'oscuro'}`}
                aria-pressed={customerTheme === 'light'}
              >
                <span aria-hidden="true">{customerTheme === 'dark' ? '☀' : '☾'}</span>
                {customerTheme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
              </button>
            </div>
          </div>

          {miMembresia && (
            <div style={{ background: 'rgba(192,57,43,0.07)', border: '1px solid rgba(192,57,43,0.25)', padding: '20px 28px', marginBottom: 36, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ fontSize: 28 }}>⭐</span>
                <div>
                  <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 16, fontWeight: 600, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--blanco)' }}>
                    {miMembresia.membresia?.nombre}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--gris)', marginTop: 3, letterSpacing: 1 }}>
                    {miMembresia.membresia?.cortesIncluidos} cortes incluidos · {miMembresia.membresia?.descuento}% descuento en servicios
                  </div>
                  {miMembresia.membresia?.descripcion && (
                    <div style={{ fontSize: 11, color: 'var(--gris)', marginTop: 2, fontStyle: 'italic' }}>{miMembresia.membresia.descripcion}</div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 28 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, color: 'var(--rojo)', lineHeight: 1 }}>{miMembresia.cortesUsados}</div>
                  <div style={{ fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--gris)' }}>Usados</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 32, color: 'var(--blanco)', lineHeight: 1 }}>{Math.max(0, miMembresia.membresia?.cortesIncluidos - miMembresia.cortesUsados)}</div>
                  <div style={{ fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--gris)' }}>Disponibles</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 20, color: 'var(--gris)', lineHeight: 1.2 }}>{new Date(miMembresia.fechaFin).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                  <div style={{ fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--gris)' }}>Vence</div>
                </div>
              </div>
            </div>
          )}
          {loadingCitas ? <div className="loading"><div className="spinner" />Cargando...</div> :
            misCitas.length === 0 ? <div className="empty-state">No tienes citas agendadas aún.</div> :
              <div className="citas-grupos">
                {Object.entries(
                  misCitas.reduce((grupos, c) => {
                    const key = c.servicios?.map(s => s.servicio?.nombre).join(' + ') || 'Servicio';
                    (grupos[key] = grupos[key] || []).push(c);
                    return grupos;
                  }, {})
                ).map(([servicio, citasGrupo]) => (
                  <div key={servicio} className="cita-grupo">
                    <div className="cita-grupo-header">
                      <div className="cita-grupo-nombre">{servicio}</div>
                      <div className="cita-grupo-count">{citasGrupo.length}×</div>
                    </div>
                    <div className="cita-grupo-lista">
                      {citasGrupo.map(c => {
                        const activa = ['PENDIENTE', 'CONFIRMADA'].includes(c.estado);
                        const minutosHastaCita = (fechaHoraCita(c).getTime() - Date.now()) / 60000;
                        const pasada = activa && minutosHastaCita <= 0;
                        const puedeCambiarHora = activa && minutosHastaCita > 20;
                        const puedeCancelar = activa && minutosHastaCita > 0;
                        const estadoVista = c.estado === 'COMPLETADA'
                          ? 'Finalizada'
                          : c.estado === 'NO_ASISTIO'
                            ? 'No asististe'
                            : pasada
                              ? 'Pendiente de cierre'
                              : c.estado === 'CANCELADA'
                                ? 'Cancelada'
                                : c.estado === 'PENDIENTE'
                                  ? 'Pendiente'
                                  : 'Confirmada';
                        const claseEstado = pasada ? 'PENDIENTE_CIERRE' : c.estado;
                        return (
                          <div key={c.id} className="cita-item">
                            <span className={`cita-item-estado estado-${claseEstado}`}>{estadoVista}</span>
                            <div className="cita-item-info">
                              <span className="cita-item-detalle">👤 {c.barbero?.nombre}</span>
                              <span className="cita-item-detalle">📅 {formatFecha(c.fecha)}</span>
                              <span className="cita-item-detalle">🕐 {c.hora}</span>
                              {c.nota && <span className="cita-item-detalle">📝 {c.nota}</span>}
                              {pasada && <span className="cita-item-detalle cita-item-cierre-hint">El equipo actualizará si fue atendida o si no asististe.</span>}
                            </div>
                            {(puedeCambiarHora || puedeCancelar) && <div className="cita-item-acciones">
                              {puedeCambiarHora && <button className="cita-item-cambiar" onClick={() => { setCitaEditando(citaEditando?.id === c.id ? null : c); setFechaReprogramacion(''); setHorasReprogramacion([]); }}>Cambiar hora</button>}
                              {puedeCancelar && <button className="cita-item-cancelar" onClick={() => cancelarCita(c.id)}>Cancelar</button>}
                            </div>}
                            {activa && minutosHastaCita > 0 && minutosHastaCita <= 20 && <p className="cita-item-cierre-hint">Faltan 20 minutos o menos: para liberar el espacio, solo puedes cancelar la cita.</p>}
                            {citaEditando?.id === c.id && <div className="cita-reprogramar">
                              <label>Elige otra fecha <input type="date" min={new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())} value={fechaReprogramacion} onChange={(event) => buscarHorasReprogramacion(c, event.target.value)} /></label>
                              {cargandoReprogramacion ? <span>Buscando horarios…</span> : fechaReprogramacion && !horasReprogramacion.length ? <span>No hay espacios libres ese día.</span> : null}
                              {horasReprogramacion.map((hora) => <button key={hora} onClick={() => guardarReprogramacion(c, hora)}>{hora}</button>)}
                            </div>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
          }
        </section>
      )}



      {/* ── SECCIÓN DIRECCIÓN ── */}
      {vista === 'home' && <section id="ubicacion" className="direccion-section">
        <div className="direccion-info">
          <span className="direccion-tag">Encuéntranos</span>
          <h2 className="direccion-title">ESTAMOS<br /><span style={{ color: 'var(--rojo)' }}>UBICADOS</span></h2>

          <div className="direccion-item">
            <span className="direccion-icon">📍</span>
            <div>
              <div className="direccion-label">Dirección</div>
              <div className="direccion-valor">Calle 64B #95-26, Robledo <br />Medellín, Colombia</div>
            </div>
          </div>

          <div className="direccion-item">
            <span className="direccion-icon">🕐</span>
            <div>
              <div className="direccion-label">Horario</div>
              <div className="direccion-valor">
                {horarioNegocio.laborables.abierto ? `Lun – Sáb · ${formatoHoraComercial(horarioNegocio.laborables.horaApertura)} – ${formatoHoraComercial(horarioNegocio.laborables.horaCierre)}` : 'Lun – Sáb · Cerrado'}
                <br />
                {horarioNegocio.domingo.abierto ? `Dom · ${formatoHoraComercial(horarioNegocio.domingo.horaApertura)} – ${formatoHoraComercial(horarioNegocio.domingo.horaCierre)}` : 'Dom · Cerrado'}
              </div>
            </div>
          </div>

          <div className="direccion-item">
            <span className="direccion-icon"><FaWhatsapp /></span>
            <div>
              <div className="direccion-label">WhatsApp</div>
              <a className="direccion-valor" href="https://wa.me/573013090185" target="_blank" rel="noopener noreferrer">+57 301 309 0185</a>
            </div>
          </div>
        </div>

        <iframe
          className="direccion-mapa"
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3965.8602896787675!2d-75.60575612742956!3d6.282090501833819!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x8e4429930136ca0d%3A0x713dffa43f73edf1!2sLa%20Fama%20Barbershop%20All-Star!5e0!3m2!1ses-419!2sco!4v1775200227931!5m2!1ses-419!2sco"
          allowFullScreen=""
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title="La Fama Barber"
        />
      </section>}

      <Footer />

      {showAuth && <ModalAuth onClose={() => { setShowAuth(false); reservaTrasLoginRef.current = false; }} onLogin={(u, t) => {
        setUsuario(u);
        setToken(t);
        setTimeout(() => showToast(`¡Bienvenido, ${u.nombre}! 👋`), 100);
        if (u.rol === 'ADMIN') navigate('/admin');
        else if (u.rol === 'RECEPCION') navigate('/recepcion');
        else if (reservaTrasLoginRef.current) { reservaTrasLoginRef.current = false; setShowReservaModal(true); }
      }} />}

      {showConfirm && confirmData && (
        <div className="modal-overlay confirm-modal-overlay" onClick={() => setShowConfirm(false)}>
          <div className="confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="confirm-icon">✓</div>
            <div className="confirm-title">{confirmData.estado === 'CONFIRMADA' ? '¡CITA CONFIRMADA!' : 'SOLICITUD REGISTRADA'}</div>
            <div className="confirm-sub">{confirmData.estado === 'CONFIRMADA' ? 'Te esperamos en La Fama Barber. Llega 5 min antes.' : 'La cita queda pendiente de revisión. Si el equipo no alcanza a confirmarla, se confirmará automáticamente al cumplir 15 minutos. Puedes revisar el estado en Mis citas.'}</div>
            <div className="confirm-details">
              <div className="confirm-row"><span className="confirm-row-key">Servicios</span><span className="confirm-row-val">{confirmData.servicios?.map(s => s.servicio?.nombre).join(', ')}</span></div>
              <div className="confirm-row"><span className="confirm-row-key">Barbero</span><span className="confirm-row-val">{confirmData.barbero?.nombre}</span></div>
              <div className="confirm-row"><span className="confirm-row-key">Fecha</span><span className="confirm-row-val">{formatFecha(confirmData.fecha)}</span></div>
              <div className="confirm-row"><span className="confirm-row-key">Hora</span><span className="confirm-row-val">{confirmData.hora}</span></div>
            </div>
            <p className="calendar-reminder-note">Elige cómo guardar la cita. Google Calendar se abre en otra pestaña; el archivo .ics sirve para Apple Calendar, Outlook y otras apps compatibles.</p>
            <div className="calendar-reminder-actions">
              <a className="btn-primary" href={buildGoogleCalendarUrl(confirmData)} target="_blank" rel="noopener noreferrer">AÑADIR A GOOGLE CALENDAR</a>
              <button className="calendar-ics-button" type="button" onClick={() => downloadAppointmentIcs(confirmData)}>DESCARGAR PARA APPLE / OUTLOOK (.ICS)</button>
            </div>
            <button className="btn-primary" style={{ width: '100%' }} onClick={() => setShowConfirm(false)}>PERFECTO</button>
          </div>
        </div>
      )}

      {toast && <Toast msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}


      {showReservaModal && <ReservaModal
        onClose={cerrarReserva}
        servicios={servicios}
        barberos={barberos}
        loadingServicios={loadingSvcs}
        loadingBarberos={loadingBarbs}
        errorServicios={errorServicios}
        errorBarberos={errorBarberos}
        onRetryCatalogs={() => { cargarServicios(); cargarBarberos(); }}
        selectedServicios={selectedServicios}
        onToggleServicio={toggleServicio}
        selectedBarbero={selectedBarbero}
        onSelectBarbero={seleccionarBarberoReserva}
        selectedFecha={selectedFecha}
        onSelectFecha={seleccionarFechaReserva}
        selectedHora={selectedHora}
        onSelectHora={setSelectedHora}
        slotsDisponibles={slotsDisponibles}
        loadingSlots={loadingSlots}
        nota={nota}
        onNotaChange={setNota}
        totalPrecio={totalPrecio}
        usuario={usuario}
        onRequestLogin={() => { reservaTrasLoginRef.current = true; setShowReservaModal(false); setShowAuth(true); }}
        onConfirmar={reservar}
        reservando={reservando}
        errorReserva={errorReserva}
        onClearError={() => setErrorReserva('')}
        onGoogleLogin={() => { sessionStorage.setItem('reservaTrasLogin', '1'); window.location.href = `${API.replace(/\/api\/?$/, '')}/api/auth/google`; }}
      />}

      {/* Botones flotantes: WhatsApp + Instagram en un solo contenedor fijo */}
      <div className="floating-actions">
        <a
          href="https://www.instagram.com/lafamabarbergr"
          target="_blank"
          rel="noopener noreferrer"
          className="instagram-float"
        >
          <FaInstagram />
        </a>

        <a
          href="https://wa.me/573013090185?text=Hola%20quiero%20agendar%20un%20corte%20"
          target="_blank"
          rel="noopener noreferrer"
          className="whatsapp-float"
        >
          <FaWhatsapp />
        </a>
      </div>

      <div className="mobile-action-bar">
        {usuario ? (
          <button type="button" className={`mab-item mab-my-appointments ${vista === 'citas' ? 'active' : ''}`} onClick={() => {
            setVista('citas');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }} aria-current={vista === 'citas' ? 'page' : undefined}>
            <FaCalendarAlt className="mab-icon" />
            <span className="mab-label">Mis citas</span>
          </button>
        ) : (
          <a href="https://www.instagram.com/lafamabarbergr" target="_blank" rel="noopener noreferrer" className="mab-item mab-instagram">
            <FaInstagram className="mab-icon" />
            <span className="mab-label">Instagram</span>
          </a>
        )}
        <a href="https://wa.me/573013090185?text=Hola%20quiero%20agendar%20un%20corte" target="_blank" rel="noopener noreferrer" className="mab-item mab-whatsapp">
          <FaWhatsapp className="mab-icon" />
          <span className="mab-label">WhatsApp</span>
        </a>
        <button type="button" className={`mab-item ${vista === 'citas' ? 'mab-home' : 'mab-location'}`} onClick={() => {
          setVista('home');
          if (vista === 'home') setTimeout(() => document.getElementById('ubicacion')?.scrollIntoView({ behavior: 'smooth' }), 100);
          else window.scrollTo({ top: 0, behavior: 'smooth' });
        }}>
          {vista === 'citas' ? <FaHome className="mab-icon" /> : <FaMapMarkerAlt className="mab-icon" />}
          <span className="mab-label">{vista === 'citas' ? 'Inicio' : 'Ubicación'}</span>
        </button>
        <button className="mab-item mab-cta" onClick={abrirReserva}>
          <FaCut className="mab-icon" />
          <span className="mab-label">Reservar</span>
        </button>
      </div>

      {promocionActiva && <div className="promotion-dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPromocionActiva(null); }}>
        <section className="promotion-dialog" role="dialog" aria-modal="true" aria-labelledby="promotion-dialog-title">
          <button type="button" className="promotion-dialog-close" onClick={() => setPromocionActiva(null)} aria-label="Cerrar promoción">×</button>
          <div className="promotion-dialog-art"><img src={getImageUrl(promocionActiva.archivoUrl)} alt={`Publicidad: ${promocionActiva.titulo}`} /></div>
          <div className="promotion-dialog-copy"><span className="promotion-kicker">LA FAMA · NOVEDADES</span><h2 id="promotion-dialog-title">{promocionActiva.titulo}</h2>
            {promocionActiva.descripcion && <p>{promocionActiva.descripcion}</p>}
            <a className="promotion-cta" href={promocionActiva.ctaUrl || '#reservar'} onClick={event => {
              if (!promocionActiva.ctaUrl || promocionActiva.ctaUrl === '#reservar') { event.preventDefault(); setPromocionActiva(null); abrirReserva(); }
              else setPromocionActiva(null);
            }}>{promocionActiva.ctaTexto || 'Ver más'} <span aria-hidden="true">→</span></a>
          </div>
        </section>
      </div>}

    </>

  );
}
