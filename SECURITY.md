# Revisión de seguridad

Estado de trabajo local; no es una certificación ni confirma la configuración de Railway.

## Controles incorporados en código

- Las contraseñas nuevas se guardan con bcrypt coste 12 y mínimo de 12 caracteres. Los hashes de cuentas existentes suben de coste al iniciar sesión. PIN de barbero sigue siendo de cuatro dígitos y tiene límites de intentos.
- Las sesiones de cliente, personal y barbero usan cookies `HttpOnly`, `SameSite=Lax` y `Secure` en producción. El JWT ya no se entrega al navegador en respuestas ni en la URL de retorno de Google; los JWT antiguos locales se descartan al cargar la versión nueva.
- El servidor vuelve a consultar el rol y vigencia de la cuenta en cada solicitud protegida. Barberos consultan su sesión y su propia agenda.
- CORS admite orígenes configurados; en producción se exigen URLs HTTPS exactas, secretos JWT/sesión de 32 caracteres o más y callbacks HTTPS.
- Las mutaciones autenticadas verifican `Origin` como defensa CSRF. Se agregaron límites por IP para accesos, disponibilidad, reservas y mutaciones.
- Se agregaron CSP y cabeceras de seguridad. Swagger/API Docs se desactiva en producción. La revisión local no encontró usos de `dangerouslySetInnerHTML`, `innerHTML`, `eval` ni `document.write` en las aplicaciones.
- Las consultas encontradas usan Prisma parametrizado; las dos consultas `queryRawUnsafe` de agenda usan SQL constante y parámetro `$1`.
- La bitácora propuesta guarda actor, ruta, método, estado y hash HMAC de IP; nunca guarda cuerpos, contraseñas ni tokens.

## Pendiente de cerrar antes de producción

1. **Producción:** confirmar en los registros de Railway que `20261213010000_registro_actividad` se aplique durante el próximo despliegue y que la bitácora no registre errores. **Local:** ya se aplicó; `prisma migrate status` confirmó las 26 migraciones al día y se verificó una escritura de prueba dentro de una transacción revertida.
2. Confirmar en Railway, sin copiar secretos al chat, `NODE_ENV=production`, secretos JWT y de sesión aleatorios de 32+ caracteres, `CORS_ORIGIN` HTTPS exacto y URLs OAuth HTTPS. Las variables del proveedor no se pueden inspeccionar desde este repositorio.
3. Configurar un proveedor de correo antes de implementar recuperación de contraseña. Actualmente no existe flujo ni enlace de restablecimiento; por tanto no hay tokens de recuperación que caduquen.
4. Los límites generales en memoria se reinician al reiniciar y no se comparten entre réplicas. Con más de una réplica se requiere almacenamiento compartido (por ejemplo Redis); el límite de intentos de login ya usa PostgreSQL.
5. La bitácora conserva 180 días y el proceso elimina registros vencidos una vez al día; esta limpieza también requiere que la migración esté aplicada.
6. Revisar periódicamente `npm audit`. En desarrollo quedan dos avisos moderados en `swagger-jsdoc → glob@7.1.6`; Swagger se movió a dependencias de desarrollo y no se carga en producción. `npm audit --omit=dev` reportó cero vulnerabilidades en dependencias de producción.
7. Confirmar en Railway cifrado/TLS de PostgreSQL, copias de seguridad y acceso restringido a variables y volumen. Son controles del proveedor, no comprobables desde el código local.

## Comprobaciones locales

- `npx prisma validate`: correcto.
- `node --check` en los archivos backend modificados: correcto.
- `npm run build`: correcto.
- `npm run lint`: correcto.
- Validación local de entorno Railway: confirmó modo `production`, secretos distintos de 40 caracteres y origen HTTPS.
- `npx prisma generate`: no concluyó en Windows (error `EPERM` al reemplazar el motor Prisma). `npx prisma migrate deploy` se completó correctamente en la base local `barberia`; las 26 migraciones quedaron al día. No se tocó producción.
