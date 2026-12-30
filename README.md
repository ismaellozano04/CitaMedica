# Galenia · Salud Familiar

Aplicación de gestión familiar de citas médicas. La misma interfaz HTML/CSS/JavaScript se empaqueta para web, Android e iOS mediante Capacitor.

## Estructura

- `index.html`: documento y punto de entrada de la aplicación.
- `capacitor.config.json`: identificador, nombre y carpeta web de Capacitor.
- `scripts/build.mjs`: prepara la misma app web en `www/` y empaqueta el puente nativo.
- `assets/js/services/platform.js`: descargas web y acciones compartidas con las apps nativas.
- `scripts/capacitor-bridge.mjs`: comparte archivos y texto mediante las APIs del dispositivo.
- `assets/css/app.css`: estilos y diseño adaptable.
- `assets/js/config.js`: constantes, catálogos e iconos.
- `assets/js/services/storage.js`: almacenamiento local y preferencias.
- `assets/js/services/crypto.js`: cifrado y gestión de claves.
- `assets/js/utils.js`: formato de fechas y funciones auxiliares.
- `assets/js/views/renderers.js`: generación de las pantallas.
- `assets/js/ui/events.js`: eventos de teclado, formularios y acciones de interfaz.
- `assets/js/app.js`: estado y coordinación de la aplicación.

## Uso

Abre `index.html` en un navegador moderno para usar el modo local. Mantén juntos el archivo HTML y la carpeta `assets` para que se carguen los estilos y el código. Para usar Supabase, ejecuta `npm run build` y abre o publica `www/index.html`; esa compilación incluye el cliente de Supabase.

## Android e iOS con la misma base

Capacitor empaqueta los archivos de esta app; `scripts/build.mjs` los copia a `www/index.html` sin mantener una segunda implementación. Android e iOS usan las mismas pantallas y lógica JavaScript. Las copias cifradas y los archivos `.ics` usan el diálogo nativo para compartir; en web siguen descargándose desde el navegador.

Requisitos: Node.js 24 o posterior; Android Studio y Android SDK para Android; macOS y Xcode 27 o posterior para compilar y probar iOS. En Windows, prepara Android así:

```text
npm install
npm run cap:add:android
npm run cap:sync
npx cap open android
```

En un Mac, ejecuta `npm run cap:add:ios`, `npm run cap:sync` y `npx cap open ios`. La sincronización instala en iOS el manifiesto de privacidad requerido por el plugin de archivos. El selector de archivos del navegador integrado se utiliza para restaurar copias en ambos sistemas.

El identificador de la app es `es.galenia.app`. No se puede cambiar después de publicar. Si existe la carpeta `android/` con el identificador antiguo, bórrala y vuelve a generarla con `npm run cap:add:android`, porque se crea a partir de `capacitor.config.json`. El favicon usa el icono de corazón con pulso de `assets/img/galenia.svg`; los iconos de instalación de Android/iOS aún deben generarse y probarse. La sincronización remota no viene configurada: hasta completar la configuración de Supabase descrita abajo, cada dispositivo conserva sus propios datos. Empaquetar el mismo código no sincroniza la información entre teléfonos.

El guardado local requiere cifrado disponible. Si el navegador no puede cifrar y guardar los datos, Galenia bloquea el guardado y avisa; no guarda nuevos datos médicos sin cifrar.

Las carpetas nativas de Android e iOS todavía no se han generado, compilado, firmado ni probado en este entorno. El empaquetado compartido evita mantener dos interfaces, pero no garantiza por sí solo la aprobación de las tiendas; hay que probar la experiencia nativa completa y revisar los requisitos de cada tienda.

## Bloqueo y copias de seguridad

El bloqueo opcional de pantalla usa el PIN de administrador existente y se activa al abrir o volver a Galenia y tras cinco minutos de inactividad. Es una barrera visual; no añade cifrado al almacén local.

