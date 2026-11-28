import { useNavigate } from "react-router-dom";
import "./Footer.css";

export default function Footer() {
  const navigate = useNavigate();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="footer-logo">LA <span>FAMA</span> BARBER</div>
      <div className="footer-text">© {currentYear} La Fama Barber · All Stars · Medellín, Colombia</div>
      <div className="footer-text" style={{ color: "var(--rojo)" }}>✦ All Stars</div>
      <button
        onClick={() => navigate("/barbero")}
        style={{
          fontSize: 11, letterSpacing: 3, textTransform: "uppercase",
          color: "var(--gris)", background: "none", border: "none",
          borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: 2,
          cursor: "pointer", fontFamily: "'Oswald', sans-serif"
        }}
      >
        ✂ Acceso Barberos
      </button>
      <div className="footer-legal-links">
        <a href="/terminos">Términos</a>
        <a href="/privacidad">Privacidad y datos</a>
      </div>
    </footer>
  );
}
