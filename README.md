# Galenia · Salud Familiar

Aplicación de gestión familiar de citas médicas. La misma interfaz HTML/CSS/JavaScript se empaqueta para web, Android e iOS mediante Capacitor.

## Estructura

- `Galenia.html`: documento y punto de entrada de la aplicación.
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

Abre `Galenia.html` en un navegador moderno. Mantén juntos el archivo HTML y la carpeta `assets` para que se carguen los estilos y el código. Los módulos se cargan en orden mediante scripts clásicos para conservar la compatibilidad con `file://` y el almacenamiento local existente.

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

El identificador `com.example.galenia` es provisional: cámbialo por uno propio antes de generar y firmar las aplicaciones. El favicon usa el mismo icono de corazón con pulso que aparece en Galenia; los iconos de instalación de Android/iOS aún deben generarse y probarse. Como la sincronización remota está desactivada, cada dispositivo conserva sus propios datos; empaquetar el mismo código no sincroniza la información entre teléfonos.

El guardado local requiere cifrado disponible. Si el navegador no puede cifrar y guardar los datos, Galenia bloquea el guardado y avisa; no guarda nuevos datos médicos sin cifrar.

Las carpetas nativas de Android e iOS todavía no se han generado, compilado, firmado ni probado en este entorno. El empaquetado compartido evita mantener dos interfaces, pero no garantiza por sí solo la aprobación de las tiendas; hay que probar la experiencia nativa completa y revisar los requisitos de cada tienda.

## Bloqueo y copias de seguridad

El bloqueo opcional de pantalla usa el PIN de administrador existente y se activa al abrir o volver a Galenia y tras cinco minutos de inactividad. Es una barrera visual; no añade cifrado al almacén local.

Las nuevas copias se exportan como archivos `.galenia` cifrados con una frase secreta de al menos 12 caracteres. La frase no se guarda en la app y no se puede recuperar si se pierde. El PIN de administrador, su clave de recuperación y la preferencia local de bloqueo no se incluyen en la copia. Al restaurar una copia cifrada se pide su frase; las copias JSON antiguas pueden importarse solo tras una advertencia, pero no se exportan nuevas copias en texto claro. En modo local no hay recuperación remota automática: conserva la copia y la frase por separado, y prueba que puedes restaurarla.

El acceso por teclado incluye un enlace para saltar al contenido, identificación de la pestaña activa y contención del foco en menús y diálogos.

En Ajustes puedes registrar una familia numerosa con fichas plegables, cambiar el nombre de un familiar sin borrar su ficha ni sus citas, elegir entre cinco colores identificativos o usar el selector personalizado. Galenia propone un color distinto a los existentes y bloquea los tonos demasiado parecidos; también comprueba los cambios de color de familiares ya registrados.

El dato de tarjeta sanitaria es texto libre para anotar el país o región emisor y el número. Mostrarlo en Galenia no reemplaza la credencial oficial ni garantiza cobertura. La TSE/EHIC solo se aplica a personas y países cubiertos por sus reglas, durante estancias temporales; consulta la autoridad del destino y lleva la tarjeta oficial. No se guarda DNI ni pasaporte.

La sincronización remota está temporalmente desactivada en esta versión. Los datos nuevos se guardan solo en el dispositivo. El código familiar identifica los datos locales; no crea una cuenta, una base de datos compartida ni permite que otra persona acceda desde su teléfono. Para ofrecer espacios familiares compartidos en todo el mundo hará falta un backend con cuentas individuales, membresías por familia y controles de acceso en el servidor; el código de invitación no debe sustituir la autenticación. Si una versión anterior configuró un servidor, puede quedar una copia cifrada allí; usa «Borrar todos los datos» para que Galenia intente eliminarla y comprueba el resultado que muestra la app.

El pie de página abre la información de privacidad. Antes de distribuir la app, el responsable debe proporcionar un contacto real y confirmar la base jurídica aplicable. La sincronización está desactivada en esta versión; los plazos y condiciones de copias remotas anteriores dependen del servidor que se configuró entonces. Un aviso sobre pérdida de datos ayuda a explicar límites técnicos, pero no garantiza una exención de obligaciones legales: valida el texto y el tratamiento con asesoría jurídica.