Las nuevas copias se exportan como archivos `.galenia` cifrados con una frase secreta de al menos 12 caracteres. La extensión se mantiene para que las copias existentes sigan siendo compatibles. La frase no se guarda en la app y no se puede recuperar si se pierde. El PIN de administrador, su clave de recuperación y la preferencia local de bloqueo no se incluyen en la copia. Al restaurar una copia cifrada se pide su frase; las copias JSON antiguas pueden importarse solo tras una advertencia, pero no se exportan nuevas copias en texto claro. En modo local no hay recuperación remota automática: conserva la copia y la frase por separado, y prueba que puedes restaurarla.

El acceso por teclado incluye un enlace para saltar al contenido, identificación de la pestaña activa y contención del foco en menús y diálogos.

En Ajustes puedes registrar una familia numerosa con fichas plegables, cambiar el nombre de un familiar sin borrar su ficha ni sus citas, elegir entre cinco colores identificativos o usar el selector personalizado. Galenia propone un color distinto a los existentes y bloquea los tonos demasiado parecidos; también comprueba los cambios de color de familiares ya registrados.

El dato de tarjeta sanitaria es texto libre para anotar el país o región emisor y el número. Mostrarlo en Galenia no reemplaza la credencial oficial ni garantiza cobertura. La TSE/EHIC solo se aplica a personas y países cubiertos por sus reglas, durante estancias temporales; consulta la autoridad del destino y lleva la tarjeta oficial. No se guarda DNI ni pasaporte.

## Sincronización con calendarios del dispositivo

En Android e iOS, Ajustes permite seleccionar un calendario disponible en el dispositivo, por ejemplo el calendario «Familia» de una cuenta de Google ya sincronizada. Al activar la opción, Galenia sincroniza las citas existentes; al guardar una cita nueva o editarla, actualiza el evento nativo en ese momento. Mientras Galenia está abierta, revisa cambios externos cada 30 segundos y también al volver a la app. Los eventos importados se guardan como «Consulta médica». El evento incluye el nombre del familiar, el centro, la fecha y hora y el acompañante, pero no las notas médicas. Para reconocer cambios o citas nuevas hechas en Google, usa el título «Cita médica · nombre» y la nota «Acompaña: nombre». Si el mismo campo cambió en ambos sitios, pregunta cuál conservar; si se borra el evento, pregunta si recrearlo o borrar también la cita de Galenia. Al activar la opción se solicitan permisos de lectura y escritura; las personas con acceso al calendario compartido podrán ver esos datos.

Esta integración usa el calendario local del sistema y no envía citas a un servidor de Galenia. La sincronización de Galenia con el calendario del dispositivo se ejecuta al guardar y, para cambios externos, cada 30 segundos con la app abierta; al pasar a segundo plano el sistema puede suspenderla. La subida o bajada posterior de Google/iCloud depende de la cuenta, la conexión y la sincronización del dispositivo, por lo que Galenia no puede garantizar que el proveedor la replique instantáneamente. En web no está disponible; el archivo `.ics` sigue siendo una exportación manual. «Sincronizar citas existentes» permite reintentar o añadir las anteriores. Desactivar la opción detiene nuevas actualizaciones, pero no elimina los eventos ya creados.

Cada ficha familiar puede guardar un correo opcional, cifrado con los datos locales. Galenia no lee automáticamente los miembros de Google Family ni Apple Family. Por ahora guardar el correo no envía invitaciones: para enviar una invitación individual de Google falta configurar OAuth y Google Calendar API; Apple requiere confirmar la invitación en el flujo nativo. Si el calendario «Familia» es compartido, todos sus miembros pueden ver los eventos, aunque una invitación individual se envíe a una sola dirección.

## Sincronización familiar cifrada con Supabase

La app incluye el cliente de Supabase, autenticación por correo y contraseña, creación/selección de familias, invitaciones con caducidad de siete días y guardado de una bóveda cifrada. La sincronización solo se activa después de configurar el proyecto, iniciar sesión y abrir una familia. Las tablas y políticas RLS están definidas en `supabase/migrations/20261208030000_family_vaults.sql`; aplícala desde SQL Editor si aún no la ejecutaste.

Para configurar una compilación:

