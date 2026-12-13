import { useState, useEffect, useCallback, useRef } from "react";
import { API, AUTH_SESSION_MARKER } from "./services/api";
import { formatFechaCalendario } from "./utils/fechaCalendario";

const getToken = () => localStorage.getItem("admin_token");
const DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const horariosBaseBarbero = () => DIAS_SEMANA.map((_, diaSemana) => ({
  diaSemana, usaHorarioGeneral: true, abierto: true,
  horaApertura: "09:00", horaCierre: diaSemana === 0 ? "16:00" : "21:00",
  pausaInicio: "", pausaFin: "",
}));
const fechaBogota = (daysFromToday = 0) => {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + daysFromToday)).toISOString().slice(0, 10);
};
const fechaCierreLegible = (fecha) => new Intl.DateTimeFormat('es-CO', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
}).format(new Date(fecha));
const PANEL_CONFIG = {
  admin: { name: "Administrativo", roles: ["ADMIN"], initialPage: "dashboard", pages: null },
  recepcion: { name: "Recepción", roles: ["ADMIN", "RECEPCION"], initialPage: "citas", pages: ["citas", "horarios"] },
  productos: { name: "Inventario", roles: ["ADMIN", "PRODUCTOS"], initialPage: "productos", pages: ["productos"] },
};

/** Convierte una ruta relativa ("/uploads/foto.jpg") en URL completa,
 *  usando el mismo origen que la API configurada. Si ya es una URL
 *  absoluta (http/https), la devuelve tal cual. */
const getImageUrl = (img) => {
  if (!img) return "";
  return img.startsWith("/") ? API.replace('/api', '') + img : img;
};

const optimizarFotoBarbero = async (file) => {
  if (!file || typeof createImageBitmap !== "function") return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const maxSide = 1400;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!blob || blob.size >= file.size) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "foto-barbero";
    return new File([blob], `${baseName}.webp`, { type: "image/webp", lastModified: Date.now() });
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }
};

const apiFetch = async (path, options = {}) => {
  const token = getToken();
  const res = await fetch(`${API}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...options,
  });
  const data = await res.json();
  if (res.status === 401) {
    localStorage.removeItem("admin_token");
    localStorage.removeItem("admin_user");
    window.location.reload();
  }
  if (!res.ok) throw data;
  return data;
};

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Barlow+Condensed:wght@300;400;500;600;700&family=Barlow:wght@300;400;500&display=swap');

  * { margin: 0; padding: 0; box-sizing: border-box; }
  :root {
    --rojo: #c0392b;
    --rojo-vivo: #e74c3c;
    --negro: #080808;
    --negro2: #111111;
    --negro3: #1a1a1a;
    --negro4: #222222;
    --blanco: #f0ece4;
    --gris: #666;
    --gris2: #444;
    --oro: #d4a843;
    --verde: #27ae60;
    --azul: #2980b9;
  }

  body { background: var(--negro); color: var(--blanco); font-family: 'Barlow', sans-serif; }
  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: var(--negro2); }
  ::-webkit-scrollbar-thumb { background: var(--rojo); }

  /* LAYOUT */
  .admin-layout { display: flex; min-height: 100vh; width: 100%; overflow-x: hidden; }

  /* SIDEBAR */
/*   .sidebar {
    width: 260px;
    background: var(--negro2);
    border-right: 1px solid rgba(192,57,43,0.15);
    display: flex;
    flex-direction: column;
    position: fixed;
    top: 0; left: 0; bottom: 0;
    z-index: 50;
  } */

    .sidebar {
    width: 260px;
    background: var(--negro2);
    border-right: 1px solid rgba(192,57,43,0.15);
    display: flex;
    flex-direction: column;
    position: fixed;
    top: 0; left: 0; bottom: 0;
    z-index: 50;
    overflow-y: auto;
  }

  .sidebar-logo {
    padding: 28px 24px;
    border-bottom: 1px solid rgba(192,57,43,0.15);
  }

  .sidebar-logo-text {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 22px;
    letter-spacing: 3px;
  }

  .sidebar-logo-text span { color: var(--rojo); }

  .sidebar-tag {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 10px;
    letter-spacing: 3px;
    text-transform: uppercase;
    color: var(--rojo);
    margin-top: 4px;
  }

  .sidebar-nav { flex: 1; padding: 20px 0; }

  .sidebar-section {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 9px;
    letter-spacing: 3px;
    text-transform: uppercase;
    color: var(--gris);
    padding: 16px 24px 8px;
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 24px;
    cursor: pointer;
    transition: all 0.2s;
    border-left: 3px solid transparent;
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 14px;
    letter-spacing: 1px;
    color: var(--gris);
    background: none;
    border-right: none;
    border-top: none;
    border-bottom: none;
    width: 100%;
    text-align: left;
    text-transform: uppercase;
  }

  .nav-item:hover { color: var(--blanco); background: rgba(255,255,255,0.03); }

  .nav-item.active {
    color: var(--blanco);
    border-left-color: var(--rojo);
    background: rgba(192,57,43,0.08);
  }

  .nav-item-icon { font-size: 16px; width: 20px; text-align: center; }

  .sidebar-footer {
    padding: 20px 24px;
    border-top: 1px solid rgba(255,255,255,0.06);
  }

  .sidebar-user {
    font-size: 12px;
    color: var(--gris);
    margin-bottom: 12px;
  }

  .sidebar-user strong { color: var(--blanco); display: block; font-size: 14px; margin-bottom: 2px; }

  .btn-logout {
    width: 100%;
    background: none;
    border: 1px solid rgba(192,57,43,0.3);
    color: var(--rojo);
    padding: 10px;
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 11px;
    letter-spacing: 2px;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 0.2s;
  }

  .btn-logout:hover { background: rgba(192,57,43,0.1); }

  /* MAIN */
  .main-content {
    margin-left: 260px;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  .topbar {
    background: var(--negro2);
    border-bottom: 1px solid rgba(255,255,255,0.06);
    padding: 0 40px;
    height: 64px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: sticky;
    top: 0;
    z-index: 40;
  }

  .topbar-title {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 24px;
    letter-spacing: 2px;
  }

  .topbar-date {
    font-size: 12px;
    color: var(--gris);
    font-family: 'Barlow Condensed', sans-serif;
    letter-spacing: 1px;
  }

  .page-content { padding: 40px; min-width: 0; width: 100%; }

  .dashboard-catalog-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 24px;
    margin-bottom: 32px;
  }
  .dashboard-catalog-card {
    min-width: 0;
    padding: 24px;
    background: var(--negro2);
    border: 1px solid rgba(255,255,255,0.04);
    overflow-wrap: anywhere;
  }

  /* STATS */
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 2px;
    margin-bottom: 40px;
  }

  .stat-card {
    background: var(--negro2);
    padding: 28px 24px;
    border: 1px solid rgba(255,255,255,0.04);
    position: relative;
    overflow: hidden;
  }

  .stat-card::after {
    content: '';
    position: absolute;
    bottom: 0; left: 0; right: 0;
    height: 2px;
  }

  .stat-card.red::after { background: var(--rojo); }
  .stat-card.gold::after { background: var(--oro); }
  .stat-card.green::after { background: var(--verde); }
  .stat-card.blue::after { background: var(--azul); }

  .stat-label {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 10px;
    letter-spacing: 3px;
    text-transform: uppercase;
    color: var(--gris);
    margin-bottom: 12px;
  }

  .stat-value {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 48px;
    line-height: 1;
    margin-bottom: 8px;
  }

  .stat-card.red .stat-value { color: var(--rojo); }
  .stat-card.gold .stat-value { color: var(--oro); }
  .stat-card.green .stat-value { color: var(--verde); }
  .stat-card.blue .stat-value { color: var(--azul); }

  .stat-sub { font-size: 12px; color: var(--gris); font-weight: 300; }

  /* SECTION HEADER */
  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24px;
    flex-wrap: wrap;
    gap: 12px;
  }

  .section-title {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 28px;
    letter-spacing: 2px;
  }

  /* BUTTONS */
  .btn-primary {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 12px;
    letter-spacing: 2px;
    text-transform: uppercase;
    background: var(--rojo);
    color: var(--blanco);
    border: none;
    padding: 10px 24px;
    cursor: pointer;
    transition: background 0.2s;
    font-weight: 600;
  }

  .horarios-acciones { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 18px; }
  .horarios-filtros { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr)); align-items: end; gap: 12px; margin-bottom: 16px; }
  .horarios-filtros .field-label { width: 100%; min-width: 0; margin: 0; }
  .horarios-acciones .horario-slot-btn,
  .horario-bloqueado-item .horario-habilitar-btn {
    min-height: 42px; padding: 9px 14px; border: 1px solid rgba(192,57,43,.75);
    border-radius: 8px; background: rgba(192,57,43,.12); color: var(--blanco);
    font: 600 12px 'Barlow Condensed', sans-serif; letter-spacing: 1.1px;
    text-transform: uppercase; cursor: pointer; transition: background .18s ease, border-color .18s ease, transform .18s ease;
  }
  .horarios-acciones .horario-slot-btn:hover:not(:disabled),
  .horario-bloqueado-item .horario-habilitar-btn:hover:not(:disabled) {
    background: var(--rojo); border-color: var(--rojo-vivo); transform: translateY(-1px);
  }
  .horarios-acciones .horario-slot-btn:disabled,
  .horario-bloqueado-item .horario-habilitar-btn:disabled { cursor: wait; opacity: .62; }
  .horario-bloqueado-item {
    display: flex; justify-content: space-between; align-items: center; gap: 12px;
    padding: 12px 14px; border: 1px solid rgba(192,57,43,.45); border-radius: 9px;
    background: rgba(192,57,43,.1); color: var(--blanco);
  }
  .horarios-bloqueados-titulo { margin: 14px 0 8px; color: var(--blanco); font: 600 13px 'Barlow Condensed', sans-serif; letter-spacing: 1.2px; text-transform: uppercase; }
  .horarios-sin-bloqueos { color: var(--gris); font-size: 13px; }
  .horario-bloqueado-item .horario-estado { color: #ff8b80; font-size: 13px; }
  @media (max-width: 520px) {
    .horario-bloqueado-item { align-items: stretch; flex-direction: column; }
    .horario-bloqueado-item .horario-habilitar-btn { width: 100%; }
    .horarios-acciones .horario-slot-btn { flex: 1 1 130px; }
  }

  .btn-primary:hover { background: var(--rojo-vivo); }

  .btn-sm {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 11px;
    letter-spacing: 1px;
    text-transform: uppercase;
    padding: 6px 14px;
    cursor: pointer;
    transition: all 0.2s;
    border: 1px solid;
    background: none;
  }

  .btn-confirm { color: var(--verde); border-color: rgba(39,174,96,0.4); }
  .btn-confirm:hover { background: rgba(39,174,96,0.1); }
  .btn-complete { color: var(--azul); border-color: rgba(41,128,185,0.4); }
  .btn-complete:hover { background: rgba(41,128,185,0.1); }
  .btn-cancel { color: var(--rojo); border-color: rgba(192,57,43,0.4); }
  .btn-cancel:hover { background: rgba(192,57,43,0.1); }
  .btn-edit { color: var(--oro); border-color: rgba(212,168,67,0.4); }
  .btn-edit:hover { background: rgba(212,168,67,0.1); }
  .btn-delete { color: var(--rojo); border-color: rgba(192,57,43,0.3); }
  .btn-delete:hover { background: rgba(192,57,43,0.08); }

  /* TABLE */
  .table-wrap {
    background: var(--negro2);
    border: 1px solid rgba(255,255,255,0.04);
    overflow-x: auto;
  }

  table { width: 100%; border-collapse: collapse; }

  thead tr {
    border-bottom: 1px solid rgba(192,57,43,0.2);
    background: rgba(192,57,43,0.05);
  }

  th {
    padding: 14px 20px;
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 10px;
    letter-spacing: 2px;
    text-transform: uppercase;
    color: var(--rojo);
    text-align: left;
    font-weight: 600;
  }

  tbody tr {
    border-bottom: 1px solid rgba(255,255,255,0.03);
    transition: background 0.15s;
  }

  tbody tr:hover { background: rgba(255,255,255,0.02); }

  td {
    padding: 14px 20px;
    font-size: 13px;
    vertical-align: middle;
  }

  .td-actions { display: flex; gap: 8px; flex-wrap: wrap; }

  /* ESTADO BADGE */
  .badge {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 10px;
    letter-spacing: 2px;
    text-transform: uppercase;
    padding: 4px 10px;
    border: 1px solid;
    display: inline-block;
  }

  .badge-PENDIENTE { color: var(--oro); border-color: rgba(212,168,67,0.4); }
  .badge-CONFIRMADA { color: var(--verde); border-color: rgba(39,174,96,0.4); }
  .badge-CANCELADA { color: var(--gris); border-color: rgba(100,100,100,0.3); }
  .badge-COMPLETADA { color: var(--azul); border-color: rgba(41,128,185,0.4); }
  .badge-NO_ASISTIO { color: #ff5b5b; border-color: rgba(255,70,70,0.55); background: rgba(150,20,20,0.14); }

  /* CARDS GRID */
  .cards-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 2px;
  }

  .item-card {
    background: var(--negro2);
    padding: 28px 24px;
    border: 1px solid rgba(255,255,255,0.04);
    position: relative;
    transition: border-color 0.2s;
  }

  .item-card:hover { border-color: rgba(192,57,43,0.3); }

  .item-card-name {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 20px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1px;
    margin-bottom: 6px;
  }

  .item-card-sub { font-size: 13px; color: var(--gris); margin-bottom: 16px; font-weight: 300; }
  .item-card-price { font-family: 'Bebas Neue', sans-serif; font-size: 28px; color: var(--rojo); margin-bottom: 16px; }
  .item-card-actions { display: flex; gap: 8px; }

  /* MODAL */
  .modal-overlay {
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.9);
    z-index: 200;
    display: flex; align-items: center; justify-content: center;
    animation: fadeIn 0.2s ease;
  }

  @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

  .modal {
    background: var(--negro2);
    border: 1px solid rgba(192,57,43,0.3);
    padding: 36px;
    width: 90%;
    max-width: 480px;
    max-height: 90vh;
    overflow-y: auto;
    animation: slideUp 0.3s ease;
    position: relative;
  }

  @keyframes slideUp {
    from { transform: translateY(20px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }

  .modal-title {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 28px;
    letter-spacing: 2px;
    margin-bottom: 24px;
  }

  .modal-close {
    position: absolute; top: 16px; right: 16px;
    background: none; border: none;
    color: var(--gris); font-size: 18px; cursor: pointer;
  }

  .modal-close:hover { color: var(--blanco); }

  .field-label {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 10px;
    letter-spacing: 3px;
    text-transform: uppercase;
    color: var(--rojo);
    margin-bottom: 8px;
    display: block;
    margin-top: 16px;
  }

  .field-label:first-of-type { margin-top: 0; }

  .input {
    width: 100%;
    background: var(--negro);
    border: 1px solid rgba(255,255,255,0.08);
    color: var(--blanco);
    padding: 12px 14px;
    font-family: 'Barlow', sans-serif;
    font-size: 14px;
    outline: none;
    transition: border-color 0.2s;
    margin-bottom: 4px;
  }

  .input:focus { border-color: var(--rojo); }
  .input::placeholder { color: rgba(255,255,255,0.2); }

  .modal-actions {
    display: flex; gap: 12px; margin-top: 24px;
  }

  .btn-full {
    flex: 1;
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 12px;
    letter-spacing: 2px;
    text-transform: uppercase;
    padding: 12px;
    cursor: pointer;
    transition: all 0.2s;
    font-weight: 600;
  }

  .btn-full.primary { background: var(--rojo); color: var(--blanco); border: none; }
  .btn-full.primary:hover { background: var(--rojo-vivo); }
  .btn-full.secondary { background: none; border: 1px solid rgba(255,255,255,0.1); color: var(--gris); }
  .btn-full.secondary:hover { border-color: var(--blanco); color: var(--blanco); }

  .error-msg {
    background: rgba(192,57,43,0.1);
    border: 1px solid rgba(192,57,43,0.3);
    color: var(--rojo-vivo);
    padding: 10px 14px;
    font-size: 13px;
    margin-top: 12px;
  }

  .success-msg {
    background: rgba(39,174,96,0.1);
    border: 1px solid rgba(39,174,96,0.3);
    color: var(--verde);
    padding: 10px 14px;
    font-size: 13px;
    margin-bottom: 16px;
  }

  /* LOADING */
  .loading {
    display: flex; align-items: center; justify-content: center;
    padding: 60px; color: var(--gris);
    font-family: 'Barlow Condensed', sans-serif;
    letter-spacing: 3px; text-transform: uppercase; font-size: 12px;
  }

  .spinner {
    width: 18px; height: 18px;
    border: 2px solid rgba(192,57,43,0.3);
    border-top-color: var(--rojo);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    margin-right: 12px;
  }

  @keyframes spin { to { transform: rotate(360deg); } }

  .empty {
    text-align: center; padding: 60px; color: var(--gris);
    font-size: 14px; border: 1px dashed rgba(255,255,255,0.06); font-weight: 300;
  }

  .session-toast {
    position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
    z-index: 999; background: var(--negro2); border: 1px solid rgba(192,57,43,0.4);
    color: var(--blanco); padding: 14px 28px; font-family: 'Barlow Condensed', sans-serif;
    font-size: 14px; letter-spacing: 1px; box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    animation: sessionToastIn 0.3s ease, sessionToastOut 0.3s ease 2.2s forwards;
  }
  @keyframes sessionToastIn { from { opacity: 0; transform: translate(-50%, -10px); } to { opacity: 1; transform: translate(-50%, 0); } }
  @keyframes sessionToastOut { to { opacity: 0; transform: translate(-50%, -10px); } }

  /* WHATSAPP */
  .wa-card {
    background: var(--negro2);
    border: 1px solid rgba(255,255,255,0.04);
    padding: 32px;
    margin-bottom: 24px;
  }

  .wa-header {
    display: flex; align-items: center; gap: 16px; margin-bottom: 20px;
  }

  .wa-icon {
    width: 52px; height: 52px;
    background: rgba(37,211,102,0.1);
    border: 1px solid rgba(37,211,102,0.3);
    display: flex; align-items: center; justify-content: center;
    font-size: 24px;
  }

  .wa-title {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 22px; letter-spacing: 2px;
  }

  .wa-sub { font-size: 13px; color: var(--gris); font-weight: 300; }

  .wa-steps { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; margin-top: 24px; }

  .wa-step {
    background: var(--negro);
    border: 1px solid rgba(255,255,255,0.04);
    padding: 20px;
  }

  .wa-step-num {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 36px; color: rgba(37,211,102,0.3); line-height: 1; margin-bottom: 8px;
  }

  .wa-step-title {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 14px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 1px; margin-bottom: 6px;
  }

  .wa-step-desc { font-size: 12px; color: var(--gris); line-height: 1.6; font-weight: 300; }

  .wa-code {
    background: var(--negro);
    border: 1px solid rgba(37,211,102,0.2);
    padding: 20px 24px;
    font-family: 'Courier New', monospace;
    font-size: 13px;
    color: #2ecc71;
    margin-top: 20px;
    overflow-x: auto;
    white-space: pre;
    line-height: 1.6;
  }

  .wa-btn {
    display: inline-flex; align-items: center; gap: 8px;
    background: #25d366;
    color: #000;
    border: none;
    padding: 12px 28px;
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 13px; letter-spacing: 2px; text-transform: uppercase;
    cursor: pointer; font-weight: 700; margin-top: 20px;
    transition: background 0.2s; text-decoration: none;
  }

  .wa-btn:hover { background: #20b95a; }

  /* LOGIN */
  .login-page {
    min-height: 100vh;
    display: flex; align-items: center; justify-content: center;
    background: var(--negro);
    position: relative;
  }

  .login-bg {
    position: absolute; inset: 0;
    background: radial-gradient(ellipse 60% 60% at 50% 50%, rgba(192,57,43,0.08) 0%, transparent 70%);
  }

  .login-box {
    background: var(--negro2);
    border: 1px solid rgba(192,57,43,0.2);
    padding: 52px 48px;
    width: 90%; max-width: 420px;
    position: relative; z-index: 2;
  }

  .login-logo {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 32px; letter-spacing: 3px;
    margin-bottom: 4px;
  }

  .login-logo span { color: var(--rojo); }
  .login-tag { font-family: 'Barlow Condensed', sans-serif; font-size: 10px; letter-spacing: 4px; text-transform: uppercase; color: var(--rojo); margin-bottom: 32px; }
  .login-title { font-family: 'Bebas Neue', sans-serif; font-size: 28px; letter-spacing: 2px; margin-bottom: 6px; }
  .login-sub { color: var(--gris); font-size: 13px; margin-bottom: 28px; font-weight: 300; }

  /* FILTER BAR */
  .filter-bar {
    display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap;
  }

  .filter-btn {
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 11px; letter-spacing: 2px; text-transform: uppercase;
    padding: 8px 16px; cursor: pointer;
    border: 1px solid rgba(255,255,255,0.08);
    background: none; color: var(--gris);
    transition: all 0.2s;
  }

  .filter-btn:hover { color: var(--blanco); border-color: rgba(255,255,255,0.2); }
  .filter-btn.active { color: var(--blanco); border-color: var(--rojo); background: rgba(192,57,43,0.1); }

  /* ── RESPONSIVE ── */

  @media (max-width: 1024px) {
    .stats-grid { grid-template-columns: repeat(2, 1fr); }
    .cards-grid { grid-template-columns: repeat(2, 1fr); }
    .page-content { padding: 24px; }
  }

  @media (max-width: 768px) {
    .sidebar { display: none; }
    .sidebar.sidebar-open { display: flex; }
    .main-content { margin-left: 0; }
    .page-content { padding: 16px; }
    .dashboard-catalog-grid { gap: 12px; }
    .dashboard-catalog-card { padding: 16px; }
    .topbar { padding: 0 16px; height: 56px; }
    .topbar-title { font-size: 18px; }
    .topbar-date { display: none; }
    .stats-grid { grid-template-columns: 1fr 1fr; gap: 2px; }
    .stat-value { font-size: 36px; }
    .cards-grid { grid-template-columns: 1fr 1fr; gap: 2px; }
    .modal { padding: 24px 16px; width: 95%; max-width: 95%; }
    .modal-title { font-size: 22px; }
    .table-wrap { font-size: 12px; }
    th { padding: 10px 12px; font-size: 9px; }
    td { padding: 10px 12px; font-size: 12px; }
  }

  @media (max-width: 480px) {
    .stats-grid { grid-template-columns: 1fr 1fr; }
    .stat-value { font-size: 28px; }
    .stat-label { font-size: 9px; }
    .cards-grid { grid-template-columns: 1fr; }
    .dashboard-catalog-grid { grid-template-columns: 1fr; gap: 12px; }
    .stat-card { padding: 16px 12px; }
    .stat-value { font-size: 28px; }
    .stat-sub { font-size: 10px; }
    .table-wrap table { min-width: 600px; }
    .modal-actions { flex-direction: column; }
    .btn-full { width: 100%; }
    .topbar-title { font-size: 16px; }
    .filter-bar { gap: 4px; }
    .filter-btn { padding: 6px 10px; font-size: 10px; }
    .td-actions { flex-direction: column; gap: 4px; }
    .btn-sm { font-size: 10px; padding: 5px 10px; }
    .descanso-row { flex-direction: column; }
    .descanso-row button { width: 100%; }
  }

  .descanso-row { display: flex; gap: 8px; margin-bottom: 12px; }
  .descanso-row .input { flex: 1; min-width: 0; }


  .hamburger {
    display: none;
    background: none;
    border: 1px solid rgba(192,57,43,0.3);
    color: var(--blanco);
    width: 36px; height: 36px;
    font-size: 16px;
    cursor: pointer;
    align-items: center;
    justify-content: center;
  }

  @media (max-width: 768px) {
    .hamburger { display: flex; }
    .sidebar {
      display: flex;
      transform: translateX(-100%);
      transition: transform 0.3s ease;
      z-index: 100;
    }
    .sidebar-open {
      transform: translateX(0);
    }
  }
`;

function ImageZoomModal({ item, onClose }) {
  const [zoom, setZoom] = useState({ x: 50, y: 50, scale: 1 });
  if (!item) return null;

  const moveZoom = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setZoom({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      scale: 2.3,
    });
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 500, background: "rgba(0,0,0,0.92)", display: "flex", alignItems: "center", justifyContent: "center", padding: 28 }} onClick={onClose}>
      <button style={{ position: "absolute", top: 18, right: 18, width: 38, height: 38, background: "rgba(0,0,0,0.6)", border: "1px solid rgba(255,255,255,0.18)", color: "var(--blanco)", cursor: "pointer", fontSize: 18, zIndex: 2 }} onClick={onClose}>x</button>
      <div style={{ width: "min(1080px, 96vw)", height: "min(740px, 88vh)", background: "var(--negro2)", border: "1px solid rgba(192,57,43,0.25)", display: "grid", gridTemplateColumns: "minmax(0, 1fr) 280px", overflow: "hidden" }} onClick={e => e.stopPropagation()}>
        <div onMouseMove={moveZoom} onMouseLeave={() => setZoom(z => ({ ...z, scale: 1 }))} style={{ overflow: "hidden", background: "var(--negro)", cursor: "zoom-in" }}>
          <img src={item.img} alt={item.title} style={{ width: "100%", height: "100%", objectFit: "contain", transformOrigin: `${zoom.x}% ${zoom.y}%`, transform: `scale(${zoom.scale})`, transition: "transform 0.12s ease", display: "block" }} />
        </div>
        <div style={{ padding: 26, borderLeft: "1px solid rgba(255,255,255,0.06)" }}>
          {item.sub && <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 11, letterSpacing: 3, textTransform: "uppercase", color: "var(--rojo)", marginBottom: 10 }}>{item.sub}</div>}
          <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 34, letterSpacing: 2, lineHeight: 1 }}>{item.title}</div>
          {item.desc && <div style={{ marginTop: 16, fontSize: 13, color: "var(--gris)", lineHeight: 1.7 }}>{item.desc}</div>}
          {item.price && <div style={{ marginTop: 22, fontFamily: "'Bebas Neue', sans-serif", fontSize: 30, color: "var(--rojo)" }}>{item.price}</div>}
        </div>
      </div>
    </div>
  );
}

