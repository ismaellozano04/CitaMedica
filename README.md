# Galenia · Salud Familiar

Aplicación web de gestión familiar de citas médicas.

## Estructura

- `Galenia.html`: documento y punto de entrada de la aplicación.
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

El guardado local requiere cifrado disponible. Si el navegador no puede cifrar y guardar los datos, Galenia bloquea el guardado y avisa; no guarda nuevos datos médicos sin cifrar.

## Bloqueo y copias de seguridad

El bloqueo opcional de pantalla usa el PIN de administrador existente y se activa al abrir o volver a Galenia y tras cinco minutos de inactividad. Es una barrera visual; no añade cifrado al almacén local.

Las nuevas copias se exportan como archivos `.galenia` cifrados con una frase secreta de al menos 12 caracteres. La frase no se guarda en la app y no se puede recuperar si se pierde. El PIN de administrador, su clave de recuperación y la preferencia local de bloqueo no se incluyen en la copia. Al restaurar una copia cifrada se pide su frase; las copias JSON antiguas pueden importarse solo tras una advertencia, pero no se exportan nuevas copias en texto claro. En modo local no hay recuperación remota automática: conserva la copia y la frase por separado, y prueba que puedes restaurarla.

El acceso por teclado incluye un enlace para saltar al contenido, identificación de la pestaña activa y contención del foco en menús y diálogos.

En Ajustes puedes registrar una familia numerosa con fichas plegables, asignar uno de 12 colores identificativos y cambiarlo después. Al añadir personas, Galenia propone primero un color aún no usado; se puede elegir otro manualmente. La paleta conserva los colores guardados por versiones anteriores y muestra selección y foco con bordes contrastados en ambos temas.

El dato de tarjeta sanitaria es texto libre para anotar el país o región emisor y el número. Mostrarlo en Galenia no reemplaza la credencial oficial ni garantiza cobertura. La TSE/EHIC solo se aplica a personas y países cubiertos por sus reglas, durante estancias temporales; consulta la autoridad del destino y lleva la tarjeta oficial. No se guarda DNI ni pasaporte.

El uso local no activa la sincronización. Activarla requiere una casilla de autorización independiente en Ajustes; la autorización se guarda para la URL HTTPS configurada y se retira al desactivar la sincronización. Para cambiar el servidor hay que desactivarla y volver a autorizar. La app no valida la región del proveedor: quien configure el servidor debe comprobar sus condiciones y ubicación.

El pie de página abre la información de privacidad. El responsable y contacto indicados por el propietario están incluidos en esa pantalla. Antes de distribuir la app, confirma quién debe figurar como responsable, la base jurídica, el proveedor y la región de nube, y los plazos remotos de conservación; siguen señalados como pendientes. Un aviso sobre pérdida de datos ayuda a explicar límites técnicos, pero no garantiza una exención de obligaciones legales: valida el texto y el tratamiento con asesoría jurídica.