1. En `assets/js/config.js`, rellena `SUPABASE_URL` con la URL del proyecto y `SUPABASE_PUBLISHABLE_KEY` con la clave Publishable de **Settings → API Keys**. Ambas se usan desde el cliente; no pongas una clave `secret` ni `service_role` ahí.
2. Instala Node.js 24 o superior y ejecuta `npm install` y `npm run build`.
3. En Supabase, activa el registro por correo, configura las URL permitidas de la app y prueba la confirmación de correo. El formulario permite solicitar un enlace para restablecer la contraseña; al abrirlo, introduce y confirma la nueva contraseña en Galenia. El correo integrado de Supabase tiene un límite bajo (2 mensajes por hora para todo el proyecto); configura SMTP propio antes de invitar a la familia o distribuir la app. El envío automático de invitaciones familiares aún no está implementado.
4. En Galenia, crea/inicia sesión en la cuenta, ve a Ajustes → Cuenta y sincronización familiar, crea una familia y confirma la subida inicial. La primera familia puede incluir los datos locales confirmados; una familia nueva creada desde otra ya abierta empieza vacía para no copiar sus datos. Elige una frase de cifrado de al menos 16 caracteres por familia y compártela con sus miembros por un canal distinto al código de invitación. Supabase no puede recuperar esa frase.

Cada usuario solo puede listar familias donde tenga membresía. Al abrir una familia se descifra en el dispositivo; al guardar, la app sube el contenido cifrado y comprueba la revisión para detectar ediciones concurrentes. Los cambios remotos se consultan cada 20 segundos mientras la app está abierta. Si hay conflicto, la app pide elegir qué versión conservar. No compartas datos médicos reales hasta probar cuentas distintas, invitaciones, RLS, cambios simultáneos y recuperación en dispositivos Android/iOS y web. El borrado remoto de familias aún debe hacerse desde las herramientas de Supabase.

El código local de Galenia no inicia sesión ni separa familias. La privacidad depende de cuentas individuales, membresías, RLS y de no perder la frase de cifrado. Antes de distribuir, completa el contacto de privacidad y valida el tratamiento y la base jurídica con asesoría apropiada.

El pie de página abre la información de privacidad. Antes de distribuir la app, el responsable debe proporcionar un contacto real y confirmar la base jurídica aplicable. La sincronización familiar con Supabase requiere configuración explícita; las copias remotas anteriores dependen del servidor que se configuró entonces. Un aviso sobre pérdida de datos ayuda a explicar límites técnicos, pero no garantiza una exención de obligaciones legales: valida el texto y el tratamiento con asesoría jurídica.
## Inicio de sesión con Google (web)

El formulario de cuenta incluye «Continuar con Google», que usa el proveedor de Supabase Auth. Para que funcione hay que configurar dos sitios:

1. **Google Cloud Console** → APIs y servicios → Credenciales: crea un ID de cliente OAuth de tipo «Aplicación web». En «URI de redirección autorizados» añade `https://ajywkhgdqpetyanmidih.supabase.co/auth/v1/callback`. Si la pantalla de consentimiento está en modo de prueba, añade como usuarios de prueba las cuentas que vayan a entrar.
2. **Supabase** → Authentication → Sign In / Providers → Google: activa el proveedor y pega el ID de cliente y el secreto. En Authentication → URL Configuration, añade a «Redirect URLs» la URL donde se publica la web (por ejemplo, `https://tu-dominio.example/`). Sin esa URL, Google devolverá al usuario a una página no permitida.

Notas:
- El inicio con Google solo está disponible en la versión web. En la app instalada (Android/iOS) muestra un aviso: requiere un navegador integrado y un enlace profundo de la app, que aún no están implementados.
- Si una cuenta ya existe con el mismo correo y contraseña, Supabase la vincula por correo según la configuración de «Account linking» del proyecto.
- Iniciar sesión con Google no cambia la frase de cifrado de las familias: sigue siendo necesaria para abrir cada bóveda.

## Pruebas

`npm test` comprueba la sintaxis de todos los ficheros JavaScript y las funciones de cifrado (PIN, recuperación, bóvedas y sobres antiguos). No prueba la interfaz ni la conexión con Supabase.