// ── LOGIN ──
function LoginPage({ onLogin, allowedRoles = ["ADMIN"], panelName = "Administrativo" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError(""); setLoading(true);
    try {
      const data = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      if (!allowedRoles.includes(data.usuario.rol)) {
        fetch(`${API}/auth/logout`, { method: "POST", credentials: "same-origin" }).catch(() => {});
        setError(`Acceso denegado. Se requiere permiso para ${panelName.toLowerCase()}.`);
        setLoading(false); return;
      }
      /*  localStorage.setItem("token", data.token);
       localStorage.setItem("user", JSON.stringify(data.usuario)); */
      localStorage.setItem('admin_token', AUTH_SESSION_MARKER);
      localStorage.setItem('admin_user', JSON.stringify(data.usuario));
      onLogin(data.usuario);
    } catch (e) {
      setError(e.error || "Credenciales incorrectas");
    }
    setLoading(false);
  };

  return (
    <div className="login-page">
      <div className="login-bg" />
      <div className="login-box">
        <div className="login-logo">LA <span>FAMA</span> BARBER</div>
        <div className="login-tag">Panel {panelName}</div>
        <div className="login-title">Acceso {panelName}</div>
        <p className="login-sub">Ingresa tus credenciales para continuar</p>
        {error && <div className="error-msg">{error}</div>}
        <label className="field-label">Email</label>
        <input className="input" type="email" placeholder="admin@lafama.com" value={email}
          onChange={e => setEmail(e.target.value)} />
        <label className="field-label">Contraseña</label>
        <input className="input" type="password" placeholder="••••••••" value={password}
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === "Enter" && submit()} />
        <button className="btn-primary" style={{ width: "100%", padding: 14, marginTop: 24, fontSize: 13 }}
          onClick={submit} disabled={loading}>
          {loading ? "Verificando..." : "Ingresar al Panel"}
        </button>
        <button
          onClick={() => window.location.href = "/"}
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

// ── DASHBOARD ──
function Dashboard({ citas, servicios, barberos }) {
  const total = citas.length;
  const pendientes = citas.filter(c => c.estado === "PENDIENTE").length;
  const confirmadas = citas.filter(c => c.estado === "CONFIRMADA").length;
  const ingresos = citas
    .filter(c => c.estado === "COMPLETADA")
    .reduce((sum, c) => sum + Number(c.venta?.total ?? c.servicios.reduce((s, x) => s + (x.servicio?.precio || 0), 0)), 0);

  const recientes = [...citas].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);

  return (
    <div>
      <div className="stats-grid">
        <div className="stat-card red">
          <div className="stat-label">Total Citas</div>
          <div className="stat-value">{total}</div>
          <div className="stat-sub">Todas las reservas</div>
        </div>
        <div className="stat-card gold">
          <div className="stat-label">Pendientes</div>
          <div className="stat-value">{pendientes}</div>
          <div className="stat-sub">Por confirmar</div>
        </div>
        <div className="stat-card green">
          <div className="stat-label">Confirmadas</div>
          <div className="stat-value">{confirmadas}</div>
          <div className="stat-sub">Listas para atender</div>
        </div>
        <div className="stat-card blue">
          <div className="stat-label">Ingresos</div>
          <div className="stat-value" style={{ fontSize: 32 }}>${ingresos.toLocaleString("es-CO")}</div>
          <div className="stat-sub">De citas completadas</div>
        </div>
      </div>

      <div className="dashboard-catalog-grid">
        <div className="dashboard-catalog-card">
          <div className="section-title" style={{ fontSize: 18, marginBottom: 16 }}>Servicios activos</div>
          {servicios.map(s => (
            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.04)", fontSize: 13 }}>
              <span>{s.nombre}</span>
              <span style={{ color: "var(--rojo)", fontFamily: "'Bebas Neue', sans-serif", fontSize: 16 }}>${s.precio.toLocaleString("es-CO")}</span>
            </div>
          ))}
        </div>
        <div className="dashboard-catalog-card">
          <div className="section-title" style={{ fontSize: 18, marginBottom: 16 }}>Barberos activos</div>
          {barberos.map((b, i) => (
            <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
              <div style={{
                width: 34, height: 34, borderRadius: "50%", flexShrink: 0,
                backgroundImage: b.foto ? `url(${getImageUrl(b.foto)})` : "none",
                backgroundSize: "cover", backgroundPosition: "center",
                background: b.foto ? undefined : "var(--negro3)",
                border: "1px solid rgba(192,57,43,0.3)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 16,
              }}>
                {!b.foto && (["👨🏻", "👨🏽", "👨🏾"][i] || "💈")}
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{b.nombre}</div>
                <div style={{ fontSize: 11, color: "var(--rojo)", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 1 }}>{b.especialidad}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="section-header">
          <div className="section-title">Últimas Citas</div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Barbero</th>
                <th>Servicio</th>
                <th>Fecha</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {recientes.map(c => (
                <tr key={c.id}>
                  <td>{c.usuario?.nombre}</td>
                  <td>{c.barbero?.nombre}</td>
                  <td style={{ color: "var(--gris)" }}>{c.servicios?.map(s => s.servicio?.nombre).join(", ")}</td>
                  <td style={{ color: "var(--gris)" }}>{formatFechaCalendario(c.fecha)} · {c.hora}</td>
                  <td><span className={`badge badge-${c.estado}`}>{c.estado}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── CITAS ──
function CitasPanel({ citas, onRefresh }) {
  const [filtro, setFiltro] = useState("TODAS");
  const [errorAccion, setErrorAccion] = useState("");

  const filtradas = filtro === "TODAS" ? citas : citas.filter(c => c.estado === filtro);

  const cambiarEstado = async (id, estado) => {
    setErrorAccion("");
    try {
      await apiFetch(`/citas/${id}/estado`, { method: "PUT", body: JSON.stringify({ estado }) });
      onRefresh();
    } catch (error) {
      console.error("No se pudo actualizar la cita:", error);
      setErrorAccion(error?.error || error?.message || "No se pudo actualizar la cita. Verifica que tu sesión tenga permisos de administrador y vuelve a intentarlo.");
    }
  };

  return (
    <div>
      <div className="section-header">
        <div className="section-title">Gestión de Citas</div>
        <span style={{ color: "var(--gris)", fontSize: 13 }}>{filtradas.length} citas</span>
      </div>

      {errorAccion && <div role="alert" style={{ color: "#e74c3c", border: "1px solid rgba(231,76,60,.4)", padding: 12, marginBottom: 16, borderRadius: 6 }}>{errorAccion}</div>}

      <div className="filter-bar">
        {["TODAS", "PENDIENTE", "CONFIRMADA", "COMPLETADA", "CANCELADA", "NO_ASISTIO"].map(f => (
          <button key={f} className={`filter-btn ${filtro === f ? "active" : ""}`} onClick={() => setFiltro(f)}>{f === "NO_ASISTIO" ? "NO ASISTIÓ" : f}</button>
        ))}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Cliente</th>
              <th>Teléfono</th>
              <th>Barbero</th>
              <th>Servicios</th>
              <th>Fecha & Hora</th>
              <th>Total</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.map(c => {
              const total = c.estado === "NO_ASISTIO" ? 0 : Number(c.venta?.total ?? c.servicios?.reduce((s, x) => s + (x.servicio?.precio || 0), 0) ?? 0);
              return (
                <tr key={c.id}>
                  <td style={{ color: "var(--gris)", fontSize: 11 }}>#{c.id}</td>
                  <td style={{ fontWeight: 600 }}>{c.usuario?.nombre}</td>
                  <td style={{ color: "var(--gris)" }}>{c.usuario?.telefono || "—"}</td>
                  <td>{c.barbero?.nombre}</td>
                  <td style={{ color: "var(--gris)", fontSize: 12 }}>{c.servicios?.map(s => s.servicio?.nombre).join(", ")}</td>
                  <td style={{ color: "var(--gris)", fontSize: 12 }}>
                    {formatFechaCalendario(c.fecha, { day: "numeric", month: "short" })} · {c.hora}
                  </td>
                  <td style={{ color: c.estado === "NO_ASISTIO" ? "#ff6565" : "var(--rojo)", fontFamily: "'Bebas Neue', sans-serif", fontSize: 16 }}>
                    {c.estado === "NO_ASISTIO" ? "SIN COBRO" : `$${total?.toLocaleString("es-CO")}`}
                  </td>
                  <td><span className={`badge badge-${c.estado}`}>{c.estado === "NO_ASISTIO" ? "NO ASISTIÓ" : c.estado}</span>{c.notaNoAsistencia && <div style={{ color: "#ff7777", fontSize: 11, marginTop: 6, maxWidth: 220, whiteSpace: "normal" }}>{c.notaNoAsistencia}</div>}</td>
                  <td>
                    <div className="td-actions">
                      {c.estado === "PENDIENTE" && (
                        <button className="btn-sm btn-confirm" onClick={() => cambiarEstado(c.id, "CONFIRMADA")}>Confirmar</button>
                      )}
                      {c.estado === "CONFIRMADA" && (
                        <button className="btn-sm btn-complete" onClick={() => cambiarEstado(c.id, "COMPLETADA")}>Completar</button>
                      )}
                      {c.estado !== "CANCELADA" && c.estado !== "COMPLETADA" && c.estado !== "NO_ASISTIO" && (
                        <button className="btn-sm btn-cancel" onClick={() => cambiarEstado(c.id, "CANCELADA")}>Cancelar</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtradas.length === 0 && <div className="empty">No hay citas con este filtro.</div>}
      </div>
    </div>
  );
}

// ── SERVICIOS ──
// ── SERVICIOS ──
function ServiciosAdicionalesPanel() {
  const vacio = { nombre: "", descripcion: "", precio: "", orden: 0 };
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(vacio);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/servicios/adicionales/admin");
      setItems(Array.isArray(data) ? data : []);
    } catch (e) { setError(e.error || "No se pudieron cargar los adicionales"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const crearNuevo = () => { setEditing(null); setForm({ ...vacio, orden: items.length }); setError(""); setOpen(true); };
  const editar = (item) => {
    setEditing(item);
    setForm({ nombre: item.nombre, descripcion: item.descripcion || "", precio: item.precio, orden: item.orden || 0 });
    setError(""); setOpen(true);
  };
  const guardar = async () => {
    if (!form.nombre.trim() || Number(form.precio) <= 0) { setError("Escribe el nombre y un precio mayor a cero."); return; }
    setSaving(true); setError("");
    try {
      const body = { nombre: form.nombre.trim(), descripcion: form.descripcion.trim() || null, precio: Number(form.precio), orden: Number(form.orden) || 0 };
      await apiFetch(editing ? `/servicios/adicionales/${editing.id}` : "/servicios/adicionales", {
        method: editing ? "PUT" : "POST", body: JSON.stringify(body),
      });
      setOpen(false); await load();
    } catch (e) { setError(e.error || e.message || "No se pudo guardar el adicional"); }
    finally { setSaving(false); }
  };
  const activar = async (item) => {
    try {
      if (item.activo) await apiFetch(`/servicios/adicionales/${item.id}`, { method: "DELETE" });
      else await apiFetch(`/servicios/adicionales/${item.id}`, { method: "PUT", body: JSON.stringify({ activo: true }) });
      await load();
    } catch (e) { setError(e.error || "No se pudo actualizar el adicional"); }
  };

  return <div>
    <div className="section-header">
      <div>
        <div className="section-title">Adicionales para el turno</div>
        <div style={{ color: "var(--gris)", fontSize: 13, marginTop: 5 }}>El barbero puede agregarlos al finalizar una cita. No aparecen en las reservas en línea.</div>
      </div>
      <button className="btn-primary" onClick={crearNuevo}>+ Nuevo adicional</button>
    </div>
    {error && !open && <div className="error-msg" role="alert">{error}</div>}
    {loading ? <div className="loading"><div className="spinner" />Cargando adicionales...</div> : (
      <div className="cards-grid">
        {items.map(item => <div key={item.id} className="item-card" style={{ opacity: item.activo ? 1 : .58 }}>
          <div className="item-card-name">{item.nombre}</div>
          <div className="item-card-sub" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.5 }}>{item.descripcion || "Sin referencia o detalle"}</div>
          <div className="item-card-price">${Number(item.precio).toLocaleString("es-CO")}</div>
          <div className="item-card-sub">{item.activo ? "Disponible para barberos" : "Inactivo"}</div>
          <div className="item-card-actions">
            <button className="btn-sm btn-edit" onClick={() => editar(item)}>Editar</button>
            <button className={`btn-sm ${item.activo ? "btn-delete" : "btn-confirm"}`} onClick={() => activar(item)}>{item.activo ? "Desactivar" : "Activar"}</button>
          </div>
        </div>)}
        {!items.length && <div className="empty">Todavía no hay servicios adicionales. Crea opciones como limpieza facial, cejas o barba.</div>}
      </div>
    )}
    {open && <div className="modal-overlay" onClick={() => setOpen(false)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <button className="modal-close" onClick={() => setOpen(false)}>✕</button>
        <div className="modal-title">{editing ? "Editar adicional" : "Nuevo adicional"}</div>
        <label className="field-label">Nombre</label>
        <input className="input" maxLength={80} placeholder="Ej.: Limpieza facial" value={form.nombre} onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} />
        <label className="field-label">Referencia o detalle (opcional)</label>
        <textarea className="input" rows={3} maxLength={240} placeholder="Qué incluye o cuándo ofrecerlo" value={form.descripcion} onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} style={{ resize: "vertical" }} />
        <label className="field-label">Precio (COP)</label>
        <input className="input" type="number" min="1" step="1000" value={form.precio} onChange={e => setForm(p => ({ ...p, precio: e.target.value }))} />
        <label className="field-label">Orden de aparición</label>
        <input className="input" type="number" min="0" value={form.orden} onChange={e => setForm(p => ({ ...p, orden: e.target.value }))} />
        {error && <div className="error-msg" role="alert">{error}</div>}
        <div className="modal-actions">
          <button className="btn-full secondary" onClick={() => setOpen(false)}>Cancelar</button>
          <button className="btn-full primary" onClick={guardar} disabled={saving}>{saving ? "Guardando..." : "Guardar"}</button>
        </div>
      </div>
    </div>}
  </div>;
}

function ServiciosPanel({ servicios, onRefresh }) {
  const [vista, setVista] = useState("servicios");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nombre: "", descripcion: "", precio: "", duracion: "", imagen: "", orden: 0 });
  const [archivoImagen, setArchivoImagen] = useState(null);
  const [previewImagen, setPreviewImagen] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!previewImagen.startsWith("blob:")) return undefined;
    return () => URL.revokeObjectURL(previewImagen);
  }, [previewImagen]);

  // ✅ usa el getImageUrl global (arriba del archivo)

  const openCreate = () => {
    setEditing(null);
    setForm({ nombre: "", descripcion: "", precio: "", duracion: "", imagen: "", orden: servicios.length });
    setArchivoImagen(null);
    setPreviewImagen("");
    setError("");
    setShowModal(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({
      nombre: s.nombre,
      descripcion: s.descripcion || "",
      precio: s.precio,
      duracion: s.duracion,
      imagen: s.imagen || "",
      orden: s.orden ?? 0
    });
    setArchivoImagen(null);
    setPreviewImagen(s.imagen || "");
    setError("");
    setShowModal(true);
  };

  const save = async () => {
    setError("");
    setLoading(true);
    try {
      const body = {
        nombre: form.nombre,
        descripcion: form.descripcion,
        precio: Number(form.precio),
        duracion: Number(form.duracion),
        orden: Number(form.orden) || 0
      };
      if (!archivoImagen) body.imagen = form.imagen || null;

      let servicioGuardado;
      if (editing) {
        servicioGuardado = await apiFetch(`/servicios/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(body)
        });
      } else {
        servicioGuardado = await apiFetch("/servicios", {
          method: "POST",
          body: JSON.stringify(body)
        });
        setEditing(servicioGuardado);
        onRefresh();
      }

      if (archivoImagen && !servicioGuardado?.id) {
        throw new Error("El servicio se guardó, pero no se recibió su identificador para subir la imagen. Edita el servicio e inténtalo de nuevo.");
      }
      if (archivoImagen) {
        const formData = new FormData();
        formData.append("imagen", archivoImagen);
        const response = await fetch(`${API}/imagenes/servicios/${servicioGuardado.id}`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${getToken()}` },
          body: formData,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "No se pudo subir la imagen del servicio");
      }

      setShowModal(false);
      onRefresh();
    } catch (e) {
      setError(
        e.error || e.message ||
        (e.errores ? e.errores.map(x => x.mensaje).join(", ") : "Error")
      );
    }
    setLoading(false);
  };

  const eliminar = async (id) => {
    if (!confirm("¿Eliminar este servicio?")) return;
    try {
      await apiFetch(`/servicios/${id}`, { method: "DELETE" });
      onRefresh();
    } catch (error) {
      console.error("No se pudo eliminar el servicio:", error);
    }
  };

  return (
    <div>
      <div className="filter-bar" role="tablist" aria-label="Catálogo de servicios">
        <button className={`filter-btn ${vista === "servicios" ? "active" : ""}`} onClick={() => setVista("servicios")}>Servicios de reserva</button>
        <button className={`filter-btn ${vista === "adicionales" ? "active" : ""}`} onClick={() => setVista("adicionales")}>Adicionales al turno</button>
      </div>
      {vista === "adicionales" ? <ServiciosAdicionalesPanel /> : <>
      <div className="section-header">
        <div><div className="section-title">Servicios de reserva</div><div style={{ color: "var(--gris)", fontSize: 13, marginTop: 5 }}>Estos son los servicios que puede elegir el cliente al reservar.</div></div>
        <button className="btn-primary" onClick={openCreate}>+ Nuevo Servicio</button>
      </div>

      <div className="cards-grid">
        {servicios.map((s, i) => (
          <div key={`${s.id}-${s.imagen || "noimg"}`} className="item-card">

            {/* ✅ IMAGEN */}
            {s.imagen && (
              <div
                style={{
                  width: "100%",
                  height: 160,
                  backgroundImage: `url(${getImageUrl(s.imagen)})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  marginBottom: 12,
                  border: "1px solid rgba(255,255,255,0.08)"
                }}
              />
            )}

            {/* INFO */}
            <div
              style={{
                fontSize: 11,
                color: "var(--gris)",
                fontFamily: "'Barlow Condensed'",
                letterSpacing: 2,
                marginBottom: 8
              }}
            >
              0{i + 1}
            </div>

            <div className="item-card-name">{s.nombre}</div>

            <div className="item-card-sub">
              {s.descripcion} · {s.duracion} min
            </div>

            <div className="item-card-price">
              ${s.precio.toLocaleString("es-CO")}
            </div>

            <div className="item-card-actions">
              <button className="btn-sm btn-edit" onClick={() => openEdit(s)}>
                Editar
              </button>
              <button className="btn-sm btn-delete" onClick={() => eliminar(s.id)}>
                Eliminar
              </button>
            </div>

          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>

            <div className="modal-title">
              {editing ? "Editar Servicio" : "Nuevo Servicio"}
            </div>

            <label className="field-label">Nombre</label>
            <input
              className="input"
              value={form.nombre}
              onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))}
            />

            <label className="field-label">Descripción</label>
            <input
              className="input"
              value={form.descripcion}
              onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))}
            />

            <label className="field-label">Precio</label>
            <input
              className="input"
              type="number"
              value={form.precio}
              onChange={e => setForm(p => ({ ...p, precio: e.target.value }))}
            />

            <label className="field-label">Duración</label>
            <input
              className="input"
              type="number"
              value={form.duracion}
              onChange={e => setForm(p => ({ ...p, duracion: e.target.value }))}
            />

            <label className="field-label">Orden en la página (0 = primero)</label>
            <input
              className="input"
              type="number"
              value={form.orden}
              onChange={e => setForm(p => ({ ...p, orden: e.target.value }))}
            />

            <label className="field-label">Imagen (URL, opcional)</label>
            <input
              className="input"
              placeholder="https://..."
              value={form.imagen}
              onChange={e => {
                setForm(p => ({ ...p, imagen: e.target.value }));
                setArchivoImagen(null);
                setPreviewImagen(e.target.value);
              }}
            />

            <label className="field-label" style={{ marginTop: 12 }}>O sube una imagen desde tu computador</label>
            <input
              className="input"
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={e => {
                const archivo = e.target.files?.[0] || null;
                setArchivoImagen(archivo);
                setPreviewImagen(archivo ? URL.createObjectURL(archivo) : form.imagen);
                if (archivo) setForm(p => ({ ...p, imagen: "" }));
              }}
            />
            <small style={{ display: "block", color: "var(--gris)", fontSize: 11, marginTop: 5 }}>JPG, PNG o WEBP · máximo 12 MB</small>

            {previewImagen && (
              <div
                style={{
                  width: "100%",
                  height: 120,
                  backgroundImage: `url(${getImageUrl(previewImagen)})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  marginTop: 8
                }}
              />
            )}

            {error && <div className="error-msg">{error}</div>}

            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>
                Cancelar
              </button>
              <button className="btn-full primary" onClick={save} disabled={loading}>
                {loading ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
      </>}
    </div>
  );
}

// ── BARBEROS ──
// Estilos de cortes visibles para barberos y administrados solo por admin
function EstilosCortesPanel({ estilos, onRefresh }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nombre: "", descripcion: "", imagen: "", categoria: "" });
  const [archivo, setArchivo] = useState(null);
  const [preview, setPreview] = useState("");
  const [zoomItem, setZoomItem] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // ✅ usa el getImageUrl global (arriba del archivo)

  const openCreate = () => {
    setEditing(null);
    setForm({ nombre: "", descripcion: "", imagen: "", categoria: "" });
    setArchivo(null);
    setPreview("");
    setError("");
    setShowModal(true);
  };

  const openEdit = (estilo) => {
    setEditing(estilo);
    setForm({
      nombre: estilo.nombre || "",
      descripcion: estilo.descripcion || "",
      imagen: estilo.imagen || "",
      categoria: estilo.categoria || "",
    });
    setArchivo(null);
    setPreview(estilo.imagen || "");
    setError("");
    setShowModal(true);
  };

  const handleArchivo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivo(file);
    setPreview(URL.createObjectURL(file));
    setForm(p => ({ ...p, imagen: "" }));
  };

  const save = async () => {
    if (!form.nombre.trim()) {
      setError("El nombre es obligatorio");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const body = {
        nombre: form.nombre,
        descripcion: form.descripcion,
        imagen: form.imagen || null,
        categoria: form.categoria || null,
      };
      let saved;
      if (editing) {
        saved = await apiFetch(`/estilos-cortes/${editing.id}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        saved = await apiFetch("/estilos-cortes", { method: "POST", body: JSON.stringify(body) });
      }

      if (archivo) {
        const fd = new FormData();
        fd.append("imagen", archivo);
        const token = getToken();
        const res = await fetch(`${API}/imagenes/estilos-cortes/${saved.id}`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) throw data;
      }
      setShowModal(false);
      onRefresh();
    } catch (e) {
      setError(e.error || "No se pudo guardar el estilo");
    }
    setLoading(false);
  };

  const eliminar = async (id) => {
    if (!confirm("Eliminar este estilo de corte?")) return;
    try {
      await apiFetch(`/estilos-cortes/${id}`, { method: "DELETE" });
      onRefresh();
    } catch (e) {
      setError(e.error || "No se pudo eliminar el estilo");
    }
  };

  return (
    <div>
      <div className="section-header">
        <div>
          <div className="section-title">Estilos de Cortes</div>
          <div style={{ fontSize: 12, color: "var(--gris)", marginTop: 4 }}>
            Este catalogo lo ve el barbero; solo el admin puede crearlo o modificarlo.
          </div>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ Nuevo Estilo</button>
      </div>

      <div className="cards-grid">
        {estilos.map(estilo => (
          <div key={estilo.id} className="item-card">
            <div
              onClick={() => estilo.imagen && setZoomItem({
                img: getImageUrl(estilo.imagen),
                title: estilo.nombre,
                sub: estilo.categoria || "Estilo de corte",
                desc: estilo.descripcion,
              })}
              style={{
                height: 170,
                backgroundImage: estilo.imagen ? `url(${getImageUrl(estilo.imagen)})` : "none",
                backgroundSize: "cover",
                backgroundPosition: "center",
                backgroundColor: "var(--negro3)",
                border: "1px solid rgba(255,255,255,0.06)",
                marginBottom: 14,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--gris)",
                fontSize: 11,
                letterSpacing: 2,
                fontFamily: "'Barlow Condensed', sans-serif",
                cursor: estilo.imagen ? "zoom-in" : "default",
              }}
            >
              {!estilo.imagen && "SIN IMAGEN"}
            </div>
            {estilo.categoria && (
              <div style={{ fontSize: 9, letterSpacing: 2, textTransform: "uppercase", color: "var(--rojo)", marginBottom: 6, fontFamily: "'Barlow Condensed', sans-serif" }}>
                {estilo.categoria}
              </div>
            )}
            <div className="item-card-name">{estilo.nombre}</div>
            <div className="item-card-sub">{estilo.descripcion || "Sin descripcion"}</div>
            <div className="item-card-actions">
              <button className="btn-sm btn-edit" onClick={() => openEdit(estilo)}>Editar</button>
              <button className="btn-sm btn-delete" onClick={() => eliminar(estilo.id)}>Eliminar</button>
            </div>
          </div>
        ))}
        {estilos.length === 0 && <div className="empty">No hay estilos de corte creados.</div>}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowModal(false)}>x</button>
            <div className="modal-title">{editing ? "Editar Estilo" : "Nuevo Estilo"}</div>
            <label className="field-label">Nombre</label>
            <input className="input" value={form.nombre} onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} />
            <label className="field-label">Categoria</label>
            <input className="input" placeholder="Fade, Clasico, Barba..." value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} />
            <label className="field-label">Descripcion</label>
            <textarea className="input" rows={4} value={form.descripcion} onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} style={{ resize: "none" }} />
            <label className="field-label">Imagen (URL)</label>
            <input className="input" placeholder="https://..." value={form.imagen} onChange={e => { setForm(p => ({ ...p, imagen: e.target.value })); setArchivo(null); setPreview(e.target.value); }} />
            <label className="field-label">O subir desde computador</label>
            <input type="file" accept="image/*" onChange={handleArchivo} style={{ color: "var(--gris)", fontSize: 12, marginTop: 4 }} />
            {(preview || form.imagen) && (
              <div style={{ width: "100%", height: 130, backgroundImage: `url(${getImageUrl(preview || form.imagen)})`, backgroundSize: "cover", backgroundPosition: "center", marginTop: 8, border: "1px solid rgba(255,255,255,0.08)" }} />
            )}
            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={save} disabled={loading}>{loading ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
        </div>
      )}
      <ImageZoomModal item={zoomItem} onClose={() => setZoomItem(null)} />
    </div>
  );
}

/* function BarberosPanel({ barberos, onRefresh }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nombre: "", especialidad: "", foto: "", pin: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const openCreate = () => { setEditing(null); setForm({ nombre: "", especialidad: "", foto: "", pin: "" }); setError(""); setShowModal(true); };
  const openEdit = (b) => { setEditing(b); setForm({ nombre: b.nombre, especialidad: b.especialidad, foto: b.foto || "", pin: b.pin || "" }); setError(""); setShowModal(true); };

  const save = async () => {
    setError(""); setLoading(true);
    if (form.pin && (form.pin.length !== 4 || !/^\d+$/.test(form.pin))) {
      setError("El PIN debe ser exactamente 4 dígitos numéricos");
      setLoading(false); return;
    }
    try {
      const body = { nombre: form.nombre, especialidad: form.especialidad, foto: form.foto, pin: form.pin };
      if (editing) {
        await apiFetch(`/barberos/${editing.id}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        await apiFetch("/barberos", { method: "POST", body: JSON.stringify(body) });
      }
      setShowModal(false); onRefresh();
    } catch (e) {
      setError(e.error || "Error al guardar");
    }
    setLoading(false);
  };

  const eliminar = async (id) => {
    if (!confirm("¿Eliminar este barbero?")) return;
    try { await apiFetch(`/barberos/${id}`, { method: "DELETE" }); onRefresh(); } catch (e) {}
  };

  const avatares = ["👨🏻","👨🏽","👨🏾","👨🏿","👨"];

  return (
    <div>
      <div className="section-header">
        <div className="section-title">Barberos</div>
        <button className="btn-primary" onClick={openCreate}>+ Nuevo Barbero</button>
      </div>

      <div className="cards-grid">
        {barberos.map((b, i) => (
          <div key={b.id} className="item-card">
            <div style={{ fontSize: 36, marginBottom: 14 }}>{avatares[i] || "💈"}</div>
            <div className="item-card-name">{b.nombre}</div>
            <div className="item-card-sub" style={{ color: "var(--rojo)" }}>{b.especialidad}</div>
            <div style={{ fontSize: 11, color: "var(--gris)", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 2, marginTop: 4, marginBottom: 16 }}>
              PIN: {b.pin ? "••••" : <span style={{ color: "var(--rojo-vivo)" }}>Sin asignar</span>}
            </div>
            <div className="item-card-actions">
              <button className="btn-sm btn-edit" onClick={() => openEdit(b)}>Editar</button>
              <button className="btn-sm btn-delete" onClick={() => eliminar(b.id)}>Eliminar</button>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            <div className="modal-title">{editing ? "Editar Barbero" : "Nuevo Barbero"}</div>
            <label className="field-label">Nombre completo</label>
            <input className="input" placeholder="Ej: Carlos Mendoza" value={form.nombre} onChange={e => setForm(p => ({...p, nombre: e.target.value}))} />
            <label className="field-label">Especialidad</label>
            <input className="input" placeholder="Ej: Fade y Clásico" value={form.especialidad} onChange={e => setForm(p => ({...p, especialidad: e.target.value}))} />
            <label className="field-label">PIN de acceso (4 dígitos)</label>
            <input
              className="input"
              type="password"
              maxLength={4}
              placeholder="••••"
              value={form.pin}
              onChange={e => setForm(p => ({...p, pin: e.target.value.replace(/\D/g, "")}))}
              style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }}
            />
            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={save} disabled={loading}>{loading ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
 */
function BarberosPanel({ barberos, onRefresh }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nombre: "", especialidad: "", descripcion: "", foto: "", pin: "", orden: 0, aceptaNuevasCitas: true });
  const [archivo, setArchivo] = useState(null);
  const [preview, setPreview] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [diasDescanso, setDiasDescanso] = useState([]);
  const [nuevoDescanso, setNuevoDescanso] = useState({ fecha: "", motivo: "" });
  const [fotosConError, setFotosConError] = useState({});
  const [horariosBarbero, setHorariosBarbero] = useState(horariosBaseBarbero);
  const [cargandoHorario, setCargandoHorario] = useState(false);

  useEffect(() => () => {
    if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
  }, [preview]);

  const openCreate = () => { setEditing(null); setForm({ nombre: "", especialidad: "", descripcion: "", foto: "", pin: "", orden: barberos.length, aceptaNuevasCitas: true }); setPreview(""); setPreviewError(false); setArchivo(null); setError(""); setDiasDescanso([]); setHorariosBarbero(horariosBaseBarbero()); setCargandoHorario(false); setShowModal(true); };
  const openEdit = async (b) => {
    setEditing(b); setForm({ nombre: b.nombre, especialidad: b.especialidad, descripcion: b.descripcion || "", foto: b.foto || "", pin: "", orden: b.orden ?? 0, aceptaNuevasCitas: b.aceptaNuevasCitas !== false }); setPreview(b.foto || ""); setPreviewError(false); setArchivo(null); setError(""); setCargandoHorario(true); setShowModal(true);
    try {
      const [descansos, horarios] = await Promise.all([
        apiFetch(`/barberos/${b.id}/dias-descanso`),
        apiFetch(`/barberos/${b.id}/horarios`),
      ]);
      setDiasDescanso(Array.isArray(descansos) ? descansos : []);
      const guardados = new Map((Array.isArray(horarios) ? horarios : []).map(h => [h.diaSemana, h]));
      setHorariosBarbero(horariosBaseBarbero().map(base => ({ ...base, ...(guardados.get(base.diaSemana) || {}) })));
    } catch (e) {
      setDiasDescanso([]); setHorariosBarbero(horariosBaseBarbero());
      setError(e.error || "No se pudo cargar el horario del barbero.");
    } finally { setCargandoHorario(false); }
  };

  const cambiarHorario = (diaSemana, cambios) => setHorariosBarbero(actual => actual.map(h => h.diaSemana === diaSemana ? { ...h, ...cambios } : h));

  const agregarDescanso = async () => {
    if (!nuevoDescanso.fecha) return;
    try {
      await apiFetch(`/barberos/${editing.id}/dias-descanso`, { method: "POST", body: JSON.stringify(nuevoDescanso) });
      setNuevoDescanso({ fecha: "", horaInicio: "", horaFin: "", motivo: "" });
      setDiasDescanso(await apiFetch(`/barberos/${editing.id}/dias-descanso`));
    } catch (e) { setError(e.error || "No se pudo agregar el día de descanso"); }
  };

  const quitarDescanso = async (id) => {
    try {
      await apiFetch(`/barberos/dias-descanso/${id}`, { method: "DELETE" });
      setDiasDescanso(diasDescanso.filter(d => d.id !== id));
    } catch (error) {
      console.error("No se pudo quitar el día de descanso:", error);
    }
  };

  const save = async () => {
    setError(""); setLoading(true);
    if (form.pin && (form.pin.length !== 4 || !/^\d+$/.test(form.pin))) {
      setError("El PIN debe ser exactamente 4 dígitos numéricos");
      setLoading(false); return;
    }
    try {
      const fotoOptimizada = archivo ? await optimizarFotoBarbero(archivo) : null;
      const body = { nombre: form.nombre, especialidad: form.especialidad, descripcion: form.descripcion, pin: form.pin, orden: Number(form.orden) || 0, aceptaNuevasCitas: form.aceptaNuevasCitas };
      const horariosGuardar = horariosBarbero.map(({ diaSemana, usaHorarioGeneral, abierto, horaApertura, horaCierre, pausaInicio, pausaFin }) => ({
        diaSemana, usaHorarioGeneral, abierto,
        horaApertura: horaApertura || null, horaCierre: horaCierre || null,
        pausaInicio: pausaInicio || null, pausaFin: pausaFin || null,
      }));
      let barberoId = editing?.id;

      if (editing) {
        await apiFetch(`/barberos/${editing.id}/horarios`, { method: "PUT", body: JSON.stringify(horariosGuardar) });
        await apiFetch(`/barberos/${editing.id}`, { method: "PUT", body: JSON.stringify(body) });
        // Subir foto si hay
        if (archivo || (form.foto && form.foto !== editing.foto)) {
          const token = getToken();
          const fd = new FormData();
          if (fotoOptimizada) fd.append("imagen", fotoOptimizada);
          else fd.append("url", form.foto);
          const uploadResponse = await fetch(`${API}/imagenes/barberos/${editing.id}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${token}` },
            body: fd
          });
          const uploadResult = await uploadResponse.json().catch(() => ({}));
          if (!uploadResponse.ok) throw new Error(uploadResult.error || "No se pudo guardar la foto del barbero");
        }
      } else {
        const nuevo = await apiFetch("/barberos", { method: "POST", body: JSON.stringify(body) });
        barberoId = nuevo.id;
        await apiFetch(`/barberos/${barberoId}/horarios`, { method: "PUT", body: JSON.stringify(horariosGuardar) });
        if (archivo || form.foto) {
          const token = getToken();
          const fd = new FormData();
          if (fotoOptimizada) fd.append("imagen", fotoOptimizada);
          else fd.append("url", form.foto);
          const uploadResponse = await fetch(`${API}/imagenes/barberos/${nuevo.id}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${token}` },
            body: fd
          });
          const uploadResult = await uploadResponse.json().catch(() => ({}));
          if (!uploadResponse.ok) throw new Error(uploadResult.error || "No se pudo guardar la foto del barbero");
        }
      }
      setShowModal(false); onRefresh();
    } catch (e) {
      setError(e.message || e.error || "Error al guardar");
    }
    setLoading(false);
  };

  const eliminar = async (id) => {
    if (!confirm("¿Eliminar este barbero?")) return;
    try {
      await apiFetch(`/barberos/${id}`, { method: "DELETE" });
      onRefresh();
    } catch (error) {
      console.error("No se pudo eliminar el barbero:", error);
    }
  };

  const avatares = ["👨🏻", "👨🏽", "👨🏾", "👨🏿", "👨"];

  return (
    <div>
      <div className="section-header">
        <div className="section-title">Barberos</div>
        <button className="btn-primary" onClick={openCreate}>+ Nuevo Barbero</button>
      </div>

      <div className="cards-grid">
        {barberos.map((b, i) => (
          <div key={b.id} className="item-card">
            {(() => {
              const fotoUrl = b.foto ? getImageUrl(b.foto) : "";
              const mostrarFoto = fotoUrl && fotosConError[b.id] !== fotoUrl;
              return (
            <div style={{
              width: 80, height: 80, borderRadius: "50%",
              overflow: "hidden", background: "var(--negro3)",
              border: "2px solid rgba(192,57,43,0.4)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 32, margin: "0 auto 14px"
            }}>
              {mostrarFoto ? <img src={fotoUrl} alt={`Foto de ${b.nombre}`} loading="lazy" decoding="async" onError={() => setFotosConError(p => ({ ...p, [b.id]: fotoUrl }))} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (avatares[i] || "💈")}
            </div>
              );
            })()}
            <div className="item-card-name">{b.nombre}</div>
            <div className="item-card-sub" style={{ color: "var(--rojo)" }}>{b.especialidad}</div>
            {b.descripcion && <div style={{ fontSize: 12, color: "var(--gris)", marginTop: 6, fontStyle: "italic", textAlign: "center" }}>{b.descripcion}</div>}
            <div style={{ fontSize: 11, color: "var(--gris)", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 2, marginTop: 8 }}>
              PIN: {b.pin ? "••••" : <span style={{ color: "var(--rojo-vivo)" }}>Sin asignar</span>}
            </div>
            <div style={{ marginTop: 16 }} className="item-card-actions">
              <button className="btn-sm btn-edit" onClick={() => openEdit(b)}>Editar</button>
              <button className="btn-sm btn-delete" onClick={() => eliminar(b.id)}>Eliminar</button>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 760, maxHeight: "88vh", overflowY: "auto" }}>
            <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            <div className="modal-title">{editing ? "Editar Barbero" : "Nuevo Barbero"}</div>

            <label className="field-label">Nombre completo</label>
            <input className="input" placeholder="Ej: Carlos Mendoza" value={form.nombre} onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} />

            <label className="field-label">Especialidad</label>
            <input className="input" placeholder="Ej: Fade y Clásico" value={form.especialidad} onChange={e => setForm(p => ({ ...p, especialidad: e.target.value }))} />

            <label className="field-label">Descripción corta</label>
            <input className="input" placeholder="Ej: 5 años de experiencia en cortes modernos" value={form.descripcion} onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} />

            <label className="field-label">Orden en la página (0 = primero)</label>
            <input className="input" type="number" value={form.orden} onChange={e => setForm(p => ({ ...p, orden: e.target.value }))} />

            <label className="field-label">PIN de acceso (4 dígitos)</label>
            <input className="input" type="password" maxLength={4} placeholder="••••"
              value={form.pin} onChange={e => setForm(p => ({ ...p, pin: e.target.value.replace(/\D/g, "") }))}
              style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }} />

            <label style={{ display: "flex", alignItems: "center", gap: 10, margin: "14px 0", color: "var(--blanco)", fontSize: 13 }}>
              <input type="checkbox" checked={form.aceptaNuevasCitas} onChange={e => setForm(p => ({ ...p, aceptaNuevasCitas: e.target.checked }))} />
              Aceptar nuevas reservas en la página
            </label>
            <p style={{ color: "var(--gris)", fontSize: 11, margin: "-6px 0 14px" }}>Al pausarlo se ocultan sus espacios nuevos; las citas ya agendadas se conservan.</p>

            <div style={{ margin: "18px 0", padding: 14, border: "1px solid rgba(255,255,255,0.08)", background: "var(--negro2)" }}>
              <label className="field-label">Horario semanal del barbero</label>
              <p style={{ color: "var(--gris)", fontSize: 12, marginBottom: 12 }}>Puedes heredar el horario general o definir jornada y almuerzo para cada día.</p>
              {cargandoHorario ? <div style={{ color: "var(--gris)", fontSize: 12 }}>Cargando horarios…</div> : horariosBarbero.map(h => (
                <div key={h.diaSemana} style={{ padding: "10px 0", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <strong style={{ minWidth: 92, fontSize: 13 }}>{DIAS_SEMANA[h.diaSemana]}</strong>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--gris)" }}>
                      <input type="checkbox" checked={h.usaHorarioGeneral} onChange={e => cambiarHorario(h.diaSemana, { usaHorarioGeneral: e.target.checked })} />
                      Usar horario general
                    </label>
                    {!h.usaHorarioGeneral && <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--gris)" }}>
                      <input type="checkbox" checked={h.abierto} onChange={e => cambiarHorario(h.diaSemana, { abierto: e.target.checked })} />
                      Atiende este día
                    </label>}
                  </div>
                  {!h.usaHorarioGeneral && h.abierto && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(115px,1fr))", gap: 8, marginTop: 9 }}>
                    <label style={{ color: "var(--gris)", fontSize: 10 }}>Abre<input className="input" type="time" value={h.horaApertura || ""} onChange={e => cambiarHorario(h.diaSemana, { horaApertura: e.target.value })} /></label>
                    <label style={{ color: "var(--gris)", fontSize: 10 }}>Cierra<input className="input" type="time" value={h.horaCierre || ""} onChange={e => cambiarHorario(h.diaSemana, { horaCierre: e.target.value })} /></label>
                    <label style={{ color: "var(--gris)", fontSize: 10 }}>Inicio almuerzo<input className="input" type="time" value={h.pausaInicio || ""} onChange={e => cambiarHorario(h.diaSemana, { pausaInicio: e.target.value })} /></label>
                    <label style={{ color: "var(--gris)", fontSize: 10 }}>Fin almuerzo<input className="input" type="time" value={h.pausaFin || ""} onChange={e => cambiarHorario(h.diaSemana, { pausaFin: e.target.value })} /></label>
                  </div>}
                  {!h.usaHorarioGeneral && !h.abierto && <p style={{ color: "var(--gris)", fontSize: 11, margin: "8px 0 0" }}>Día de descanso semanal</p>}
                </div>
              ))}
            </div>

            <label className="field-label">Foto — URL de internet</label>
            <input className="input" placeholder="https://..." value={form.foto}
              onChange={e => { setForm(p => ({ ...p, foto: e.target.value })); setPreview(e.target.value); setPreviewError(false); setArchivo(null); }} />

            <label className="field-label" style={{ marginTop: 12 }}>O subir desde computador</label>
            <input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={e => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setError("La foto debe ser JPG, PNG o WEBP."); e.target.value = ""; return; }
                if (f.size > 12 * 1024 * 1024) { setError("La foto debe pesar máximo 12 MB."); e.target.value = ""; return; }
                setError(""); setPreviewError(false); setArchivo(f); setPreview(URL.createObjectURL(f)); setForm(p => ({ ...p, foto: "" }));
              }}
              style={{ color: "var(--gris)", fontSize: 12, marginTop: 8, marginBottom: 12 }} />
            <div style={{ color: "var(--gris)", fontSize: 11, marginBottom: 12 }}>JPG, PNG o WEBP · máximo 12 MB. La foto se optimiza automáticamente para la web.</div>

            {preview && !previewError && (
              <div style={{
                width: 100, height: 100, borderRadius: "50%",
                overflow: "hidden",
                border: "2px solid var(--rojo)", margin: "0 auto 16px"
              }}><img src={getImageUrl(preview)} alt="Previsualización de la foto del barbero" onError={() => setPreviewError(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /></div>
            )}
            {previewError && <div className="error-msg">No se pudo cargar esa foto. Revisa la URL o sube el archivo desde tu computador.</div>}

            {editing && (
              <div style={{ marginTop: 20, paddingTop: 20, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                <label className="field-label">Bloqueos por fecha</label>
                <div style={{ fontSize: 12, color: "var(--gris)", marginBottom: 12 }}>
                  Deja las horas vacías para bloquear el día completo; indica ambas para bloquear solo una franja. No se permite bloquear citas ya agendadas.
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(125px,1fr))", gap: 8, marginBottom: 10 }}>
                  <input className="input" type="date" style={{ marginBottom: 0 }} value={nuevoDescanso.fecha} onChange={e => setNuevoDescanso(p => ({ ...p, fecha: e.target.value }))} />
                  <input className="input" type="time" aria-label="Hora inicial del bloqueo" style={{ marginBottom: 0 }} value={nuevoDescanso.horaInicio || ""} onChange={e => setNuevoDescanso(p => ({ ...p, horaInicio: e.target.value }))} />
                  <input className="input" type="time" aria-label="Hora final del bloqueo" style={{ marginBottom: 0 }} value={nuevoDescanso.horaFin || ""} onChange={e => setNuevoDescanso(p => ({ ...p, horaFin: e.target.value }))} />
                  <input className="input" style={{ marginBottom: 0 }} placeholder="Motivo (opcional)" value={nuevoDescanso.motivo} onChange={e => setNuevoDescanso(p => ({ ...p, motivo: e.target.value }))} />
                </div>
                <div style={{ marginBottom: 10 }}>
                  <button className="btn-sm btn-edit" onClick={agregarDescanso} style={{ flexShrink: 0 }}>+ Agregar</button>
                </div>
                {diasDescanso.length === 0 && <div style={{ fontSize: 12, color: "var(--gris)" }}>Sin días de descanso registrados.</div>}
                {diasDescanso.map(d => (
                  <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.04)", fontSize: 13 }}>
                    <span>{new Date(d.fecha).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}{d.horaInicio && ` · ${d.horaInicio}–${d.horaFin}`} {d.motivo && `— ${d.motivo}`}</span>
                    <button className="btn-sm btn-delete" onClick={() => quitarDescanso(d.id)}>Quitar</button>
                  </div>
                ))}
              </div>
            )}

            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={save} disabled={loading || cargandoHorario}>{loading ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




// ── WHATSAPP ──
function RitualPanel() {
  const [media, setMedia] = useState({ imagenes: [], videos: [] });
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const cargar = async () => setMedia(await apiFetch("/imagenes/ritual"));
  useEffect(() => {
    // Carga inicial desde la API; actualiza el estado al resolverse la petición.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar().catch(e => setError(e.error || "No se pudo cargar el contenido de Ritual"));
  }, []);

  const subir = async () => {
    if (!archivo) return;
    setSaving(true); setError("");
    try {
      const formData = new FormData();
      formData.append("archivo", archivo);
      const response = await fetch(`${API}/imagenes/ritual`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body: formData });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "No se pudo subir el archivo");
      setMedia(result); setArchivo(null);
      const input = document.getElementById("ritual-media-file");
      if (input) input.value = "";
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  const eliminar = async (tipo, index) => {
    if (!window.confirm("¿Quitar este archivo de la sección Ritual?")) return;
    try { setMedia(await apiFetch(`/imagenes/ritual/${tipo}/${index}`, { method: "DELETE" })); }
    catch (e) { setError(e.error || "No se pudo quitar el archivo"); }
  };

  const url = (value) => getImageUrl(value);
  return <div>
    <div className="section-header"><div><div className="section-title">Ritual · Fotos y videos</div><p style={{ color: "var(--gris)", fontSize: 13 }}>Administra los medios de la página principal. En local se guardan en <code>src/uploads</code>; en Railway deben guardarse en el volumen apuntado por <code>UPLOADS_DIR</code>.</p></div></div>
    <div className="wa-card">
      <label className="field-label">Agregar imagen o video</label>
      <input id="ritual-media-file" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={e => setArchivo(e.target.files?.[0] || null)} style={{ color: "var(--gris)", display: "block", margin: "10px 0" }} />
      <div style={{ color: "var(--gris)", fontSize: 12, marginBottom: 12 }}>Hasta 3 imágenes JPG, PNG o WEBP (12 MB cada una) y 6 videos MP4, WEBM o MOV (100 MB cada uno).</div>
      <button className="btn-primary" disabled={!archivo || saving} onClick={subir}>{saving ? "Subiendo…" : "Subir archivo"}</button>
      {error && <div className="error-msg">{error}</div>}
    </div>
    <div className="wa-card"><div className="section-title" style={{ fontSize: 20, marginBottom: 16 }}>Imágenes ({media.imagenes.length}/3)</div>
      <div className="cards-grid">{media.imagenes.map((src, index) => <div className="item-card" key={`${src}-${index}`}><img src={url(src)} alt={`Ritual ${index + 1}`} style={{ width: "100%", height: 150, objectFit: "cover" }} /><button className="btn-sm btn-delete" style={{ marginTop: 12 }} onClick={() => eliminar("imagenes", index)}>Quitar</button></div>)}</div>
      {!media.imagenes.length && <p style={{ color: "var(--gris)" }}>Se mostrarán las imágenes predeterminadas mientras no agregues fotos propias.</p>}
    </div>
    <div className="wa-card"><div className="section-title" style={{ fontSize: 20, marginBottom: 16 }}>Videos ({media.videos.length}/6)</div>
      <div className="cards-grid">{media.videos.map((src, index) => <div className="item-card" key={`${src}-${index}`}><video src={url(src)} controls muted playsInline style={{ width: "100%", height: 150, objectFit: "cover" }} /><button className="btn-sm btn-delete" style={{ marginTop: 12 }} onClick={() => eliminar("videos", index)}>Quitar</button></div>)}</div>
      {!media.videos.length && <p style={{ color: "var(--gris)" }}>Se mostrarán los videos incluidos con la página mientras no agregues videos propios.</p>}
    </div>
  </div>;
}

function PromocionesPanel() {
  const [promociones, setPromociones] = useState([]);
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    titulo: "Esta Navidad, regala un nuevo estilo",
    descripcion: "Regálate un corte impecable esta Navidad. Elige tu horario y reserva en línea.",
    ctaTexto: "Reservar cita",
    ctaUrl: "#reservar",
    activa: true,
    iniciaAt: "",
    finalizaAt: "",
  });

  const cargar = async () => setPromociones(await apiFetch("/promociones/admin"));
  useEffect(() => {
    // Carga inicial desde la API; actualiza el estado al resolverse la petición.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar().catch(e => setError(e.error || "No se pudieron cargar las promociones"));
  }, []);

  const crear = async (e) => {
    e.preventDefault();
    const formElement = e.currentTarget;
    if (!archivo) return setError("Selecciona una imagen o GIF para la publicación.");
    setSaving(true); setError("");
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, String(value)));
      body.append("archivo", archivo);
      const response = await fetch(`${API}/promociones`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "No se pudo guardar la promoción");
      setArchivo(null);
      formElement.reset();
      setForm({ titulo: "", descripcion: "", ctaTexto: "Reservar cita", ctaUrl: "#reservar", activa: true, iniciaAt: "", finalizaAt: "" });
      await cargar();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };

  const cambiarEstado = async (promo) => {
    try { await apiFetch(`/promociones/${promo.id}`, { method: "PATCH", body: JSON.stringify({ activa: !promo.activa }) }); await cargar(); }
    catch (e) { setError(e.error || "No se pudo actualizar la promoción"); }
  };

  const eliminar = async (promo) => {
    if (!window.confirm(`¿Eliminar la promoción “${promo.titulo}”?`)) return;
    try { await apiFetch(`/promociones/${promo.id}`, { method: "DELETE" }); await cargar(); }
    catch (e) { setError(e.error || "No se pudo eliminar la promoción"); }
  };

  return <div>
    <div className="section-header"><div><div className="section-title">Promociones de temporada</div><p style={{ color: "var(--gris)", fontSize: 13 }}>Publica campañas en el inicio. Para el banner horizontal recomendamos 1600 × 520 px (relación 3:1), con el texto importante lejos de los bordes. Acepta JPG, PNG, WEBP y GIF; en Railway los archivos requieren el volumen configurado en <code>UPLOADS_DIR</code>.</p></div></div>
    <form className="wa-card" onSubmit={crear}>
      <div className="section-title" style={{ fontSize: 20, marginBottom: 16 }}>Nueva publicación</div>
      <label className="field-label">Título</label>
      <input className="input" required maxLength={90} value={form.titulo} onChange={e => setForm(p => ({ ...p, titulo: e.target.value }))} placeholder="Ej.: Esta Navidad, regala un nuevo estilo" />
      <label className="field-label" style={{ marginTop: 12 }}>Mensaje</label>
      <textarea className="input" required maxLength={260} rows={3} value={form.descripcion} onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} placeholder="Texto breve para tus clientes" />
      <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginTop: 12 }}>
        <div><label className="field-label">Texto del botón</label><input className="input" maxLength={35} value={form.ctaTexto} onChange={e => setForm(p => ({ ...p, ctaTexto: e.target.value }))} /></div>
        <div><label className="field-label">Destino</label><input className="input" value={form.ctaUrl} onChange={e => setForm(p => ({ ...p, ctaUrl: e.target.value }))} placeholder="#reservar o https://…" /></div>
        <div><label className="field-label">Mostrar desde</label><input className="input" type="date" value={form.iniciaAt} onChange={e => setForm(p => ({ ...p, iniciaAt: e.target.value }))} /></div>
        <div><label className="field-label">Mostrar hasta</label><input className="input" type="date" value={form.finalizaAt} onChange={e => setForm(p => ({ ...p, finalizaAt: e.target.value }))} /></div>
      </div>
      <label className="field-label" style={{ marginTop: 14 }}>Imagen o GIF (máx. 15 MB)</label>
      <input type="file" required accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => setArchivo(e.target.files?.[0] || null)} style={{ color: "var(--gris)", display: "block", margin: "10px 0" }} />
      <label style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--gris)", fontSize: 13, margin: "12px 0" }}><input type="checkbox" checked={form.activa} onChange={e => setForm(p => ({ ...p, activa: e.target.checked }))} /> Activar publicación al guardarla</label>
      {error && <div className="error-msg">{error}</div>}
      <button className="btn-primary" type="submit" disabled={saving}>{saving ? "Publicando…" : "Guardar publicación"}</button>
    </form>
    <div className="wa-card"><div className="section-title" style={{ fontSize: 20, marginBottom: 16 }}>Publicaciones guardadas</div>
      {!promociones.length && <p style={{ color: "var(--gris)" }}>Aún no hay publicaciones.</p>}
      <div className="cards-grid">{promociones.map(promo => <article className="item-card" key={promo.id}>
        <img src={getImageUrl(promo.archivoUrl)} alt="" style={{ width: "100%", height: 170, objectFit: "cover" }} />
        <div style={{ padding: 12 }}><strong>{promo.titulo}</strong><p style={{ color: "var(--gris)", fontSize: 13 }}>{promo.descripcion}</p>
          <span style={{ color: promo.activa ? "#42c77a" : "var(--gris)", fontSize: 12 }}>{promo.activa ? "Activa" : "Pausada"}</span>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}><button className="btn-sm btn-edit" onClick={() => cambiarEstado(promo)}>{promo.activa ? "Pausar" : "Activar"}</button><button className="btn-sm btn-delete" onClick={() => eliminar(promo)}>Eliminar</button></div>
        </div>
      </article>)}</div>
    </div>
  </div>;
}

