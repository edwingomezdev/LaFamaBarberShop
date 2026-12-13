// ── main.jsx ──────────────────────────────────────────────────────────────────
// Entry point de la app. Aquí se importa el CSS global UNA SOLA VEZ.
// Antes: cada componente inyectaba su propio <style> con cientos de líneas.
// ─────────────────────────────────────────────────────────────────────────────

import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AUTH_SESSION_MARKER } from './services/api.js';

// ── CSS global (importar aquí, no dentro de los componentes) ──────────────────
import './styles/global.css';
import './styles/App.css'
import './styles/LaFamaBarber.css';
import './styles/Barberview.css';
import './styles/StaffPanelsTheme.css';



// ── Páginas ───────────────────────────────────────────────────────────────────

import ScrollToTop from './components/ScrollToTop.jsx';

const LaFamaBarber = lazy(() => import('./LaFamaBarber.jsx'));
const AdminPanel = lazy(() => import('./AdminPanel.jsx'));
const RecepcionPanel = lazy(() => import('./RecepcionPanel.jsx'));
const BarberView = lazy(() => import('./BarberView.jsx'));
const PublicProducts = lazy(() => import('./PublicProducts.jsx'));
const PublicMembresias = lazy(() => import('./PublicMembresias.jsx'));
const LegalPages = lazy(() => import('./LegalPages.jsx'));
const StaffAppHome = lazy(() => import('./StaffAppHome.jsx'));

// Descartar JWT persistidos por versiones anteriores. Las claves de sesión
// nuevas solo contienen un marcador no secreto; el JWT vive en cookie HttpOnly.
const storedTokenKeys = ['token', 'admin_token', 'recepcion_token', 'barber_token'];
const hadLegacyToken = storedTokenKeys.some((key) => {
  const value = localStorage.getItem(key);
  return value && value !== AUTH_SESSION_MARKER;
});
if (hadLegacyToken) {
  storedTokenKeys.forEach((key) => localStorage.removeItem(key));
  ['usuario', 'admin_user', 'recepcion_usuario', 'barbero'].forEach((key) => localStorage.removeItem(key));
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// ── Render ────────────────────────────────────────────────────────────────────
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ScrollToTop />
      <Suspense fallback={<main style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', color: '#d4a843', background: '#080808' }}>Cargando…</main>}>
        <Routes>
          <Route path="/" element={<LaFamaBarber />} />
          <Route path="/app" element={<StaffAppHome />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="/recepcion" element={<RecepcionPanel />} />
          <Route path="/productos" element={<PublicProducts />} />
          <Route path="/membresias" element={<PublicMembresias />} />
          <Route path="/inventario" element={<AdminPanel panel="productos" />} />
          <Route path="/barbero" element={<BarberView />} />
          <Route path="/terminos" element={<LegalPages />} />
          <Route path="/privacidad" element={<LegalPages />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>
);
