(function (modules) {
  modules.views = Object.freeze({
    createRenderers(context) {
      const {
        getState, ui, APP_VERSION, ICONS, MEMBER_COLORS, BLOOD_GROUPS, PREP_OPTIONS,
        CORE_SPECIALTIES, EXTRA_SPECIALTIES, TIME_SLOTS, MONTHS_ES, DAYS_SHORT,
        FAMILY_CODE_MIN, FAMILY_CODE_MAX, BACKUP_PASS_MIN, PRIVACY_VERSION, TERMS_VERSION, MIN_AGE_YEARS,
        esc, futureDateStr, normalizeHexColor, areColorsSimilar,
        formatShortDate, parseApptDateTime, isPastAppt, getDaysDiff, getStatusBadge,
        getPrepInfo, findConflict, getMember
      } = context;
      const state = new Proxy({}, { get: (_, property) => getState()[property] });

      function renderMemberColorPicker(currentColor, action, label, memberIndex = null) {
        const existingMember = memberIndex !== null;
        const selectedColor = normalizeHexColor(currentColor) || MEMBER_COLORS[0].hex;
        const isPresetColor = MEMBER_COLORS.some(color => color.hex === selectedColor);
        const similarMember = state.members.find((member, index) =>
          index !== memberIndex && areColorsSimilar(selectedColor, member.color)
        );
        const customColorLabel = existingMember
          ? `Elegir color personalizado para ${label}`
          : 'Elegir color personalizado para el nuevo familiar';
        return `
          <div class="member-color-picker" role="group" aria-label="${esc(existingMember ? `Color de ${label}` : label)}">
            ${MEMBER_COLORS.map(color => {
              const id = existingMember
                ? `member-color-${memberIndex}-${color.hex.slice(1)}`
                : `new-member-color-${color.hex.slice(1)}`;
              const actionLabel = existingMember
                ? `Cambiar color de ${label} a ${color.name}`
                : `Elegir color ${color.name}`;
              return `
                <button
                  type="button"
                  id="${id}"
                  class="member-color-swatch"
                  data-action="${action}"
                  data-color="${color.hex}"
                  ${existingMember ? `data-member-index="${memberIndex}"` : ''}
                  style="--swatch-color:${color.hex};"
                  aria-label="${esc(actionLabel)}${areColorsSimilar(color.hex, similarMember?.color) ? `; color parecido al de ${esc(similarMember.name)}` : ''}"
                  aria-pressed="${selectedColor === color.hex ? 'true' : 'false'}"
                  title="${esc(color.name)}${areColorsSimilar(color.hex, similarMember?.color) ? `; parecido al de ${esc(similarMember.name)}` : ''}"
                ></button>
              `;
            }).join('')}
            <label class="member-color-custom" title="${esc(customColorLabel)}">
              <span class="member-color-custom-swatch ${isPresetColor ? '' : 'selected'}" style="--swatch-color:${selectedColor};" aria-hidden="true">${isPresetColor ? '+' : '✓'}</span>
              ${isPresetColor ? '' : '<span class="member-color-custom-label">Personalizado</span>'}
              <input
                type="color"
                class="member-color-custom-input"
                data-action="pick-member-custom-color"
                ${existingMember ? `data-member-index="${memberIndex}"` : ''}
                value="${selectedColor}"
                aria-label="${esc(customColorLabel)}"
              />
            </label>
          </div>
          ${similarMember ? `<span class="member-color-warning" role="status">Este color es demasiado parecido al de ${esc(similarMember.name)}. Cambia uno para distinguirlos.</span>` : ''}
        `;
      }

function renderFooter() {
  return `
    <div class="app-footer xs-text muted">
      <span>Galenia · ${APP_VERSION}</span>
      <button type="button" class="policy-link xs-text" data-action="open-privacy-policy" aria-haspopup="dialog" aria-controls="privacyModal">
        Política de privacidad
      </button>
    </div>
  `;
}

function renderPrivacyPolicy() {
  return `
    <div class="privacy-policy stack-md">
      <div class="row-between">
        <h2 id="privacyTitle">Política de privacidad</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-action="close-privacy" aria-label="Cerrar política de privacidad">Cerrar</button>
      </div>

      <p class="sm-text muted">Información de privacidad de Galenia ${APP_VERSION}. Los campos marcados como pendientes deben completarse con datos reales antes de distribuir la aplicación.</p>

      <section>
        <h3>Responsable y contacto</h3>
        <p>Responsable indicado: <strong>Ismael Lozano (España).</strong></p>
        <p>Contacto para privacidad y ejercicio de derechos: <strong>pendiente de proporcionar antes de publicar.</strong></p>
      </section>

      <section>
        <h3>Finalidad y base jurídica</h3>
        <p>Galenia ayuda a organizar información familiar de salud, citas, medicación, vacunas y recordatorios. La base jurídica aplicable y las condiciones para tratar datos de salud deben ser determinadas por el responsable según quién use la app y con qué finalidad: <strong>pendiente de definir.</strong></p>
      </section>

      <section>
        <h3>Datos que gestiona</h3>
        <p>La app puede guardar nombres, correos de contacto, códigos familiares, datos de salud (como tarjeta sanitaria, alergias y notas), citas, medicación, vacunas y preferencias.</p>      
      </section>

      <section>
        <h3>Almacenamiento en el dispositivo</h3>
        <p>Los datos se guardan cifrados en el almacenamiento local de este dispositivo. El PIN de acceso es un bloqueo visual y no una clave adicional de cifrado. Una copia creada por una versión anterior sin cifrar puede seguir en el navegador hasta que se migre o se elimine. Sin copia remota de recuperación, perder el dispositivo o borrar los datos del navegador puede hacer que la información no se pueda recuperar. Exporta copias cifradas, guárdalas en un lugar seguro y comprueba que puedes restaurarlas; sin la frase secreta correcta tampoco se puede abrir una copia.</p>
      </section>

      <section>
        <h3>Servicios remotos y copias anteriores</h3>
        <p>La sincronización familiar es opcional y requiere una cuenta autenticada, una invitación o creación explícita del espacio y una contraseña de la familia. Galenia cifra la bóveda en el dispositivo antes de enviarla al proyecto Supabase configurado; la URL, el nombre de familia, correos de invitación, identificadores de cuenta y metadatos de acceso no están dentro de esa bóveda cifrada. Las invitaciones no se envían automáticamente por correo: el administrador comparte el código de invitación y la contraseña de la familia por canales separados. El borrado remoto de una familia todavía no está disponible desde la app.</p>
      </section>

      <section>
        <h3>Exportar o compartir</h3>
        <p>Las copias de seguridad y los archivos de citas pueden contener datos personales o de salud. Al exportarlos o compartirlos, tú eliges dónde se guardan o a qué servicio se envían. Mantén la frase de las copias cifradas separada del archivo y comprueba la restauración antes de depender de ella.</p>
      </section>

      <section>
        <h3>Conservación y borrado</h3>
        <p>En el dispositivo, los datos permanecen hasta que los elimines desde Galenia o borres los datos del navegador. Las copias exportadas quedan bajo tu control. Las bóvedas remotas permanecen en el proyecto Supabase hasta que el responsable las elimine desde sus herramientas; la app aún no ofrece el borrado remoto de una familia ni puede garantizar las políticas o copias de seguridad del proveedor.</p>
      </section>

      <section>
        <h3>Derechos y reclamaciones</h3>
        <p>Para solicitar acceso, rectificación, supresión u otros derechos de protección de datos, contacta con el responsable en el correo que se publicará aquí antes de distribuir la aplicación. Si el tratamiento está sujeto a la autoridad española, puedes presentar una reclamación ante la Agencia Española de Protección de Datos (AEPD).</p>
      </section>

      <div class="privacy-policy-notice sm-text" role="note">
        Esta información aún no es una política legal lista para publicación. Falta proporcionar un contacto real y confirmar la base jurídica aplicable. No se han inventado esos datos.
      </div>
    </div>
  `;
}

function renderDrawer() {
  const sheet = document.getElementById('drawerSheet');
  const fontLabel = state.fontScale === 'normal' ? 'Normal' : state.fontScale === 'lg' ? 'Grande' : 'Muy grande';
  sheet.innerHTML = `
    <div style="height:1px;background:var(--border);margin:4px 8px;"></div>
    <button type="button" class="drawer-item" data-action="cycle-font-drawer">
      <span class="drawer-item-left"><strong style="width:18px;text-align:center;">Aa</strong> Tamaño de letra</span>
      <span class="drawer-badge">${fontLabel}</span>
    </button>
    <button type="button" class="drawer-item" data-action="toggle-privacy-drawer">
      <span class="drawer-item-left">${state.privacy ? ICONS.eyeOff : ICONS.eye} Privacidad</span>
      <span class="drawer-badge">${state.privacy ? 'Oculto' : 'Visible'}</span>
    </button>
    <button type="button" class="drawer-item" data-action="toggle-dark-drawer">
      <span class="drawer-item-left">${state.darkMode ? ICONS.sun : ICONS.moon} Tema</span>
      <span class="drawer-badge">${state.darkMode ? 'Oscuro' : 'Claro'}</span>
    </button>
    <div style="height:1px;background:var(--border);margin:4px 8px;"></div>
    <button type="button" class="drawer-item" style="color:var(--danger);" data-action="logout">
      <span class="drawer-item-left">${ICONS.logout} Salir al inicio</span>
    </button>
  `;
}

/* 1. Pantalla de Consentimiento Informado RGPD/LOPDGDD */
function renderGdprConsent() {
  return `
    <div class="app-shell" style="display:flex;flex-direction:column;justify-content:space-between;padding-bottom:32px;">
      <header class="topbar">
        <div></div>
        <div class="topbar-actions">
          <button type="button" class="icon-btn" data-action="cycle-font" title="Tamaño de letra" aria-label="Cambiar tamaño de letra">
            <span>Aa</span>
            <span class="icon-btn-label">Letra</span>
          </button>
          <button type="button" class="icon-btn" data-action="toggle-dark" title="Tema" aria-label="Cambiar tema claro u oscuro">
            ${state.darkMode ? ICONS.sun : ICONS.moon}
            <span class="icon-btn-label">Tema</span>
          </button>
        </div>
      </header>

      <main id="appMain" tabindex="-1" class="stack-md view-animate" style="margin:auto 0;padding:16px 0;">
        <div style="text-align:center;" class="stack-sm">
          <div class="brand-squircle hero-logo">${ICONS.heartPulse}</div>
          <h1 class="brand-name" style="font-size:1.55rem;">Bienvenido a Galenia</h1>
          <p class="sm-text muted" style="margin:0;">Organiza la salud familiar con control sobre tus datos</p>
        </div>

        <div class="card stack-sm sm-text">
          <div class="bold">Uso local de Galenia</div>
          <div class="stack-xs muted" style="line-height:1.48;">
            <div>• Por defecto, los datos de salud se guardan cifrados en este dispositivo. Si configuras una cuenta y una familia compartida, Galenia puede sincronizar una bóveda cifrada en Supabase con tu autorización.</div>
            <div>• <strong>PIN de administrador opcional (6 dígitos):</strong> Protege acciones delicadas y puede bloquear la pantalla al abrir Galenia o tras inactividad. Incluye una clave de recuperación.</div>
            <div>• Galenia es una herramienta organizativa; no sustituye el criterio médico profesional. Confirma la información y guarda copias cifradas: sin una copia válida y su frase secreta, los datos pueden no recuperarse.</div>
            <div>• La sincronización familiar es opcional: requiere cuenta, pertenencia a una familia y su contraseña de la familia. Sin esa configuración, los datos permanecen en este dispositivo.</div>
          </div>
          <div class="xs-text muted" style="line-height:1.48;">Galenia trata datos de salud, que la ley protege de forma especial. Si tienes menos de ${MIN_AGE_YEARS} años, una persona adulta de tu familia debe crear la cuenta y gestionar tus datos.</div>
          <label class="check-row xs-text">
            <input id="gdprAgeConsentInput" type="checkbox" />
            <span>Confirmo que tengo ${MIN_AGE_YEARS} años o más.</span>
          </label>
          <label class="check-row xs-text">
            <input id="gdprTermsConsentInput" type="checkbox" />
            <span>He leído y acepto los Términos de Uso y la Política de Privacidad (${TERMS_VERSION}).</span>
          </label>
          <label class="check-row xs-text">
            <input id="gdprHealthConsentInput" type="checkbox" />
            <span>Autorizo expresamente el tratamiento cifrado de mis datos identificativos y de salud, y de los datos de menores de los que soy responsable (${PRIVACY_VERSION}).</span>
          </label>
          <button type="button" class="btn btn-primary btn-block" style="margin-top:8px;" data-action="accept-gdpr">
            Aceptar uso local y continuar sin nube
          </button>
        </div>

        ${renderFooter()}
      </main>
    </div>
  `;
}

/* Pantalla de inicio / bienvenida (sin datos médicos expuestos y con entrada directa) */
function renderLogin() {
  const codeLen = (state.familyCode || '').length;
  return `
    <div class="app-shell" style="display:flex;flex-direction:column;justify-content:space-between;padding-bottom:32px;">
      <header class="topbar">
        <div></div>
        <div class="topbar-actions">
          <button type="button" class="icon-btn" data-action="cycle-font" title="Tamaño de letra" aria-label="Cambiar tamaño de letra">
            <span>Aa</span>
            <span class="icon-btn-label">Letra</span>
          </button>
          <button type="button" class="icon-btn" data-action="toggle-dark" title="Tema" aria-label="Cambiar tema claro u oscuro">
            ${state.darkMode ? ICONS.sun : ICONS.moon}
            <span class="icon-btn-label">Tema</span>
          </button>
        </div>
      </header>

      <main id="appMain" tabindex="-1" class="stack-lg view-animate" style="margin:auto 0;padding:16px 0;">
        <div style="text-align:center;" class="stack-sm">
          <div class="brand-squircle hero-logo">${ICONS.heartPulse}</div>
          <h1 class="brand-name" style="font-size:1.65rem;">Galenia</h1>
          <p class="muted" style="margin:0 auto;max-width:340px;">
            La salud de tu familia, ordenada y tranquila en un solo lugar.
          </p>
        </div>

        <form class="card stack-md" id="onboardingForm">
          <div class="field">
            <label class="field-label" for="loginCodeInput">
              <span>Código de tu familia</span>
              <span id="loginCodeCounter" class="xs-text">${codeLen}/${FAMILY_CODE_MAX} · Mín. ${FAMILY_CODE_MIN}</span>
            </label>
            <input id="loginCodeInput" class="input-box bold" type="text" minlength="${FAMILY_CODE_MIN}" maxlength="${FAMILY_CODE_MAX}" value="${esc(state.familyCode)}" style="letter-spacing:0.06em;text-transform:uppercase;" required />
          </div>

          <div class="xs-text muted" style="line-height:1.45;">
            ${ICONS.shieldCheck} <strong>Es el identificador de tu familia en este dispositivo.</strong> Para entrar desde otro dispositivo, inicia sesión con tu cuenta y elige la familia en Ajustes.
          </div>

          ${ui.loginError ? `<div class="conflict-banner" role="alert">${ICONS.alert} <span>${esc(ui.loginError)}</span></div>` : ''}

          <button type="submit" class="btn btn-primary btn-block">
            Entrar en mi familia
          </button>
        </form>

        <div class="card row-between">
          <div>
            <div class="bold sm-text">Urgencias médicas</div>
            <div class="xs-text muted">Acceso directo al teléfono europeo 112</div>
          </div>
          <a href="tel:112" class="btn btn-sm call-112-btn">
            ${ICONS.phone} Llamar 112
          </a>
        </div>

        ${renderFooter()}
      </main>
    </div>
  `;
}

function renderAppLock() {
  const hasAdminPin = !!(state.adminPinHash && state.adminPinSalt);
  return `
    <div class="app-shell lock-shell">
      <main id="appMain" tabindex="-1" class="lock-main">
        <div class="card stack-md lock-card">
          <div class="brand-squircle hero-logo">${ICONS.lock}</div>
          <div class="stack-xs" style="text-align:center;">
            <h1 id="appLockTitle">Galenia está bloqueada</h1>
            <p class="sm-text muted">Introduce tu PIN de administrador para volver a ver los datos familiares. Este bloqueo oculta la pantalla; no añade cifrado al almacén local.</p>
          </div>

          ${!ui.lockReady ? `
            <div class="sm-text muted" role="status" aria-live="polite">Preparando el almacén cifrado…</div>
          ` : ui.appLockError ? `
            <div class="conflict-banner" role="alert">${ICONS.alert} <span>${esc(ui.appLockError)}</span></div>
          ` : ''}

          ${ui.lockReady && hasAdminPin ? `
            ${state.biometricEnabled ? `
              <button type="button" class="btn btn-primary btn-block" data-action="unlock-biometric">Desbloquear con Face ID / huella</button>
            ` : ''}
            <form id="appUnlockForm" class="stack-sm">
              <div class="field">
                <label class="field-label" for="appUnlockPinInput">PIN de administrador (6 cifras)</label>
                <input id="appUnlockPinInput" class="input-box bold" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="current-password" aria-describedby="appLockHelp" required />
              </div>
              <div id="appUnlockError" class="conflict-banner" role="alert" hidden></div>
              <p id="appLockHelp" class="xs-text muted" style="margin:0;">Se bloqueará al abrir Galenia y tras 5 minutos sin actividad.</p>
              <button type="submit" class="btn btn-primary btn-block">Desbloquear</button>
            </form>
          ` : ui.lockReady && !hasAdminPin ? `
            <div class="conflict-banner" role="alert">${ICONS.alert} <span>El PIN no está disponible. Usa la clave de recuperación para definir uno nuevo o restaura una copia si el almacén está incompleto.</span></div>
          ` : ''}

          ${ui.lockReady ? `
            <div class="stack-sm lock-recovery">
              <button type="button" class="policy-link sm-text" data-action="toggle-recovery-box">¿Olvidaste el PIN? Recuperar acceso</button>
              <div id="adminRecoveryBox" class="stack-sm" style="display:none;text-align:left;">
                <div class="field">
                  <label class="field-label xs-text" for="adminRecoveryInput">Clave de recuperación (REC-XXXX-XXXX)</label>
                  <input id="adminRecoveryInput" class="input-box bold" type="text" autocomplete="off" />
                </div>
                <div class="field">
                  <label class="field-label xs-text" for="adminRecoveryNewPinInput">Nuevo PIN de 6 cifras</label>
                  <input id="adminRecoveryNewPinInput" class="input-box bold" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" />
                </div>
                <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="verify-recovery-code">Restablecer PIN y desbloquear</button>
              </div>
            </div>
          ` : ''}
        </div>
      </main>
      ${renderFooter()}
    </div>
  `;
}

/* Cabecera compacta en móvil; conserva acciones directas en pantallas amplias. */
function renderHeader() {
  return `
    <header class="topbar">
      <div class="brand-inline">
        <div class="brand-squircle">${ICONS.heartPulse}</div>
        <div class="brand-text-col">
          <span class="brand-name">Galenia</span>
          ${state.simpleReadOnlyMode ? '<span class="sync-subtext">Modo sencillo</span>' : ''}
        </div>
      </div>

      <div class="topbar-actions">
        <div class="desktop-only">
          <button type="button" class="icon-btn" data-action="open-cip" title="Tarjeta sanitaria" aria-label="Tarjeta sanitaria">
            ${ICONS.cardId}
            <span class="icon-btn-label">Tarjeta</span>
          </button>
          <button type="button" class="icon-btn emergency-btn" data-action="open-emergency" title="Emergencia 112" aria-label="Emergencia 112">
            ${ICONS.crossShield}
            <span class="icon-btn-label">112</span>
          </button>
          <button type="button" class="icon-btn" data-action="cycle-font" title="Tamaño de letra" aria-label="Tamaño de letra">
            <span>Aa</span>
            <span class="icon-btn-label">Letra</span>
          </button>
          <button type="button" class="icon-btn" data-action="toggle-privacy" title="Privacidad" aria-label="Privacidad">
            ${state.privacy ? ICONS.eyeOff : ICONS.eye}
            <span class="icon-btn-label">Ocultar</span>
          </button>
          <button type="button" class="icon-btn" data-action="toggle-dark" title="Tema" aria-label="Tema">
            ${state.darkMode ? ICONS.sun : ICONS.moon}
            <span class="icon-btn-label">Tema</span>
          </button>
          <button type="button" class="icon-btn" data-action="logout" title="Salir al inicio" aria-label="Salir al inicio">
            ${ICONS.logout}
            <span class="icon-btn-label">Salir</span>
          </button>
        </div>

        <button type="button" class="icon-btn mobile-only" data-action="open-cip" title="Tarjeta sanitaria" aria-label="Tarjeta sanitaria">
          ${ICONS.cardId}
          <span class="icon-btn-label">Tarjeta</span>
        </button>
        <button type="button" class="icon-btn emergency-btn mobile-only" data-action="open-emergency" title="Emergencia 112" aria-label="Emergencia 112">
          ${ICONS.crossShield}
          <span class="icon-btn-label">112</span>
        </button>

        <button type="button" class="icon-btn mobile-only" data-action="open-drawer" aria-label="Menú" aria-haspopup="dialog" aria-controls="drawerBackdrop">
          ${ICONS.menu}
          <span class="icon-btn-label">Menú</span>
        </button>
      </div>
    </header>
  `;
}

/* Tarjeta semántica de cita */
function renderApptCard(a) {
  const p = getMember(a.personId);
  const badge = getStatusBadge(a);
  const [y, m, d] = a.date.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const dayStr = String(d).padStart(2, '0');
  const monStr = MONTHS_ES[(m || 1) - 1];
  const dowStr = DAYS_SHORT[dt.getDay()];
  const compText = a.companionId === 'solo' ? 'Va solo/a' : `Con ${getMember(a.companionId).name}`;
  const prep = getPrepInfo(a.prep);
  const conflict = findConflict(a, state.appointments);

  return `
    <article class="appt-card" role="button" tabindex="0" data-action="select-appt" data-id="${a.id}" aria-label="Cita de ${esc(a.specialty)} para ${esc(p.name)} el ${formatShortDate(a.date)} a las ${esc(a.time)}">
      <div class="appt-main-row">
        <div class="date-tile">
          <span class="date-tile-mon">${monStr}</span>
          <span class="date-tile-day">${dayStr}</span>
          <span class="date-tile-dow">${dowStr}</span>
          <span class="date-tile-time">${esc(a.time)}</span>
        </div>

        <div class="appt-body">
          <div class="appt-top-line">
            <h3 class="appt-spec-title">${esc(a.specialty)}</h3>
            <span class="status-pill ${badge.cls}">${esc(badge.label)}</span>
          </div>

          <div class="appt-person-line">
            <span class="person-avatar xs" style="--person-color:${p.color}">${esc(p.name[0])}</span>
            <span class="bold sm-text">${esc(p.name)}</span>
            <span class="companion-chip">${ICONS.user} ${esc(compText)}</span>
            ${prep.id !== 'none' ? `<span class="prep-chip">${ICONS.alert} ${esc(prep.short)}</span>` : ''}
            ${a.needJustificante ? `<span class="companion-chip">${ICONS.file} ${a.justificanteDone ? 'Justificante ✓' : 'Pedir justificante'}</span>` : ''}
          </div>

          ${a.hospital ? `<div class="appt-hospital-line sensitive">${esc(a.hospital)}</div>` : ''}
        </div>
      </div>

      ${conflict ? `<div class="conflict-banner">${ICONS.alert} <span>${esc(conflict)}</span></div>` : ''}
    </article>
  `;
}

function suggestDoctorView(d) {
  const m = (state.savedDoctors || []).find(x => x.personId === d.personId && x.specialty === d.specialty);
  return m ? m.doctor : '';
}

function suggestRoomView(d) {
  const key = String(d.hospital || '').trim().toLowerCase();
  const m = (state.savedRooms || []).find(x => x.hospital.toLowerCase() === key && x.specialty === d.specialty);
  return m ? m.room : '';
}

/* Vista 1: Mis citas */
function renderCitasView() {
  if (!state.members.length) {
    return `
      <div class="card stack-md view-animate" style="text-align:center;padding:30px 18px;">
        <div class="brand-squircle hero-logo">${ICONS.users}</div>
        <div>
          <h1 style="margin:0;font-size:1.3rem;">Empieza creando tu familia</h1>
          <p class="sm-text muted" style="margin:6px auto 0;max-width:340px;">
            Añade al primer miembro de tu familia con su grupo sanguíneo, tarjeta sanitaria y alergias para apuntar citas y medicación.
          </p>
        </div>
        <button type="button" class="btn btn-primary btn-block" data-action="switch-tab" data-tab="ajustes">
          + Añadir primer familiar
        </button>
      </div>
    `;
  }

  const upcomingAll = state.appointments
    .filter(a => !a.done && !isPastAppt(a))
    .sort((a, b) => parseApptDateTime(a) - parseApptDateTime(b));

  const nextAppt = upcomingAll[0] || null;
  const nextPerson = nextAppt ? getMember(nextAppt.personId) : null;
  const nextPrep = nextAppt ? getPrepInfo(nextAppt.prep) : null;

  const filteredByPerson = state.appointments.filter(a =>
    ui.filterPerson === 'all' ? true : a.personId === ui.filterPerson
  );

  const countProx = filteredByPerson.filter(a => !a.done && !isPastAppt(a)).length;
  const countRev = filteredByPerson.filter(a => isPastAppt(a)).length;
  const countHechas = filteredByPerson.filter(a => a.done).length;

  let list = filteredByPerson.filter(a => {
    if (ui.statusTab === 'proximas') return !a.done && !isPastAppt(a);
    if (ui.statusTab === 'revisar') return isPastAppt(a);
    return a.done;
  });

  if (ui.searchQuery.trim()) {
    const q = ui.searchQuery.toLowerCase();
    list = list.filter(a => {
      const p = getMember(a.personId);
      return (
        a.specialty.toLowerCase().includes(q) ||
        (a.hospital || '').toLowerCase().includes(q) ||
        (a.doctor || '').toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
      );
    });
  }

  list.sort((a, b) =>
    ui.statusTab === 'proximas'
      ? parseApptDateTime(a) - parseApptDateTime(b)
      : parseApptDateTime(b) - parseApptDateTime(a)
  );

  const selectedMember = ui.filterPerson !== 'all' ? getMember(ui.filterPerson) : null;

  const limitKey = `${ui.statusTab}|${ui.filterPerson}`;
  if (ui.apptListKey !== limitKey) {
    ui.apptListKey = limitKey;
    ui.apptListLimit = 8;
  }
  const visibleList = list.slice(0, ui.apptListLimit);

  return `
    <div class="stack-md view-animate">
      ${nextAppt ? `
        <div class="hero-card" role="button" tabindex="0" data-action="select-appt" data-id="${nextAppt.id}" aria-label="Próxima cita: ${esc(nextAppt.specialty)} para ${esc(nextPerson.name)}">
          <div style="min-width:0;">
            <div class="hero-badge"><span class="hero-dot"></span> Próxima cita · ${getStatusBadge(nextAppt).label}</div>
            <div class="bold" style="font-size:1.06rem;">${esc(nextAppt.specialty)} · ${esc(nextPerson.name)}</div>
            <div class="sm-text muted sensitive" style="margin-top:2px;">
              ${formatShortDate(nextAppt.date)} a las ${esc(nextAppt.time)}${nextAppt.hospital ? ` · ${esc(nextAppt.hospital)}` : ''}${nextPrep && nextPrep.id !== 'none' ? ` · ${esc(nextPrep.short)}` : ''}
            </div>
          </div>
          <span class="muted">${ICONS.chevronRight}</span>
        </div>
      ` : ''}

      <div class="search-wrap">
        <span class="search-icon">${ICONS.search}</span>
        <input
          id="searchApptInput"
          class="input-box search-input"
          type="text"
          placeholder="Buscar especialidad, hospital, doctor..."
          value="${esc(ui.searchQuery)}"
          aria-label="Buscar citas"
        />
        ${ui.searchQuery ? `<button type="button" class="search-clear" data-action="clear-search" aria-label="Limpiar búsqueda">✕</button>` : ''}
      </div>

      <div class="family-grid">
        ${myMemberId() && state.members.some(m => m.id === myMemberId()) ? `
          <button type="button" class="fpill ${ui.filterPerson === myMemberId() ? 'on' : ''}" data-action="filter-person" data-person="${esc(myMemberId())}">
            <span class="fpill-left">
              <span class="spec-badge" style="width:28px;height:28px;border-radius:999px;">${ICONS.users}</span>
              <span class="fpill-name">Mis citas</span>
            </span>
            <span class="fpill-count">${state.appointments.filter(a => a.personId === myMemberId() && !a.done).length}</span>
          </button>
        ` : ''}
        <button type="button" class="fpill ${ui.filterPerson === 'all' ? 'on' : ''}" data-action="filter-person" data-person="all">
          <span class="fpill-left">
            <span class="spec-badge" style="width:28px;height:28px;border-radius:999px;">${ICONS.users}</span>
            <span class="fpill-name">Todos</span>
          </span>
          <span class="fpill-count">${state.appointments.filter(a => !a.done).length}</span>
        </button>
        ${state.members.map(m => {
          const cnt = state.appointments.filter(a => a.personId === m.id && !a.done).length;
          return `
            <button type="button" class="fpill ${ui.filterPerson === m.id ? 'on' : ''}" data-action="filter-person" data-person="${m.id}">
              <span class="fpill-left">
                <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                <span class="fpill-name">${esc(m.name)}</span>
              </span>
              <span class="fpill-count">${cnt}</span>
            </button>
          `;
        }).join('')}
      </div>

      ${selectedMember ? `
        <div class="card" style="padding:12px 15px;">
          <button type="button" class="accordion-header" data-action="toggle-med-card" data-person="${selectedMember.id}" aria-expanded="${ui.expandedMedicalId === selectedMember.id}">
            <div class="row-wrap">
              <span class="person-avatar sm" style="--person-color:${selectedMember.color}">${esc(selectedMember.name[0])}</span>
              <span class="bold sm-text">Ficha médica de ${esc(selectedMember.name)}</span>
            </div>
            <span class="xs-text muted bold">${ui.expandedMedicalId === selectedMember.id ? 'Ocultar' : 'Ver ficha'}</span>
          </button>
          ${ui.expandedMedicalId === selectedMember.id ? `
            <div class="sm-text sensitive stack-xs" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
              <div class="row-between">
                <span class="sensitive"><span class="muted">Tarjeta sanitaria:</span> <strong>${esc(selectedMember.healthCard || 'Sin registrar')}</strong></span>
                <div class="row-wrap">
                  <button type="button" class="btn btn-secondary btn-xs" data-action="open-cip-person" data-person="${selectedMember.id}">Mostrar grande</button>
                  ${selectedMember.healthCard ? (ui.copiedText === selectedMember.healthCard ? `<button type="button" class="btn btn-secondary btn-xs copy-done" disabled>${ICONS.check} Copiado</button>` : `<button type="button" class="copy-icon-btn" data-action="copy-text" data-text="${esc(selectedMember.healthCard)}" aria-label="Copiar tarjeta" title="Copiar tarjeta">${ICONS.copy}</button>`) : ''}
                </div>
              </div>
              <div><span class="muted">Grupo sanguíneo:</span> <strong>${esc(selectedMember.blood || '—')}</strong></div>
              <div><span class="muted">Alergias:</span> <strong style="color:var(--danger);">${esc(selectedMember.allergies || 'Ninguna')}</strong></div>
              <div><span class="muted">Notas médicas:</span> ${esc(selectedMember.conditions || 'Sin notas')}</div>
            </div>
          ` : ''}
        </div>
      ` : ''}

      <div class="seg-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="${ui.statusTab === 'proximas'}" class="seg-tab ${ui.statusTab === 'proximas' ? 'on' : ''}" data-action="status-tab" data-status="proximas">
          Próximas <span>${countProx}</span>
        </button>
        <button type="button" role="tab" aria-selected="${ui.statusTab === 'revisar'}" class="seg-tab ${ui.statusTab === 'revisar' ? 'on' : ''}" data-action="status-tab" data-status="revisar">
          Por revisar <span>${countRev}</span>
        </button>
        <button type="button" role="tab" aria-selected="${ui.statusTab === 'hechas'}" class="seg-tab ${ui.statusTab === 'hechas' ? 'on' : ''}" data-action="status-tab" data-status="hechas">
          Hechas <span>${countHechas}</span>
        </button>
      </div>

      <div class="stack-sm">
        ${list.length ? visibleList.map(renderApptCard).join('') + (list.length > visibleList.length ? `
          <button type="button" class="btn btn-secondary btn-block" data-action="appt-more">Ver más (${list.length - visibleList.length} más)</button>
        ` : '') : `
          <div class="card" style="text-align:center;padding:28px 16px;">
            <div class="bold">No hay citas en esta vista</div>
            <div class="sm-text muted" style="margin:4px 0 14px;">Pulsa Apuntar para registrar una nueva consulta médica.</div>
            ${!state.simpleReadOnlyMode ? `
              <button type="button" class="btn btn-primary btn-sm" data-action="switch-tab" data-tab="apuntar">+ Apuntar cita</button>
            ` : ''}
          </div>
        `}
      </div>
    </div>
  `;
}

/* Detalle de cita médica (respetando Modo Lectura Sencillo) */
function renderApptDetail() {
  const a = state.appointments.find(x => x.id === ui.selectedApptId);
  if (!a) {
    ui.selectedApptId = null;
    return renderCitasView();
  }
  const p = getMember(a.personId);
  const badge = getStatusBadge(a);
  const prep = getPrepInfo(a.prep);
  const readOnly = !!state.simpleReadOnlyMode;

  return `
    <div class="stack-md view-animate">
      <div class="row-between">
        <button type="button" class="btn btn-secondary btn-sm" data-action="back-citas">
          ${ICONS.arrowLeft} Volver
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="edit-appt" data-id="${a.id}">
          ${readOnly ? `${ICONS.lock} Editar cita` : 'Editar cita'}
        </button>
      </div>

      <div class="card stack-md">
        <div class="row-between">
          <div class="row-wrap">
            <span class="spec-badge">${esc((a.specialty || 'C')[0].toUpperCase())}</span>
            <div>
              <h2 style="margin:0;font-size:1.2rem;">${esc(a.specialty)}</h2>
              <div class="row-wrap" style="margin-top:4px;">
                <span class="person-avatar xs" style="--person-color:${p.color}">${esc(p.name[0])}</span>
                <span class="bold sm-text">${esc(p.name)}</span>
                ${p.healthCard ? `<button type="button" class="companion-chip sensitive" data-action="open-cip-person" data-person="${p.id}">Tarjeta: ${esc(p.healthCard)}</button>` : ''}
              </div>
            </div>
          </div>
          <span class="status-pill ${badge.cls}">${esc(badge.label)}</span>
        </div>

        ${prep.id !== 'none' ? `
          <div class="conflict-banner">
            ${ICONS.alert} <span>Preparación previa: <strong>${esc(prep.label)}</strong></span>
          </div>
        ` : ''}

        <div class="stack-sm sm-text sensitive" style="padding-top:10px;border-top:1px solid var(--border);">
          <div><strong>${formatShortDate(a.date)}</strong> · <strong>${esc(a.time)} h</strong></div>
          ${a.hospital ? `<div>Centro: ${esc(a.hospital)} ${a.room ? `(${esc(a.room)})` : ''}</div>` : ''}
          ${a.doctor ? `<div>Profesional: ${esc(a.doctor)}</div>` : ''}
          ${a.phone ? `<div>Teléfono: <a href="tel:${esc(a.phone)}" style="color:var(--primary);font-weight:660;">${esc(a.phone)}</a></div>` : ''}
          ${a.notes ? `<div class="muted" style="margin-top:4px;">${esc(a.notes)}</div>` : ''}
        </div>

        ${!readOnly ? `
          <div class="stack-sm" style="padding-top:10px;border-top:1px solid var(--border);">
            <span class="field-label">¿Quién acompaña a la consulta?</span>
            <div class="row-wrap">
              <button type="button" class="fpill ${a.companionId === 'solo' ? 'on' : ''}" style="padding:6px 11px;" data-action="set-companion" data-id="${a.id}" data-comp="solo">
                <span class="fpill-name">Va solo/a</span>
              </button>
              ${state.members.filter(m => m.id !== a.personId).map(m => `
                <button type="button" class="fpill ${a.companionId === m.id ? 'on' : ''}" style="padding:6px 11px;" data-action="set-companion" data-id="${a.id}" data-comp="${m.id}">
                  <span class="person-avatar xs" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                  <span class="fpill-name">${esc(m.name)}</span>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="datetime-row" style="padding-top:6px;">
          <button type="button" class="btn btn-secondary btn-sm" data-action="share-wa" data-id="${a.id}">
            ${ICONS.share} Avisar WhatsApp
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="download-ics" data-id="${a.id}">
            ${ICONS.calendar} Calendario (.ics)
          </button>
        </div>
      </div>

      <div class="card stack-md">
        <div class="stack-sm">
          <div class="bold sm-text" style="display:flex; align-items:center; gap:8px;">${ICONS.file} Para llevar y trámites</div>
          <div class="check-row">
            <button type="button" class="check-left" data-action="toggle-detail-justificante" data-id="${a.id}" aria-pressed="${!!a.justificanteDone}">
              <span class="check-box ${a.justificanteDone ? 'checked' : ''}">${a.justificanteDone ? ICONS.check : ''}</span>
              <div>
                <div class="sm-text bold" style="${a.justificanteDone ? 'text-decoration:line-through;opacity:0.65;' : ''}">Pedir justificante médico (trabajo / colegio)</div>
                <div class="xs-text muted">${a.needJustificante ? 'Marcado como necesario para esta cita' : 'Opcional · Toca si lo vas a pedir'}</div>
              </div>
            </button>
          </div>
          ${a.docs.map((doc, i) => `
            <div class="check-row">
              <button type="button" class="check-left" data-action="toggle-detail-doc" data-id="${a.id}" data-idx="${i}" aria-pressed="${!!doc.checked}">
                <span class="check-box ${doc.checked ? 'checked' : ''}">${doc.checked ? ICONS.check : ''}</span>
                <span style="${doc.checked ? 'text-decoration:line-through;opacity:0.6;' : ''}">${esc(doc.text)}</span>
              </button>
            </div>
          `).join('')}
        </div>

        <div class="stack-sm">
          <div class="bold sm-text">Preguntas para mi médico</div>
          ${a.questions.length ? a.questions.map((q, i) => `
            <div class="check-row">
              <button type="button" class="check-left" data-action="toggle-detail-q" data-id="${a.id}" data-idx="${i}" aria-pressed="${!!q.checked}">
                <span class="check-box ${q.checked ? 'checked' : ''}">${q.checked ? ICONS.check : ''}</span>
                <span style="${q.checked ? 'text-decoration:line-through;opacity:0.6;' : ''}">${esc(q.text)}</span>
              </button>
            </div>
          `).join('') : '<div class="xs-text muted">Sin preguntas apuntadas.</div>'}
        </div>
      </div>

      <div class="card stack-md">
        <div class="field">
          <label class="field-label" for="postNotesTextarea">
            <span>Notas tras la consulta</span>
            <span id="liveSaveIndicator" class="xs-text" style="color:var(--primary);">${esc(ui.saveStatusText)}</span>
          </label>
          <textarea id="postNotesTextarea" class="textarea-box" data-postnotes-id="${a.id}" ${readOnly ? 'readonly' : ''} placeholder="Indicaciones del médico, tratamiento...">${esc(a.postNotes || '')}</textarea>
        </div>

        ${!readOnly ? `
          <div class="stack-sm">
            <span class="field-label">Programar siguiente revisión</span>
            <div class="row-wrap">
              ${[1, 3, 6, 12].map(m => `
                <button type="button" class="btn btn-secondary btn-sm" data-action="followup" data-id="${a.id}" data-months="${m}">+${m === 12 ? '1 año' : m + ' mes' + (m > 1 ? 'es' : '')}</button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="${readOnly ? '' : 'datetime-row'}">
          <button type="button" class="btn ${a.done ? 'btn-secondary' : 'btn-primary'} btn-sm btn-block" data-action="toggle-done" data-id="${a.id}">
            ${a.done ? 'Reabrir cita' : 'Marcar como hecha ✓'}
          </button>
          ${!readOnly ? `
            <button type="button" class="btn btn-danger-soft btn-sm btn-block" data-action="delete-appt" data-id="${a.id}">Eliminar solo esta cita</button>
          ` : ''}
        </div>
        ${!readOnly ? deleteScopeButtonsHTML(a) : ''}
      </div>
    </div>
  `;
}

/* Vista 2: Asistente Apuntar en 3 pasos */
function renderWizardView() {
  if (!state.members.length) {
    return `
      <div class="card stack-md view-animate" style="text-align:center;padding:28px 18px;">
        <h2 style="margin:0;font-size:1.2rem;">Primero añade un familiar</h2>
        <p class="sm-text muted" style="margin:0;">Para apuntar una cita médica necesitas registrar antes a la persona en tu familia.</p>
        <button type="button" class="btn btn-primary btn-block" data-action="switch-tab" data-tab="ajustes">Ir a Ajustes y añadir familiar</button>
      </div>
    `;
  }

  if (ui.confirmApptId) {
    const a = state.appointments.find(x => x.id === ui.confirmApptId);
    const p = a ? getMember(a.personId) : state.members[0];
    return `
      <div class="card stack-md view-animate" style="text-align:center;padding:26px 18px;" aria-live="polite">
        <div class="spec-badge" style="margin:0 auto;width:52px;height:52px;border-radius:18px;background:var(--primary-soft);color:var(--primary);border-color:transparent;">
          ${ICONS.check}
        </div>
        <div>
          <h2 style="margin:0;font-size:1.25rem;">Cita guardada</h2>
          <p class="sm-text muted" style="margin:6px 0 0;">
            <strong>${esc(a.specialty)}</strong> para <strong>${esc(p.name)}</strong> el ${formatShortDate(a.date)} a las ${esc(a.time)} h.
          </p>
        </div>

        <div class="stack-sm">
          <div class="row-between xs-text muted">
            <span>Volviendo a Mis citas automáticamente</span>
            <strong id="confirmSecLabel">${ui.confirmSeconds}s</strong>
          </div>
          <div class="progress-track">
            <div id="confirmBarFill" class="progress-fill" style="width:100%"></div>
          </div>
        </div>

        <div class="datetime-row">
          <button type="button" class="btn btn-secondary btn-sm" data-action="share-wa" data-id="${a.id}">${ICONS.share} Avisar grupo</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="download-ics" data-id="${a.id}">${ICONS.calendar} Añadir al calendario</button>
        </div>

        <div class="datetime-row" style="grid-template-columns:1fr;">
          <button type="button" class="btn btn-primary btn-sm btn-block" data-action="finish-confirm">
            Listo, ver Mis citas
          </button>
        </div>
      </div>
    `;
  }

  const d = ui.wizardData;
  const quickSpecs = [...CORE_SPECIALTIES, ...state.customSpecialties];
  const dropdownSpecs = [...new Set([...EXTRA_SPECIALTIES, ...state.customSpecialties])].sort();

  return `
    <div class="stack-md view-animate">
      <div>
        <div class="row-between">
          <h1 style="margin:0;font-size:1.3rem;">${ui.wizardEditId ? 'Editar cita' : 'Apuntar cita'}</h1>
          <span class="xs-text bold muted">Paso ${ui.wizardStep} de 3</span>
        </div>
        <div class="step-bars">
          <div class="step-bar ${ui.wizardStep >= 1 ? 'on' : ''}"></div>
          <div class="step-bar ${ui.wizardStep >= 2 ? 'on' : ''}"></div>
          <div class="step-bar ${ui.wizardStep >= 3 ? 'on' : ''}"></div>
        </div>
        ${ui.wizardStep === 2 ? wizHeaderSummaryHTML(d) : ''}
      </div>

      ${ui.wizardStep === 1 ? `
        <div class="card stack-md">
          <div class="field">
            <span class="field-label">¿Para quién es la cita?</span>
            <div class="family-grid">
              ${state.members.map(m => `
                <button type="button" class="fpill ${d.personId === m.id ? 'on' : ''}" data-action="wiz-person" data-person="${m.id}">
                  <span class="fpill-left">
                    <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                    <span class="fpill-name">${esc(m.name)}</span>
                  </span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="field">
            <span class="field-label">¿Quién acompaña a la consulta?</span>
            <div class="row-wrap">
              <button type="button" class="fpill ${d.companionId === 'solo' ? 'on' : ''}" data-action="wiz-companion" data-comp="solo">
                <span class="fpill-name">Va solo/a</span>
              </button>
              ${state.members.filter(m => m.id !== d.personId).map(m => `
                <button type="button" class="fpill ${d.companionId === m.id ? 'on' : ''}" data-action="wiz-companion" data-comp="${m.id}">
                  <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                  <span class="fpill-name">${esc(m.name)}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="field">
            <span class="field-label">Especialidad</span>
            <div class="spec-grid">
              ${quickSpecs.map(sp => `
                <button type="button" class="spec-opt ${!ui.otherSpecMode && d.specialty === sp ? 'on' : ''}" data-action="wiz-core-spec" data-spec="${esc(sp)}">
                  <span class="spec-badge">${esc(sp[0].toUpperCase())}</span>
                  <span class="spec-opt-label">${esc(sp)}</span>
                </button>
              `).join('')}
              <button type="button" class="spec-opt ${ui.otherSpecMode ? 'on' : ''}" data-action="wiz-other-spec">
                <span class="spec-badge">···</span>
                <span class="spec-opt-label">Otras...</span>
              </button>
            </div>

            ${ui.otherSpecMode ? `
              <div class="stack-sm" style="margin-top:8px;">
                <select id="wizOtherSelect" class="select-box" aria-label="Seleccionar especialidad">
                  ${dropdownSpecs.map(sp => `<option value="${esc(sp)}" ${d.specialty === sp && !ui.otherCustomText ? 'selected' : ''}>${esc(sp)}</option>`).join('')}
                  <option value="__custom__" ${ui.otherCustomText || !dropdownSpecs.includes(d.specialty) ? 'selected' : ''}>Escribir otra especialidad...</option>
                </select>
                ${ui.otherCustomText || !dropdownSpecs.includes(d.specialty) ? `
                  <input id="wizCustomSpecInput" class="input-box" type="text" placeholder="Escribe el nombre de la consulta" value="${esc(ui.otherCustomText || d.specialty)}" />
                ` : ''}
              </div>
            ` : ''}
          </div>

          <button type="button" class="btn btn-primary btn-block" data-action="wiz-step" data-step="2">Siguiente →</button>
        </div>
      ` : ''}

      ${ui.wizardStep === 2 ? `
        <div class="card stack-md">
          <div class="datetime-row">
            <div class="field">
              <label class="field-label" for="wizDateInput">Fecha</label>
              <div class="date-picker-box">
                <span class="date-display-text">${formatShortDate(d.date)}</span>
                <span class="muted">${ICONS.calendar}</span>
                <input id="wizDateInput" type="date" class="date-native-overlay" value="${esc(d.date)}" />
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="wizTimeSelect">Hora</label>
              <select id="wizTimeSelect" class="select-box">
                ${TIME_SLOTS.map(t => `<option value="${t}" ${d.time === t ? 'selected' : ''}>${t} h</option>`).join('')}
              </select>
            </div>
          </div>
          ${!ui.wizardEditId ? `
            <div class="stack-sm">
              <label class="field-label" for="wizRepeatSelect">¿Se repite?</label>
              <select id="wizRepeatSelect" class="select-box">
                <option value="0" ${!d.repeat ? 'selected' : ''}>No, cita única</option>
                <option value="1" ${d.repeat && d.repeat.every === 1 ? 'selected' : ''}>Cada semana</option>
                <option value="2" ${d.repeat && d.repeat.every === 2 ? 'selected' : ''}>Cada 2 semanas</option>
                <option value="4" ${d.repeat && d.repeat.every === 4 ? 'selected' : ''}>Cada 4 semanas</option>
                <option value="month" ${d.repeat && d.repeat.every === 'month' ? 'selected' : ''}>Cada mes (mismo día)</option>
              </select>
              ${d.repeat && d.repeat.every !== 'month' ? `
                <label class="field-label">Días de la semana (puedes elegir varios, p. ej. lunes y martes)</label>
                <div class="row-wrap" role="group" aria-label="Días de la semana">
                  ${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((label, i) => `
                    <button type="button" class="fpill ${d.repeat.weekdays.includes(i + 1) ? 'on' : ''}" data-action="wiz-repeat-day" data-day="${i + 1}">${label}</button>
                  `).join('')}
                </div>
              ` : ''}
              ${d.repeat ? `
                <div class="field">
                  <label class="field-label" for="wizRepeatEnd">Termina</label>
                  <select id="wizRepeatEnd" class="select-box">
                    <option value="y1" ${(d.repeat.endMode || 'y1') === 'y1' ? 'selected' : ''}>Dentro de 1 año (recomendado)</option>
                    <option value="y2" ${d.repeat.endMode === 'y2' ? 'selected' : ''}>Dentro de 2 años</option>
                    <option value="date" ${d.repeat.endMode === 'date' ? 'selected' : ''}>Hasta una fecha</option>
                  </select>
                </div>
                ${d.repeat.endMode === 'date' ? `
                  <div class="field">
                    <label class="field-label" for="wizRepeatUntil">Fecha de fin</label>
                    <div class="date-picker-box">
                      <span class="date-display-text">${d.repeat.until ? formatShortDate(d.repeat.until) : 'Elegir fecha'}</span>
                      <span class="muted">${ICONS.calendar}</span>
                      <input id="wizRepeatUntil" type="date" class="date-native-overlay" value="${esc(d.repeat.until || '')}" />
                    </div>
                  </div>
                ` : ''}
              ` : ''}
            </div>
          ` : ''}

          <div class="field">
            <span class="field-label">Preparación previa</span>
            <div class="spec-grid">
              ${PREP_OPTIONS.map(opt => `
                <button type="button" class="spec-opt ${(d.prep || 'none') === opt.id ? 'on' : ''}" data-action="wiz-prep" data-prep="${opt.id}">
                  <span class="spec-opt-label">${esc(opt.label)}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="wizHospitalInput">Hospital o Centro médico <span style="color:var(--danger);">*</span></label>
            <input id="wizHospitalInput" class="input-box" type="text" list="savedCentersList" autocomplete="off" placeholder="Hospital Universitario, Centro de salud..." value="${esc(d.hospital)}" />
            <datalist id="savedCentersList">${(state.savedCenters || []).map(c => `<option value="${esc(c.name)}"></option>`).join('')}</datalist>
            ${ui.wizHospitalError && !(d.hospital || '').trim() ? '<span class="xs-text" style="color:var(--danger);display:block;margin-top:4px;">Indica el hospital o centro médico para continuar.</span>' : ''}
          </div>

          <div class="datetime-row">
            <div class="field">
              <label class="field-label" for="wizPhoneInput">Teléfono del centro</label>
              <input id="wizPhoneInput" class="input-box" type="tel" placeholder="Ej. 900 10 20 30" value="${esc(d.phone)}" />
            </div>
            <div class="field">
              <label class="field-label" for="wizRoomInput">Planta o consulta</label>
              <input id="wizRoomInput" class="input-box" type="text" placeholder="Ej. Planta 2 · Consulta 14" value="${esc(d.room || suggestRoomView(d))}" />
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="wizDoctorInput">Doctor/a</label>
            <input id="wizDoctorInput" class="input-box" type="text" placeholder="Nombre del médico o especialista" value="${esc(d.doctor || suggestDoctorView(d))}" />
          </div>

          <div class="field">
            <label class="field-label" for="wizNotesInput">Notas previas</label>
            <textarea id="wizNotesInput" class="textarea-box" placeholder="Ej. Acudir en ayunas...">${esc(d.notes)}</textarea>
          </div>

          <div class="datetime-row wiz-actions">
            <button type="button" class="btn btn-secondary" data-action="wiz-step" data-step="1">← Atrás</button>
            <button type="button" class="btn btn-primary" data-action="wiz-step" data-step="3">Siguiente →</button>
          </div>
        </div>
      ` : ''}

      ${ui.wizardStep === 3 ? `
        <div class="card stack-md">
          ${wizSummaryHTML(d)}
          <div class="stack-sm">
            <span class="field-label" style="justify-content:flex-start; gap:8px;">${ICONS.file} Para llevar y trámites</span>
            <div class="check-row">
              <button type="button" class="check-left" data-action="wiz-toggle-justificante" aria-pressed="${!!d.needJustificante}">
                <span class="check-box ${d.needJustificante ? 'checked' : ''}">${d.needJustificante ? ICONS.check : ''}</span>
                <div>
                  <div class="sm-text bold">Recordar pedir justificante médico</div>
                  <div class="xs-text muted">Para trabajo o colegio al terminar la consulta</div>
                </div>
              </button>
            </div>
            ${d.docs.map((doc, idx) => `
              <div class="check-row">
                <button type="button" class="check-left" data-action="wiz-toggle-doc" data-idx="${idx}" aria-pressed="${!!doc.checked}">
                  <span class="check-box ${doc.checked ? 'checked' : ''}">${doc.checked ? ICONS.check : ''}</span>
                  <span>${esc(doc.text)}</span>
                </button>
                <button type="button" class="btn btn-xs muted" data-action="wiz-del-doc" data-idx="${idx}" aria-label="Quitar">${ICONS.close}</button>
              </div>
            `).join('')}
            <div class="row-between">
              <input id="wizNewDocInput" class="input-box" type="text" placeholder="Añadir documento (ej. Volante)" value="${esc(ui.newDocText)}" aria-label="Nuevo documento" />
              <button type="button" class="btn btn-secondary btn-sm" data-action="wiz-add-doc">+ Añadir</button>
            </div>
          </div>

          <div class="stack-sm" style="padding-top:10px;border-top:1px solid var(--border);">
            <span class="field-label" style="justify-content:flex-start; gap:8px;">Preguntas para mi médico</span>
            ${d.questions.map((q, idx) => `
              <div class="check-row">
                <button type="button" class="check-left" data-action="wiz-toggle-q" data-idx="${idx}" aria-pressed="${!!q.checked}">
                  <span class="check-box ${q.checked ? 'checked' : ''}">${q.checked ? ICONS.check : ''}</span>
                  <span>${esc(q.text)}</span>
                </button>
                <button type="button" class="btn btn-xs muted" data-action="wiz-del-q" data-idx="${idx}" aria-label="Quitar">${ICONS.close}</button>
              </div>
            `).join('')}
            <div class="row-between">
              <input id="wizNewQInput" class="input-box" type="text" placeholder="Escribe una pregunta..." value="${esc(ui.newQuestionText)}" aria-label="Nueva pregunta" />
              <button type="button" class="btn btn-secondary btn-sm" data-action="wiz-add-q">+ Añadir</button>
            </div>
          </div>

          ${findConflict(d, state.appointments) ? `
            <div class="conflict-banner">${ICONS.alert} <span>${esc(findConflict(d, state.appointments))}</span></div>
          ` : ''}

          <div class="datetime-row wiz-actions">
            <button type="button" class="btn btn-secondary" data-action="wiz-step" data-step="2">← Atrás</button>
            <button type="button" class="btn btn-primary" data-action="wiz-save">Guardar cita</button>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

/* Borrado desde una cita: solo esta, todas de esa especialidad de esa persona, o todas las de la persona */
function deleteScopeButtonsHTML(a) {
  const person = state.members.find(m => m.id === a.personId);
  if (!person) return '';
  const mine = state.appointments.filter(x => x.personId === a.personId);
  const sameSpec = a.specialty ? mine.filter(x => x.specialty === a.specialty) : [];
  return `
    <div class="stack-sm" style="margin-top:10px;">
      ${sameSpec.length > 1 ? `
        <button type="button" class="btn btn-danger-soft btn-sm btn-block" data-action="delete-person-appts" data-person="${person.id}" data-spec="${esc(a.specialty)}">Eliminar todas las de ${esc(a.specialty)} de ${esc(person.name)} (${sameSpec.length})</button>
      ` : ''}
      <button type="button" class="btn btn-danger-soft btn-sm btn-block" data-action="delete-person-appts" data-person="${person.id}">Eliminar todas las citas de ${esc(person.name)} (${mine.length})</button>
    </div>
  `;
}

/* Tarjeta fija bajo los pasos 2 y 3: quién, con quién y especialidad. Al pulsarla vuelve al paso 1 para cambiarlo. */
function wizHeaderSummaryHTML(d) {
  const person = state.members.find(m => m.id === d.personId);
  const companion = d.companionId && d.companionId !== 'solo' ? state.members.find(m => m.id === d.companionId) : null;
  const doctor = d.doctor || suggestDoctorView(d);
  const avatar = (m) => `<span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>`;
  return `
    <button type="button" data-action="wiz-step" data-step="1" aria-label="Cambiar paciente, acompañante o especialidad"
      style="display:flex;width:100%;align-items:center;gap:12px;margin-top:10px;padding:12px 14px;border-radius:var(--radius-card);background:var(--surface);border:1px solid var(--border);color:inherit;text-align:left;cursor:pointer;">
      ${person ? avatar(person) : ''}
      <span style="min-width:0;flex:1;display:flex;flex-direction:column;gap:2px;">
        <span class="sm-text bold">${esc(person ? person.name : '—')}${companion ? ` <span class="muted" style="font-weight:500;">con ${esc(companion.name)}</span>` : ' <span class="muted" style="font-weight:500;">· va solo/a</span>'}</span>
        <span class="xs-text muted">${d.specialty ? esc(d.specialty) : 'Sin especialidad'}${doctor ? ` · ${esc(doctor)}` : ''}</span>
      </span>
      <span class="xs-text bold" style="color:var(--accent, var(--primary, inherit));white-space:nowrap;">Cambiar ›</span>
    </button>
  `;
}

/* Resumen de la cita en el paso 3: quién, con quién y cuándo, con botones para cambiarlo */
function wizSummaryHTML(d) {
  const person = state.members.find(m => m.id === d.personId);
  const companion = d.companionId && d.companionId !== 'solo' ? state.members.find(m => m.id === d.companionId) : null;
  const rep = d.repeat;
  const everyLabel = rep ? (rep.every === 'month' ? 'Cada mes' : rep.every === 1 ? 'Cada semana' : `Cada ${rep.every} semanas`) : '';
  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const daysText = rep && rep.every !== 'month' && rep.weekdays && rep.weekdays.length ? ` (${rep.weekdays.map(n => dayNames[n - 1]).join(', ')})` : '';
  const endText = !rep ? '' : rep.endMode === 'date' && rep.until ? `hasta ${formatShortDate(rep.until)}` : rep.endMode === 'y2' ? 'durante 2 años' : 'durante 1 año';
  const doctor = d.doctor || suggestDoctorView(d);
  const place = [d.hospital, d.room || suggestRoomView(d)].filter(Boolean).join(' · ');
  const rows = [
    ['Paciente', person ? person.name : 'Sin indicar', 1],
    ['Acompaña', companion ? companion.name : 'Va solo/a', 1],
    ['Especialidad', d.specialty || 'Sin indicar', 1],
    ['Médico/a', doctor || 'Sin indicar', 2],
    ['Centro y planta', place || 'Sin indicar', 2],
    ['Fecha y hora', `${formatShortDate(d.date)} · ${d.time} h`, 2],
    ['Repetición', rep ? `${everyLabel}${daysText}, ${endText}` : 'Cita única', 2]
  ];
  return `
    <section aria-label="Resumen de la cita" style="border:1px solid var(--border);border-radius:var(--radius-card);overflow:hidden;">
      <div style="padding:12px 16px;background:var(--surface-elevated);border-bottom:1px solid var(--border);">
        <div class="bold sm-text">Resumen de la cita</div>
        <div class="xs-text muted">Revisa los datos antes de guardar. Pulsa «Cambiar» para corregir cualquiera.</div>
      </div>
      ${rows.map(([label, value, step], i) => `
        <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:12px 16px;${i < rows.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}">
          <div style="min-width:0;">
            <div class="xs-text muted" style="text-transform:uppercase;letter-spacing:0.04em;font-weight:600;">${label}</div>
            <div class="sm-text bold" style="overflow-wrap:anywhere;${value === 'Sin indicar' ? 'opacity:0.6;font-weight:500;' : ''}">${esc(value)}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="wiz-step" data-step="${step}" aria-label="Cambiar ${label.toLowerCase()}">Cambiar</button>
        </div>
      `).join('')}
    </section>
  `;
}

/* Vista 3: Medicación y Vacunas */
function renderMedicacionView() {
  if (!state.members.length) {
    return `
      <div class="card stack-md view-animate" style="text-align:center;padding:28px 18px;">
        <h2 style="margin:0;font-size:1.2rem;">Medicación y Vacunas</h2>
        <p class="sm-text muted" style="margin:0;">Añade primero a un familiar en Ajustes para llevar el control de sus tratamientos y vacunas.</p>
        <button type="button" class="btn btn-primary btn-block" data-action="switch-tab" data-tab="ajustes">Ir a Ajustes</button>
      </div>
    `;
  }

  const readOnly = !!state.simpleReadOnlyMode;

  return `
    <div class="stack-md view-animate">
      <h1 style="margin:0;font-size:1.3rem;">Medicación y Vacunas</h1>

      ${!readOnly ? `
        <form class="card stack-sm" id="addMedForm">
          <div class="bold sm-text">${ICONS.pill} Añadir medicación</div>
          <div class="datetime-row">
            <div class="field">
              <label class="field-label" for="medPersonSelect">Familiar</label>
              <select id="medPersonSelect" name="medPerson" class="select-box">
                ${state.members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="medBoxesInput">Cajas</label>
              <input id="medBoxesInput" name="medBoxes" class="input-box" type="number" min="0" value="2" />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="medNameInput">Medicamento y dosis</label>
            <input id="medNameInput" name="medName" class="input-box" type="text" placeholder="Ej. Ibuprofeno 600" required />
          </div>
          <div class="field">
            <label class="field-label" for="medSchedInput">Pauta</label>
            <input id="medSchedInput" name="medSched" class="input-box" type="text" placeholder="Ej. 1 cada 8 horas" />
          </div>
          <button type="submit" class="btn btn-primary btn-block">+ Guardar medicación</button>
        </form>
      ` : ''}

      ${state.members.map(m => {
        const list = state.meds.filter(x => x.personId === m.id);
        return `
          <div class="card stack-sm">
            <div class="row-wrap">
              <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
              <strong class="sm-text">${esc(m.name)}</strong>
            </div>
            ${list.length ? list.map(med => `
              <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border);">
                <div class="sensitive">
                  <div class="bold sm-text">${esc(med.name)}</div>
                  <div class="xs-text muted">${esc(med.schedule)}</div>
                  ${med.boxes <= 1 ? `<span class="status-pill week" style="margin-top:4px;">${ICONS.alert} Renovar receta (${med.boxes} caja)</span>` : `<span class="xs-text muted">${med.boxes} cajas disponibles</span>`}
                </div>
                <div class="row-wrap">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="med-box" data-id="${med.id}" data-delta="-1" aria-label="Restar una caja">-1</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="med-box" data-id="${med.id}" data-delta="1" aria-label="Sumar una caja">+1</button>
                  ${!readOnly ? `<button type="button" class="btn btn-danger-soft btn-xs" data-action="del-med" data-id="${med.id}" aria-label="Quitar">${ICONS.close}</button>` : ''}
                </div>
              </div>
            `).join('') : '<div class="xs-text muted">Sin medicación registrada.</div>'}
          </div>
        `;
      }).join('')}

      <div class="card stack-md">
        <div>
          <h2 style="margin:0;font-size:1.1rem;">Registro de vacunas</h2>
          <div class="xs-text muted">Control de dosis puestas y próximas revisiones</div>
        </div>

        ${!readOnly ? `
          <form class="stack-sm" id="addVacForm">
            <div class="datetime-row">
              <select name="vacPerson" class="select-box" aria-label="Familiar">
                ${state.members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}
              </select>
              <input name="vacName" class="input-box" type="text" placeholder="Vacuna (ej. Gripe)" required aria-label="Nombre de la vacuna" />
            </div>

            <div class="datetime-row">
              <div class="field">
                <label class="field-label" for="vacDoneInput">Puesta</label>
                <div class="date-picker-box">
                  <span id="vacDoneLabel" class="date-display-text">${formatShortDate(futureDateStr(0))}</span>
                  <span class="muted">${ICONS.calendar}</span>
                  <input id="vacDoneInput" name="vacDone" type="date" class="date-native-overlay" value="${futureDateStr(0)}" />
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="vacNextInput">Próxima</label>
                <div class="date-picker-box">
                  <span id="vacNextLabel" class="date-display-text placeholder">Opcional</span>
                  <span class="muted">${ICONS.calendar}</span>
                  <input id="vacNextInput" name="vacNext" type="date" class="date-native-overlay" />
                </div>
              </div>
            </div>

            <button type="submit" class="btn btn-primary btn-block">+ Añadir vacuna</button>
          </form>
        ` : ''}

        <div class="stack-sm">
          ${state.vaccines.length ? state.vaccines.map(v => {
            const p = getMember(v.personId);
            return `
              <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border);">
                <div class="row-wrap">
                  <span class="person-avatar sm" style="--person-color:${p.color}">${esc(p.name[0])}</span>
                  <div>
                    <div class="bold sm-text">${esc(v.name)} · ${esc(p.name)}</div>
                    <div class="xs-text muted">Puesta: ${formatShortDate(v.dateDone)}${v.nextDate ? ` · Próxima: ${formatShortDate(v.nextDate)}` : ''}</div>
                  </div>
                </div>
                ${!readOnly ? `<button type="button" class="btn btn-danger-soft btn-xs" data-action="del-vac" data-id="${v.id}" aria-label="Quitar">${ICONS.close}</button>` : ''}
              </div>
            `;
          }).join('') : '<div class="xs-text muted">Sin vacunas registradas.</div>'}
        </div>
      </div>
    </div>
  `;
}

function cloudRoleLabel(role) {
 if (role === 'owner') return 'Administrador';
 if (role === 'viewer') return 'Solo ver';
 return 'Miembro';
}

function cloudRolePillHTML(role) {
 const cls = role === 'owner' ? 'role-pill-owner' : (role === 'viewer' ? 'role-pill-viewer' : 'role-pill-member');
 return `<span class="role-pill ${cls}">${cloudRoleLabel(role)}</span>`;
}

function myMemberId() {
  const userId = ui.cloudUser && ui.cloudUser.id;
  if (!userId) return '';
  return (state.memberAssignments || {})[userId] || '';
}

function renderCloudAccessPanel(forceOpen = false) {
 const activeFamily = state.activeFamilyId
   ? ui.cloudFamilies.find(family => family.id === state.activeFamilyId)
   : null;
 const cannotCreateFamily = !!state.activeFamilyId && !ui.cloudUnlocked;
 const cloudEmailCooldown = ui.cloudEmailCooldownUntil > Date.now();
 const familyKeys = state.familyKeys || {};
 const selectedHasKey = !!ui.cloudSelectedFamilyId && !!familyKeys[ui.cloudSelectedFamilyId];
 const selectedFamilyRole = ((ui.cloudFamilies || []).find(f => f.id === ui.cloudSelectedFamilyId) || {}).role || '';
 const familyOpen = !!state.activeFamilyId && ui.cloudUnlocked;
 const familyName = state.activeFamilyName || activeFamily?.name || 'Familia';
 const isOwner = ui.cloudActiveRole === 'owner';
 const panelOpen = forceOpen || !!ui.accCloudOpen;
 if (ui.cloudMessage) {
   const toastMsg = ui.cloudMessage;
   ui.cloudMessage = '';
   setTimeout(() => showSyncToast(toastMsg), 0);
 }
 const summaryText = !ui.cloudUser
   ? 'Inicia sesión para sincronizar tu familia'
   : (familyOpen ? `${familyName} · ${isOwner ? 'administrador' : 'miembro'}` : (ui.cloudUser.email || 'Sesión iniciada'));
 return `
   <section class="card ${forceOpen ? 'cloud-panel' : 'stack-md'}" aria-labelledby="familyCloudTitle">
     ${forceOpen ? `
       <header class="cloud-panel-head">
         <h2 id="familyCloudTitle">Cuenta y familia</h2>
         <p>Cada persona entra con su correo. Los datos de la familia se cifran en este dispositivo antes de subirlos.</p>
       </header>
     ` : `
       <button type="button" class="accordion-header cloud-panel-toggle" data-action="toggle-acc" data-acc="accCloudOpen" aria-expanded="${panelOpen}" aria-controls="cloudPanelBody">
         <div class="row-wrap" style="min-width:0;">
           <span class="spec-badge" style="width:34px;height:34px;border-radius:10px;">${ICONS.users}</span>
           <div style="min-width:0;">
             <div id="familyCloudTitle" class="bold sm-text">Cuenta y familia</div>
             <div class="xs-text muted cloud-summary sensitive">${esc(summaryText)}</div>
           </div>
         </div>
         <span class="accordion-chevron ${panelOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
       </button>
     `}
     ${panelOpen ? `<div id="cloudPanelBody" class="cloud-panel-body">

     ${!ui.cloudConfigured ? `
       <div class="conflict-banner" role="status">
         ${ICONS.alert}
         <span>${esc(ui.cloudConfigError || 'Falta configurar SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY en assets/js/config.js y volver a compilar la app.')}</span>
       </div>
     ` : ''}

     ${ui.cloudConfigured && ui.cloudPasswordRecovery ? `
       <form id="cloudPasswordRecoveryForm" class="cloud-block cloud-form">
         <div class="cloud-title">Nueva contraseña</div>
         <div class="xs-text muted">Elige una contraseña nueva para tu cuenta. Debe tener al menos 12 caracteres.</div>
         <div class="field">
           <label class="field-label" for="cloudRecoveryPasswordInput">Nueva contraseña</label>
           <div class="row-wrap" style="flex-wrap:nowrap;align-items:center;">
             <input id="cloudRecoveryPasswordInput" class="input-box" style="flex:1;min-width:0;" type="password" minlength="12" autocomplete="new-password" required />
             <button type="button" class="btn btn-secondary btn-sm" data-action="cloud-toggle-password" data-password-target="cloudRecoveryPasswordInput" aria-label="Mostrar contraseña" title="Mostrar contraseña" aria-controls="cloudRecoveryPasswordInput" aria-pressed="false">${ICONS.eye}</button>
           </div>
         </div>
         <div class="field">
           <label class="field-label" for="cloudRecoveryPasswordConfirmInput">Repite la nueva contraseña</label>
           <div class="row-wrap" style="flex-wrap:nowrap;align-items:center;">
             <input id="cloudRecoveryPasswordConfirmInput" class="input-box" style="flex:1;min-width:0;" type="password" minlength="12" autocomplete="new-password" required />
             <button type="button" class="btn btn-secondary btn-sm" data-action="cloud-toggle-password" data-password-target="cloudRecoveryPasswordConfirmInput" aria-label="Mostrar contraseña" title="Mostrar contraseña" aria-controls="cloudRecoveryPasswordConfirmInput" aria-pressed="false">${ICONS.eye}</button>
           </div>
         </div>
         <button type="submit" class="btn btn-primary btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Guardar contraseña nueva</button>
       </form>
     ` : ''}

     ${ui.cloudConfigured && !ui.cloudUser && !ui.cloudPasswordRecovery ? `
       <button type="button" class="btn btn-secondary btn-block google-signin-btn" data-action="cloud-google-signin" ${ui.cloudBusy ? 'disabled' : ''}>
         ${ICONS.google}<span>Continuar con Google</span>
       </button>
       <div class="row-wrap xs-text muted" style="align-items:center;gap:10px;" role="separator" aria-label="o con correo">
         <span style="flex:1;height:1px;background:var(--border);"></span><span>o con correo</span><span style="flex:1;height:1px;background:var(--border);"></span>
       </div>
       <form id="cloudAuthForm" class="cloud-block cloud-form">
         <div class="field">
           <label class="field-label" for="cloudAccountEmailInput">Correo de tu cuenta</label>
           <input id="cloudAccountEmailInput" class="input-box" type="email" autocomplete="email" required />
         </div>
         <div class="field">
           <label class="field-label" for="cloudAccountPasswordInput">Contraseña (mínimo 12 caracteres)</label>
           <div class="row-wrap" style="flex-wrap:nowrap;align-items:center;">
             <input id="cloudAccountPasswordInput" class="input-box" style="flex:1;min-width:0;" type="password" minlength="12" autocomplete="current-password" required />
             <button type="button" class="btn btn-secondary btn-sm" data-action="cloud-toggle-password" data-password-target="cloudAccountPasswordInput" aria-label="Mostrar contraseña" title="Mostrar contraseña" aria-controls="cloudAccountPasswordInput" aria-pressed="false">${ICONS.eye}</button>
           </div>
         </div>
         <button type="button" class="policy-link xs-text" style="align-self:flex-start;" data-action="cloud-reset-password" ${ui.cloudBusy || cloudEmailCooldown ? 'disabled' : ''}>¿Olvidaste la contraseña?</button>
         <div class="cloud-actions">
           <button type="submit" class="btn btn-primary btn-sm" data-cloud-auth="signin" ${ui.cloudBusy ? 'disabled' : ''}>Iniciar sesión</button>
           <button type="submit" class="btn btn-secondary btn-sm" data-cloud-auth="signup" ${ui.cloudBusy || cloudEmailCooldown ? 'disabled' : ''}>Crear cuenta</button>
         </div>
         ${cloudEmailCooldown && ui.cloudError !== ui.cloudEmailCooldownMessage ? `<div class="xs-text muted" role="status">${esc(ui.cloudEmailCooldownMessage)}</div>` : ''}
         <div class="xs-text muted">Si Supabase pide confirmar el correo, abre el mensaje de confirmación y vuelve aquí para iniciar sesión. No es el código familiar.</div>
       </form>
     ` : ''}

     ${ui.cloudConfigured && ui.cloudUser ? `
       <div class="cloud-block">
         <div class="cloud-block-head">
           ${(() => {
             const meta = ui.cloudUser.user_metadata || {};
             const displayName = meta.full_name || meta.name || ui.cloudUser.email || 'Cuenta autenticada';
             const avatar = meta.avatar_url || meta.picture || '';
             return `<div class="member-main">
               ${avatar
                 ? `<img src="${esc(avatar)}" alt="" width="40" height="40" referrerpolicy="no-referrer" style="border-radius:50%;" />`
                 : `<span class="person-avatar" style="--person-color:var(--primary);">${esc(displayName[0] || '?')}</span>`}
               <div style="min-width:0;">
                 <div class="bold sm-text" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                   <span>${esc(displayName)}</span>
                   ${(ui.cloudUnlocked && ui.cloudActiveRole) || selectedFamilyRole ? cloudRolePillHTML((ui.cloudUnlocked && ui.cloudActiveRole) || selectedFamilyRole) : ''}
                 </div>
                 <div class="xs-text muted cloud-email sensitive">${esc(ui.cloudUser.email || '')}</div>
               </div>
             </div>`;
           })()}
           <button type="button" class="logout-icon-btn" data-action="cloud-sign-out" aria-label="Cerrar sesión" title="Cerrar sesión" ${ui.cloudBusy ? 'disabled' : ''}>${ICONS.logout}</button>
         </div>

         ${ui.showNameForm ? `
         <form id="cloudProfileForm" class="cloud-form">
           <div class="field">
             <label class="field-label" for="cloudProfileNameInput">Tu nombre visible</label>
             <input id="cloudProfileNameInput" class="input-box" type="text" maxlength="60" autocomplete="name" value="${esc((ui.cloudUser.user_metadata || {}).full_name || '')}" placeholder="Ej.: Ismael" required />
           </div>
           <button type="submit" class="btn btn-secondary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Guardar nombre</button>
         </form>
         ` : `
         <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="toggle-name-form" ${ui.cloudBusy ? 'disabled' : ''}>Cambiar nombre</button>
         `}

         ${ui.cloudUnlocked && state.activeFamilyId ? `
           <div class="field">
             <label class="field-label" for="cloudMyMemberSelect">¿Qué familiar eres?</label>
             <select id="cloudMyMemberSelect" class="input-box">
               <option value="">Sin asignar</option>
               ${(state.members || []).map(m => `<option value="${esc(m.id)}" ${myMemberId() === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
             </select>
             <div class="xs-text muted">Se guarda en la familia cifrada y lo verás en tus otros dispositivos.</div>
           </div>
         ` : ''}

         <button type="button" class="btn btn-danger-soft btn-sm btn-block" data-action="delete-cloud-account" ${ui.cloudBusy ? 'disabled' : ''}>Eliminar mi cuenta y datos remotos</button>
       </div>

       ${familyOpen ? `
         <div class="cloud-block cloud-block-open">
           <div class="cloud-block-head">
             <div style="min-width:0;">
               <div class="cloud-kicker">Familia abierta</div>
               <div class="cloud-title">${esc(familyName)}</div>
             </div>
             ${cloudRolePillHTML(ui.cloudActiveRole)}
           </div>

           ${isOwner && ui.cloudDeleteOpen ? `
             <form id="cloudDeleteFamilyForm" class="cloud-block cloud-form danger-block" role="alertdialog" aria-labelledby="cloudDeleteTitle">
               <div id="cloudDeleteTitle" class="cloud-title">Eliminar esta familia</div>
               <div class="xs-text muted">Se borrará la familia para todas las personas que la forman. Perderán el acceso, y sus datos de la familia se quitarán de este dispositivo. No se puede deshacer.</div>
               <div class="field">
                 <label class="field-label" for="cloudDeletePassInput">Contraseña de la familia</label>
                 <input id="cloudDeletePassInput" class="input-box" type="password" autocomplete="off" required />
               </div>
               <label class="check-row xs-text">
                 <input id="cloudDeleteConfirmInput" type="checkbox" required />
                 <span>Entiendo que se eliminarán todas las personas y citas de esta familia.</span>
               </label>
               <button type="submit" class="btn btn-danger-solid btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Eliminar familia definitivamente</button>
               <button type="button" class="btn btn-secondary btn-block" data-action="cloud-close-delete-family">Cancelar</button>
             </form>
           ` : ''}

           ${ui.cloudActiveRole === 'viewer' ? `
             <div class="readonly-banner xs-text" role="note">Solo puedes ver esta familia. Los cambios los hace una persona adulta; aquí verás lo que vayan añadiendo.</div>
           ` : ''}
           <div class="cloud-actions">
             <button type="button" class="btn btn-primary btn-sm" data-action="cloud-sync-now" ${ui.cloudBusy ? 'disabled' : ''}>Sincronizar ahora</button>
             <button type="button" class="btn btn-secondary btn-sm" data-action="cloud-refresh-families" ${ui.cloudBusy ? 'disabled' : ''}>Actualizar familias</button>
             ${ui.cloudActiveRole !== 'owner' ? `
               <button type="button" class="btn btn-danger-soft btn-sm" data-action="leave-family">Salir de esta familia</button>
             ` : ''}
             ${isOwner ? `
               <button type="button" class="btn btn-danger-soft btn-sm" data-action="cloud-open-delete-family" ${ui.cloudBusy ? 'disabled' : ''}>Eliminar familia</button>
             ` : ''}
           </div>
           <div class="xs-text muted">Sincronizar sube tus cambios cifrados y trae los de otros dispositivos. Salir de la familia retira tu acceso y sus datos de este dispositivo.</div>

           ${ui.cloudPassphrase ? `
             <div class="cloud-subblock">
               <label class="check-row xs-text" style="cursor:pointer;">
                 <input type="checkbox" data-action="cloud-toggle-passphrase-view" ${ui.cloudShowPassphrase ? 'checked' : ''} />
                 <span>Mostrar contraseña de la familia (pide el PIN de administrador)</span>
               </label>
               ${ui.cloudShowPassphrase ? `<code class="cloud-code">${esc(ui.cloudPassphrase)}</code>` : ''}
               <div class="xs-text muted">Se guarda cifrada en este dispositivo para no pedirla cada vez. Galenia no puede recuperarla: guárdala en un lugar seguro.</div>
             </div>
           ` : ''}
         </div>

         <div class="cloud-block">
           <div class="cloud-block-head">
             <div class="cloud-title">Miembros</div>
             <button type="button" class="btn btn-secondary btn-xs" data-action="cloud-refresh-members" ${ui.cloudBusy ? 'disabled' : ''}>Actualizar</button>
           </div>
           ${ui.cloudMembers.length ? ui.cloudMembers.map(m => `
             <div class="member-row">
               <div class="member-main">
                 <span class="member-avatar" aria-hidden="true">${esc((m.member_email || '?')[0].toUpperCase())}</span>
                 <div style="min-width:0;">
                   <div class="bold xs-text cloud-email sensitive">${esc(m.member_email || 'Sin correo')}</div>
                   ${cloudRolePillHTML(m.member_role)}
                 </div>
               </div>
               ${isOwner && m.member_role !== 'owner' ? `<button type="button" class="btn btn-danger-soft btn-xs" data-action="remove-family-member" data-user="${esc(m.member_user_id)}" ${ui.cloudBusy ? 'disabled' : ''} aria-label="Quitar">${ICONS.close}</button>` : ''}
             </div>
           `).join('') : '<div class="xs-text muted">Pulsa «Actualizar» para ver los miembros.</div>'}
           ${isOwner && ui.cloudInvites.length ? `
             <div class="cloud-subtitle">Invitaciones pendientes</div>
             ${ui.cloudInvites.map(i => `
               <div class="member-row">
                 <div style="min-width:0;">
                   <div class="bold xs-text cloud-email">${esc(i.invited_email)}</div>
                   <div class="xs-text muted">Miembro · caduca ${esc(new Date(i.expires_at).toLocaleDateString('es-ES'))}</div>
                 </div>
                 <button type="button" class="btn btn-secondary btn-xs" data-action="cancel-family-invite" data-invite="${esc(i.id)}" ${ui.cloudBusy ? 'disabled' : ''} aria-label="Cancelar">${ICONS.close}</button>
               </div>
             `).join('')}
           ` : ''}
           <div class="xs-text muted">Quitar a alguien no borra lo que ya tenga en su dispositivo: cambia la contraseña de la familia si ya no debe leer la familia.</div>
         </div>

         ${isOwner ? `
           <div class="cloud-block">
             <div class="cloud-title">Código para unirse</div>
             <div class="xs-text muted">Quien tenga este código puede unirse, pero necesita la contraseña de la familia para abrir la familia.</div>
             ${ui.cloudLastJoinCode ? `
               <code class="cloud-code">${esc(ui.cloudLastJoinCode)}</code>
               <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="copy-text" data-text="${esc(ui.cloudLastJoinCode)}">Copiar código</button>
             ` : ''}
             <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="cloud-generate-join-code" ${ui.cloudBusy ? 'disabled' : ''}>${ui.cloudLastJoinCode ? 'Generar código nuevo' : 'Generar código'}</button>
           </div>

           <div class="cloud-block cloud-form">
             <div class="cloud-title">Clave de recuperación</div>
             <div class="xs-text muted">Sirve para abrir la familia en un dispositivo nuevo si olvidas la contraseña de la familia. Se muestra una sola vez: guárdala en papel. Galenia no la conserva.</div>
             ${ui.cloudRecoveryCode ? `
               <code class="cloud-code">${esc(ui.cloudRecoveryCode)}</code>
               <div class="xs-text muted">Se oculta en un minuto. Guárdala ahora.</div>
               <div class="recovery-actions">
                 <button type="button" class="btn btn-secondary btn-sm" data-action="copy-text" data-text="${esc(ui.cloudRecoveryCode)}">${ICONS.copy} Copiar</button>
                 <button type="button" class="btn btn-secondary btn-sm" data-action="cloud-save-recovery-file">Guardar en archivo</button>
               </div>
               <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="cloud-hide-recovery-code">Ya la he guardado</button>
             ` : `
               <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="cloud-create-recovery" ${ui.cloudBusy ? 'disabled' : ''}>Crear clave de recuperación nueva</button>
             `}
           </div>

           <form id="cloudChangePassphraseForm" class="cloud-block cloud-form">
             <div class="cloud-title">Seguridad</div>
             <div class="xs-text muted">Cambiar la contraseña cifra otra vez los datos. Úsalo si alguien ya no debe leer la familia.</div>
             <details class="stack-details">
               <summary class="bold xs-text" style="cursor:pointer;">Cambiar contraseña de la familia</summary>
               <div class="xs-text muted">Los demás miembros tendrán que abrir la familia con la contraseña nueva.</div>
               <div class="field">
                 <label class="field-label" for="cloudChangePassInput">Contraseña nueva (mínimo 16 caracteres)</label>
                 <input id="cloudChangePassInput" class="input-box" type="password" minlength="16" autocomplete="new-password" required />
               </div>
               <div class="field">
                 <label class="field-label" for="cloudChangePassConfirmInput">Repite la contraseña nueva</label>
                 <input id="cloudChangePassConfirmInput" class="input-box" type="password" minlength="16" autocomplete="new-password" required />
               </div>
               <button type="submit" class="btn btn-secondary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Cambiar contraseña</button>
             </details>
           </form>
         ` : ''}
       ` : ''}

       ${ui.cloudFamilies.length ? `
         <form id="cloudUnlockForm" class="cloud-block cloud-form">
           <div class="cloud-title">Mis familias</div>
           <div class="xs-text muted">Una cuenta puede pertenecer a varias familias. Cada una se abre con su propia contraseña.</div>
           <div class="field">
             <label class="field-label" for="cloudFamilySelect">Familia</label>
             <select id="cloudFamilySelect" class="input-box" required>
               ${ui.cloudFamilies.map(family => `
                 <option value="${esc(family.id)}" ${family.id === ui.cloudSelectedFamilyId ? 'selected' : ''}>
                   ${esc(family.name)} · ${cloudRoleLabel(family.role)}
                 </option>
               `).join('')}
             </select>
           </div>
           ${selectedHasKey ? `
             <div class="xs-text muted">Esta familia ya está guardada cifrada en este dispositivo: se abre sin contraseña.</div>
           ` : `
             <div class="field">
               <label class="field-label" for="cloudUnlockPassphraseInput">Contraseña de esta familia</label>
               <input id="cloudUnlockPassphraseInput" class="input-box" type="password" minlength="16" autocomplete="current-password" required />
             </div>
             <div class="xs-text muted">Solo la pides la primera vez en este dispositivo. No se envía a Supabase.</div>
           `}
           <button type="submit" class="btn btn-primary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>${selectedHasKey ? 'Abrir familia' : 'Abrir con la contraseña'}</button>
         </form>
         ${!selectedHasKey ? `
           <details class="cloud-block cloud-collapse" ${ui.cloudRecoverOpen ? 'open' : ''}>
             <summary class="sec-summary" style="cursor:pointer;">No recuerdo la contraseña</summary>
             ${true ? `
               <form id="cloudRecoverForm" class="cloud-form" style="margin-top:12px;">
                 <div class="field">
                   <label class="field-label" for="cloudRecoveryCodeInput">Clave de recuperación (REC-XXXX-XXXX-XXXX-XXXX)</label>
                   <input id="cloudRecoveryCodeInput" class="input-box bold" type="text" autocomplete="off" style="text-transform:uppercase;letter-spacing:0.06em;" required />
                 </div>
                 <button type="submit" class="btn btn-primary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Abrir con la clave de recuperación</button>
               </form>
             ` : ''}
           </details>
         ` : ''}
         ${selectedFamilyRole === 'owner' ? `
           <details class="cloud-block cloud-collapse">
             <summary class="sec-summary" style="cursor:pointer;">Eliminar esta familia</summary>
             <form id="cloudDeleteSelectedForm" class="cloud-form" style="margin-top:12px;">
               <div class="xs-text muted">Borra la familia para todos sus miembros. Las citas y datos de esa familia se eliminan; tus tarjetas sanitarias locales se conservan en este dispositivo.</div>
               <div class="field">
                 <label class="field-label" for="cloudDeleteSelectedPassInput">Contraseña de esta familia</label>
                 <input id="cloudDeleteSelectedPassInput" class="input-box" type="password" autocomplete="off" required />
               </div>
               <label class="check-row xs-text" style="cursor:pointer;">
                 <input id="cloudDeleteSelectedConfirmInput" type="checkbox" required />
                 <span>Entiendo que se borrarán sus citas, medicación y vacunas, y que no se puede deshacer.</span>
               </label>
               <button type="submit" class="btn btn-danger-soft btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Eliminar familia</button>
             </form>
           </details>
         ` : ''}
       ` : `
         <div class="cloud-block">
           <div class="cloud-title">Sin familias todavía</div>
           <div class="xs-text muted">Tu cuenta aún no pertenece a ninguna familia. Crea una o acepta una invitación.</div>
         </div>
       `}

       <details class="cloud-block cloud-collapse">
         <summary class="sec-summary">Añadir familia</summary>
         <div class="xs-text muted">Crear una nueva, unirte con un código o aceptar una invitación.</div>

         <details class="cloud-collapse stack-details" data-section="createFamily" ${(ui.cloudSections.createFamily ?? !state.activeFamilyId) ? 'open' : ''}>
           <summary class="sec-summary" style="cursor:pointer;">Crear otra familia</summary>
           <form id="cloudCreateFamilyForm" class="cloud-form" style="margin-top:12px;">
             ${cannotCreateFamily ? '<div class="xs-text muted">Abre la familia guardada en este dispositivo o cierra la sesión antes de crear otra.</div>' : ''}
             <div class="field">
               <label class="field-label" for="cloudFamilyNameInput">Nombre del espacio familiar</label>
               <input id="cloudFamilyNameInput" class="input-box" type="text" maxlength="80" required />
             </div>
             <div class="field">
               <label class="field-label" for="cloudNewFamilyPassphraseInput">Contraseña de la familia nueva (mínimo 16 caracteres)</label>
               <input id="cloudNewFamilyPassphraseInput" class="input-box" type="password" minlength="16" autocomplete="new-password" required />
             </div>
             <div class="field">
               <label class="field-label" for="cloudConfirmFamilyPassphraseInput">Repite la contraseña de la familia</label>
               <input id="cloudConfirmFamilyPassphraseInput" class="input-box" type="password" minlength="16" autocomplete="new-password" required />
             </div>
             <label class="check-row xs-text">
               <input id="cloudCreateAdultInput" type="checkbox" required />
               <span>Confirmo que tengo 18 años o más. Quien crea la familia la administra, invita personas y puede pagar.</span>
             </label>
             <label class="check-row xs-text">
               <input id="cloudCreateConsentInput" type="checkbox" required />
               <span>${state.activeFamilyId
                 ? 'Confirmo que quiero crear un espacio nuevo vacío; no se copiarán los datos de la familia abierta.'
                 : 'Confirmo que quiero subir a Supabase los datos locales actuales, cifrados con esta contraseña.'}</span>
             </label>
             <button type="submit" class="btn btn-secondary btn-sm btn-block" ${ui.cloudBusy || cannotCreateFamily ? 'disabled' : ''}>${state.activeFamilyId ? 'Crear familia vacía' : 'Crear familia y sincronizar estos datos'}</button>
           </form>
         </details>

         <details class="cloud-collapse stack-details" data-section="join" ${ui.cloudSections.join ? 'open' : ''}>
           <summary class="bold xs-text" style="cursor:pointer;">Unirse con código de familia</summary>
           <form id="cloudJoinForm" class="cloud-form" style="margin-top:12px;">
             <div class="field">
               <label class="field-label" for="cloudJoinCodeInput">Código de familia (16 caracteres)</label>
               <input id="cloudJoinCodeInput" class="input-box" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" required />
             </div>
             <button type="submit" class="btn btn-secondary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Unirme a la familia</button>
           </form>
         </details>

         <details class="cloud-collapse stack-details" data-section="accept" ${ui.cloudSections.accept ? 'open' : ''}>
           <summary class="sec-summary" style="cursor:pointer;">Aceptar invitación</summary>
           <form id="cloudAcceptInviteForm" class="cloud-form" style="margin-top:12px;">
             <div class="field">
               <label class="field-label" for="cloudInviteTokenInput">Código de invitación recibido por correo o mensaje</label>
               <input id="cloudInviteTokenInput" class="input-box" type="text" inputmode="text" autocomplete="off" required />
             </div>
             <button type="submit" class="btn btn-secondary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Aceptar invitación</button>
             <div class="xs-text muted">Debes entrar con el correo al que se envió la invitación. Después necesitarás la contraseña de la familia que te comparta el administrador.</div>
           </form>
         </details>
       </details>

       ${familyOpen && isOwner ? `
         <form id="cloudInviteForm" class="cloud-block cloud-form">
           <div class="cloud-title">Invitar a esta familia</div>
           <div class="field">
             <label class="field-label" for="cloudInviteEmailInput">Correo exacto de la cuenta invitada</label>
             <input id="cloudInviteEmailInput" class="input-box" type="email" autocomplete="email" placeholder="correo@ejemplo.com" required />
           </div>
           <div class="field">
             <label class="field-label" for="cloudInviteRoleInput">Qué puede hacer en la familia</label>
             <select id="cloudInviteRoleInput" class="input-box">
               <option value="member">Adulto: ver y editar citas</option>
               <option value="viewer">Niño o niña: solo ver</option>
             </select>
           </div>
           <div class="xs-text muted">Quien solo ve no puede añadir, cambiar ni borrar citas. Los menores de 14 años no tienen cuenta propia: los gestiona una persona adulta. La contraseña de la familia nunca va en el correo.</div>
           <button type="submit" class="btn btn-secondary btn-sm btn-block" ${ui.cloudBusy ? 'disabled' : ''}>Generar invitación válida 7 días</button>
           ${ui.cloudLastInviteToken ? `
             <button type="button" class="btn btn-primary btn-sm btn-block" data-action="open-invite-mail">Abrir correo con la invitación</button>
             <div class="cloud-subblock">
               <code class="cloud-code">${esc(ui.cloudLastInviteToken)}</code>
               <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="copy-text" data-text="${esc(ui.cloudLastInviteToken)}">Copiar código de invitación</button>
             </div>
           ` : ''}
         </form>
       ` : ''}
     ` : ''}

     ${ui.cloudError && ui.cloudError !== ui.cloudConfigError ? `<div class="conflict-banner" role="alert">${ICONS.alert} <span>${esc(ui.cloudError)}</span></div>` : ''}
     </div>` : ''}
   </section>
 `;
}

function renderCloudGate() {
 return `
   <div class="app-shell" style="max-width:640px;margin:0 auto;padding-top:24px;">
     <main id="appMain" tabindex="-1" class="stack-md">
       <div class="stack-xs">
         <h1 style="margin:0;font-size:1.35rem;">${ui.cloudAutoOpening ? 'Abriendo tu familia…' : 'Tu espacio familiar'}</h1>
         <p class="sm-text muted" style="margin:0;">${state.familyKeys?.[state.activeFamilyId]
           ? 'Se abre sola con la contraseña guardada cifrada en este dispositivo.'
           : 'Esta familia aún no está abierta en este dispositivo. Introduce su contraseña de la familia una sola vez.'}</p>
         ${ui.cloudAutoOpenFailed && state.familyKeys?.[state.activeFamilyId] ? `
           <button type="button" class="btn btn-primary btn-sm" data-action="cloud-retry-open" style="align-self:flex-start;">Reintentar</button>
         ` : ''}
       </div>
       ${renderCloudAccessPanel(true)}
     </main>
   </div>
 `;
}

/* Vista 4: Ajustes */
function renderAjustesView() {
  if (!ui.newMemberColorChosen) {
    ui.newMemberColor = MEMBER_COLORS.find(option =>
      !state.members.some(member => areColorsSimilar(option.hex, member.color))
    )?.hex
      || MEMBER_COLORS[0].hex;
  }
  const allCatalog = [...new Set([...CORE_SPECIALTIES, ...EXTRA_SPECIALTIES, ...state.customSpecialties])];
  const q = ui.specSearchInput.trim().toLowerCase();
  const suggestions = q ? allCatalog.filter(s => s.toLowerCase().includes(q)).slice(0, 6) : [];
  const savedCount = state.customSpecialties.length;
  const codeLen = (state.familyCode || '').length;
  const hasAdminPin = !!(state.adminPinHash && state.adminPinSalt);

  return `
    <div class="stack-md view-animate">
      <div class="row-between">
        <h1 style="margin:0;font-size:1.3rem;">Ajustes de familia</h1>
        <span id="liveSaveIndicator" class="xs-text bold" style="color:var(--primary);">${esc(ui.saveStatusText)}</span>
      </div>

      ${renderCloudAccessPanel()}

      <!-- Centros, plantas y médicos guardados -->
      <div class="card stack-md">
        <button type="button" class="accordion-header" data-action="toggle-acc" data-acc="accCentersOpen" aria-expanded="${ui.accCentersOpen}">
          <div class="row-wrap">
            <span class="spec-badge" style="width:34px;height:34px;border-radius:10px;">${ICONS.hospital}</span>
            <div>
              <div class="bold sm-text">Centros, plantas y médicos</div>
              <div class="xs-text muted">${(state.savedCenters || []).length} ${(state.savedCenters || []).length === 1 ? 'centro' : 'centros'} · ${(state.savedRooms || []).length} ${(state.savedRooms || []).length === 1 ? 'planta' : 'plantas'} · ${(state.savedDoctors || []).length} ${(state.savedDoctors || []).length === 1 ? 'médico' : 'médicos'}</div>
            </div>
          </div>
          <span class="accordion-chevron ${ui.accCentersOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
        </button>
        ${ui.accCentersOpen ? `
          <div class="stack-md" style="padding-top:10px;">
          <div class="xs-text muted">Galenia recuerda los centros, la planta de cada especialidad y el médico de cada persona. Puedes corregirlos aquí. Se comparten con tu familia dentro del cifrado; la tarjeta sanitaria no sale nunca de este dispositivo.</div>
          <div class="bold xs-text" style="display:flex;align-items:center;gap:6px;">${ICONS.mapPin} Centros</div>
          ${(state.savedCenters || []).length ? (state.savedCenters || []).map((c, idx) => `
            <div class="center-row">
              <div class="center-fields">
                <input id="savedCenterName_${idx}" class="input-box" type="text" value="${esc(c.name)}" data-center-idx="${idx}" data-center-field="name" aria-label="Nombre del centro" />
                <input id="savedCenterPhone_${idx}" class="input-box" type="tel" inputmode="tel" value="${esc(c.phone || '')}" data-center-idx="${idx}" data-center-field="phone" placeholder="Teléfono" aria-label="Teléfono de ${esc(c.name)}" />
              </div>
              <button type="button" class="btn btn-danger-soft btn-xs" data-action="remove-center" data-idx="${idx}" aria-label="Quitar">${ICONS.close}</button>
            </div>
          `).join('') : '<div class="xs-text muted">Aún no hay centros guardados. Se guardan al crear citas.</div>'}
          <div class="bold xs-text" style="display:flex;align-items:center;gap:6px;">${ICONS.layers} Plantas por hospital y especialidad</div>
          ${(state.savedRooms || []).length ? (state.savedRooms || []).map((r, idx) => `
            <div class="center-row">
              <div class="center-label">
                <span class="bold xs-text">${esc(r.specialty)}</span>
                <span class="xs-text muted">${esc(r.hospital)}</span>
              </div>
              <div class="center-fields room-fields">
                <input id="savedRoom_${idx}" class="input-box" type="text" value="${esc(r.room)}" data-room-idx="${idx}" aria-label="Planta de ${esc(r.specialty)} en ${esc(r.hospital)}" placeholder="Planta" />
              </div>
              <button type="button" class="btn btn-danger-soft btn-xs" data-action="remove-room" data-idx="${idx}" aria-label="Quitar">${ICONS.close}</button>
            </div>
          `).join('') : '<div class="xs-text muted">Aún no hay plantas guardadas. Se guardan al crear citas.</div>'}
          <div class="bold xs-text" style="display:flex;align-items:center;gap:6px;">${ICONS.stethoscope} Médicos por persona y especialidad</div>
          ${(state.savedDoctors || []).length ? (() => {
            const byPerson = new Map();
            (state.savedDoctors || []).forEach((x, idx) => {
              const list = byPerson.get(x.personId) || [];
              list.push({ ...x, idx });
              byPerson.set(x.personId, list);
            });
            return Array.from(byPerson.entries()).map(([personId, items]) => {
              const person = state.members.find(m => m.id === personId) || { id: personId, name: 'Familiar', color: '#2563EB' };
              const isOpen = ui.expandedDoctorPersonId === personId;
              const limit = (ui.doctorListLimits && ui.doctorListLimits[personId]) || 3;
              const visible = items.slice(0, limit);
              const remaining = items.length - visible.length;
              return `
                <div class="member-edit-card">
                  <div class="member-edit-card-header">
                    <button type="button" class="member-card-toggle" data-action="toggle-doctor-person" data-person="${esc(personId)}" aria-expanded="${isOpen}">
                      <span class="person-avatar sm" style="--person-color:${person.color}">${esc(person.name[0])}</span>
                      <span class="member-card-name">${esc(person.name)} <span class="xs-text muted" style="font-weight:500;">(${items.length})</span></span>
                      <span class="accordion-chevron ${isOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
                    </button>
                  </div>
                  ${isOpen ? `
                    <div class="stack-xs" style="padding-top:6px;">
                      ${visible.map(item => `
                        <div class="doctor-item-row">
                          <div class="doctor-item-fields">
                            <div class="doctor-spec-pill sm-text">
                              <span class="spec-badge">${esc((item.specialty || 'C')[0].toUpperCase())}</span>
                              <span class="doctor-spec-name">${esc(item.specialty)}</span>
                            </div>
                            <input id="savedDoctor_${item.idx}" class="input-box" type="text" value="${esc(item.doctor)}" data-doctor-idx="${item.idx}" aria-label="Médico de ${esc(item.specialty)}" />
                          </div>
                          <button type="button" class="btn btn-danger-soft btn-xs" data-action="remove-doctor" data-idx="${item.idx}" aria-label="Quitar">${ICONS.close}</button>
                        </div>
                      `).join('')}
                      ${remaining > 0 ? `
                        <button type="button" class="btn btn-secondary btn-xs btn-block" style="margin-top:6px;" data-action="doctor-more" data-person="${esc(personId)}">
                          Ver más... (${remaining} más)
                        </button>
                      ` : ''}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('');
          })() : '<div class="xs-text muted">Aún no hay médicos guardados.</div>'}
        </div>
        ` : ''}
      </div>

      <!-- 1. Familiares y fichas médicas -->
      <div class="card stack-md">
        <button type="button" class="accordion-header" data-action="toggle-acc" data-acc="accMembersOpen" aria-expanded="${ui.accMembersOpen}">
          <div class="row-wrap">
            <span class="spec-badge" style="width:34px;height:34px;border-radius:10px;">${ICONS.users}</span>
            <div>
              <div class="bold sm-text">Familiares y fichas médicas</div>
              <div class="xs-text muted">${state.members.length} ${state.members.length === 1 ? 'miembro registrado' : 'miembros registrados'}</div>
            </div>
          </div>
          <span class="accordion-chevron ${ui.accMembersOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
        </button>

        ${ui.accMembersOpen ? `
          <div class="stack-md" style="padding-top:10px;border-top:1px solid var(--border);">
            ${state.members.map((m, idx) => `
              <div class="member-edit-card">
                <div class="member-edit-card-header">
                  <button type="button" class="member-card-toggle" id="memberDetailsToggle_${idx}" data-action="toggle-member-details" data-member-id="${esc(m.id)}" aria-expanded="${ui.expandedMemberId === m.id}" aria-controls="memberDetails_${idx}">
                    <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                    <span class="member-card-name">${esc(m.name)}</span>
                    <span class="accordion-chevron ${ui.expandedMemberId === m.id ? 'open' : ''}">${ICONS.chevronDown}</span>
                  </button>
                  <button type="button" class="btn btn-danger-soft btn-xs" data-action="del-member" data-idx="${idx}" aria-label="Quitar">${ICONS.close}</button>
                </div>

                <div id="memberDetails_${idx}" class="member-edit-details stack-sm" ${ui.expandedMemberId === m.id ? '' : 'hidden'}>
                  <div class="field">
                    <label class="field-label xs-text" for="memberName_${idx}">Nombre</label>
                    <div class="datetime-row save-field-row" style="grid-template-columns:minmax(0,1fr) auto;">
                      <input id="memberName_${idx}" class="input-box" type="text" maxlength="80" value="${esc(m.name)}" aria-label="Nombre del familiar" />
                      <button type="button" class="btn btn-secondary btn-save-field" data-action="save-member-name" data-member-index="${idx}">Guardar nombre</button>
                    </div>
                  </div>

                  <div class="field">
                    <label class="field-label xs-text" for="memberEmail_${idx}">Correo para invitaciones (opcional)</label>
                    <div class="datetime-row save-field-row" style="grid-template-columns:minmax(0,1fr) auto;">
                      <input id="memberEmail_${idx}" class="input-box sensitive" type="email" autocomplete="email" value="${esc(m.email || '')}" aria-label="Correo para invitar a ${esc(m.name)}" />
                      <button type="button" class="btn btn-secondary btn-save-field" data-action="save-member-email" data-member-index="${idx}">Guardar correo</button>
                    </div>
                    <div class="xs-text muted cipher-hint">Se guarda cifrado en este dispositivo. Galenia no consulta los miembros de Google o Apple.</div>
                  </div>

                  <div class="member-color-row">
                    <span class="field-label xs-text">Color identificativo</span>
                    ${renderMemberColorPicker(m.color, 'change-member-color', m.name, idx)}
                  </div>

                  <div class="datetime-row">
                    <div class="field">
                      <label class="field-label xs-text" for="memberBlood_${idx}">Grupo sanguíneo</label>
                      <select id="memberBlood_${idx}" class="select-box" data-member-blood="${idx}">
                        ${BLOOD_GROUPS.map(bg => `<option value="${bg}" ${m.blood === bg ? 'selected' : ''}>${bg}</option>`).join('')}
                      </select>
                    </div>
                    <div class="field">
                      <label class="field-label xs-text" for="memberCard_${idx}">Tarjeta sanitaria</label>
                      <input id="memberCard_${idx}" class="input-box sensitive" data-member-card="${idx}" value="${esc(m.healthCard || '')}" placeholder="Ej. España · 12345" />
                    </div>
                  </div>

                  <div class="datetime-row">
                    <div class="field">
                      <label class="field-label xs-text" for="memberAllergies_${idx}">Alergias</label>
                      <input id="memberAllergies_${idx}" class="input-box sensitive" data-member-allergies="${idx}" value="${esc(m.allergies || '')}" placeholder="Ej. Penicilina, Ninguna" />
                    </div>
                    <div class="field">
                      <label class="field-label xs-text" for="memberConditions_${idx}">Notas médicas</label>
                      <input id="memberConditions_${idx}" class="input-box sensitive" data-member-conditions="${idx}" value="${esc(m.conditions || '')}" placeholder="Ej. Asma, Hipertensión" />
                    </div>
                  </div>
                </div>
              </div>
            `).join('')}

            <details data-section="addMember" class="stack-details stack-sm" style="padding-top:12px;border-top:1px solid var(--border);" ${ui.cloudSections.addMember ? 'open' : ''}>
              <summary class="sec-summary">Añadir nuevo familiar</summary>
              <div class="datetime-row">
                <div class="field">
                  <label class="field-label" for="newMemberNameInput">Nombre</label>
                  <input id="newMemberNameInput" class="input-box" type="text" placeholder="Ej. Sofía" value="${esc(ui.newMemberName)}" />
                </div>
                <div class="field">
                  <label class="field-label" for="newMemberBloodSelect">Grupo sanguíneo</label>
                  <select id="newMemberBloodSelect" class="select-box">
                    ${BLOOD_GROUPS.map(bg => `<option value="${bg}" ${ui.newMemberBlood === bg ? 'selected' : ''}>Grupo ${bg}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="newMemberEmailInput">Correo para invitaciones <span class="muted">(opcional)</span></label>
                <input id="newMemberEmailInput" class="input-box sensitive" type="email" autocomplete="email" placeholder="correo@ejemplo.com" value="${esc(ui.newMemberEmail)}" />
              </div>
              <div class="datetime-row">
                <div class="field">
                  <label class="field-label" for="newMemberCardInput">Tarjeta sanitaria</label>
                  <input id="newMemberCardInput" class="input-box sensitive" type="text" placeholder="Ej. España · 12345" value="${esc(ui.newMemberHealthCard)}" />
                </div>
                <div class="field">
                  <label class="field-label" for="newMemberAllergiesInput">Alergias</label>
                  <input id="newMemberAllergiesInput" class="input-box" type="text" placeholder="Ej. Ninguna" value="${esc(ui.newMemberAllergies)}" />
                </div>
              </div>
              <div class="member-add-actions">
                <div class="stack-xs">
                  <span class="field-label xs-text">Color del nuevo familiar</span>
                  ${renderMemberColorPicker(ui.newMemberColor, 'pick-member-color', 'Color del nuevo familiar')}
                </div>
                <button type="button" class="btn btn-primary btn-sm btn-block" data-action="add-member">+ Añadir familiar</button>
              </div>
            </details>
          </div>
        ` : ''}
      </div>

      <!-- 2. Seguridad, administrador y RGPD -->
      <div class="card stack-md" id="securitySettingsCard">
        <button type="button" class="accordion-header" data-action="toggle-acc" data-acc="accSecurityOpen" aria-expanded="${ui.accSecurityOpen}">
          <div class="row-wrap">
            <span class="spec-badge" style="width:34px;height:34px;border-radius:10px;">${ICONS.shieldCheck}</span>
            <div>
              <div class="bold sm-text">Seguridad, administrador y RGPD</div>
              <div class="xs-text muted">${hasAdminPin ? 'PIN de administrador activo ✓ · Cifrado AES-256' : 'Apertura directa · Configura PIN de administrador'}</div>
            </div>
          </div>
          <span class="accordion-chevron ${ui.accSecurityOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
        </button>

        ${ui.accSecurityOpen ? `
          <div class="stack-md" style="padding-top:10px;border-top:1px solid var(--border);">
            <div class="xs-text muted" style="line-height:1.45;">
              El <strong>PIN de administrador de 6 dígitos</strong> protege acciones delicadas. Si activas el bloqueo de la app, usa ese mismo PIN al abrir Galenia, volver desde segundo plano o tras 5 minutos sin actividad. El bloqueo oculta la pantalla, pero no añade cifrado al almacén local.
            </div>

            <div class="stack-sm" style="padding:12px;border:1px solid var(--border);border-radius:14px;background:var(--surface-elevated);">
              <div>
                <div class="bold sm-text">${ICONS.calendar} Sincronización con calendario familiar</div>
                <div class="xs-text muted" style="margin-top:4px;line-height:1.45;">
                  Comparte quién tiene la cita, el centro, la fecha y hora y quién acompaña. Galenia lee el calendario elegido para detectar cambios; solo importa eventos con el formato indicado y no envía datos a un servidor de Galenia. Al editar o crear en Google, usa el título «Cita médica · nombre» y la nota «Acompaña: nombre». Las personas con acceso al calendario podrán ver la cita.
                </div>
              </div>
              ${state.calendarSyncEnabled ? `
                <div class="xs-text"><strong>Activa:</strong> ${esc(state.calendarSyncCalendarLabel || state.calendarSyncCalendarName || 'Calendario seleccionado')} · Galenia actualiza al guardar y comprueba cambios externos cada 30 segundos mientras está abierta.</div>
                <div class="row-wrap">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="load-calendar-options">Cambiar calendario</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="sync-existing-appointments">Sincronizar citas existentes</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-action="disable-calendar-sync">Desactivar</button>
                </div>
                <div class="xs-text muted">Desactivar detiene futuras actualizaciones, pero no borra los eventos que ya estén en el calendario.</div>
              ` : (window.GaleniaPlatform?.isNative ? `
                <button type="button" class="btn btn-secondary btn-sm" data-action="load-calendar-options">Elegir calendario del dispositivo</button>
              ` : `
                <div class="xs-text muted" style="line-height:1.45;">La sincronización con calendario solo está disponible en la app instalada en Android o iOS. En el navegador web no se puede acceder al calendario del dispositivo.</div>
              `)}
              ${ui.calendarLoadError ? `<div class="conflict-banner" role="alert">${ICONS.alert} <span>${esc(ui.calendarLoadError)}</span></div>` : ''}
              ${ui.availableCalendars.length ? `
                <div class="field">
                  <label class="field-label xs-text" for="calendarSyncSelect">Calendario para sincronizar</label>
                  <select id="calendarSyncSelect" class="input-box">
                    ${ui.availableCalendars.map(calendar => `
                      <option value="${esc(calendar.id)}" ${calendar.id === state.calendarSyncCalendarId ? 'selected' : ''}>
                        ${esc(calendar.displayName || calendar.name)}${calendar.isPrimary ? ' · Principal' : ''}
                      </option>
                    `).join('')}
                  </select>
                </div>
                <div class="xs-text muted">Asegúrate de que la cuenta de Google o iCloud y el calendario «Familia» estén sincronizados en este dispositivo. Galenia no crea ni comparte calendarios por su cuenta; en segundo plano, la actualización depende del sistema.</div>
                <button type="button" class="btn btn-primary btn-sm" data-action="enable-calendar-sync">Activar sincronización automática</button>
              ` : ''}
            </div>

            <div class="row-between">
              <div>
                <div class="bold sm-text">PIN de administrador (6 dígitos)</div>
                <div class="xs-text muted">${hasAdminPin ? 'Activo ✓ · Protege exportación, borrado y ajustes' : 'Opcional · Recomendado si lo usan personas mayores'}</div>
              </div>
              <div class="${hasAdminPin ? 'pin-actions' : 'pin-actions pin-actions-single'}">
                ${hasAdminPin ? `
                  <button type="button" class="btn btn-row-action btn-secondary btn-sm" data-action="change-admin-pin">Cambiar</button>
                  <button type="button" class="btn btn-row-action btn-danger-soft btn-sm" data-action="remove-pin">Quitar</button>
                ` : `
                  <button type="button" class="btn btn-row-action btn-primary btn-sm" data-action="toggle-pin-setup">${ui.showPinSetup ? 'Cancelar' : 'Configurar'}</button>
                `}
              </div>
            </div>

            <div class="row-between">
              <div>
                <div class="bold sm-text">Bloqueo de acceso a la app</div>
                <div class="xs-text muted">${state.appLockEnabled ? 'Activo · Al abrir, volver a la app y tras 5 min de inactividad' : 'Opcional · Usa el PIN de administrador existente'}</div>
              </div>
              ${hasAdminPin ? `
                <button type="button" class="btn ${state.appLockEnabled ? 'btn-secondary' : 'btn-primary'} btn-sm" data-action="toggle-app-lock">
                  ${state.appLockEnabled ? 'Desactivar' : 'Activar'}
                </button>
              ` : `
                <button type="button" class="btn btn-row-action btn-secondary btn-sm" data-action="toggle-pin-setup">Configurar PIN</button>
              `}
            </div>

            <div class="row-between">
              <div>
                <div class="bold sm-text">Face ID / huella</div>
                <div class="xs-text muted">${state.biometricEnabled ? 'Activo · Abre el bloqueo con biometría del dispositivo' : 'Opcional · Usa biometría o credencial del dispositivo'}</div>
              </div>
              ${hasAdminPin ? `
                <button type="button" class="btn btn-row-action ${state.biometricEnabled ? 'btn-secondary' : 'btn-primary'} btn-sm" data-action="toggle-biometric-lock">
                  ${state.biometricEnabled ? 'Desactivar' : 'Activar'}
                </button>
              ` : `
                <button type="button" class="btn btn-row-action btn-secondary btn-sm" data-action="toggle-pin-setup">Configurar PIN</button>
              `}
            </div>

            ${ui.showPinSetup ? `
              <div class="stack-sm">
                <div class="row-between">
                  <input id="newPinInput" class="input-box bold" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="Nuevo PIN (6 cifras)" value="${esc(ui.newPinInput)}" aria-label="Nuevo PIN de administrador de 6 dígitos" style="letter-spacing:0.25em;" />
                  <button type="button" class="btn btn-primary btn-sm" data-action="save-new-pin">Guardar</button>
                </div>
                ${ui.pinSetupError ? `<div class="conflict-banner" role="alert">${ICONS.alert} <span>${esc(ui.pinSetupError)}</span></div>` : ''}
              </div>
            ` : ''}

            ${ui.generatedRecoveryCode ? `
              <div class="card stack-sm" style="background:var(--surface-elevated);border-color:var(--primary);">
                <div class="bold sm-text" style="color:var(--primary);">${ICONS.key} Clave de recuperación</div>
                <div class="xs-text muted">Guarda esta clave en tu propio móvil. Permite restablecer el PIN de 6 dígitos si tus padres lo olvidan:</div>
                <div class="cip-big-code" style="font-size:1.2rem;background:var(--surface);">${esc(ui.generatedRecoveryCode)}</div>
                <div class="xs-text muted">Se oculta en un minuto. Guárdala ahora.</div>
                <div class="recovery-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="copy-text" data-text="${esc(ui.generatedRecoveryCode)}">${ICONS.copy} Copiar</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="save-admin-recovery-file">Guardar en archivo</button>
                </div>
              </div>
            ` : ''}

            ${hasAdminPin ? `
              <div style="padding-top:8px;border-top:1px solid var(--border);">
                <button type="button" class="accordion-header" data-action="toggle-recovery-panel" aria-expanded="${ui.showRecoveryPanel}">
                  <span class="sm-text bold" style="color:var(--primary);">${ICONS.key} ¿Olvidaste el PIN? Recuperar acceso con clave</span>
                  <span class="accordion-chevron ${ui.showRecoveryPanel ? 'open' : ''}">${ICONS.chevronDown}</span>
                </button>
                ${ui.showRecoveryPanel ? `
                  <div class="stack-sm" style="margin-top:10px;padding:12px;border-radius:14px;background:var(--surface-elevated);border:1px solid var(--border);">
                    <div class="xs-text muted">Introduce la clave de recuperación (<strong>REC-XXXX-XXXX</strong>) que guardaste al crear el PIN y define un nuevo PIN de 6 dígitos:</div>
                    <div class="field">
                      <label class="field-label xs-text" for="settingsRecoveryCodeInput">Clave de recuperación</label>
                      <input id="settingsRecoveryCodeInput" class="input-box bold" type="text" placeholder="REC-XXXX-XXXX" value="${esc(ui.settingsRecoveryCodeInput)}" style="background:var(--surface);text-transform:uppercase;letter-spacing:0.06em;" />
                    </div>
                    <div class="field">
                      <label class="field-label xs-text" for="settingsRecoveryNewPinInput">Nuevo PIN de 6 dígitos</label>
                      <input id="settingsRecoveryNewPinInput" class="input-box bold" type="password" inputmode="numeric" maxlength="6" placeholder="••••••" value="${esc(ui.settingsRecoveryNewPinInput)}" style="background:var(--surface);letter-spacing:0.25em;text-align:center;" />
                    </div>
                    ${ui.settingsRecoveryError ? `<div class="conflict-banner" role="alert">${ICONS.alert} <span>${esc(ui.settingsRecoveryError)}</span></div>` : ''}
                    <button type="button" class="btn btn-primary btn-sm btn-block" data-action="recover-pin-from-settings">
                      Restablecer PIN ahora
                    </button>
                  </div>
                ` : ''}
              </div>
            ` : ''}

            <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border);">
              <div>
                <div class="bold sm-text">Modo lectura sencillo</div>
                <div class="xs-text muted">Permite ver y confirmar citas sin editar ni borrar por error</div>
              </div>
              <button type="button" class="btn btn-row-action ${state.simpleReadOnlyMode ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="toggle-simple-mode">
                ${state.simpleReadOnlyMode ? 'Activo ✓' : 'Activar'}
              </button>
            </div>

            <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border);">
              <div>
                <div class="bold sm-text">Modo privacidad visual</div>
                <div class="xs-text muted">Difumina centros médicos, tarjetas, notas y medicación</div>
              </div>
              <button type="button" class="btn btn-row-action btn-secondary btn-sm" data-action="toggle-privacy">
                ${state.privacy ? 'Desactivar' : 'Activar'}
              </button>
            </div>

            <div class="stack-sm" style="padding-top:10px;border-top:1px solid var(--border);">
              <button type="button" class="accordion-header" data-action="toggle-acc" data-acc="accBackupOpen" aria-expanded="${!!ui.accBackupOpen}">
                <div style="min-width:0;">
                  <div class="bold sm-text">Copias de seguridad cifradas</div>
                  <div class="xs-text muted">Exporta o restaura tus datos con una frase secreta</div>
                </div>
                <span class="accordion-chevron ${ui.accBackupOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
              </button>
              ${ui.accBackupOpen ? `
              <div class="xs-text muted">Elige una frase secreta de al menos ${BACKUP_PASS_MIN} caracteres. No se guarda en Galenia; si la olvidas, no se puede recuperar. El PIN de administrador y su clave de recuperación no se incluyen.</div>
              <div class="backup-phrase-fields">
                <div class="field">
                  <label class="field-label xs-text" for="backupPassphraseInput">Frase secreta</label>
                  <input id="backupPassphraseInput" class="input-box" type="password" minlength="${BACKUP_PASS_MIN}" autocomplete="new-password" value="${esc(ui.backupPassphrase || '')}" />
                </div>
                <div class="field">
                  <label class="field-label xs-text" for="backupConfirmPassphraseInput">Repite la contraseña para exportar</label>
                  <input id="backupConfirmPassphraseInput" class="input-box" type="password" minlength="${BACKUP_PASS_MIN}" autocomplete="new-password" value="${esc(ui.backupConfirmPassphrase || '')}" />
                </div>
              </div>
              <div class="backup-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-action="export-personal-data">
                  Exportar mis datos (JSON)
                </button>
                <button type="button" class="btn btn-primary btn-sm" data-action="export-encrypted-backup">
                  Exportar copia cifrada
                </button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="select-backup" style="grid-column:1 / -1;">
                  Restaurar copia (.galenia o JSON antiguo)
                </button>
                <input id="importBackupInput" type="file" accept=".galenia,.json,application/json" aria-label="Seleccionar copia de seguridad" hidden />
              </div>
              ` : ''}
            </div>

            <div class="stack-xs" style="padding-top:10px;border-top:1px solid var(--border);">
              <span class="field-label">Estado actual de seguridad</span>
              <div class="row-between xs-text">
                <span class="muted">Almacén local</span>
                <strong style="color:var(--primary);">${ui.deviceEncrypted ? 'Cifrado en dispositivo' : 'Local'}</strong>
              </div>
              <div class="row-between xs-text">
                <span class="muted">PIN de administrador</span>
                <strong>${hasAdminPin ? 'Activo (6 dígitos)' : 'No configurado'}</strong>
              </div>
              <div class="row-between xs-text">
                <span class="muted">Bloqueo de acceso</span>
                <strong>${state.appLockEnabled ? 'Activo' : 'Desactivado'}</strong>
              </div>
              <div class="row-between xs-text">
                <span class="muted">Face ID / huella</span>
                <strong>${state.biometricEnabled ? 'Activo' : 'Desactivado'}</strong>
              </div>
              <div class="row-between xs-text">
                <span class="muted">Modo lectura sencillo</span>
                <strong>${state.simpleReadOnlyMode ? 'Activo' : 'Desactivado'}</strong>
              </div>
              <div class="row-between xs-text">
                <span class="muted">Sincronización familiar</span>
                <strong>${state.activeFamilyId && ui.cloudUnlocked ? 'Conectada (cifrada)' : 'Solo en este dispositivo'}</strong>
              </div>
            </div>

            <div style="padding-top:8px;border-top:1px solid var(--border);">
              <button type="button" class="btn btn-danger-soft btn-sm btn-block" data-action="erase-all-data">
                Borrar todos los datos
              </button>
            </div>
          </div>
        ` : ''}
      </div>

      <!-- 4. Especialidades propias -->
      <div class="card stack-md">
        <button type="button" class="accordion-header" data-action="toggle-acc" data-acc="accSpecsOpen" aria-expanded="${ui.accSpecsOpen}">
          <div class="row-wrap">
            <span class="spec-badge" style="width:34px;height:34px;border-radius:10px;">${ICONS.list}</span>
          <div>
            <div class="bold sm-text">Especialidades propias</div>
            <div class="xs-text muted">${savedCount} ${savedCount === 1 ? 'guardada' : 'guardadas'} en tu lista rápida</div>
          </div>
          </div>
          <span class="accordion-chevron ${ui.accSpecsOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
        </button>

        ${ui.accSpecsOpen ? `
          <div class="stack-md" style="padding-top:10px;border-top:1px solid var(--border);">
            <div class="row-wrap">
              ${savedCount ? state.customSpecialties.map(sp => `
                <span class="fpill" style="padding:6px 10px;">
                  <span class="spec-badge" style="width:24px;height:24px;border-radius:8px;font-size:0.78rem;">${esc(sp[0].toUpperCase())}</span>
                  <span class="sm-text bold">${esc(sp)}</span>
                  <button type="button" class="btn btn-xs" style="color:var(--danger);margin-left:2px;min-height:28px;padding:0 6px;" data-action="del-custom-spec" data-spec="${esc(sp)}" aria-label="Eliminar ${esc(sp)}">✕</button>
                </span>
              `).join('') : '<span class="xs-text muted">Aún no has guardado especialidades extra.</span>'}
            </div>

            <div class="field">
              <label class="field-label" for="specSearchInput">Añadir especialidad</label>
              <div style="display:flex;gap:8px;align-items:center;">
                <input id="specSearchInput" class="input-box" type="text" placeholder="Escribe para buscar o crear..." value="${esc(ui.specSearchInput)}" style="flex:1 1 0;min-width:0;" />
                <button type="button" class="btn btn-primary btn-sm" data-action="add-custom-spec" style="flex:0 0 auto;white-space:nowrap;min-width:112px;">+ Añadir</button>
              </div>
              ${suggestions.length ? `
                <div class="stack-sm" style="margin-top:6px;">
                  ${suggestions.map(s => {
                    const exists = CORE_SPECIALTIES.includes(s) || state.customSpecialties.includes(s);
                    return `
                      <div class="check-row" style="padding:8px 12px;">
                        <span class="sm-text">${esc(s)}</span>
                        ${exists
                          ? `<span class="xs-text muted bold">Ya disponible</span>`
                          : `<button type="button" class="btn btn-primary btn-xs" data-action="add-suggested-spec" data-spec="${esc(s)}">+ Añadir</button>`
                        }
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : ''}
            </div>
          </div>
        ` : ''}
      </div>

      <!-- Galenia Pro: vista previa de diseño -->
      <section class="card stack-md">
        <button type="button" class="accordion-header" data-action="toggle-acc" data-acc="accProOpen" aria-expanded="${!!ui.accProOpen}">
          <div class="row-wrap" style="min-width:0;">
            <span class="spec-badge" style="width:34px;height:34px;border-radius:10px;">${ICONS.shieldCheck}</span>
            <div style="min-width:0;">
              <div class="bold sm-text">Galenia Pro <span class="pro-tag">Vista previa</span></div>
              <div class="xs-text muted">Planes de ejemplo. Todavía no se cobra nada</div>
            </div>
          </div>
          <span class="accordion-chevron ${ui.accProOpen ? 'open' : ''}">${ICONS.chevronDown}</span>
        </button>
        ${ui.accProOpen ? `
          <div class="pro-preview">
            <div class="pro-hero">
              <div class="bold">Organiza la salud de tu familia sin límites</div>
              <div class="xs-text muted">Propuesta de beneficios para la versión Pro. Estas funciones aún no están activas.</div>
            </div>
            <ul class="pro-benefits">
              <li>${ICONS.check} Hasta 5 personas en tu familia</li>
              <li>${ICONS.check} Muchas más citas, con documentos, notas y recordatorios</li>
              <li>${ICONS.check} Copias de seguridad cifradas automáticas</li>
              <li>${ICONS.check} Soporte prioritario por correo</li>
            </ul>
            <div class="pro-addon">
              <div class="bold sm-text">Miembro extra <span class="pro-badge">2,99 € · pago único</span></div>
              <div class="xs-text muted">Añade una niñera, un abuelo o cualquier otra persona por encima del límite. Si cancelas Pro, el miembro extra se queda.</div>
            </div>
            <div class="pro-plans" role="radiogroup" aria-label="Planes de ejemplo">
              ${[
                { id: 'mensual', name: 'Mensual', price: '3,99 €', per: '/mes', note: 'Cancela cuando quieras' },
                { id: 'anual', name: 'Anual', price: '22,99 €', per: '/año', note: '1,92 €/mes · ahorras un 52 %', badge: 'Más elegido' }
              ].map(plan => `
                <button type="button" class="pro-plan ${ui.proPlanPreview === plan.id ? 'selected' : ''}" role="radio" aria-checked="${ui.proPlanPreview === plan.id}" data-action="pro-preview-plan" data-plan="${plan.id}">
                  <span class="pro-plan-radio" aria-hidden="true"></span>
                  <span class="pro-plan-text">
                    <span class="bold sm-text">${plan.name} ${plan.badge ? `<span class="pro-badge">${plan.badge}</span>` : ''}</span>
                    <span class="xs-text muted">${plan.note}</span>
                  </span>
                  <span class="pro-plan-price"><strong>${plan.price}</strong><span class="xs-text muted">${plan.per}</span></span>
                </button>
              `).join('')}
            </div>
            <label class="check-row xs-text">
              <input id="proTermsInput" type="checkbox" />
              <span>Acepto los Términos de uso y las condiciones de la suscripción con renovación automática.</span>
            </label>
            <button id="proContinueBtn" type="button" class="btn btn-primary btn-block" disabled>Acepta los términos para continuar</button>
            <div class="xs-text muted pro-legal">Precios de ejemplo para diseñar la pantalla. Al activarse, la suscripción se renovará automáticamente y podrás cancelarla en los ajustes de tu tienda.</div>
            <div class="pro-legal-links">
              <button type="button" class="policy-link xs-text" data-action="open-terms">Términos de uso</button>
              <span aria-hidden="true">·</span>
              <button type="button" class="policy-link xs-text" data-action="open-privacy-policy">Política de privacidad</button>
            </div>
          </div>
        ` : ''}
      </section>

      <!-- Recordatorios de cita (solo app instalada) -->
      <div class="card" style="padding:12px 15px;">
        <div class="row-between" style="gap:10px;">
          <div style="display:flex; align-items:center; gap:12px; min-width:0;">
            <span class="spec-badge" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
            </span>
            <div style="min-width:0;">
              <div class="bold sm-text">Recordatorios de cita</div>
              <div class="xs-text muted">Aviso el día anterior a las 20:00 y 2 horas antes. Sin nombres ni especialidad en la notificación.</div>
            </div>
          </div>
          <button type="button" class="btn ${state.remindersEnabled ? 'btn-secondary' : 'btn-primary'} btn-sm" data-action="toggle-reminders">${state.remindersEnabled ? 'Desactivar' : 'Activar'}</button>
        </div>
      </div>

      <!-- Salir al inicio -->
      <button type="button" class="btn btn-secondary btn-block" data-action="logout">
        ${ICONS.logout} Salir a la pantalla de inicio
      </button>
    </div>
  `;
}

/* Dock flotante inferior de 4 pestañas */
function renderDock() {
  const badgeCount = state.appointments.filter(a => !a.done).length;
  const badgeText = badgeCount > 99 ? '99+' : String(badgeCount);
  return `
    <div class="bottom-dock-wrap no-print">
      <nav class="bottom-dock" aria-label="Navegación principal">
        <button type="button" class="dock-btn ${ui.tab === 'citas' ? 'on' : ''}" data-action="switch-tab" data-tab="citas" ${ui.tab === 'citas' ? 'aria-current="page"' : ''}>
          <span class="dock-icon-wrap">
            ${ICONS.calendar}
            ${badgeCount > 0 ? `<span class="dock-badge">${badgeText}</span>` : ''}
          </span>
          <span>Mis citas</span>
        </button>
        <button type="button" class="dock-btn ${ui.tab === 'apuntar' ? 'on' : ''}" data-action="switch-tab" data-tab="apuntar" ${ui.tab === 'apuntar' ? 'aria-current="page"' : ''}>
          <span class="dock-icon-wrap">${ICONS.plusCircle}</span>
          <span>Apuntar</span>
        </button>
        <button type="button" class="dock-btn ${ui.tab === 'medicacion' ? 'on' : ''}" data-action="switch-tab" data-tab="medicacion" ${ui.tab === 'medicacion' ? 'aria-current="page"' : ''}>
          <span class="dock-icon-wrap">${ICONS.pill}</span>
          <span>Medicación</span>
        </button>
        <button type="button" class="dock-btn ${ui.tab === 'ajustes' ? 'on' : ''}" data-action="switch-tab" data-tab="ajustes" ${ui.tab === 'ajustes' ? 'aria-current="page"' : ''}>
          <span class="dock-icon-wrap">${ICONS.settings}</span>
          <span>Ajustes</span>
        </button>
      </nav>
    </div>
  `;
}

/* Banner comparativo lado a lado si ocurre conflicto de sincronización */
function renderConflictBanner() {
  if (!ui.conflictRemoteState) return '';
  const rem = ui.conflictRemoteState;
  const localTime = new Date(state.updatedAt || Date.now()).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const remTime = new Date(rem.updatedAt || Date.now()).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return `
    <div class="card stack-sm" style="margin-bottom:14px;border-color:var(--warn);" role="alert">
      <div class="bold sm-text" style="color:var(--warn);">${ICONS.alert} Conflicto de sincronización detectado</div>
      <div class="xs-text muted">Se han detectado cambios simultáneos en otro dispositivo. Compara ambas versiones antes de elegir:</div>
      <div class="diff-grid">
        <div class="diff-col">
          <div class="bold">Este dispositivo (${localTime})</div>
          <div class="muted" style="margin-top:4px;">• ${state.members.length} familiares</div>
          <div class="muted">• ${state.appointments.length} citas</div>
          <div class="muted">• ${state.meds.length} medicamentos</div>
        </div>
        <div class="diff-col">
          <div class="bold">Versión remota (${remTime})</div>
          <div class="muted" style="margin-top:4px;">• ${(rem.members || []).length} familiares</div>
          <div class="muted">• ${(rem.appointments || []).length} citas</div>
          <div class="muted">• ${(rem.meds || []).length} medicamentos</div>
        </div>
      </div>
      <div class="datetime-row">
        <button type="button" class="btn btn-secondary btn-sm" data-action="resolve-conflict-local">Mantener local</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="resolve-conflict-remote">Usar remota</button>
      </div>
    </div>
  `;
}
      return {
        renderFooter,
        renderPrivacyPolicy,
        renderDrawer,
        renderGdprConsent,
        renderLogin,
        renderAppLock,
        renderHeader,
        renderApptCard,
        renderCitasView,
        renderApptDetail,
        renderWizardView,
        renderMedicacionView,
        renderAjustesView,
        renderCloudGate,
        renderDock,
        renderConflictBanner
      };
    }
  });
})(window.GaleniaModules || (window.GaleniaModules = {}));