function GaleriaPanel({ servicios, onRefresh }) {
  const [tab, setTab] = useState("carrusel");
  const [carrusel, setCarrusel] = useState([]);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ nombre: "", descripcion: "", url: "", orden: 0 });
  const [archivo, setArchivo] = useState(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const loadCarrusel = async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/imagenes/carrusel");
      setCarrusel(data);
    } catch (error) {
      console.error("No se pudo cargar el carrusel:", error);
    }
    setLoading(false);
  };

  useEffect(() => {
    // Carga inicial asíncrona del carrusel administrable.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadCarrusel();
  }, []);

  const handleArchivo = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setArchivo(file);
    setPreview(URL.createObjectURL(file));
    setForm(p => ({ ...p, url: "" }));
  };

  const handleUrl = (e) => {
    setForm(p => ({ ...p, url: e.target.value }));
    setPreview(e.target.value);
    setArchivo(null);
  };

  const guardarCarrusel = async () => {
    if (!archivo && !form.url) { setError("Sube una imagen o pega una URL"); return; }
    setSaving(true); setError("");
    try {
      const token = getToken();
      const fd = new FormData();
      fd.append("nombre", form.nombre || "Sin nombre");
      fd.append("descripcion", form.descripcion);
      fd.append("orden", form.orden);
      if (archivo) fd.append("imagen", archivo);
      else fd.append("url", form.url);

      const res = await fetch(`${API}/imagenes/carrusel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw data;
      setForm({ nombre: "", descripcion: "", url: "", orden: 0 });
      setArchivo(null); setPreview("");
      loadCarrusel();
    } catch (e) {
      setError(e.error || "Error al guardar");
    }
    setSaving(false);
  };

  const eliminarCarrusel = async (id) => {
    if (!confirm("¿Eliminar esta imagen?")) return;
    try {
      await apiFetch(`/imagenes/carrusel/${id}`, { method: "DELETE" });
      loadCarrusel();
    } catch (error) {
      console.error("No se pudo eliminar la imagen del carrusel:", error);
    }
  };

  const actualizarImagenServicio = async (servicioId, archivo, url) => {
    try {
      const token = getToken();
      const fd = new FormData();
      if (archivo) fd.append("imagen", archivo);
      else fd.append("url", url);
      await fetch(`${API}/imagenes/servicios/${servicioId}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      onRefresh();
    } catch (error) {
      console.error("No se pudo actualizar la imagen del servicio:", error);
    }
  };

  return (
    <div>
      <div className="section-header">
        <div className="section-title">Galería & Imágenes</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className={`btn-sm ${tab === "carrusel" ? "btn-edit" : ""}`}
            onClick={() => setTab("carrusel")}
            style={{ padding: "8px 20px", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 2 }}>
            Carrusel
          </button>
          <button className={`btn-sm ${tab === "servicios" ? "btn-edit" : ""}`}
            onClick={() => setTab("servicios")}
            style={{ padding: "8px 20px", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 2 }}>
            Servicios
          </button>
        </div>
      </div>

      {tab === "carrusel" && (
        <div>
          {/* Formulario agregar */}
          <div style={{ background: "var(--negro2)", border: "1px solid rgba(255,255,255,0.06)", padding: 28, marginBottom: 24 }}>
            <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 13, letterSpacing: 2, textTransform: "uppercase", color: "var(--rojo)", marginBottom: 16 }}>
              Agregar imagen al carrusel
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <label className="field-label">Nombre del corte</label>
                <input className="input" placeholder="Ej: Fade Clásico" value={form.nombre}
                  onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} />
                <label className="field-label">Descripción</label>
                <input className="input" placeholder="Ej: El corte atemporal" value={form.descripcion}
                  onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} />
                <label className="field-label">Orden</label>
                <input className="input" type="number" value={form.orden}
                  onChange={e => setForm(p => ({ ...p, orden: e.target.value }))} />
                <label className="field-label">URL de imagen (internet)</label>
                <input className="input" placeholder="https://..." value={form.url} onChange={handleUrl} />
                <label className="field-label" style={{ marginTop: 12 }}>O subir desde computador</label>
                <input type="file" accept="image/*" onChange={handleArchivo}
                  style={{ color: "var(--gris)", fontSize: 12, marginTop: 8 }} />
              </div>
              <div>
                {preview && (
                  <div style={{ width: "100%", height: 220, backgroundImage: `url(${preview})`, backgroundSize: "cover", backgroundPosition: "center", border: "1px solid rgba(255,255,255,0.1)", marginBottom: 12 }} />
                )}
                {!preview && (
                  <div style={{ width: "100%", height: 220, background: "var(--negro3)", border: "1px dashed rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--gris)", fontSize: 12, letterSpacing: 2, fontFamily: "'Barlow Condensed', sans-serif" }}>
                    VISTA PREVIA
                  </div>
                )}
                {error && <div className="error-msg">{error}</div>}
                <button className="btn-primary" onClick={guardarCarrusel} disabled={saving}
                  style={{ width: "100%", marginTop: 8 }}>
                  {saving ? "Guardando..." : "Agregar al carrusel"}
                </button>
              </div>
            </div>
          </div>

          {/* Lista de imágenes */}
          {loading ? <div className="loading"><div className="spinner" />Cargando...</div> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
              {carrusel.length === 0 && (
                <div style={{ gridColumn: "1/-1", textAlign: "center", padding: 40, color: "var(--gris)", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 2 }}>
                  No hay imágenes en el carrusel aún
                </div>
              )}
              {carrusel.map(img => (
                <div key={img.id} style={{ position: "relative", background: "var(--negro2)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div style={{ height: 140, backgroundImage: `url(${getImageUrl(img.url)})`, backgroundSize: "cover", backgroundPosition: "center" }} />
                  <div style={{ padding: "10px 12px" }}>
                    <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>{img.nombre}</div>
                    <div style={{ fontSize: 11, color: "var(--gris)", marginTop: 2 }}>{img.descripcion}</div>
                  </div>
                  <button className="btn-sm btn-delete" onClick={() => eliminarCarrusel(img.id)}
                    style={{ position: "absolute", top: 8, right: 8 }}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "servicios" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16 }}>
          {servicios.map(s => (
            <ServicioImagenCard key={s.id} servicio={s} onActualizar={actualizarImagenServicio} />
          ))}
        </div>
      )}
    </div>
  );
}

