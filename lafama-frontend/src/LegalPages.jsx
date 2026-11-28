import { Link, useLocation } from 'react-router-dom';
import Footer from './components/Footer';
import './styles/LegalPages.css';

const version = '27 de noviembre de 2026';

export default function LegalPages() {
  const { pathname } = useLocation();
  const privacidad = pathname === '/privacidad';

  return (
    <main className="legal-page">
      <header className="legal-header">
        <Link to="/" className="legal-brand">LA <span>FAMA</span> BARBER</Link>
        <nav aria-label="Documentos legales">
          <Link className={!privacidad ? 'active' : ''} to="/terminos">Términos</Link>
          <Link className={privacidad ? 'active' : ''} to="/privacidad">Privacidad</Link>
        </nav>
      </header>
      <article className="legal-card">
        <p className="legal-eyebrow">LA FAMA BARBER · MEDELLÍN</p>
        <h1>{privacidad ? 'Política de tratamiento de datos personales' : 'Términos del servicio'}</h1>
        <p className="legal-updated">Versión publicada: {version}</p>

        {privacidad ? <>
          <div className="legal-owner-alert" role="note">
            <strong>Antes de publicar:</strong> el negocio debe confirmar la razón social o nombre del responsable, el NIT (si aplica) y la dirección. El correo de contacto ya está configurado.
          </div>
          <h2>1. Responsable y contacto</h2>
          <p><strong>Responsable:</strong> [COMPLETAR: nombre legal o nombre del comerciante]. <strong>NIT:</strong> [COMPLETAR, si aplica]. <strong>Dirección:</strong> Calle 64B #95-26, Robledo, Medellín, sujeta a confirmación por el negocio. <strong>Canal para ejercer derechos:</strong> <a href="mailto:danifergo5698@gmail.com">danifergo5698@gmail.com</a>.</p>
          <h2>2. Datos y finalidades</h2>
          <p>La plataforma puede tratar nombre, correo, teléfono, credenciales de acceso, servicios elegidos, fecha y hora de las citas, estado de la reserva y comunicaciones relacionadas. Se usan para crear y administrar la cuenta, reservar, confirmar, reprogramar o cancelar citas, atender solicitudes y operar la agenda de la barbería.</p>
          <p>Si el cliente lo autoriza por separado, el teléfono puede usarse para enviar recordatorios transaccionales por WhatsApp. Esa autorización es opcional y no habilita publicidad. La autenticación con Google comparte los datos que Google entrega para iniciar sesión. Si el usuario decide añadir una cita a su calendario, esa acción abre Google Calendar; el cliente controla sus avisos desde su cuenta de Google.</p>
          <h2>3. Proveedores y almacenamiento</h2>
          <p>La operación puede utilizar proveedores de alojamiento y base de datos, autenticación de Google, Calendar y WhatsApp, según las funciones habilitadas. Antes de producción, el responsable debe confirmar los proveedores activos, sus ubicaciones y las condiciones de transmisión internacional aplicables.</p>
          <h2>4. Derechos y solicitudes</h2>
          <p>El titular puede solicitar consulta, actualización, corrección o supresión, y revocar la autorización cuando proceda, mediante el canal oficial indicado arriba. La barbería debe conservar la autorización y atender las consultas o reclamos conforme a los plazos legales aplicables.</p>
          <h2>5. Conservación y seguridad</h2>
          <p>Los datos se conservan durante el tiempo necesario para prestar el servicio y cumplir obligaciones legales o resolver reclamaciones. El responsable debe definir y documentar los plazos específicos de conservación, limitar accesos y aplicar controles proporcionales a los riesgos.</p>
          <h2>6. Cambios</h2>
          <p>Si cambia una finalidad, un proveedor o el canal de contacto, se actualizará esta política y se informará al titular cuando la ley lo exija.</p>
        </> : <>
          <h2>1. Reservas</h2>
          <p>La reserva muestra el servicio, el barbero, la fecha, la hora y el precio antes de enviarse. La disponibilidad se valida al confirmar; si el espacio acaba de ocuparse, el sistema pedirá elegir otro horario. La cita se muestra como pendiente o confirmada según el estado indicado en pantalla.</p>
          <h2>2. Cambios y cancelaciones</h2>
          <p>El cliente puede solicitar un cambio de hora o cancelar desde “Mis citas” cuando la opción esté disponible, o contactar directamente a la barbería. Los cambios dependen de los espacios libres. La plataforma no cobra por reservar en línea. Cualquier condición adicional sobre cancelaciones, inasistencia o pagos debe ser informada claramente por la barbería antes de aplicarse.</p>
          <h2>3. Puntualidad y atención</h2>
          <p>Para aprovechar el turno, procura llegar cinco minutos antes. Si tienes una solicitud especial, puedes dejar una nota en la reserva; la barbería confirmará si puede atenderla.</p>
          <h2>4. Recordatorios y calendario</h2>
          <p>Los recordatorios por WhatsApp requieren autorización opcional y dependen de que el canal esté habilitado. Añadir la cita a Google Calendar es una acción voluntaria; los avisos dependen de la configuración personal del calendario.</p>
          <h2>5. Datos personales</h2>
          <p>El uso de datos para administrar la reserva se explica en la <Link to="/privacidad">Política de tratamiento de datos</Link>. Aceptar recordatorios de WhatsApp es opcional y separado de la aceptación de estos términos.</p>
          <h2>6. Disponibilidad de la plataforma</h2>
          <p>La barbería puede actualizar horarios, servicios y precios. La información concreta mostrada durante la reserva será la referencia para esa solicitud. Si hay una interrupción técnica, contacta directamente a la barbería para verificar tu cita.</p>
        </>}
        <div className="legal-actions"><Link to="/">Volver al sitio</Link><Link to={privacidad ? '/terminos' : '/privacidad'}>{privacidad ? 'Ver términos' : 'Ver privacidad'}</Link></div>
      </article>
      <Footer />
    </main>
  );
}
