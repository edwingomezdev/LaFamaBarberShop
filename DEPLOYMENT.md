# Despliegue de La Fama Barber

La aplicación sirve el frontend y la API desde el mismo servicio. El frontend usa `/api` en producción, así que no requiere una URL de API aparte si ambos quedan bajo el mismo dominio.

## Configuración del servicio

- Usa Node.js 20 o superior.
- Comando de compilación: `npm run build`.
- Comando de inicio: `npm start` (aplica las migraciones pendientes y luego inicia la API).
- Comprueba el servicio en `/health`.
- Conecta una base de datos PostgreSQL y configura `DATABASE_URL`.

## Variables necesarias

- `DATABASE_URL`: conexión PostgreSQL de producción.
- `JWT_SECRET` y `SESSION_SECRET`: valores aleatorios distintos; producción requiere al menos 32 caracteres cada uno.
- `NODE_ENV=production`.
- `CORS_ORIGIN`: uno o varios orígenes HTTPS exactos separados por comas; incluye el dominio personalizado y el Railway si ambos sirven la web.
- `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` y `META_APP_SECRET`: solo hacen falta si se habilita la integración de WhatsApp. No publiques estos valores en el repositorio.
- `WHATSAPP_AUTOMATION_ENABLED` queda en `false` por defecto, de acuerdo con el flujo actual: WhatsApp sirve como contacto manual y enlace/QR, sin respuestas automáticas ni recordatorios enviados por la API. Manténlo en `false` en Railway. Si en el futuro se aprueba automatizarlo, cambiarlo a `true` también habilita el webhook y los recordatorios (estos últimos requieren `WHATSAPP_REMINDER_TEMPLATE_NAME`).
- `UPLOADS_DIR`: ruta dentro de un volumen persistente montado por el proveedor, por ejemplo `/data/uploads`. Sin volumen, las imágenes subidas pueden perderse cuando se reemplace la instancia.
- Los videos de respaldo del Ritual se incluyen en el build del frontend. Las fotos/videos subidos desde Admin y las imágenes/GIF de Promociones se guardan en `UPLOADS_DIR`; confirma el volumen antes de usarlos en producción.
- `ENABLE_GUEST_BOOKING=true`: required in Railway/production if customers should reserve as guests without signing in. The guest flow still requires explicit acceptance of the service terms and data policy.

`PORT` lo debe asignar el proveedor. `GRAPH_API_VERSION` puede conservar `v23.0`. Google OAuth es opcional; si se habilita, configura también `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` (dominio público + `/api/auth/google/callback`) y `FRONTEND_URL` (dominio público del sitio).

## Webhook de WhatsApp

En la configuración de Meta, registra `https://<dominio>/api/whatsapp/webhook` para las suscripciones `messages`. Usa el mismo `WHATSAPP_VERIFY_TOKEN` configurado en el servicio y suscribe la app al número de WhatsApp. Meta requiere que el dominio público tenga HTTPS.

## Antes del primer despliegue

1. Configura las variables y la base de datos.
2. Monta el volumen persistente y establece `UPLOADS_DIR`.
3. Despliega y confirma que `/health` responda con `status: ok`.
4. No es necesario configurar el webhook de Meta para el flujo manual de WhatsApp con enlace/QR. Regístralo solo si se reactiva la automatización y la cuenta de Meta se encuentra activa.
5. Completa los datos del responsable que aparecen pendientes en `/privacidad` y solicita revisión legal antes de aceptar clientes reales.
6. Verifica en el dominio de producción las reservas de invitado, Google OAuth, descansos, concurrencia, alertas de cancelación para Admin/Recepción/Barbero y sincronización del calendario.

Las migraciones se ejecutan al iniciar el servicio. No ejecutes este proyecto contra la base de producción hasta revisar que `DATABASE_URL` apunta a la base correcta.