function ServicioImagenCard({ servicio, onActualizar }) {
  const [url, setUrl] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [preview, setPreview] = useState(servicio.imagen || "");
  const [saving, setSaving] = useState(false);

  const guardar = async () => {
    if (!archivo && !url) return;
    setSaving(true);
    await onActualizar(servicio.id, archivo, url);
    setSaving(false);
  };

  return (
    <div style={{ background: "var(--negro2)", border: "1px solid rgba(255,255,255,0.06)", padding: 16 }}>
      <div style={{ height: 160, backgroundImage: preview ? `url(${getImageUrl(preview)})` : "none", backgroundSize: "cover", backgroundPosition: "center", background: preview ? undefined : "var(--negro3)", border: "1px solid rgba(255,255,255,0.06)", marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!preview && <span style={{ color: "var(--gris)", fontSize: 11, letterSpacing: 2, fontFamily: "'Barlow Condensed', sans-serif" }}>SIN IMAGEN</span>}
      </div>
      <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 15, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>{servicio.nombre}</div>
      <label className="field-label">URL de imagen</label>
      <input className="input" placeholder="https://..." value={url}
        onChange={e => { setUrl(e.target.value); setPreview(e.target.value); setArchivo(null); }}
        style={{ marginBottom: 8 }} />
      <label className="field-label">O subir archivo</label>
      <input type="file" accept="image/*"
        onChange={e => { const f = e.target.files[0]; if (f) { setArchivo(f); setPreview(URL.createObjectURL(f)); setUrl(""); } }}
        style={{ color: "var(--gris)", fontSize: 11, marginBottom: 12 }} />
      <button className="btn-sm btn-edit" onClick={guardar} disabled={saving}
        style={{ width: "100%", padding: "10px", fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 2 }}>
        {saving ? "Guardando..." : "Actualizar imagen"}
      </button>
    </div>
  );
}


// ── PRODUCTOS ──
function ProductosPanel() {
  const [productos, setProductos] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nombre: "", descripcion: "", precio: "", categoria: "", badge: "", imagen: "", stock: "" });
  const [zoomItem, setZoomItem] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // ✅ usa el getImageUrl global (arriba del archivo)

  const loadProductos = async () => {
    try {
      const data = await apiFetch("/productos");
      setProductos(data);
    } catch (error) {
      setError(error.error || "No se pudieron cargar los productos");
    }
  };

  // La carga asíncrona actualiza el estado cuando termina la petición.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadProductos(); }, []);

  const openCreate = () => { setEditing(null); setForm({ nombre: "", descripcion: "", precio: "", categoria: "", badge: "", imagen: "", stock: "" }); setError(""); setShowModal(true); };
  const openEdit = (p) => { setEditing(p); setForm({ nombre: p.nombre, descripcion: p.descripcion || "", precio: p.precio, categoria: p.categoria || "", badge: p.badge || "", imagen: p.imagen || "", stock: p.stock || 0 }); setError(""); setShowModal(true); };

  const save = async () => {
    if (!form.nombre || !form.precio) { setError("Nombre y precio son obligatorios"); return; }
    setError(""); setLoading(true);
    try {
      const body = { nombre: form.nombre, descripcion: form.descripcion, precio: Number(form.precio), categoria: form.categoria, badge: form.badge, imagen: form.imagen, stock: Number(form.stock) || 0 };
      if (editing) {
        await apiFetch(`/productos/${editing.id}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        await apiFetch("/productos", { method: "POST", body: JSON.stringify(body) });
      }
      setShowModal(false); loadProductos();
    } catch (e) { setError(e.error || "Error al guardar"); }
    setLoading(false);
  };

  const eliminar = async (id) => {
    if (!confirm("¿Eliminar este producto?")) return;
    try {
      await apiFetch(`/productos/${id}`, { method: "DELETE" });
      await loadProductos();
    } catch (error) {
      setError(error.error || "No se pudo eliminar el producto");
    }
  };

  return (
    <div>
      <div className="section-header">
        <div className="section-title">Inventario de tienda</div>
        <button className="btn-primary" onClick={openCreate}>+ Nuevo Producto</button>
      </div>
      <div className="cards-grid">
        {productos.map(p => (
          <div key={p.id} className="item-card">
            {p.imagen && (
              <div
                onClick={() => setZoomItem({
                  img: getImageUrl(p.imagen),
                  title: p.nombre,
                  sub: p.categoria || "Producto",
                  desc: p.descripcion,
                  price: `$${Number(p.precio).toLocaleString("es-CO")}`,
                })}
                style={{ width: "100%", height: 140, backgroundImage: `url(${getImageUrl(p.imagen)})`, backgroundSize: "cover", backgroundPosition: "center", marginBottom: 16, border: "1px solid rgba(255,255,255,0.06)", cursor: "zoom-in" }}
              />
            )}
            {p.badge && <div style={{ fontSize: 9, letterSpacing: 2, textTransform: "uppercase", background: "var(--rojo)", color: "var(--blanco)", padding: "3px 10px", display: "inline-block", marginBottom: 8 }}>{p.badge}</div>}
            <div className="item-card-name">{p.nombre}</div>
            <div className="item-card-sub">{p.categoria} {p.descripcion ? `· ${p.descripcion}` : ""}</div>
            <div className="item-card-price">${Number(p.precio).toLocaleString("es-CO")}</div>
            <div style={{ fontSize: 11, color: "var(--gris)", marginBottom: 12, fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: 1 }}>
              Stock: <strong style={{ color: p.stock > 0 ? "var(--verde)" : "var(--rojo)" }}>{p.stock}</strong>
            </div>
            <div className="item-card-actions">
              <button className="btn-sm btn-edit" onClick={() => openEdit(p)}>Editar</button>
              <button className="btn-sm btn-delete" onClick={() => eliminar(p.id)}>Eliminar</button>
            </div>
          </div>
        ))}
        {productos.length === 0 && <div className="empty" style={{ gridColumn: "1/-1" }}>No hay productos aún. Crea el primero.</div>}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            <div className="modal-title">{editing ? "Editar Producto" : "Nuevo Producto"}</div>
            <label className="field-label">Nombre</label>
            <input className="input" placeholder="Ej: Pomada Clásica" value={form.nombre} onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} />
            <label className="field-label">Descripción</label>
            <input className="input" placeholder="Ej: Fijación fuerte con brillo" value={form.descripcion} onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} />
            <label className="field-label">Precio (COP)</label>
            <input className="input" type="number" placeholder="35000" value={form.precio} onChange={e => setForm(p => ({ ...p, precio: e.target.value }))} />
            <label className="field-label">Categoría</label>
            <input className="input" placeholder="Ej: Fijación & Brillo" value={form.categoria} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} />
            <label className="field-label">Badge (opcional)</label>
            <input className="input" placeholder="Ej: Top Seller, Nuevo" value={form.badge} onChange={e => setForm(p => ({ ...p, badge: e.target.value }))} />
            <label className="field-label">URL de imagen</label>
            <input className="input" placeholder="https://..." value={form.imagen} onChange={e => setForm(p => ({ ...p, imagen: e.target.value }))} />
            {form.imagen && <div style={{ width: "100%", height: 100, backgroundImage: `url(${form.imagen})`, backgroundSize: "cover", backgroundPosition: "center", marginTop: 8, border: "1px solid rgba(255,255,255,0.08)" }} />}
            <label className="field-label">Stock</label>
            <input className="input" type="number" placeholder="0" value={form.stock} onChange={e => setForm(p => ({ ...p, stock: e.target.value }))} />
            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={save} disabled={loading}>{loading ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
        </div>
      )}
      <ImageZoomModal item={zoomItem} onClose={() => setZoomItem(null)} />
    </div>
  );
}

// ── CLIENTES Y FRECUENCIA ──
function ClientesPanel({ usuarios = [] }) {
  const [busqueda, setBusqueda] = useState("");
  const clientes = [...usuarios]
    .filter((u) => `${u.nombre} ${u.email} ${u.telefono || ""}`.toLowerCase().includes(busqueda.trim().toLowerCase()))
    .sort((a, b) => (b.visitasCompletadas || 0) - (a.visitasCompletadas || 0) || (b.citasRegistradas || 0) - (a.citasRegistradas || 0));

  return <div>
    <div className="section-header">
      <div><div className="section-title">Clientes</div><div className="section-subtitle">Historial y frecuencia de visitas completadas</div></div>
      <span className="badge badge-active">{usuarios.length} registrados</span>
    </div>
    <input className="input" style={{ width: "min(100%, 420px)", marginBottom: 16 }} value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por nombre, correo o teléfono" aria-label="Buscar clientes" />
    <div className="table-wrap"><table>
      <thead><tr><th>Cliente</th><th>Contacto</th><th>Visitas completadas</th><th>Citas registradas</th><th>Última visita</th></tr></thead>
      <tbody>{clientes.map(cliente => <tr key={cliente.id}>
        <td><strong>{cliente.nombre}</strong><div style={{ color: "var(--gris)", fontSize: 11 }}>Cliente desde {new Date(cliente.createdAt).toLocaleDateString("es-CO")}</div></td>
        <td>{cliente.email}{cliente.telefono && <div style={{ color: "var(--gris)", fontSize: 11 }}>{cliente.telefono}</div>}</td>
        <td><strong style={{ color: "var(--azul)" }}>{cliente.visitasCompletadas || 0}</strong></td>
        <td>{cliente.citasRegistradas || 0}</td>
        <td>{cliente.ultimaVisita ? new Date(cliente.ultimaVisita).toLocaleDateString("es-CO", { timeZone: "UTC" }) : "Sin visitas"}</td>
      </tr>)}
      {!clientes.length && <tr><td colSpan="5" className="empty">{busqueda ? "No hay clientes que coincidan con la búsqueda." : "Aún no hay clientes registrados."}</td></tr>}</tbody>
    </table></div>
    <p style={{ color: "var(--gris)", fontSize: 12, marginTop: 12 }}>La lista está ordenada por visitas completadas para identificar a los clientes más frecuentes.</p>
  </div>;
}

// ── MEMBRESÍAS ──
function MembresiasPanel({ usuarios }) {
  const [membresias, setMembresias] = useState([]);
  const [asignaciones, setAsignaciones] = useState([]);
  const [tab, setTab] = useState("planes");
  const [showModal, setShowModal] = useState(false);
  const [showAsignarModal, setShowAsignarModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ nombre: "", precio: "", cortesIncluidos: "", descripcion: "", beneficios: "", descuento: "" });
  const [formAsignar, setFormAsignar] = useState({ usuarioId: "", membresiaId: "", fechaFin: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    try {
      const [m, a] = await Promise.all([apiFetch("/membresias"), apiFetch("/membresias/asignaciones")]);
      setMembresias(m); setAsignaciones(a);
    } catch (error) {
      setError(error.error || "No se pudieron cargar las membresías");
    }
  };

  // La carga asíncrona actualiza el estado cuando terminan las peticiones.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadData(); }, []);

  const openCreate = () => { setEditing(null); setForm({ nombre: "", precio: "", cortesIncluidos: "", descripcion: "", beneficios: "", descuento: "" }); setError(""); setShowModal(true); };
  const openEdit = (m) => { setEditing(m); setForm({ nombre: m.nombre, precio: m.precio, cortesIncluidos: m.cortesIncluidos, descripcion: m.descripcion || "", beneficios: m.beneficios || "", descuento: m.descuento || 0 }); setError(""); setShowModal(true); };

  const save = async () => {
    if (!form.nombre || !form.precio || !form.cortesIncluidos) { setError("Nombre, precio y cortes son obligatorios"); return; }
    setError(""); setLoading(true);
    try {
      const body = { nombre: form.nombre, precio: Number(form.precio), cortesIncluidos: Number(form.cortesIncluidos), descripcion: form.descripcion, beneficios: form.beneficios, descuento: Number(form.descuento) || 0 };
      if (editing) {
        await apiFetch(`/membresias/${editing.id}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        await apiFetch("/membresias", { method: "POST", body: JSON.stringify(body) });
      }
      setShowModal(false); loadData();
    } catch (e) { setError(e.error || "Error al guardar"); }
    setLoading(false);
  };

  const eliminar = async (id) => {
    if (!confirm("¿Eliminar este plan?")) return;
    try {
      await apiFetch(`/membresias/${id}`, { method: "DELETE" });
      await loadData();
    } catch (error) {
      setError(error.error || "No se pudo eliminar el plan");
    }
  };

  const cancelarAsignacion = async (id, nombre) => {
    if (!confirm(`¿Cancelar la membresía de ${nombre}?`)) return;
    try {
      await apiFetch(`/membresias/asignaciones/${id}`, { method: "DELETE" });
      await loadData();
    } catch (error) {
      setError(error.error || "No se pudo cancelar la membresía");
    }
  };

  const asignar = async () => {
    if (!formAsignar.usuarioId || !formAsignar.membresiaId || !formAsignar.fechaFin) { setError("Todos los campos son obligatorios"); return; }
    setError(""); setLoading(true);
    try {
      await apiFetch("/membresias/asignar", { method: "POST", body: JSON.stringify({ usuarioId: Number(formAsignar.usuarioId), membresiaId: Number(formAsignar.membresiaId), fechaFin: formAsignar.fechaFin }) });
      setShowAsignarModal(false); setFormAsignar({ usuarioId: "", membresiaId: "", fechaFin: "" }); loadData();
    } catch (e) { setError(e.error || "Error al asignar"); }
    setLoading(false);
  };

  const estadoBadge = {
    ACTIVA: { color: "var(--verde)", bg: "rgba(39,174,96,0.1)", border: "rgba(39,174,96,0.3)" },
    VENCIDA: { color: "var(--gris)", bg: "rgba(100,100,100,0.1)", border: "rgba(100,100,100,0.2)" },
    CANCELADA: { color: "var(--rojo)", bg: "rgba(192,57,43,0.1)", border: "rgba(192,57,43,0.3)" },
    AGOTADA: { color: "var(--oro)", bg: "rgba(212,168,67,0.1)", border: "rgba(212,168,67,0.3)" },
  };

  return (
    <div>
      <div className="section-header">
        <div className="section-title">Membresías</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn-primary" onClick={() => { setShowAsignarModal(true); setError(""); }}>+ Asignar</button>
          <button className="btn-primary" style={{ background: "var(--negro3)", border: "1px solid rgba(192,57,43,0.3)" }} onClick={openCreate}>+ Nuevo Plan</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
        {[["planes", "Planes"], ["asignaciones", `Usuarios (${asignaciones.filter(a => a.estado === "ACTIVA").length} activos)`]].map(([t, label]) => (
          <button key={t} className={`filter-btn ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>

      {/* ── PLANES ── */}
      {tab === "planes" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16 }}>
          {membresias.map((m, i) => (
            <div key={m.id} style={{ background: "var(--negro2)", border: `1px solid ${i % 2 === 1 ? "var(--rojo)" : "rgba(255,255,255,0.08)"}`, padding: 28, position: "relative", display: "flex", flexDirection: "column" }}>
              {i % 2 === 1 && <div style={{ position: "absolute", top: -1, left: "50%", transform: "translateX(-50%)", background: "var(--rojo)", color: "var(--blanco)", fontSize: 9, letterSpacing: 3, textTransform: "uppercase", padding: "4px 16px", fontFamily: "'Barlow Condensed', sans-serif" }}>Más Popular</div>}
              <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: 3, marginTop: i % 2 === 1 ? 12 : 0 }}>{m.nombre}</div>
              {m.descripcion && <div style={{ fontSize: 11, color: "var(--gris)", letterSpacing: 1, fontStyle: "italic", marginBottom: 8 }}>{m.descripcion}</div>}
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, margin: "8px 0" }}>
                <span style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 36, color: "var(--rojo)", lineHeight: 1 }}>${Number(m.precio).toLocaleString("es-CO")}</span>
                <span style={{ fontSize: 11, color: "var(--gris)", letterSpacing: 2 }}>/ {m.cortesIncluidos} cortes</span>
              </div>
              {m.descuento > 0 && <div style={{ fontSize: 11, color: "var(--verde)", letterSpacing: 1, marginBottom: 4 }}>✓ {m.descuento}% descuento en servicios</div>}
              <div style={{ height: 1, background: "rgba(255,255,255,0.06)", margin: "8px 0" }} />
              {m.beneficios && (
                <div style={{ flex: 1, marginBottom: 16 }}>
                  {m.beneficios.split('\n').filter(b => b.trim()).map((b, j) => (
                    <div key={j} style={{ fontSize: 11, color: "rgba(240,236,228,0.7)", marginBottom: 6, display: "flex", gap: 8 }}>
                      <span style={{ color: "var(--rojo)" }}>✓</span> {b.trim()}
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: "auto" }}>
                <button className="btn-sm btn-edit" onClick={() => openEdit(m)} style={{ flex: 1 }}>Editar</button>
                <button className="btn-sm btn-delete" onClick={() => eliminar(m.id)} style={{ flex: 1 }}>Eliminar</button>
              </div>
            </div>
          ))}
          {membresias.length === 0 && <div className="empty" style={{ gridColumn: "1/-1" }}>No hay planes aún.</div>}
        </div>
      )}

      {/* ── ASIGNACIONES — cards con barra de progreso ── */}
      {tab === "asignaciones" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
          {asignaciones.map(a => {
            const pct = Math.min(100, Math.round((a.cortesUsados / (a.membresia?.cortesIncluidos || 1)) * 100));
            const diasRestantes = Math.max(0, Math.ceil((new Date(a.fechaFin) - new Date()) / (1000 * 60 * 60 * 24)));
            const badge = estadoBadge[a.estado] || estadoBadge.CANCELADA;
            const alerta = a.estado === "ACTIVA" && (diasRestantes <= 7 || (a.membresia?.cortesIncluidos - a.cortesUsados) <= 1);
            return (
              <div key={a.id} style={{ background: "var(--negro2)", border: `1px solid ${alerta ? "rgba(212,168,67,0.4)" : "rgba(255,255,255,0.06)"}`, padding: 20 }}>
                {alerta && (
                  <div style={{ fontSize: 10, color: "var(--oro)", letterSpacing: 2, marginBottom: 10, textTransform: "uppercase", fontFamily: "'Barlow Condensed', sans-serif" }}>
                    ⚠ {diasRestantes <= 7 ? `Vence en ${diasRestantes} días` : "Último corte disponible"}
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <div>
                    <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 16, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>{a.usuario?.nombre}</div>
                    <div style={{ fontSize: 11, color: "var(--gris)", marginTop: 2 }}>{a.usuario?.email}</div>
                    {a.usuario?.telefono && <div style={{ fontSize: 11, color: "var(--gris)" }}>📞 {a.usuario.telefono}</div>}
                  </div>
                  <span style={{ fontSize: 9, letterSpacing: 2, textTransform: "uppercase", padding: "4px 10px", color: badge.color, background: badge.bg, border: `1px solid ${badge.border}`, fontFamily: "'Barlow Condensed', sans-serif", whiteSpace: "nowrap" }}>{a.estado}</span>
                </div>

                <div style={{ background: "var(--negro3)", padding: "10px 14px", marginBottom: 12, border: "1px solid rgba(192,57,43,0.15)" }}>
                  <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 18, letterSpacing: 2, color: "var(--rojo)" }}>{a.membresia?.nombre}</div>
                  <div style={{ fontSize: 11, color: "var(--gris)", marginTop: 2 }}>{a.membresia?.cortesIncluidos} cortes · {a.membresia?.descuento}% descuento</div>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase", color: "var(--gris)", fontFamily: "'Barlow Condensed', sans-serif" }}>Cortes usados</span>
                    <span style={{ fontSize: 11, color: "var(--blanco)", fontFamily: "'Barlow Condensed', sans-serif", fontWeight: 700 }}>{a.cortesUsados} / {a.membresia?.cortesIncluidos}</span>
                  </div>
                  <div style={{ height: 4, background: "var(--negro3)", borderRadius: 2 }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: pct >= 80 ? "var(--rojo)" : "var(--verde)", borderRadius: 2, transition: "width 0.3s" }} />
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <div>
                    <span style={{ fontSize: 10, color: "var(--gris)" }}>Vence: </span>
                    <span style={{ fontSize: 12, color: diasRestantes <= 7 ? "var(--oro)" : "var(--blanco)", fontFamily: "'Barlow Condensed', sans-serif", fontWeight: 600 }}>
                      {new Date(a.fechaFin).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </div>
                  <div>
                    <span style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 22, color: "var(--blanco)" }}>{Math.max(0, (a.membresia?.cortesIncluidos || 0) - a.cortesUsados)}</span>
                    <span style={{ fontSize: 10, color: "var(--gris)", fontFamily: "'Barlow Condensed', sans-serif", marginLeft: 4 }}>disponibles</span>
                  </div>
                </div>

                {a.estado === "ACTIVA" && (
                  <button className="btn-sm btn-cancel" onClick={() => cancelarAsignacion(a.id, a.usuario?.nombre)} style={{ width: "100%", padding: "8px" }}>
                    Cancelar Membresía
                  </button>
                )}
              </div>
            );
          })}
          {asignaciones.length === 0 && <div className="empty" style={{ gridColumn: "1/-1" }}>No hay membresías asignadas aún.</div>}
        </div>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            <div className="modal-title">{editing ? "Editar Plan" : "Nuevo Plan"}</div>
            <label className="field-label">Nombre</label>
            <input className="input" placeholder="Ej: VIP, BLACK PLUS" value={form.nombre} onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} />
            <label className="field-label">Precio (COP)</label>
            <input className="input" type="number" placeholder="80000" value={form.precio} onChange={e => setForm(p => ({ ...p, precio: e.target.value }))} />
            <label className="field-label">Cortes incluidos</label>
            <input className="input" type="number" placeholder="4" value={form.cortesIncluidos} onChange={e => setForm(p => ({ ...p, cortesIncluidos: e.target.value }))} />
            <label className="field-label">Descuento % en servicios</label>
            <input className="input" type="number" placeholder="20" value={form.descuento} onChange={e => setForm(p => ({ ...p, descuento: e.target.value }))} />
            <label className="field-label">Descripción corta</label>
            <input className="input" placeholder="Ej: Solo Corte · 1 Mes" value={form.descripcion} onChange={e => setForm(p => ({ ...p, descripcion: e.target.value }))} />
            <label className="field-label">Beneficios (uno por línea)</label>
            <textarea className="input" rows={5} placeholder={"Corte incluido sin costo\n20% dto. productos\nReserva prioritaria"} value={form.beneficios} onChange={e => setForm(p => ({ ...p, beneficios: e.target.value }))} style={{ resize: "none" }} />
            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={save} disabled={loading}>{loading ? "Guardando..." : "Guardar"}</button>
            </div>
          </div>
        </div>
      )}

      {showAsignarModal && (
        <div className="modal-overlay" onClick={() => setShowAsignarModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowAsignarModal(false)}>✕</button>
            <div className="modal-title">Asignar Membresía</div>
            <div style={{ fontSize: 12, color: "var(--gris)", marginBottom: 16, lineHeight: 1.6 }}>
              Asigna un plan al cliente después de confirmar el pago por WhatsApp. Máximo 2 meses de vigencia.
            </div>
            <label className="field-label">Usuario</label>
            <select className="input" value={formAsignar.usuarioId} onChange={e => setFormAsignar(p => ({ ...p, usuarioId: e.target.value }))} style={{ cursor: "pointer" }}>
              <option value="">— Selecciona un usuario —</option>
              {usuarios.map(u => (
                <option key={u.id} value={u.id}>{u.nombre} · {u.email}</option>
              ))}
            </select>
            <label className="field-label">Plan de membresía</label>
            <select className="input" value={formAsignar.membresiaId} onChange={e => setFormAsignar(p => ({ ...p, membresiaId: e.target.value }))} style={{ cursor: "pointer" }}>
              <option value="">— Selecciona un plan —</option>
              {membresias.map(m => (
                <option key={m.id} value={m.id}>{m.nombre} — {m.cortesIncluidos} cortes · ${Number(m.precio).toLocaleString("es-CO")}</option>
              ))}
            </select>
            <label className="field-label">Fecha de vencimiento (máx. 2 meses)</label>
            <input className="input" type="date" value={formAsignar.fechaFin}
              onChange={e => setFormAsignar(p => ({ ...p, fechaFin: e.target.value }))}
              min={fechaBogota()}
              max={fechaBogota(60)}
            />
            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowAsignarModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={asignar} disabled={loading}>{loading ? "Asignando..." : "Asignar Membresía"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── PERSONAL ──
function PersonalPanel() {
  const initialForm = { nombre: "", email: "", telefono: "", password: "", rol: "RECEPCION" };
  const [personal, setPersonal] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadPersonal = async () => {
    try { setPersonal(await apiFetch("/auth/personal")); } catch (e) { setError(e.error || "No se pudo cargar el personal"); }
  };

  // La carga asíncrona actualiza el estado cuando termina la petición.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadPersonal(); }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(initialForm); setError(""); setShowModal(true);
  };

  const openEdit = (persona) => {
    setEditing(persona);
    setForm({ nombre: persona.nombre, email: persona.email, telefono: persona.telefono || "", password: "", rol: persona.rol });
    setError(""); setShowModal(true);
  };

  const save = async () => {
    const nombre = form.nombre.trim();
    const email = form.email.trim();
    if (!nombre || !email) {
      setError("Nombre y email son obligatorios"); return;
    }
    if (!editing && !form.password) {
      setError("La contraseña es obligatoria para una cuenta nueva"); return;
    }
    if (nombre.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres"); return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Ingresa un email válido"); return;
    }
    if (form.password && form.password.length < 12) {
      setError("La contraseña debe tener al menos 12 caracteres"); return;
    }
    setError(""); setLoading(true);
    try {
      if (editing) {
        const body = { nombre, email, telefono: form.telefono.trim() || undefined, rol: form.rol };
        if (form.password) body.password = form.password;
        await apiFetch(`/auth/personal/${editing.id}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        await apiFetch("/auth/personal", {
          method: "POST",
          body: JSON.stringify({ ...form, nombre, email, telefono: form.telefono.trim() || undefined }),
        });
      }
      setShowModal(false); loadPersonal();
    } catch (e) {
      const validationMessage = e.errores?.map(item => item.mensaje).join(" · ");
      setError(validationMessage || e.error || "No se pudo guardar la cuenta");
    }
    setLoading(false);
  };

  const eliminar = async (persona) => {
    if (!confirm(`¿Eliminar la cuenta de ${persona.nombre}?`)) return;
    try {
      await apiFetch(`/auth/personal/${persona.id}`, { method: "DELETE" });
      loadPersonal();
    } catch (e) {
      alert(e.error || "No se pudo eliminar la cuenta");
    }
  };

  const roleLabel = { ADMIN: "Administrador", RECEPCION: "Recepción", PRODUCTOS: "Productos" };

  return (
    <div>
      <div className="section-header">
        <div>
          <div className="section-title">Personal</div>
          <div style={{ color: "var(--gris)", fontSize: 13, marginTop: 4 }}>Administra las cuentas de administración, recepción e inventario.</div>
        </div>
        <button className="btn-primary" onClick={openCreate}>+ Nueva cuenta</button>
      </div>

      <div className="cards-grid">
        {personal.map(persona => (
          <div className="item-card" key={persona.id}>
            <div className="item-card-name">{persona.nombre}</div>
            <div className="item-card-sub">{persona.email}</div>
            {persona.telefono && <div className="item-card-sub">📞 {persona.telefono}</div>}
            <div style={{ marginTop: 20, marginBottom: 16 }}>
              <span className={`badge ${persona.rol === "RECEPCION" ? "badge-CONFIRMADA" : "badge-COMPLETADA"}`}>
                {roleLabel[persona.rol]}
              </span>
            </div>
            <div className="item-card-actions">
              <button className="btn-sm btn-edit" onClick={() => openEdit(persona)}>Editar</button>
              <button className="btn-sm btn-delete" onClick={() => eliminar(persona)}>Eliminar</button>
            </div>
          </div>
        ))}
        {personal.length === 0 && <div className="empty" style={{ gridColumn: "1/-1" }}>Aún no hay cuentas de personal.</div>}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            <div className="modal-title">{editing ? "Editar cuenta" : "Nueva cuenta"}</div>
            <label className="field-label">Nombre</label>
            <input className="input" value={form.nombre} onChange={e => setForm(p => ({ ...p, nombre: e.target.value }))} placeholder="Nombre completo" />
            <label className="field-label">Email</label>
            <input className="input" type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="correo@lafama.com" />
            <label className="field-label">Teléfono (opcional)</label>
            <input className="input" value={form.telefono} onChange={e => setForm(p => ({ ...p, telefono: e.target.value }))} placeholder="300 000 0000" />
            <label className="field-label">{editing ? "Nueva contraseña (dejar vacío para no cambiarla)" : "Contraseña temporal"}</label>
            <input className="input" type="password" minLength="12" maxLength="72" value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))} placeholder={editing ? "••••••••••••" : "Mínimo 12 caracteres"} />
            <label className="field-label">Panel asignado</label>
            <select className="input" value={form.rol} onChange={e => setForm(p => ({ ...p, rol: e.target.value }))}>
              <option value="ADMIN">Administrador — acceso completo</option>
              <option value="RECEPCION">Recepción — citas</option>
              <option value="PRODUCTOS">Productos — inventario</option>
            </select>
            {error && <div className="error-msg">{error}</div>}
            <div className="modal-actions">
              <button className="btn-full secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn-full primary" onClick={save} disabled={loading}>{loading ? "Guardando..." : editing ? "Guardar cambios" : "Crear cuenta"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

 

 
// ── CONFIGURACIÓN ──
function ConfiguracionPanel() {
  const [config, setConfig] = useState({ mostrarProductos: true, mostrarMembresias: true, barberosPuedenBloquearHorarios: false });
  const [calendar, setCalendar] = useState(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [horarios, setHorarios] = useState([]);
  const [cierres, setCierres] = useState([]);
  const [fechaCierre, setFechaCierre] = useState(() => fechaBogota());
  const [motivoCierre, setMotivoCierre] = useState('');
  const [savingCierre, setSavingCierre] = useState(false);
  const [savingHours, setSavingHours] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      setConfig(await apiFetch("/configuracion"));
    } catch (error) {
      console.error("No se pudo cargar la configuración:", error);
    }
    setLoading(false);
  };

  const loadCalendar = async () => {
    try { setCalendar(await apiFetch('/calendar/status')); }
    catch (error) { console.error('No se pudo consultar Google Calendar:', error); }
  };
  const loadHours = async () => {
    try {
      const rows = await apiFetch('/configuracion/horarios');
      const byDay = new Map((Array.isArray(rows) ? rows : []).map((row) => [row.diaSemana, row]));
      const laborables = byDay.get(1) || { abierto: true, horaApertura: '09:00', horaCierre: '21:00' };
      const domingo = byDay.get(0) || { abierto: true, horaApertura: '09:00', horaCierre: '16:00' };
      setHorarios([
        { grupo: 'laborables', dias: [1, 2, 3, 4, 5, 6], ...laborables },
        { grupo: 'domingo', dias: [0], ...domingo },
      ]);
    }
    catch (error) { console.error('No se pudieron cargar los horarios:', error); }
  };
  const loadCierres = async () => {
    try { setCierres(await apiFetch('/configuracion/cierres')); }
    catch (error) { console.error('No se pudieron cargar los cierres programados:', error); }
  };

  useEffect(() => {
    // Sincroniza al abrir el panel la configuración, calendario y horarios remotos.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(); loadCalendar(); loadHours(); loadCierres();
  }, []);

  const updateHour = (grupo, changes) => setHorarios((current) => current.map((item) => item.grupo === grupo ? { ...item, ...changes } : item));
  const saveHours = async () => {
    setSavingHours(true);
    try {
      const horariosGuardar = horarios.flatMap(({ dias, abierto, horaApertura, horaCierre }) => dias.map((diaSemana) => ({ diaSemana, abierto, horaApertura, horaCierre })));
      await apiFetch('/configuracion/horarios', { method: 'PUT', body: JSON.stringify(horariosGuardar) });
      alert('Horarios guardados. Lunes a sábado comparten el mismo horario; domingo se configura por separado.');
    }
    catch (error) { alert(error.error || 'No se pudieron guardar los horarios.'); }
    finally { setSavingHours(false); }
  };
  const agregarCierre = async () => {
    if (!fechaCierre) return;
    setSavingCierre(true);
    try {
      await apiFetch('/configuracion/cierres', {
        method: 'POST',
        body: JSON.stringify({ fecha: fechaCierre, motivo: motivoCierre }),
      });
      setMotivoCierre('');
      await loadCierres();
    } catch (error) {
      alert(error.error || 'No se pudo marcar la fecha como cerrada.');
    } finally { setSavingCierre(false); }
  };
  const quitarCierre = async (cierre) => {
    if (!window.confirm(`¿Quitar el cierre del ${fechaCierreLegible(cierre.fecha)}?`)) return;
    try {
      await apiFetch(`/configuracion/cierres/${cierre.id}`, { method: 'DELETE' });
      await loadCierres();
    } catch (error) { alert(error.error || 'No se pudo quitar el cierre.'); }
  };

  const connectCalendar = async () => {
    setCalendarLoading(true);
    try {
      const { url } = await apiFetch('/calendar/connect-url', { method: 'POST' });
      window.location.assign(url);
    } catch (error) {
      console.error('No se pudo iniciar la conexión de Google Calendar:', error);
      alert(error.error || 'No se pudo iniciar la conexión. Revisa la configuración OAuth de Google.');
      setCalendarLoading(false);
    }
  };

  const toggle = async (campo) => {
    const nuevo = { ...config, [campo]: !config[campo] };
    setConfig(nuevo);
    setSaving(true);
    try {
      await apiFetch("/configuracion", { method: "PUT", body: JSON.stringify(nuevo) });
    } catch (e) {
      setConfig(config); // revertir si falló
      console.error("No se pudo guardar la configuración:", e);
    }
    setSaving(false);
  };

  if (loading) return <div className="loading"><div className="spinner" />Cargando...</div>;

  return (
    <div>
      <div className="section-header">
        <div>
          <div className="section-title">Configuración</div>
          <div style={{ color: "var(--gris)", fontSize: 13, marginTop: 4 }}>Muestra u oculta secciones enteras del sitio público sin borrar tus datos.</div>
        </div>
      </div>
      <ConfiguracionSwitch campo="mostrarProductos" titulo="Tienda de productos" desc="Si lo apagas, se oculta el link 'Productos' del menú y la página /productos redirige al inicio." config={config} saving={saving} onToggle={toggle} />
      <ConfiguracionSwitch campo="mostrarMembresias" titulo="Membresías" desc="Si lo apagas, se oculta el link 'Membresías' del menú y la página /membresias redirige al inicio." config={config} saving={saving} onToggle={toggle} />
      <ConfiguracionSwitch campo="barberosPuedenBloquearHorarios" titulo="Autonomía para bloquear turnos" desc="Permite a cada barbero bloquear espacios libres de su propia agenda. Admin y recepción conservan el control aunque esta opción esté apagada." config={config} saving={saving} onToggle={toggle} />
      <div style={{ background: 'var(--negro2)', border: '1px solid rgba(255,255,255,0.08)', padding: 24, marginTop: 24 }}>
        <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 18, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Horario de la barbería</div>
        <p style={{ color: 'var(--gris)', fontSize: 13, marginBottom: 16 }}>Configura un horario compartido de lunes a sábado y otro independiente para el domingo. Estos horarios controlan la disponibilidad de nuevas reservas y se muestran en la página principal.</p>
        {horarios.map((item) => <div key={item.grupo} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <strong>{item.grupo === 'laborables' ? 'Lunes a sábado' : 'Domingo'}</strong>
          <label style={{ color: 'var(--gris)', fontSize: 12 }}><input type="checkbox" checked={item.abierto} onChange={(event) => updateHour(item.grupo, { abierto: event.target.checked })} /> Abierto</label>
          <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <label style={{ color: 'var(--gris)', fontSize: 11 }}>Abre<input aria-label={`Hora de apertura ${item.grupo}`} type="time" disabled={!item.abierto} value={item.horaApertura} onChange={(event) => updateHour(item.grupo, { horaApertura: event.target.value })} /></label>
            <label style={{ color: 'var(--gris)', fontSize: 11 }}>Cierra<input aria-label={`Hora de cierre ${item.grupo}`} type="time" disabled={!item.abierto} value={item.horaCierre} onChange={(event) => updateHour(item.grupo, { horaCierre: event.target.value })} /></label>
          </div>
        </div>)}
        <button className="btn-primary" disabled={savingHours || horarios.length !== 2} onClick={saveHours} style={{ marginTop: 18 }}>{savingHours ? 'GUARDANDO…' : 'GUARDAR HORARIOS'}</button>
      </div>
      <div style={{ background: 'var(--negro2)', border: '1px solid rgba(192,57,43,0.38)', padding: 24, marginTop: 24, borderRadius: 10 }}>
        <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 18, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>📅 Cierres puntuales</div>
        <p style={{ color: 'var(--gris)', fontSize: 13, marginBottom: 16 }}>Marca festivos, fechas especiales o cualquier día sin servicio. No se ofrecerán citas para esa fecha y el calendario del barbero la mostrará como cerrada.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', alignItems: 'end', gap: 12 }}>
          <label style={{ color: 'var(--gris)', fontSize: 11 }}>Fecha cerrada<input type="date" min={fechaBogota()} value={fechaCierre} onChange={(event) => setFechaCierre(event.target.value)} /></label>
          <label style={{ color: 'var(--gris)', fontSize: 11 }}>Motivo (opcional)<input type="text" maxLength={160} value={motivoCierre} onChange={(event) => setMotivoCierre(event.target.value)} placeholder="Ej. Navidad" /></label>
          <button className="btn-primary" disabled={savingCierre || !fechaCierre} onClick={agregarCierre}>{savingCierre ? 'GUARDANDO…' : 'MARCAR CERRADO'}</button>
        </div>
        <div style={{ marginTop: 18, display: 'grid', gap: 8 }}>
          {cierres.length === 0 ? <p style={{ color: 'var(--gris)', fontSize: 12 }}>No hay cierres puntuales programados.</p> : cierres.map((cierre) => <div key={cierre.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 14px', background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.24)', borderRadius: 8 }}>
            <div><strong style={{ textTransform: 'capitalize' }}>{fechaCierreLegible(cierre.fecha)}</strong>{cierre.motivo && <span style={{ color: 'var(--gris)', marginLeft: 10 }}>{cierre.motivo}</span>}</div>
            <button type="button" className="btn-action" onClick={() => quitarCierre(cierre)}>Quitar cierre</button>
          </div>)}
        </div>
      </div>
      <div style={{ background: 'var(--negro2)', border: '1px solid rgba(212,168,67,0.22)', padding: 24, marginTop: 24 }}>
        <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 18, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Google Calendar de la barbería</div>
        <p style={{ color: 'var(--gris)', fontSize: 13, margin: '8px 0 16px' }}>Las citas nuevas, reprogramadas y canceladas se sincronizan en un calendario compartido con zona horaria de Medellín.</p>
        {calendar?.connected ? <p style={{ color: '#27ae60', marginBottom: 14 }}>Conectado: {calendar.calendarName}{calendar.accountEmail ? ` · ${calendar.accountEmail}` : ''}</p> : <p style={{ color: 'var(--gris)', marginBottom: 14 }}>Todavía no hay un calendario conectado.</p>}
        <button className="btn-primary" disabled={calendarLoading} onClick={connectCalendar}>{calendarLoading ? 'CONECTANDO…' : calendar?.connected ? 'VOLVER A AUTORIZAR GOOGLE CALENDAR' : 'CONECTAR GOOGLE CALENDAR'}</button>
      </div>
    </div>
  );
}

function GestionBloqueosPanel() {
  const [barberos, setBarberos] = useState([]);
  const [servicios, setServicios] = useState([]);
  const [barberoId, setBarberoId] = useState('');
  const [servicioId, setServicioId] = useState('');
  const [fecha, setFecha] = useState(() => fechaBogota());
  const [agenda, setAgenda] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;
    Promise.all([apiFetch('/barberos'), apiFetch('/servicios')]).then(([listaBarberos, listaServicios]) => {
      if (!activo) return;
      setBarberos(listaBarberos);
      setServicios(listaServicios);
      setBarberoId(String(listaBarberos[0]?.id || ''));
      setServicioId(String(listaServicios[0]?.id || ''));
    }).catch((e) => setError(e.error || 'No se pudieron cargar barberos y servicios.'))
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, []);

  const cargarAgenda = useCallback(async () => {
    if (!barberoId || !fecha) return;
    setError('');
    try {
      const params = new URLSearchParams({ fecha });
      if (servicioId) params.set('servicioId', servicioId);
      setAgenda(await apiFetch(`/citas/barbero/${barberoId}/agenda?${params}`));
    } catch (e) {
      setAgenda(null);
      setError(e.error || 'No se pudo consultar esa agenda.');
    }
  }, [barberoId, fecha, servicioId]);

  useEffect(() => {
    // Reactiva la consulta cuando cambia el barbero, la fecha o el servicio.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarAgenda();
  }, [cargarAgenda]);

  const bloquear = async (horaInicio) => {
    const servicio = servicios.find((item) => String(item.id) === servicioId);
    if (!servicio) return;
    const [h, m] = horaInicio.split(':').map(Number);
    const finMinutos = h * 60 + m + Number(servicio.duracion);
    const horaFin = `${String(Math.floor(finMinutos / 60)).padStart(2, '0')}:${String(finMinutos % 60).padStart(2, '0')}`;
    setSaving(horaInicio);
    try {
      await apiFetch(`/barberos/${barberoId}/bloqueos-horario`, { method: 'POST', body: JSON.stringify({ fecha, horaInicio, horaFin, servicioId: servicio.id }) });
      await cargarAgenda();
    } catch (e) { setError(e.error || 'No se pudo bloquear el espacio.'); }
    finally { setSaving(''); }
  };

  const quitar = async (id) => {
    setSaving(String(id));
    try {
      await apiFetch(`/barberos/bloqueos-horario/${id}`, { method: 'DELETE' });
      await cargarAgenda();
    } catch (e) { setError(e.error || 'No se pudo habilitar el espacio.'); }
    finally { setSaving(''); }
  };

  if (cargando) return <div className="loading"><div className="spinner" />Cargando agendas...</div>;
  return <div>
    <div className="section-header"><div><div className="section-title">Disponibilidad de barberos</div><p style={{ color: 'var(--gris)', fontSize: 13, lineHeight: 1.6, marginTop: 5 }}>Elige un barbero, una fecha y la duración. Cada botón bloquea ese turno libre durante el tiempo seleccionado (por ejemplo, 14:15 por 40 min). Las citas reservadas no se modifican; puedes revertir un bloqueo desde la lista inferior.</p></div></div>
    <div className="horarios-filtros">
      <label className="field-label">Barbero<select className="input" value={barberoId} onChange={(e) => setBarberoId(e.target.value)}>{barberos.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select></label>
      <label className="field-label">Fecha<input className="input" type="date" min={fechaBogota()} value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
      <label className="field-label">Duración del espacio<select className="input" value={servicioId} onChange={(e) => setServicioId(e.target.value)}>{servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre} · {s.duracion} min</option>)}</select></label>
    </div>
    {error && <div className="agenda-alert" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
    {agenda && <>
      <div className="horarios-acciones">
        {agenda.horariosDisponibles?.map((hora) => <button type="button" key={hora} className="horario-slot-btn" disabled={Boolean(saving)} onClick={() => bloquear(hora)}>{saving === hora ? 'Guardando…' : `Bloquear ${hora}`}</button>)}
        {(!agenda.horariosDisponibles || agenda.horariosDisponibles.length === 0) && <span style={{ color: 'var(--gris)' }}>No hay turnos libres para ese servicio y fecha.</span>}
      </div>
      <div className="horarios-bloqueados-titulo">Turnos bloqueados</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {(agenda.bloqueosHorario || []).map((b) => <div className="horario-bloqueado-item" key={b.id}><span className="horario-estado">{b.horaInicio}–{b.horaFin} · Bloqueado</span><button type="button" className="horario-habilitar-btn" disabled={Boolean(saving)} onClick={() => quitar(b.id)}>{saving === String(b.id) ? 'Guardando…' : 'Habilitar espacio'}</button></div>)}
        {(!agenda.bloqueosHorario || agenda.bloqueosHorario.length === 0) && <span className="horarios-sin-bloqueos">No hay turnos bloqueados para esta fecha.</span>}
      </div>
    </>}
  </div>;
}

function ConfiguracionSwitch({ campo, titulo, desc, config, saving, onToggle }) {
  return (
    <div style={{ background: "var(--negro2)", border: "1px solid rgba(255,255,255,0.06)", padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, marginBottom: 16 }}>
      <div>
        <div style={{ fontFamily: "'Barlow Condensed', sans-serif", fontSize: 16, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>{titulo}</div>
        <div style={{ fontSize: 13, color: "var(--gris)", marginTop: 4 }}>{desc}</div>
      </div>
      <button
        onClick={() => onToggle(campo)}
        disabled={saving}
        style={{
          width: 52, height: 28, borderRadius: 14, border: "none", cursor: "pointer", flexShrink: 0,
          background: config[campo] ? "var(--rojo)" : "rgba(255,255,255,0.1)", position: "relative", transition: "background 0.2s",
        }}
      >
        <div style={{
          width: 22, height: 22, borderRadius: "50%", background: "var(--blanco)", position: "absolute", top: 3,
          left: config[campo] ? 27 : 3, transition: "left 0.2s",
        }} />
      </button>
    </div>
  );
}


// ── MAIN APP ──
export default function AdminPanel({ panel = "admin" }) {
  const panelConfig = PANEL_CONFIG[panel] || PANEL_CONFIG.admin;
  /* const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user") || "null")); */
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("admin_user") || "null"));
  const [page, setPage] = useState(panelConfig.initialPage);

  useEffect(() => {
    document.querySelector('.page-content')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [page]);
  const [citas, setCitas] = useState([]);
  const [servicios, setServicios] = useState([]);
  const [estilos, setEstilos] = useState([]);
  const [barberos, setBarberos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [usuarios, setUsuarios] = useState([]);
  const [sessionToast, setSessionToast] = useState(null);
  const [citaAlert, setCitaAlert] = useState('');
  const previousStatusesRef = useRef(null);

  // Al cambiar entre rutas de panel, muestra siempre su módulo permitido.
  // El panel cambia al navegar entre rutas y debe empezar en su página inicial.
  useEffect(() => {
    // Al cambiar de panel se reinicia su vista inicial según el rol.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(panelConfig.initialPage);
  }, [panelConfig.initialPage]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (panel === "recepcion") {
        const citasRecepcion = await apiFetch("/citas");
        if (!Array.isArray(citasRecepcion)) throw new Error("Formato inválido al cargar la agenda");
        setCitas(citasRecepcion);
      } else if (panel === "admin") {
        const [c, s, b, e] = await Promise.all([
          apiFetch("/citas"), apiFetch("/servicios"), apiFetch("/barberos"), apiFetch("/estilos-cortes"),
        ]);
        if (![c, s, b, e].every(Array.isArray)) throw new Error("El servidor devolvió datos con un formato inesperado");
        setCitas(c); setServicios(s); setBarberos(b); setEstilos(e);
      }
    } catch (e) {
      console.error("No se pudieron cargar los datos del panel:", e);
      if (e.error === 'Token inválido' || e.error === 'No autorizado') {
        localStorage.removeItem("admin_token");
        localStorage.removeItem("admin_user");
        setUser(null);
      }
    }
    // Cargar usuarios por separado para no bloquear el resto
    if (panel === "admin") {
      try {
        const u = await apiFetch("/auth/usuarios");
        if (Array.isArray(u)) setUsuarios(u);
      } catch (error) {
        console.error("No se pudieron cargar los usuarios:", error);
      }
    }
    setLoading(false);
  }, [panel]);

  useEffect(() => {
    if (user && panelConfig.roles.includes(user.rol)) {
      // La carga remota debe iniciar al abrir el panel.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadData();
    }
  }, [user, loadData, panelConfig.roles]);

  useEffect(() => {
    if (!user || user.rol !== 'ADMIN' || panel !== 'admin') return undefined;
    let activo = true;
    const revisarCancelaciones = async () => {
      try {
        const actuales = await apiFetch('/citas');
        if (!activo || !Array.isArray(actuales)) return;
        const anteriores = previousStatusesRef.current;
        if (anteriores) {
          const canceladas = actuales.filter(c => ['PENDIENTE', 'CONFIRMADA'].includes(anteriores.get(c.id)?.estado) && c.estado === 'CANCELADA');
          const inasistencias = actuales.filter(c => ['PENDIENTE', 'CONFIRMADA'].includes(anteriores.get(c.id)?.estado) && c.estado === 'NO_ASISTIO');
          const reprogramadas = actuales.filter(c => {
            const anterior = anteriores.get(c.id);
            return anterior && ['PENDIENTE', 'CONFIRMADA'].includes(anterior.estado)
              && (String(anterior.fecha).slice(0, 10) !== String(c.fecha).slice(0, 10) || anterior.hora !== c.hora);
          });
          if (inasistencias.length) {
            const c = inasistencias[0];
            setCitaAlert(`No asistió: ${c.usuario?.nombre || 'Cliente'} · ${c.hora} · ${c.barbero?.nombre || 'Barbero'}`);
            setTimeout(() => setCitaAlert(''), 8000);
          } else if (canceladas.length) {
            const c = canceladas[0];
            setCitaAlert(`Cita cancelada: ${c.usuario?.nombre || 'Cliente'} · ${c.hora} · ${c.barbero?.nombre || 'Barbero'}`);
            setTimeout(() => setCitaAlert(''), 8000);
          } else if (reprogramadas.length) {
            const c = reprogramadas[0];
            setCitaAlert(`Cita reprogramada: ${c.usuario?.nombre || 'Cliente'} · ${String(c.fecha).slice(0, 10)} · ${c.hora} · ${c.barbero?.nombre || 'Barbero'}`);
            setTimeout(() => setCitaAlert(''), 8000);
          }
        }
        previousStatusesRef.current = new Map(actuales.map(c => [c.id, c]));
        setCitas(actuales);
      } catch {
        // Un error de un ciclo de sondeo no debe cerrar la sesión ni interrumpir el panel.
      }
    };
    revisarCancelaciones();
    const timer = setInterval(revisarCancelaciones, 15000);
    return () => { activo = false; clearInterval(timer); };
  }, [user, panel]);

  /* const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
  }; */

  const logout = () => {
    setSessionToast({ msg: 'Sesión cerrada' });
    fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    localStorage.removeItem("admin_token");
    localStorage.removeItem("admin_user");
    setTimeout(() => setUser(null), 700);
  };
  if (!user || !panelConfig.roles.includes(user.rol)) {
    return (
      <>
        <style>{styles}</style>
        {sessionToast && <div className="session-toast">👋 {sessionToast.msg}</div>}
        <LoginPage onLogin={u => { setSessionToast({ msg: `Bienvenido, ${u.nombre.split(' ')[0]}` }); setTimeout(() => setUser(u), 400); }} allowedRoles={panelConfig.roles} panelName={panelConfig.name} />
      </>
    );
  }

  const allNavItems = [
    { id: "dashboard", icon: "📊", label: "Dashboard" },
    { id: "citas", icon: "📅", label: "Citas" },
    { id: "horarios", icon: "◷", label: "Horarios" },
    { id: "servicios", icon: "✂", label: "Servicios" },
    { id: "estilos", icon: "Est", label: "Estilos" },
    { id: "barberos", icon: "💈", label: "Barberos" },
    { id: "productos", icon: "🛍", label: "Productos" },
    { id: "personal", icon: "👥", label: "Personal" },
    { id: "clientes", icon: "♙", label: "Clientes" },
    { id: "membresias", icon: "⭐", label: "Membresías" },
    { id: "galeria", icon: "🖼", label: "Galería" },
    { id: "ritual", icon: "🎬", label: "Ritual" },
    { id: "promociones", icon: "🎁", label: "Promociones" },
    { id: "whatsapp", icon: "📱", label: "WhatsApp" },
    { id: "configuracion", icon: "⚙", label: "Configuración" },
  ];
  const navItems = panelConfig.pages ? allNavItems.filter(item => panelConfig.pages.includes(item.id)) : allNavItems;

  const titles = {
    dashboard: "Dashboard",
    citas: "Gestión de Citas",
    servicios: "Servicios",
    estilos: "Estilos de Cortes",
    barberos: "Barberos",
    productos: "Productos",
    personal: "Personal",
    clientes: "Clientes frecuentes",
    membresias: "Membresías",
    galeria: "Galería & Imágenes",
    ritual: "Ritual · Fotos y videos",
    promociones: "Promociones de temporada",
    whatsapp: "WhatsApp",
    configuracion: "Configuración"
  };
  return (
    <>
      <style>{styles}</style>
      <div className="admin-layout">
        {citaAlert && <div role="status" aria-live="polite" style={{ position: 'fixed', zIndex: 1000, top: 18, right: 20, maxWidth: 'min(420px, calc(100vw - 40px))', padding: '14px 18px', background: '#18120f', color: '#f3d7d2', border: '1px solid rgba(192,57,43,.7)', boxShadow: '0 8px 30px #0009' }}>{citaAlert}</div>}
        <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
          <div className="sidebar-logo">
            <div className="sidebar-logo-text">LA <span>FAMA</span></div>
            <div className="sidebar-tag">Panel {panelConfig.name}</div>
          </div>
          <nav className="sidebar-nav">
            <div className="sidebar-section">Principal</div>
            {navItems.map(item => (
              <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`}
                onClick={() => { setPage(item.id); setMenuOpen(false); }}>
                <span className="nav-item-icon">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </nav>
          <div className="sidebar-footer">
            <div className="sidebar-user">
              <strong>{user.nombre}</strong>
              {user.email}
            </div>
            <button className="btn-logout" onClick={logout}>Cerrar Sesión</button>
          </div>
        </aside>

        {menuOpen && (
          <div
            onClick={() => setMenuOpen(false)}
            style={{
              position: "fixed", inset: 0,
              background: "rgba(0,0,0,0.6)",
              zIndex: 40,
              display: "block"
            }}
          />
        )}

        <main className="main-content">
          <div className="topbar">
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <button
                className="hamburger"
                onClick={() => setMenuOpen(p => !p)}
              >
                ☰
              </button>
              <div className="topbar-title">{titles[page]}</div>
            </div>
            <div className="topbar-date">
              {new Date().toLocaleDateString("es-CO", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
            </div>
          </div>

          <div className="page-content">
            {loading ? (
              <div className="loading"><div className="spinner" />Cargando datos...</div>
            ) : (
              <>
                {page === "dashboard" && <Dashboard citas={citas} servicios={servicios} barberos={barberos} />}
                {page === "citas" && <CitasPanel citas={citas} onRefresh={loadData} />}
                {page === "horarios" && <GestionBloqueosPanel />}
                {page === "servicios" && <ServiciosPanel servicios={servicios} onRefresh={loadData} />}
                {page === "estilos" && <EstilosCortesPanel estilos={estilos} onRefresh={loadData} />}
                {page === "barberos" && <BarberosPanel barberos={barberos} onRefresh={loadData} />}
                {page === "productos" && <ProductosPanel onRefresh={loadData} />}
                {page === "personal" && <PersonalPanel />}
                {page === "clientes" && <ClientesPanel usuarios={usuarios} />}
                {page === "membresias" && <MembresiasPanel usuarios={usuarios} onRefresh={loadData} />}
                {page === "galeria" && <GaleriaPanel servicios={servicios} onRefresh={loadData} />}
                {page === "ritual" && <RitualPanel />}
                {page === "promociones" && <PromocionesPanel />}
                {page === "whatsapp" && <WhatsAppMetaPanel />}
                {page === "configuracion" && <ConfiguracionPanel />}
              </>
            )}
          </div>
        </main>
      </div>
    </>
  );
}
