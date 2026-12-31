(function () {
  const { config, storage, crypto: security, utils, platform } = window.GaleniaModules;
  const supabaseBridge = window.GaleniaModules.supabase;

  // La tarjeta sanitaria solo se guarda en este dispositivo: nunca se sube a la familia ni se exporta.
  const stripHealthCard = (member) => {
    if (!member || typeof member !== 'object') return member;
    const { healthCard, ...rest } = member;
    return rest;
  };
  // Al recibir datos de la familia se conserva la tarjeta local de cada miembro (cruce por id).
  const accountKey = () => ((ui.cloudUser && ui.cloudUser.email) || 'sin-cuenta').toLowerCase();
  const withLocalHealthCards = (remoteData, localState) => {
    if (!remoteData || !Array.isArray(remoteData.members)) return remoteData;
    // Tarjetas sanitarias: solo en este dispositivo, guardadas por correo de la cuenta.
    const cards = new Map(Object.entries((localState.localHealthCards || {})[accountKey()] || {}));
    (localState.members || []).forEach(m => { if (m.healthCard) cards.set(m.id, m.healthCard); });
    return { ...remoteData, members: remoteData.members.map(m => (cards.get(m.id) ? { ...m, healthCard: cards.get(m.id) } : m)) };
  };
  const familyCloud = window.GaleniaModules.familyCloud.createFamilyCloud(supabaseBridge?.client, security);
  const {
    APP_VERSION, STORAGE_KEY, CIPHER_KEY, META_KEY,
    CHANNEL_NAME, FAMILY_CODE_MIN, FAMILY_CODE_MAX, CLOUD_PASS_MIN, BACKUP_PASS_MIN, DEBOUNCE_SAVE_MS,
    PRIVACY_VERSION, TERMS_VERSION, MIN_AGE_YEARS,
    MEMBER_COLORS, BLOOD_GROUPS, PREP_OPTIONS, CORE_SPECIALTIES, EXTRA_SPECIALTIES,
    TIME_SLOTS, MONTHS_ES, DAYS_SHORT, ICONS
  } = config;
  const { safeGetStorage, safeSetStorage, safeRemoveStorage, loadMeta, saveMeta } = storage;
  const { saveBlob, shareText } = platform;
  const {
    generateRandomFamilyCode, generateRecoveryCode, generateLongRecoveryCode, resetDeviceKey, encryptWithDeviceKey,
    decryptWithDeviceKey, sha256Hex, randomSaltHex, hashSecretWithSalt, verifySecretHash, encryptPayload, decryptPayload
  } = security;
  const {
    futureDateStr, esc, formatShortDate, parseApptDateTime, isPastAppt, getDaysDiff, getStatusBadge,
    normalizeHexColor, areColorsSimilar
  } = utils;
  const LOCAL_SAVE_BLOCKED_CODE = 'GALENIA_LOCAL_SAVE_BLOCKED';
      let memoryFallback = null;
      let saveDebounceTimer = null;
      let hasUnsyncedLocalChanges = false;
      let lastKnownRemoteUpdatedAt = 0;
      let pendingDialogConfirmFn = null;
      let pendingDialogCancelFn = null;
      let pendingAdminActionFn = null;
      const modalReturnFocus = new Map();
      let drawerReturnFocus = null;
      let appLockTimer = null;
      let calendarSyncInProgress = false;
      let calendarSyncRetryAfter = 0;
      let familySyncTimer = null;
      let familySyncInProgress = false;
      let familySyncAgain = false;
      let applyingFamilySnapshot = false;
      // Cambios locales de la familia pendientes de subir (no se borran al guardar en el dispositivo).
      let familyDirty = false;

      const FOCUSABLE_SELECTOR = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

      function openModal(modal, preferredSelector) {
        if (!modal.classList.contains('open')) modalReturnFocus.set(modal, document.activeElement);
        modal.classList.add('open');
        const preferred = preferredSelector ? modal.querySelector(preferredSelector) : null;
        const firstFocusable = modal.querySelector(FOCUSABLE_SELECTOR);
        const focusTarget = preferred || firstFocusable || modal;
        if (focusTarget === modal) modal.setAttribute('tabindex', '-1');
        focusTarget.focus();
      }

      function closeModal(modal) {
        if (!modal) return;
        modal.classList.remove('open');
        const returnFocus = modalReturnFocus.get(modal);
        modalReturnFocus.delete(modal);
        if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') {
          returnFocus.focus();
        }
      }

      function isVisibleInOverlay(element, overlay) {
        for (let current = element; current && current !== overlay; current = current.parentElement) {
          const style = getComputedStyle(current);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
        }
        return true;
      }

      function topOpenOverlay() {
        const overlays = document.querySelectorAll('.modal-backdrop.open, .drawer-backdrop.open');
        return overlays.length ? overlays[overlays.length - 1] : null;
      }





      /* Custom Modal Dialogs (no native alert() or confirm()) */
      function openDialog({ title, body, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, onConfirm = null, onCancel = null }) {
        pendingDialogConfirmFn = onConfirm;
        pendingDialogCancelFn = onCancel;
        const content = document.getElementById('dialogContent');
        if (!content) return;
        content.innerHTML = `
          <div class="stack-md">
            <div>
              <h2 style="margin:0;font-size:1.12rem;">${esc(title)}</h2>
              <p class="sm-text muted" style="margin:8px 0 0;line-height:1.48;">${esc(body)}</p>
            </div>
            ${onConfirm || onCancel ? `
              <div class="datetime-row">
                <button type="button" class="btn btn-secondary btn-sm" data-action="${onCancel ? 'cancel-dialog' : 'close-dialog'}">${esc(cancelLabel)}</button>
                ${onConfirm ? `<button type="button" class="btn ${danger ? 'btn-danger-soft' : 'btn-primary'} btn-sm" data-action="confirm-dialog">${esc(confirmLabel)}</button>` : ''}
              </div>
            ` : `
              <button type="button" class="btn btn-primary btn-block btn-sm" data-action="close-dialog">Entendido</button>
            `}
          </div>
        `;
        openModal(document.getElementById('dialogModal'), '[data-action="cancel-dialog"], [data-action="close-dialog"]');
      }

      function closeDialog() {
        pendingDialogConfirmFn = null;
        pendingDialogCancelFn = null;
        const m = document.getElementById('dialogModal');
        closeModal(m);
      }

      function openPrivacyPolicy() {
        const modal = document.getElementById('privacyModal');
        const content = document.getElementById('privacyContent');
        if (!modal || !content) return;
        content.innerHTML = renderPrivacyPolicy();
        openModal(modal, '[data-action="close-privacy"]');
      }

      function closePrivacyPolicy() {
        const modal = document.getElementById('privacyModal');
        closeModal(modal);
      }

      function closePinPrompt() {
        pendingAdminActionFn = null;
        const m = document.getElementById('pinPromptModal');
        closeModal(m);
      }

      /* Admin PIN & Recovery Prompt Modal (#pinPromptModal) */
      function requireAdminAuth(actionTitle, actionDescription, onAuthorized) {
        if (!state.adminPinHash || !state.adminPinSalt) {
          onAuthorized();
          return;
        }
        pendingAdminActionFn = onAuthorized;
        const content = document.getElementById('pinPromptContent');
        if (!content) return;
        content.innerHTML = `
          <div class="stack-md">
            <div class="row-wrap">
              <span class="spec-badge" style="width:36px;height:36px;">${ICONS.lock}</span>
              <div>
                <h2 style="margin:0;font-size:1.1rem;">${esc(actionTitle)}</h2>
                <div class="xs-text muted">${esc(actionDescription)}</div>
              </div>
            </div>

            <form id="adminVerifyForm" class="stack-sm">
              <div class="field">
                <label class="field-label" for="adminPinCheckInput">PIN de administrador (6 dígitos)</label>
                <input id="adminPinCheckInput" class="input-box bold" type="password" inputmode="numeric" maxlength="6" placeholder="••••••" style="letter-spacing:0.3em;text-align:center;" autocomplete="off" />
              </div>

              <div id="adminVerifyError" class="conflict-banner" style="display:none;" role="alert"></div>

              <div class="datetime-row">
                <button type="button" class="btn btn-secondary btn-sm" data-action="close-pin-prompt">Cancelar</button>
                <button type="submit" class="btn btn-primary btn-sm">Autorizar</button>
              </div>
            </form>

            <div style="padding-top:10px;border-top:1px solid var(--border);text-align:center;">
              <button type="button" class="xs-text bold" style="color:var(--primary);" data-action="toggle-recovery-box">
                ¿Olvidaste el PIN?
              </button>
              <div id="adminRecoveryBox" class="stack-sm" style="display:none;margin-top:10px;text-align:left;">
                <div class="field">
                  <label class="field-label xs-text" for="adminRecoveryInput">Clave de recuperación (REC-XXXX-XXXX)</label>
                  <input id="adminRecoveryInput" class="input-box bold" type="text" placeholder="REC-XXXX-XXXX" style="text-transform:uppercase;letter-spacing:0.06em;" />
                </div>
                <div class="field">
                  <label class="field-label xs-text" for="adminRecoveryNewPinInput">Nuevo PIN de 6 dígitos</label>
                  <input id="adminRecoveryNewPinInput" class="input-box bold" type="password" inputmode="numeric" maxlength="6" placeholder="••••••" style="letter-spacing:0.25em;text-align:center;" />
                </div>
                <button type="button" class="btn btn-primary btn-sm btn-block" data-action="verify-recovery-code">
                  Restablecer PIN y continuar
                </button>
              </div>
            </div>
          </div>
        `;
        openModal(document.getElementById('pinPromptModal'), '#adminPinCheckInput');
      }

      function defaultState() {
        const meta = loadMeta();
        return {
          loggedIn: !!meta.loggedIn,
          onboarded: !!meta.onboarded,
          gdprAccepted: !!meta.gdprAccepted,
          gdprAcceptedAt: '',
         gdprPrivacyVersion: meta.privacyAcceptedVersion || '',
         gdprTermsVersion: meta.termsAcceptedVersion || '',
          familyCode: generateRandomFamilyCode(),
          appLockEnabled: !!meta.appLockEnabled,
         biometricEnabled: !!meta.biometricEnabled,
          darkMode: !!meta.darkMode,
          fontScale: meta.fontScale || 'normal',
          privacy: false,
          simpleReadOnlyMode: false,
          adminPinHash: '',
          adminPinSalt: '',
          adminRecoveryHash: '',
          adminRecoverySalt: '',
          memberAssignments: {},
          localHealthCards: {},
          cloudFamiliesCache: [],
          lastCloudFamilyId: '',
          activeFamilyId: '',
          activeFamilyName: '',
          updatedAt: Date.now(),
          members: [],
          customSpecialties: [],
          savedCenters: [],
          savedDoctors: [],
          savedRooms: [],
          appointments: [],
          calendarSyncEnabled: false,
          calendarSyncCalendarId: '',
          calendarSyncCalendarName: '',
          calendarSyncCalendarLabel: '',
          meds: [],
          vaccines: [],
          auditLog: []
        };
      }

      /* Synchronous initial state load so render() executes immediately without blocking */
      function loadInitialStateSync() {
        const meta = loadMeta();
        try {
          const raw = safeGetStorage(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.members)) {
              const merged = Object.assign(defaultState(), parsed);
              if (meta.onboarded) merged.onboarded = true;
              if (meta.gdprAccepted) merged.gdprAccepted = true;
              merged.appLockEnabled = !!meta.appLockEnabled;
              merged.biometricEnabled = !!meta.biometricEnabled;
              if (typeof parsed.loggedIn === 'boolean') merged.loggedIn = parsed.loggedIn;
              return merged;
            }
          }
        } catch (e) {}
        return defaultState();
      }

      let state = loadInitialStateSync();

      let ui = {
        tab: 'citas',
        filterPerson: 'all',
        statusTab: 'proximas',
        searchQuery: '',
        expandedMedicalId: null,
        expandedDoctorPersonId: null,
        doctorListLimits: {},
        selectedApptId: null,
        cipMemberId: '',
        confirmApptId: null,
        confirmSeconds: 10,
        confirmTimer: null,
        confirmFrame: null,
        confirmStartedAt: null,
        wizardStep: 1,
        wizardEditId: null,
        wizardData: null,
        otherSpecMode: false,
        otherCustomText: '',
        newDocText: '',
        newQuestionText: '',
        specSearchInput: '',
        accKeyOpen: false,
        accSpecsOpen: false,
        accCentersOpen: false,
        accCloudOpen: false,
        accMembersOpen: state.members.length === 0,
        accSecurityOpen: false,
        accBackupOpen: false,
        accProOpen: false,
        proPlanPreview: 'anual',
        accPwaOpen: false,
        newMemberName: '',
        newMemberEmail: '',
        newMemberBlood: 'A+',
        newMemberHealthCard: '',
        newMemberAllergies: '',
        newMemberColor: MEMBER_COLORS[0].hex,
        newMemberColorChosen: false,
        expandedMemberId: null,
        loginError: '',
        isLocked: !!state.appLockEnabled,
        lockReady: !state.appLockEnabled,
        appLockError: '',
        appLockAttempts: 0,
        appLockRetryAt: 0,
        newPinInput: '',
        generatedRecoveryCode: '',
        showRecoveryPanel: false,
        settingsRecoveryCodeInput: '',
        settingsRecoveryNewPinInput: '',
        settingsRecoveryError: '',
        availableCalendars: [],
        calendarLoadError: '',
        backupPassphrase: '',
        backupConfirmPassphrase: '',
        cloudPassphrase: '',
        cloudShowPassphrase: false,
        cloudRecoveryCode: '',
        cloudRecoverOpen: false,
        cloudMembers: [],
        cloudSections: {},
        showNameForm: false,
        cloudLastJoinCode: '',
        apptListLimit: 8,
        apptListKey: '',
        cloudInvites: [],
        cloudConfigured: !!supabaseBridge?.configured,
        cloudConfigError: supabaseBridge?.configurationError || '',
        cloudUser: null,
        cloudPasswordRecovery: false,
        cloudFamilies: [],
        cloudSelectedFamilyId: state.activeFamilyId || '',
        cloudActiveRole: '',
        cloudUnlocked: false,
        cloudBusy: false,
        cloudMessage: '',
        cloudError: supabaseBridge?.configurationError || '',
        cloudPassphraseInput: '',
        cloudFamilyNameInput: '',
        cloudEmailCooldownUntil: 0,
        cloudEmailCooldownMessage: '',
        cloudInviteEmailInput: '',
        cloudInviteTokenInput: '',
        cloudLastInviteToken: '',
        cloudConflictRevision: 0,
        pinSetupError: '',
        showPinSetup: false,
        deviceEncrypted: false,
        localVaultUnreadable: false,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        familyHashShort: '',
        syncStatusText: 'Local',
        saveStatusText: '',
        syncToastText: '',
        storageWarning: '',
        conflictRemoteState: null,
        deferredInstallPrompt: null,
        isStandalone: (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || !!window.navigator.standalone
      };

      const supabaseClient = supabaseBridge?.client || null;

      // Solo lectura: el rol «viewer» no puede guardar cambios en la familia abierta.
      function isReadOnlyFamilyView() {
        return !!state.activeFamilyId && ui.cloudUnlocked && ui.cloudActiveRole === 'viewer';
      }

      // Registra el consentimiento en el servidor una vez por cuenta y dispositivo,
      // también cuando la persona aceptó antes de tener sesión iniciada.
      async function ensureServerConsent() {
        if (!state.gdprAccepted || !ui.cloudUser) return;
        if (state.gdprServerRecordedFor === ui.cloudUser.id) return;
        try {
          await familyCloud.recordConsent(PRIVACY_VERSION, TERMS_VERSION, !!state.gdprAgeConfirmedAt, MIN_AGE_YEARS);
          state.gdprServerRecordedFor = ui.cloudUser.id;
          await saveState();
        } catch (error) {
          // Se reintenta en la siguiente sesión; no bloquea el uso de la app.
          console.warn('No se pudo registrar el consentimiento:', error?.message || error);
        }
      }

      async function refreshCloudFamilies() {
        if (!supabaseClient || !ui.cloudUser) {
          ui.cloudFamilies = [];
          return [];
        }
        await ensureServerConsent();
        const families = await familyCloud.listFamilies();
        ui.cloudFamilies = families;
        // Guardamos la lista y la última familia elegida para que aparezcan al abrir la app.
        state.cloudFamiliesCache = families.map(f => ({ id: f.id, name: f.name, role: f.role }));
        if (!families.some(family => family.id === ui.cloudSelectedFamilyId)) {
          const remembered = families.some(family => family.id === state.lastCloudFamilyId) ? state.lastCloudFamilyId : '';
          ui.cloudSelectedFamilyId = families.some(family => family.id === state.activeFamilyId)
            ? state.activeFamilyId
            : (remembered || families[0]?.id || '');
        }
        saveState();
        return families;
      }

      async function initializeCloudAccount() {
        if (!supabaseClient) return;
        try {
          const { data, error } = await supabaseClient.auth.getSession();
          if (error) throw error;
          ui.cloudUser = data.session?.user || null;
          // Muestra de inmediato las familias guardadas; luego se sincronizan con el servidor.
          if (ui.cloudUser && !ui.cloudFamilies.length && state.cloudFamiliesCache && state.cloudFamiliesCache.length) {
            ui.cloudFamilies = state.cloudFamiliesCache.slice();
            ui.cloudSelectedFamilyId = state.lastCloudFamilyId || ui.cloudFamilies[0].id;
          }
          ui.cloudPasswordRecovery = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
          if (ui.cloudUser) await refreshCloudFamilies();
          renderPreservingFocus();
          supabaseClient.auth.onAuthStateChange((event, session) => {
            setTimeout(async () => {
              const nextUser = session?.user || null;
              if (ui.cloudUser?.id !== nextUser?.id) {
                lockCloudFamily();
                ui.cloudLastInviteToken = '';
                if (event !== 'PASSWORD_RECOVERY') ui.cloudPasswordRecovery = false;
              }
              if (event === 'PASSWORD_RECOVERY') ui.cloudPasswordRecovery = true;
              if (event === 'SIGNED_OUT') ui.cloudPasswordRecovery = false;
              ui.cloudUser = nextUser;
              if (!ui.cloudUser) {
                ui.cloudFamilies = [];
              } else if (ui.cloudPasswordRecovery) {
                ui.cloudFamilies = [];
              } else {
                try {
                  await refreshCloudFamilies();
                  ui.cloudError = '';
                } catch (error) {
                  ui.cloudError = error.message || 'No se pudieron cargar las familias.';
                }
              }
              renderPreservingFocus();
            }, 0);
          });
        } catch (error) {
          ui.cloudError = error.message || 'No se pudo iniciar la sesión de Supabase.';
          console.error('Galenia no pudo iniciar Supabase Auth.', error);
          renderPreservingFocus();
        }
      }

      async function signUpCloudAccount(email, password) {
        if (!supabaseClient) throw new Error(supabaseBridge?.configurationError || 'Configura Supabase antes de crear una cuenta.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Introduce un correo válido.');
        if (password.length < 12) throw new Error('La contraseña de la cuenta debe tener al menos 12 caracteres.');
        const { data, error } = await supabaseClient.auth.signUp({
          email: email.trim().toLowerCase(),
          password
        });
        if (error) throw error;
        ui.cloudUser = data.user && data.session ? data.user : null;
        ui.cloudMessage = data.session
          ? 'Cuenta creada e iniciada. Crea una familia o acepta una invitación.'
          : 'Cuenta creada. Confirma el correo que te envió Supabase y luego inicia sesión.';
        if (ui.cloudUser) await refreshCloudFamilies();
      }

      async function signInCloudAccount(email, password) {
        if (!supabaseClient) throw new Error(supabaseBridge?.configurationError || 'Configura Supabase antes de iniciar sesión.');
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password
        });
        if (error) throw error;
        ui.cloudUser = data.user;
        ui.cloudMessage = 'Sesión iniciada. Elige una familia o crea una nueva.';
        await refreshCloudFamilies();
      }

      async function signInWithGoogleAccount() {
        if (!supabaseClient) throw new Error(supabaseBridge?.configurationError || 'Configura Supabase antes de iniciar sesión.');
        if (window.GaleniaPlatform && window.GaleniaPlatform.isNative) {
          throw new Error('El inicio con Google en la app instalada todavía no está disponible. Usa la versión web o tu correo.');
        }
        const { data, error } = await supabaseClient.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin + window.location.pathname,
            queryParams: { prompt: 'select_account' }
          }
        });
        if (error) throw error;
        ui.cloudMessage = 'Redirigiendo a Google…';
        if (data && data.url) window.location.assign(data.url);
      }

      async function sendCloudPasswordReset(email) {
        if (!supabaseClient) throw new Error(supabaseBridge?.configurationError || 'Configura Supabase antes de recuperar la contraseña.');
        const cleanEmail = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          throw new Error('Introduce el correo de la cuenta para enviar el enlace de recuperación.');
        }
        const { error } = await supabaseClient.auth.resetPasswordForEmail(cleanEmail);
        if (error) throw error;
        ui.cloudMessage = 'Si existe una cuenta con ese correo, Supabase enviará un enlace para cambiar la contraseña.';
      }

      async function completeCloudPasswordRecovery(password, repeatedPassword) {
        if (!supabaseClient || !ui.cloudPasswordRecovery) {
          throw new Error('Abre primero el enlace de recuperación que te envió Supabase.');
        }
        if (password.length < 12) throw new Error('La contraseña nueva debe tener al menos 12 caracteres.');
        if (password !== repeatedPassword) throw new Error('Las contraseñas no coinciden.');
        const { data, error } = await supabaseClient.auth.updateUser({ password });
        if (error) throw error;
        ui.cloudPasswordRecovery = false;
        ui.cloudUser = data.user || ui.cloudUser;
        await refreshCloudFamilies();
        ui.cloudMessage = 'Contraseña actualizada. Ya puedes continuar con tu cuenta.';
      }

      async function signOutCloudAccount() {
        if (!supabaseClient) throw new Error('Supabase no está configurado.');
        await flushPendingSave();
        if (familyCloud.getActiveFamily().familyId) {
          if (familySyncInProgress) throw new Error('Espera a que termine la sincronización antes de cerrar sesión.');
          await syncActiveFamilyNow();
        }
        const { error } = await supabaseClient.auth.signOut();
        if (error) throw error;
        familyCloud.clearActiveFamily();
        ui.cloudUnlocked = false;
        ui.cloudPassphrase = '';
        ui.cloudActiveRole = '';
        ui.cloudFamilies = [];
        ui.cloudSelectedFamilyId = '';
        state.cloudFamiliesCache = [];
        ui.cloudLastInviteToken = '';
        ui.syncStatusText = 'Local';
        state.activeFamilyId = '';
        state.activeFamilyName = '';
        state.familyKeys = {};
        state.members = [];
        state.appointments = [];
        state.meds = [];
        state.vaccines = [];
        state.customSpecialties = [];
        state.auditLog = [];
        applyingFamilySnapshot = true;
        try {
          await saveState();
        } finally {
          applyingFamilySnapshot = false;
        }
        ui.cloudMessage = 'Sesión cerrada y datos familiares retirados de este dispositivo.';
      }

      // Frases de cifrado de las familias abiertas en este dispositivo. Viven dentro del estado local,
      // que ya va cifrado con la clave del dispositivo; nunca se suben a Supabase ni se exportan.
      function storedFamilyKey(familyId) {
        return familyId && state.familyKeys ? (state.familyKeys[familyId] || '') : '';
      }

      function rememberFamilyKey(familyId, passphrase) {
        if (!familyId || !passphrase) return;
        state.familyKeys = Object.assign({}, state.familyKeys || {}, { [familyId]: passphrase });
      }

      function forgetFamilyKey(familyId) {
        if (!familyId || !state.familyKeys || !state.familyKeys[familyId]) return;
        const next = Object.assign({}, state.familyKeys);
        delete next[familyId];
        state.familyKeys = next;
      }

      // Abre sola la familia guardada en este dispositivo, sin pedir la frase otra vez.
      async function autoOpenStoredFamily() {
        if (ui.cloudAutoOpening || ui.cloudAutoOpenFailed || ui.cloudUnlocked) return;
        const key = storedFamilyKey(state.activeFamilyId);
        if (!ui.cloudUser || !key) return;
        ui.cloudAutoOpening = true;
        try {
          if (!ui.cloudFamilies.length && state.cloudFamiliesCache && state.cloudFamiliesCache.length) {
            ui.cloudFamilies = state.cloudFamiliesCache.slice();
            ui.cloudSelectedFamilyId = state.lastCloudFamilyId || ui.cloudFamilies[0].id;
          }
          if (!ui.cloudFamilies.length) await refreshCloudFamilies();
          await openCloudFamily(state.activeFamilyId, key);
        } catch (error) {
          ui.cloudAutoOpenFailed = true;
          ui.cloudError = error.message || 'No se pudo abrir la familia guardada.';
        } finally {
          ui.cloudAutoOpening = false;
          renderPreservingFocus();
        }
      }

      async function createCloudFamily(name, passphrase) {
        if (!ui.cloudUser) throw new Error('Inicia sesión antes de crear una familia.');
        if (!window.crypto || !window.crypto.subtle) throw new Error('El cifrado seguro no está disponible en este dispositivo.');
        const activeFamilyId = familyCloud.getActiveFamily().familyId;
        if (state.activeFamilyId && !activeFamilyId) {
          throw new Error('Abre la familia guardada en este dispositivo o cierra la sesión para retirar sus datos antes de crear otra.');
        }
        await flushPendingSave();
        if (activeFamilyId) {
          if (familySyncInProgress) throw new Error('Espera a que termine la sincronización antes de crear otra familia.');
          await syncActiveFamilyNow();
        }
        const startsEmpty = !!activeFamilyId;
        const familyState = startsEmpty
          ? Object.assign({}, state, {
            members: [],
            customSpecialties: [],
          savedCenters: [],
          savedDoctors: [],
          savedRooms: [],
            appointments: [],
            meds: [],
            vaccines: [],
            auditLog: []
          })
          : state;
        const family = await familyCloud.createFamily(name, passphrase, familyState);
        state = Object.assign(defaultState(), state, familyState, {
          activeFamilyId: family.id,
          activeFamilyName: family.name
        });
        ui.cloudSelectedFamilyId = family.id;
        ui.cloudActiveRole = family.role;
        ui.cloudPassphrase = passphrase;
        rememberFamilyKey(family.id, passphrase);
        ui.cloudUnlocked = true;
        ui.cloudPassphraseInput = '';
        ui.selectedApptId = null;
        ui.conflictRemoteState = null;
        ui.cloudConflictRevision = 0;
        ui.cloudMessage = startsEmpty
          ? `Familia «${family.name}» creada vacía. La otra familia conserva sus datos por separado.`
          : `Familia «${family.name}» creada con los datos locales confirmados. Guarda su contraseña de la familia en un lugar seguro.`;
        ui.syncStatusText = 'Sincronizado · revisión 1';
        try {
          await createRecoveryCode();
        } catch (error) {
          console.error('Galenia no pudo crear la clave de recuperación.', error);
          ui.cloudError = 'La familia se creó, pero no se pudo generar la clave de recuperación. Créala desde Seguridad.';
        }
        await refreshCloudFamilies();
        applyingFamilySnapshot = true;
        try {
          await saveState();
        } finally {
          applyingFamilySnapshot = false;
        }
      }

      async function openCloudFamily(familyId, passphrase) {
        if (!ui.cloudUser) throw new Error('Inicia sesión antes de abrir una familia.');
        await flushPendingSave();
        const selected = ui.cloudFamilies.find(family => family.id === familyId);
        if (!selected) throw new Error('No tienes acceso a la familia seleccionada.');
        const currentFamily = familyCloud.getActiveFamily();
        if (currentFamily.familyId && currentFamily.familyId !== familyId) {
          if (familySyncInProgress) throw new Error('Espera a que termine la sincronización antes de cambiar de familia.');
          await syncActiveFamilyNow();
        }
        const loaded = await familyCloud.loadFamily(familyId, passphrase, selected.role);
        state = Object.assign(defaultState(), state, withLocalHealthCards(loaded.familyData, state), {
          activeFamilyId: familyId,
          activeFamilyName: selected.name,
          updatedAt: Date.now()
        });
        ui.cloudSelectedFamilyId = familyId;
        ui.cloudActiveRole = selected.role;
        ui.cloudPassphrase = passphrase;
        rememberFamilyKey(familyId, passphrase);
        ui.cloudAutoOpenFailed = false;
        refreshFamilyMembers().catch(() => {});
        ui.cloudPassphraseInput = '';
        ui.cloudUnlocked = true;
        ui.cloudError = '';
        ui.cloudMessage = `Familia «${selected.name}» abierta y descifrada en este dispositivo.`;
        ui.syncStatusText = `Sincronizado · revisión ${loaded.revision}`;
        ui.conflictRemoteState = null;
        ui.cloudConflictRevision = 0;
        ui.selectedApptId = null;
        applyingFamilySnapshot = true;
        try {
          await saveState();
        } finally {
          applyingFamilySnapshot = false;
        }
      }

      async function acceptCloudInvite(token) {
        if (!ui.cloudUser) throw new Error('Inicia sesión con el correo al que enviaron la invitación.');
        const familyId = await familyCloud.acceptInvite(token);
        await refreshCloudFamilies();
        ui.cloudSelectedFamilyId = familyId;
        ui.cloudInviteTokenInput = '';
        ui.cloudMessage = 'Invitación aceptada. Selecciona la familia e introduce su contraseña de la familia.';

      }

      // Quita de este dispositivo los datos de una familia que ya no es tuya (al salir o al ser eliminada).
      function clearFamilyContentLocally() {
        forgetFamilyKey(state.activeFamilyId);
        const keptCards = Object.assign({}, state.localHealthCards || {});
        const key = accountKey();
        const mine = Object.assign({}, keptCards[key] || {});
        (state.members || []).forEach(m => { if (m.healthCard) mine[m.id] = m.healthCard; });
        keptCards[key] = mine;
        state.localHealthCards = keptCards;
        state.members = [];
        state.appointments = [];
        state.meds = [];
        state.vaccines = [];
        state.customSpecialties = [];
        state.savedCenters = [];
        state.savedDoctors = [];
        state.savedRooms = [];
        state.auditLog = [];
        state.activeFamilyId = '';
        state.activeFamilyName = '';
        ui.selectedApptId = null;
        familyDirty = false;
      }

      async function deleteFamilyWithPassphrase(familyId, passphrase) {
        const selected = ui.cloudFamilies.find(f => f.id === familyId);
        if (!selected || selected.role !== 'owner') throw new Error('Solo quien creó la familia puede eliminarla.');
        if (state.activeFamilyId && state.activeFamilyId !== familyId) {
          throw new Error('Cierra primero la familia que tienes abierta y vuelve a intentarlo.');
        }
        // Comprueba la contraseña descifrando la familia antes de borrarla.
        await familyCloud.loadFamily(familyId, passphrase, 'owner');
        await familyCloud.deleteActiveFamily();
        forgetFamilyKey(familyId);
        if (state.activeFamilyId === familyId) clearFamilyContentLocally();
        ui.cloudUnlocked = false;
        ui.cloudPassphrase = '';
        ui.cloudActiveRole = '';
        ui.cloudSelectedFamilyId = '';
        ui.cloudFamilies = await familyCloud.listFamilies();
        await saveState();
      }

      async function deleteCloudFamily() {
        await familyCloud.deleteActiveFamily();
        clearFamilyContentLocally();
        ui.cloudUnlocked = false;
        ui.cloudPassphrase = '';
        ui.cloudActiveRole = '';
        ui.cloudFamilies = await familyCloud.listFamilies();
        await saveState();
      }

      async function leaveCloudFamily() {
        await familyCloud.leaveActiveFamily();
        clearFamilyContentLocally();
        ui.cloudUnlocked = false;
        ui.cloudPassphrase = '';
        ui.cloudActiveRole = '';
        ui.cloudFamilies = await familyCloud.listFamilies();
        await saveState();
      }

      async function recordGdprConsent() {
        if (ui.cloudUser) {
          await familyCloud.recordConsent(PRIVACY_VERSION, TERMS_VERSION, !!state.gdprAgeConfirmedAt, MIN_AGE_YEARS);
        }
      }

      async function deleteCloudAccount() {
        await familyCloud.deleteAccount();
        ui.cloudUser = null;
        ui.cloudUnlocked = false;
        ui.cloudFamilies = [];
        ui.cloudSelectedFamilyId = '';
        ui.cloudPassphrase = '';
        ui.cloudActiveRole = '';
      }

      async function refreshFamilyMembers() {
        if (!ui.cloudUnlocked || !state.activeFamilyId) {
          ui.cloudMembers = [];
          ui.cloudInvites = [];
          return;
        }
        ui.cloudMembers = await familyCloud.listMembers(state.activeFamilyId);
        ui.cloudInvites = ui.cloudActiveRole === 'owner' ? await familyCloud.listPendingInvites(state.activeFamilyId) : [];
      }

      async function removeCloudMember(userId) {
        if (ui.cloudActiveRole !== 'owner') throw new Error('Solo quien creó la familia puede quitar miembros.');
        await familyCloud.removeMember(state.activeFamilyId, userId);
        await refreshFamilyMembers();
        ui.cloudMessage = 'Miembro retirado. Lo que ya tenga descargado en su dispositivo no se borra: cambia la contraseña de la familia para que no pueda leer cambios nuevos.';
      }

      async function cancelCloudInvite(inviteId) {
        await familyCloud.cancelInvite(inviteId);
        await refreshFamilyMembers();
        ui.cloudMessage = 'Invitación cancelada.';
      }

      async function updateProfileName(name) {
        if (!supabaseClient || !ui.cloudUser) throw new Error('Inicia sesión para cambiar tu nombre.');
        const clean = String(name || '').trim();
        if (!clean || clean.length > 60) throw new Error('El nombre debe tener entre 1 y 60 caracteres.');
        const { data, error } = await supabaseClient.auth.updateUser({ data: { full_name: clean } });
        if (error) throw error;
        ui.cloudUser = data.user || ui.cloudUser;
        ui.cloudMessage = 'Nombre actualizado.';
      }

      function setMyMemberForFamily(memberId) {
        const userId = ui.cloudUser && ui.cloudUser.id;
        if (!userId || !state.activeFamilyId) return;
        // Se guarda dentro de la familia cifrada: lo ven tus otros dispositivos.
        state.memberAssignments = Object.assign({}, state.memberAssignments || {}, { [userId]: memberId || '' });
        ui.cloudMessage = memberId ? 'Perfil de familiar guardado.' : 'Perfil de familiar quitado.';
      }

      function saveRecoveryFile(code, label = 'Clave de recuperación de familia') {
        if (!code) return;
        const text = 'Galenia · ' + label + '\n\n' + code + '\n\nGuárdala en un lugar seguro. Sin ella y sin la contraseña de la familia no se puede recuperar.\n';
        const blob = new Blob([text], { type: 'text/plain' });
        const filename = 'clave-recuperacion-galenia.txt';
        if (platform && platform.isNative && platform.shareFile) {
          platform.shareFile({ blob, filename, title: 'Clave de recuperación' }).catch(() => {});
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      async function createRecoveryCode() {
        const code = generateLongRecoveryCode();
        await familyCloud.saveRecoveryEnvelope(code);
        ui.cloudRecoveryCode = code;
        ui.cloudMessage = 'Clave de recuperación creada. Guárdala ahora: se oculta en un minuto.';
        clearTimeout(ui.recoveryTimer);
        ui.recoveryTimer = setTimeout(() => {
          if (ui.cloudRecoveryCode === code) {
            ui.cloudRecoveryCode = '';
            render();
          }
        }, 60000);
        return code;
      }

      async function recoverFamilyWithCode(familyId, recoveryCode) {
        const passphrase = await familyCloud.recoverPassphrase(familyId, recoveryCode);
        ui.cloudRecoverOpen = false;
        await openCloudFamily(familyId, passphrase);
        ui.cloudMessage = 'Familia recuperada con la clave de recuperación. Se ha guardado en este dispositivo.';
      }

      async function changeFamilyPassphrase(newPassphrase) {
        await familyCloud.changePassphrase(newPassphrase, state);
        ui.cloudRecoveryCode = '';
        familyDirty = false;
        ui.cloudPassphrase = newPassphrase.trim();
        rememberFamilyKey(state.activeFamilyId, newPassphrase.trim());
        ui.cloudShowPassphrase = false;
        ui.syncStatusText = `Sincronizado · revisión ${familyCloud.getActiveFamily().revision}`;
        ui.cloudMessage = 'Contraseña de la familia cambiada. La clave de recuperación anterior ya no sirve: crea una nueva. Comparte la contraseña nueva solo con quien deba seguir dentro.';
      }

      async function createCloudJoinCode() {
        if (ui.cloudActiveRole !== 'owner') throw new Error('Solo quien creó la familia puede generar el código.');
        ui.cloudLastJoinCode = await familyCloud.createJoinCode(state.activeFamilyId);
        ui.cloudMessage = 'Código generado. Quien lo tenga puede unirse, pero necesita la contraseña de la familia para abrir la familia. Si se filtra, genera uno nuevo.';
      }

      async function joinCloudFamilyWithCode(code) {
        const familyId = await familyCloud.joinWithCode(code);
        ui.cloudFamilies = await familyCloud.listFamilies();
        ui.cloudSelectedFamilyId = familyId;
        ui.cloudMessage = 'Te has unido a la familia. Ábrela con su contraseña de la familia.';
      }

      async function createCloudInvite(email, role = 'member') {
        if (!state.activeFamilyId || !ui.cloudUnlocked) throw new Error('Abre primero la familia que quieres compartir.');
        if (ui.cloudActiveRole !== 'owner') throw new Error('Solo quien creó la familia puede invitar a personas.');
        const token = await familyCloud.createInvite(state.activeFamilyId, email, role);
        ui.cloudLastInviteToken = token;
        ui.cloudLastInviteEmail = email.trim().toLowerCase();
        ui.cloudMessage = 'Invitación creada y válida durante 7 días. Envía el código a la persona indicada; la app no envía correos automáticamente.';
      }

      async function syncActiveFamilyNow(forcePush = false) {
        if (!ui.cloudUnlocked || !familyCloud.getActiveFamily().familyId) return false;
        if (!ui.isOnline) throw new Error('No hay conexión. Los cambios siguen guardados localmente.');
        if (familySyncInProgress) {
          familySyncAgain = true;
          return false;
        }
        const hasLocalChanges = forcePush || familyDirty || !!familySyncTimer || hasUnsyncedLocalChanges || !!saveDebounceTimer;
        if (familySyncTimer) {
          clearTimeout(familySyncTimer);
          familySyncTimer = null;
        }
        familySyncInProgress = true;
        ui.syncStatusText = hasLocalChanges ? 'Subiendo cambios…' : 'Comprobando familia…';
        try {
          if (!hasLocalChanges) {
            const remote = await familyCloud.pullFamilyState();
            if (remote) {
              await applyFamilySnapshot(remote, 'Cambios recibidos desde Supabase.');
            } else {
              ui.cloudMessage = 'La familia ya está actualizada.';
              ui.syncStatusText = `Sincronizado · revisión ${familyCloud.getActiveFamily().revision}`;
            }
            return true;
          }
          familyDirty = false;
          const nextRevision = await familyCloud.saveFamilyState(state);
          ui.cloudError = '';
          ui.cloudMessage = 'Cambios familiares sincronizados.';
          ui.syncStatusText = `Sincronizado · revisión ${nextRevision}`;
          return true;
        } catch (error) {
          familyDirty = true;
          if (error.code === '40001') {
            const remote = await familyCloud.pullFamilyState();
            if (remote) {
              ui.cloudConflictRevision = remote.revision;
              ui.conflictRemoteState = Object.assign({}, state, withLocalHealthCards(remote.familyData, state), {
                activeFamilyId: state.activeFamilyId,
                activeFamilyName: state.activeFamilyName,
                updatedAt: Date.now()
              });
              ui.cloudError = 'Otra persona guardó cambios. Elige qué versión conservar antes de seguir.';
            }
          }
          throw error;
        } finally {
          familySyncInProgress = false;
          renderPreservingFocus();
          if (familySyncAgain) {
            familySyncAgain = false;
            scheduleFamilyCloudSync();
          }
        }
      }

      async function applyFamilySnapshot(remote, message) {
        await familyCloud.setRevision(remote.revision);
        familyDirty = false;
        state = Object.assign(defaultState(), state, withLocalHealthCards(remote.familyData, state), {
          activeFamilyId: state.activeFamilyId,
          activeFamilyName: state.activeFamilyName,
          updatedAt: Date.now()
        });
        applyingFamilySnapshot = true;
        try {
          await saveState();
        } finally {
          applyingFamilySnapshot = false;
        }
        ui.cloudMessage = message;
        ui.syncStatusText = `Sincronizado · revisión ${remote.revision}`;
        ui.conflictRemoteState = null;
        ui.cloudConflictRevision = 0;
        renderPreservingFocus();
      }

      function scheduleFamilyCloudSync() {
        if (!ui.cloudUnlocked || applyingFamilySnapshot || !familyCloud.getActiveFamily().familyId) return;
        familyDirty = true;
        if (familySyncTimer) clearTimeout(familySyncTimer);
        familySyncTimer = setTimeout(() => {
          familySyncTimer = null;
          syncActiveFamilyNow().catch(error => {
            ui.cloudError = error.message || 'No se pudieron sincronizar los cambios familiares.';
            ui.syncStatusText = 'Error de sincronización';
            console.error('Galenia no pudo sincronizar la bóveda familiar.', error);
            renderPreservingFocus();
          });
        }, DEBOUNCE_SAVE_MS);
      }

      function lockCloudFamily() {
        if (familySyncTimer) {
          clearTimeout(familySyncTimer);
          familySyncTimer = null;
        }
        familyCloud.clearActiveFamily();
        familyDirty = false;
        ui.cloudUnlocked = false;
        ui.cloudPassphrase = '';
        ui.cloudShowPassphrase = false;
        ui.cloudLastJoinCode = '';
        ui.cloudActiveRole = '';
        ui.cloudAutoOpenFailed = false;
      }

      async function pollFamilyCloud() {
        if (!ui.cloudUnlocked || !ui.isOnline || !familyCloud.getActiveFamily().familyId
          || familySyncInProgress || familySyncTimer || ui.conflictRemoteState) return;
        try {
          if (familyDirty) {
            // Subir primero los cambios pendientes (también reintenta tras volver la conexión).
            await syncActiveFamilyNow();
            return;
          }
          const remote = await familyCloud.pullFamilyState();
          if (!remote) return;
          if (hasUnsyncedLocalChanges || saveDebounceTimer) {
            ui.cloudConflictRevision = remote.revision;
            ui.conflictRemoteState = Object.assign({}, state, withLocalHealthCards(remote.familyData, state), {
              activeFamilyId: state.activeFamilyId,
              activeFamilyName: state.activeFamilyName,
              updatedAt: Date.now()
            });
            ui.cloudError = 'Otra persona guardó cambios. Elige qué versión conservar antes de seguir.';
            renderPreservingFocus();
            return;
          }
          await applyFamilySnapshot(remote, 'Se recibieron cambios de otro dispositivo.');
          showSyncToast('Familia actualizada desde otro dispositivo');
        } catch (error) {
          ui.cloudError = error.message || 'No se pudieron comprobar los cambios de la familia.';
          console.error('Galenia no pudo consultar la bóveda familiar.', error);
          renderPreservingFocus();
        }
      }

      async function resolveFamilyConflictLocal() {
        if (!ui.cloudConflictRevision) return;
        await familyCloud.setRevision(ui.cloudConflictRevision);
        ui.cloudConflictRevision = 0;
        ui.conflictRemoteState = null;
        await syncActiveFamilyNow(true);
        ui.cloudError = '';
        showSyncToast('Se ha guardado la versión de este dispositivo');
      }

      async function resolveFamilyConflictRemote() {
        if (!ui.conflictRemoteState || !ui.cloudConflictRevision) return;
        const remote = ui.conflictRemoteState;
        await familyCloud.setRevision(ui.cloudConflictRevision);
        state = Object.assign(defaultState(), state, remote, {
          activeFamilyId: state.activeFamilyId,
          activeFamilyName: state.activeFamilyName,
          updatedAt: Date.now()
        });
        ui.cloudConflictRevision = 0;
        ui.conflictRemoteState = null;
        applyingFamilySnapshot = true;
        try {
          await saveState();
        } finally {
          applyingFamilySnapshot = false;
        }
        ui.cloudError = '';
        ui.cloudMessage = 'Se ha aplicado la versión de Supabase.';
        showSyncToast('Versión remota aplicada');
      }

      /* Background hydration for IndexedDB encrypted vault (never blocks initial render) */
      async function hydrateEncryptedVaultAsync() {
        try {
          const cipherStr = safeGetStorage(CIPHER_KEY);
          if (cipherStr) {
            let plain = null;
            try {
              plain = await decryptWithDeviceKey(cipherStr);
            } catch (decryptError) {
              plain = null;
            }
            if (!plain) {
              ui.localVaultUnreadable = true;
              ui.deviceEncrypted = false;
              ui.syncStatusText = 'Local';
              ui.lockReady = true;
              ui.storageWarning = 'El almacén cifrado de este dispositivo no se puede leer. Galenia no guardará cambios encima para no perder datos. Restaura una copia cifrada o usa «Borrar todos los datos» para empezar de cero.';
              renderPreservingFocus();
              return;
            }
            if (plain) {
              const parsed = JSON.parse(plain);
              if (parsed && Array.isArray(parsed.members)) {
                state = Object.assign(defaultState(), parsed);
                state.appLockEnabled = !!loadMeta().appLockEnabled;
                state.gdprAccepted = true;
                if (typeof parsed.loggedIn === 'boolean') {
                  state.loggedIn = parsed.loggedIn;
                } else {
                  state.loggedIn = !!parsed.onboarded;
                }
                ui.deviceEncrypted = true;
                ui.syncStatusText = 'Cifrado en dispositivo';
                ui.accMembersOpen = state.members.length === 0;
              }
            }
          }
          await refreshFamilyHash();
          ui.lockReady = true;
          if (state.appLockEnabled && state.loggedIn) {
            ui.isLocked = true;
            if (!state.adminPinHash || !state.adminPinSalt) {
              ui.appLockError = 'No se encontró el PIN de administrador necesario para desbloquear. Restaura una copia si el almacén local está incompleto.';
            }
          }
          if (state.gdprAccepted && state.loggedIn) {
            await saveState();
          }
          renderPreservingFocus();
          await runBidirectionalCalendarSync();
        } catch (error) {
          if (ui.isLocked) {
            ui.lockReady = true;
            ui.appLockError = 'No se pudo cargar el almacén cifrado para verificar el PIN. No se han mostrado los datos.';
            console.error('Galenia no pudo cargar el almacén protegido.', error);
            render();
          }
        }
      }

      /* Focus & Caret Preservation */
      function renderPreservingFocus() {
        const active = document.activeElement;
        const activeId = active && active.id ? active.id : null;
        const selStart = active && typeof active.selectionStart === 'number' ? active.selectionStart : null;
        const selEnd = active && typeof active.selectionEnd === 'number' ? active.selectionEnd : null;
        render();
        if (activeId) {
          const nextEl = document.getElementById(activeId);
          if (nextEl) {
            nextEl.focus();
            if (selStart !== null && typeof nextEl.setSelectionRange === 'function') {
              try { nextEl.setSelectionRange(selStart, selEnd); } catch (e) {}
            }
          }
        }
      }

      async function applyRemoteState(remote, toastMsg) {
        const keepOnboarded = state.onboarded;
        const keepGdpr = state.gdprAccepted;
        const keepAppLockEnabled = state.appLockEnabled;
        const keepDark = state.darkMode;
        const keepFont = state.fontScale;
        state = Object.assign(defaultState(), remote);
        state.appLockEnabled = keepAppLockEnabled;
        state.onboarded = keepOnboarded;
        state.gdprAccepted = keepGdpr;
        state.darkMode = keepDark;
        state.fontScale = keepFont;
        lastKnownRemoteUpdatedAt = state.updatedAt || Date.now();
        ui.conflictRemoteState = null;
        await saveState();
        showSyncToast(toastMsg || 'Sincronizado en tiempo real');
        renderPreservingFocus();
      }

      function showSyncToast(msg) {
        ui.syncToastText = msg;
        renderPreservingFocus();
        setTimeout(() => {
          if (ui.syncToastText === msg) {
            ui.syncToastText = '';
            renderPreservingFocus();
          }
        }, 2800);
      }

      async function refreshFamilyHash() {
        let full = '';
        try {
          full = await sha256Hex('galenia-eu-v4:' + (state.familyCode || ''));
        } catch (error) {
          full = '';
        }
        ui.familyHashShort = full ? full.slice(0, 12) : '';
        return full;
      }

      function getCloudPassphrase() {
        return (ui.cloudPassphrase || '').trim();
      }



      setInterval(pollFamilyCloud, 20000);

      setInterval(() => {
        const dialog = document.getElementById('dialogModal');
        if (!document.hidden && !dialog?.classList.contains('open')
          && window.GaleniaPlatform?.isNative
          && state.calendarSyncEnabled && state.loggedIn && !ui.isLocked) {
          runBidirectionalCalendarSync();
        }
      }, 30000);

      window.addEventListener('online', () => {
        ui.isOnline = true;
        scheduleFamilyCloudSync();
        renderPreservingFocus();
      });
      window.addEventListener('offline', () => { ui.isOnline = false; ui.syncStatusText = 'Sin conexión'; renderPreservingFocus(); });
      document.addEventListener('pointerdown', resetAppLockTimer, { passive: true });
      document.addEventListener('keydown', resetAppLockTimer);
      document.addEventListener('touchstart', resetAppLockTimer, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) lockApp();
        else {
          resetAppLockTimer();
          setTimeout(() => runBidirectionalCalendarSync(), 1500);
        }
      });
      window.addEventListener('pageshow', (event) => {
        if (event.persisted && state.appLockEnabled && state.loggedIn) lockApp();
        else {
          resetAppLockTimer();
          runBidirectionalCalendarSync();
        }
      });
      window.addEventListener('unhandledrejection', (event) => {
        if (event.reason && event.reason.code === LOCAL_SAVE_BLOCKED_CODE) {
          event.preventDefault();
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          const overlay = topOpenOverlay();
          if (!overlay) return;
          if (overlay.id === 'drawerBackdrop') toggleDrawer(false);
          else if (overlay.id === 'emergencyModal') closeEmergencyModal();
          else if (overlay.id === 'cipModal') closeCipModal();
          else if (overlay.id === 'dialogModal') closeDialog();
          else if (overlay.id === 'privacyModal') closePrivacyPolicy();
          else if (overlay.id === 'pinPromptModal') closePinPrompt();
          return;
        }
        if (e.key === 'Tab') {
          const modal = topOpenOverlay();
          if (!modal) return;
          const focusable = Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR))
            .filter(el => !el.closest('[hidden]') && isVisibleInOverlay(el, modal));
          if (!focusable.length) {
            e.preventDefault();
            modal.setAttribute('tabindex', '-1');
            modal.focus();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (!modal.contains(document.activeElement)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
          } else if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      });

      function addAudit(msg) {
        if (!Array.isArray(state.auditLog)) state.auditLog = [];
        const stamp = new Date().toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        state.auditLog.unshift({ at: stamp, text: msg });
        if (state.auditLog.length > 25) state.auditLog.length = 25;
      }

      function updateSaveIndicator(text) {
        ui.saveStatusText = text;
        const el = document.getElementById('liveSaveIndicator');
        if (el) el.textContent = text;
      }

      function scheduleDebouncedSave() {
        hasUnsyncedLocalChanges = true;
        updateSaveIndicator('Guardando cambios...');
        if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
        saveDebounceTimer = setTimeout(async () => {
          saveDebounceTimer = null;
          await saveState();
          hasUnsyncedLocalChanges = false;
          updateSaveIndicator('Guardado ✓');
          setTimeout(() => {
            if (ui.saveStatusText === 'Guardado ✓') updateSaveIndicator('');
          }, 2000);
        }, DEBOUNCE_SAVE_MS);
      }

      async function flushPendingSave() {
        if (saveDebounceTimer) {
          clearTimeout(saveDebounceTimer);
          saveDebounceTimer = null;
          await saveState();
          hasUnsyncedLocalChanges = false;
          updateSaveIndicator('');
        }
      }

      async function saveState() {
        if (ui.localVaultUnreadable) {
          const unreadableMessage = 'No se guardaron los cambios: el almacén cifrado existente no se puede leer y no se sobrescribe para evitar perder datos.';
          ui.storageWarning = unreadableMessage;
          updateSaveIndicator('No guardado: almacén ilegible');
          openDialog({ title: 'No se guardaron los datos', body: unreadableMessage });
          const unreadableError = new Error(unreadableMessage);
          unreadableError.code = LOCAL_SAVE_BLOCKED_CODE;
          throw unreadableError;
        }
        state.updatedAt = Date.now();
        memoryFallback = state;
        const existingMeta = loadMeta();
        saveMeta({
          ...existingMeta,
          gdprAccepted: !!state.gdprAccepted,
          biometricEnabled: !!state.biometricEnabled,
          privacyAcceptedVersion: state.gdprPrivacyVersion || existingMeta.privacyAcceptedVersion || '',
          termsAcceptedVersion: state.gdprTermsVersion || existingMeta.termsAcceptedVersion || '',
          privacyAcceptedAt: existingMeta.privacyAcceptedAt || state.gdprAcceptedAt || '',
          healthConsentAcceptedAt: existingMeta.healthConsentAcceptedAt || state.gdprAcceptedAt || '',
          appLockEnabled: !!state.appLockEnabled,
          darkMode: !!state.darkMode,
          fontScale: state.fontScale || 'normal',
          onboarded: !!state.onboarded,
          loggedIn: !!state.loggedIn
        });

        let cipher;
        try {
          cipher = await encryptWithDeviceKey(JSON.stringify(state));
        } catch (error) {
          blockUnencryptedLocalSave(error);
        }
        if (!cipher) blockUnencryptedLocalSave(new Error('El cifrado local no está disponible.'));
        if (!safeSetStorage(CIPHER_KEY, cipher)) {
          blockUnencryptedLocalSave(new Error('El almacenamiento local rechazó los datos cifrados.'));
        }
        if (!safeRemoveStorage(STORAGE_KEY)) {
          blockUnencryptedLocalSave(new Error('No se pudo eliminar la copia anterior sin cifrar.'));
        }
        ui.deviceEncrypted = true;
        ui.storageWarning = '';
        hasUnsyncedLocalChanges = false;
        scheduleFamilyCloudSync();
        return true;
      }

      function blockUnencryptedLocalSave(cause) {
        const hasLegacyPlaintext = !!safeGetStorage(STORAGE_KEY);
        const message = [
          'No se guardaron los cambios porque no se pudo cifrar o guardar el contenido cifrado.',
          hasLegacyPlaintext ? 'Hay una copia anterior sin cifrar en este dispositivo.' : '',
          'Los cambios nuevos permanecen solo en memoria; no cierres ni recargues la página.'
        ].filter(Boolean).join(' ');
        ui.deviceEncrypted = false;
        ui.storageWarning = message;
        updateSaveIndicator('No guardado: cifrado no disponible');
        console.error('Galenia bloqueó el guardado local.', cause);
        openDialog({
          title: 'No se guardaron los datos',
          body: message
        });
        const error = new Error(message);
        error.code = LOCAL_SAVE_BLOCKED_CODE;
        throw error;
      }

      function applyPreferences() {
        const html = document.documentElement;
        html.classList.toggle('dark', !!state.darkMode);
        html.classList.remove('font-lg', 'font-xl');
        if (state.fontScale === 'lg') html.classList.add('font-lg');
        if (state.fontScale === 'xl') html.classList.add('font-xl');
        document.body.classList.toggle('privacy-on', !!state.privacy);
      }

      function getPrepInfo(prepId) {
        return PREP_OPTIONS.find(p => p.id === prepId) || PREP_OPTIONS[0];
      }

      function findConflict(appt, list) {
        const t1 = parseApptDateTime(appt).getTime();
        for (const other of list) {
          if (other.id === appt.id || other.done) continue;
          if (other.date === appt.date) {
            const t2 = parseApptDateTime(other).getTime();
            if (Math.abs(t1 - t2) < 2 * 3600 * 1000) {
              const p = getMember(other.personId);
              return `Coincide con ${p.name} (${other.specialty} a las ${other.time})`;
            }
          }
        }
        return null;
      }

      function getMember(id) {
        return state.members.find(m => m.id === id) || state.members[0] || { id: 'x', name: 'Familiar', color: '#2563EB', blood: 'Desconocido', healthCard: '', allergies: 'Ninguna conocida', conditions: '' };
      }

      function resetAppLockTimer() {
        if (appLockTimer) clearTimeout(appLockTimer);
        appLockTimer = null;
        if (!state.appLockEnabled || !state.loggedIn || ui.isLocked) return;
        appLockTimer = setTimeout(() => { lockApp(); }, 5 * 60 * 1000);
      }

      async function lockApp() {
        if (!state.appLockEnabled || !state.loggedIn || ui.isLocked) return;
        if (appLockTimer) clearTimeout(appLockTimer);
        appLockTimer = null;
        try {
          await flushPendingSave();
        } catch (error) {
          ui.appLockError = 'Algunos cambios no pudieron guardarse antes del bloqueo. Desbloquea y revisa el estado de guardado.';
          console.error('Galenia bloqueó la pantalla tras fallar un guardado pendiente.', error);
        }
        ui.isLocked = true;
        ui.lockReady = true;
        toggleDrawer(false);
        closeEmergencyModal();
        closeCipModal();
        closeDialog();
        closePrivacyPolicy();
        closePinPrompt();
        render();
      }

      function toggleDrawer(open) {
        const bd = document.getElementById('drawerBackdrop');
        if (!bd) return;
        if (open) {
          drawerReturnFocus = document.activeElement;
          renderDrawer();
          bd.classList.add('open');
          const firstItem = bd.querySelector('button:not([disabled]), a[href], input:not([disabled])');
          if (firstItem) firstItem.focus();
        } else {
          bd.classList.remove('open');
          const returnFocus = drawerReturnFocus;
          drawerReturnFocus = null;
          if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') {
            returnFocus.focus();
          }
        }
      }

      /* Quick CIP Modal */
      function openCipModal(preferredMemberId) {
        toggleDrawer(false);
        if (preferredMemberId) {
          ui.cipMemberId = preferredMemberId;
        } else if (!ui.cipMemberId || !state.members.some(m => m.id === ui.cipMemberId)) {
          ui.cipMemberId = ui.filterPerson !== 'all' ? ui.filterPerson : (state.members[0] ? state.members[0].id : '');
        }
        renderCipModalContent();
        openModal(document.getElementById('cipModal'), '[data-action="close-cip"]');
      }

      function renderCipModalContent() {
        const content = document.getElementById('cipContent');
        if (!state.members.length) {
          content.innerHTML = `
            <div class="stack-md">
              <div class="row-between">
                <h2 style="margin:0;font-size:1.15rem;">Tarjeta sanitaria del país o región</h2>
                <button type="button" class="btn btn-secondary btn-sm" data-action="close-cip">Cerrar</button>
              </div>
              <p class="sm-text muted" style="margin:0;">Añade primero a un familiar en Ajustes para guardar el país o región y el número de su tarjeta sanitaria.</p>
              <button type="button" class="btn btn-primary btn-block" data-action="go-add-member-from-modal">Añadir familiar</button>
            </div>
          `;
          return;
        }
        const m = getMember(ui.cipMemberId);
        content.innerHTML = `
          <div class="stack-md">
            <div class="row-between">
              <div class="row-wrap">
                <span class="spec-badge" style="width:38px;height:38px;">${ICONS.cardId}</span>
                <div>
                  <h2 style="margin:0;font-size:1.15rem;">Tarjeta sanitaria local</h2>
                  <div class="xs-text muted">Dato guardado para consulta rápida</div>
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-action="close-cip">Cerrar</button>
            </div>

            <div class="family-grid">
              ${state.members.map(mem => `
                <button type="button" class="fpill ${mem.id === m.id ? 'on' : ''}" data-action="select-cip-member" data-person="${mem.id}">
                  <span class="fpill-left">
                    <span class="person-avatar sm" style="--person-color:${mem.color}">${esc(mem.name[0])}</span>
                    <span class="fpill-name">${esc(mem.name)}</span>
                  </span>
                </button>
              `).join('')}
            </div>

            <div class="card stack-sm" style="text-align:center;">
              <div class="xs-text muted bold">País/región y número de tarjeta de ${esc(m.name)}</div>
              <div class="cip-big-code sensitive">${esc(m.healthCard || 'Sin número registrado')}</div>
              <div class="row-between xs-text muted" style="padding-top:4px;">
                <span>Grupo: <strong>${esc(m.blood || '—')}</strong></span>
                <span>Alergias: <strong>${esc(m.allergies || 'Ninguna')}</strong></span>
              </div>
              ${m.healthCard ? `
                <button type="button" class="btn btn-primary btn-block" data-action="copy-text" data-text="${esc(m.healthCard)}">
                  Copiar número de tarjeta
                </button>
              ` : `
                <button type="button" class="btn btn-secondary btn-block" data-action="go-add-member-from-modal">
                  Registrar tarjeta en Ajustes
                </button>
              `}
            </div>
            <p class="xs-text muted travel-health-note">
              Este dato no sustituye a la tarjeta oficial ni a la TSE/EHIC. La TSE cubre determinadas prestaciones públicas necesarias durante estancias temporales en países participantes; no es una cobertura mundial y no cubre, entre otras cosas, la sanidad privada ni la repatriación. Consulta los requisitos del destino y lleva la documentación oficial.
              <a href="https://www.seg-social.es/wps/portal/wss/internet/Trabajadores/PrestacionesPensionesTrabajadores/10938/11566/1761" target="_blank" rel="noopener noreferrer">Información oficial sobre la TSE</a>.
            </p>
          </div>
        `;
      }

      function closeCipModal() {
        const m = document.getElementById('cipModal');
        closeModal(m);
      }

      /* Emergency Modal */
      function openEmergencyModal() {
        toggleDrawer(false);
        const modal = document.getElementById('emergencyModal');
        const content = document.getElementById('emergencyContent');
        content.innerHTML = `
          <div class="stack-md">
            <div class="emergency-head">
              <span class="emergency-shield" aria-hidden="true">${ICONS.crossShield}</span>
              <div class="emergency-title">
                <h2>Ficha de Emergencia</h2>
                <div class="xs-text muted">Alergias, grupo sanguíneo y tarjetas</div>
              </div>
              <a href="tel:112" class="btn btn-sm call-112-btn emergency-call">
                ${ICONS.phone} Llamar 112
              </a>
            </div>
            <div class="stack-sm">
              ${state.members.length ? state.members.map(m => `
                <div class="card" style="padding:9px 12px;">
                  <div class="row-between">
                    <div class="row-wrap">
                      <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                      <strong>${esc(m.name)}</strong>
                    </div>
                    <span class="status-pill" style="font-weight:800;">Grupo ${esc(m.blood || '—')}</span>
                  </div>
                  <div class="sm-text stack-xs" style="margin-top:6px;">
                    <div><span class="muted">Alergias:</span> <strong style="color:var(--danger);">${esc(m.allergies || 'Ninguna conocida')}</strong></div>
                    <div class="row-between">
                      <span class="sensitive"><span class="muted">Tarjeta sanitaria:</span> <strong>${esc(m.healthCard || 'Sin registrar')}</strong></span>
                      ${m.healthCard ? (ui.copiedText === m.healthCard ? `<button type="button" class="btn btn-secondary btn-xs copy-done no-print" disabled>${ICONS.check} Copiado</button>` : `<button type="button" class="copy-icon-btn no-print" data-action="copy-text" data-text="${esc(m.healthCard)}" aria-label="Copiar tarjeta" title="Copiar tarjeta">${ICONS.copy}</button>`) : ''}
                    </div>
                    <div><span class="muted">Notas médicas:</span> ${esc(m.conditions || 'Sin notas')}</div>
                  </div>
                </div>
              `).join('') : '<div class="sm-text muted">Aún no hay familiares registrados.</div>'}
            </div>
            <div class="row-between no-print">
              <button type="button" class="btn btn-secondary btn-sm" data-action="print-emergency">Imprimir ficha</button>
              <button type="button" class="btn btn-primary btn-sm" data-action="close-emergency">Cerrar</button>
            </div>
          </div>
        `;
        openModal(modal, '[data-action="close-emergency"]');
      }

      function closeEmergencyModal() {
        const m = document.getElementById('emergencyModal');
        closeModal(m);
      }

      function startWizard(editAppt) {
        ui.tab = 'apuntar';
        ui.selectedApptId = null;
        ui.confirmApptId = null;
        ui.wizardStep = 1;
        if (!state.members.length) {
          ui.wizardData = null;
          render();
          return;
        }
        if (editAppt) {
          ui.wizardEditId = editAppt.id;
          ui.wizardData = Object.assign(
            { prep: 'none', needJustificante: false, justificanteDone: false },
            JSON.parse(JSON.stringify(editAppt))
          );
          const allKnown = [...CORE_SPECIALTIES, ...state.customSpecialties];
          ui.otherSpecMode = !allKnown.includes(editAppt.specialty);
          ui.otherCustomText = ui.otherSpecMode ? editAppt.specialty : '';
        } else {
          ui.wizardEditId = null;
          ui.otherSpecMode = false;
          ui.otherCustomText = '';
          ui.wizardData = {
            id: 'appt-' + Date.now(),
            personId: ui.filterPerson !== 'all' ? ui.filterPerson : state.members[0].id,
            companionId: 'solo',
            specialty: CORE_SPECIALTIES[0],
            prep: 'none',
            needJustificante: false,
            justificanteDone: false,
            date: futureDateStr(1),
            time: '09:30',
            hospital: '',
            phone: '',
            doctor: '',
            room: '',
            notes: '',
            postNotes: '',
            done: false,
            docs: [
              { id: 'doc-' + Date.now() + '1', text: 'Tarjeta sanitaria y documento de identidad', checked: false },
              { id: 'doc-' + Date.now() + '2', text: 'Informes o analíticas previas', checked: false }
            ],
            questions: []
          };
        }
        render();
      }

      // Médico por persona y especialidad; planta por hospital y especialidad. Ambos se pueden editar en Ajustes.
      function suggestDoctor(personId, specialty) {
        const m = (state.savedDoctors || []).find(x => x.personId === personId && x.specialty === specialty);
        return m ? m.doctor : '';
      }

      function suggestRoom(hospital, specialty) {
        const key = String(hospital || '').trim().toLowerCase();
        const m = (state.savedRooms || []).find(x => x.hospital.toLowerCase() === key && x.specialty === specialty);
        return m ? m.room : '';
      }

      function rememberDoctor(personId, specialty, doctor) {
        const cleanDoctor = String(doctor || '').trim();
        if (!personId || !specialty || !cleanDoctor) return;
        if (!Array.isArray(state.savedDoctors)) state.savedDoctors = [];
        const existing = state.savedDoctors.find(x => x.personId === personId && x.specialty === specialty);
        if (existing) existing.doctor = cleanDoctor;
        else state.savedDoctors.push({ personId, specialty, doctor: cleanDoctor });
      }

      function rememberRoom(hospital, specialty, room) {
        const cleanHospital = String(hospital || '').trim();
        const cleanRoom = String(room || '').trim();
        if (!cleanHospital || !specialty || !cleanRoom) return;
        if (!Array.isArray(state.savedRooms)) state.savedRooms = [];
        const key = cleanHospital.toLowerCase();
        const existing = state.savedRooms.find(x => x.hospital.toLowerCase() === key && x.specialty === specialty);
        if (existing) existing.room = cleanRoom;
        else state.savedRooms.push({ hospital: cleanHospital, specialty, room: cleanRoom });
      }

      // Recuerda hospitales y teléfonos ya usados. El médico no se guarda: cambia entre citas.
      function rememberCenter(name, phone) {
        const cleanName = String(name || '').trim();
        if (!cleanName) return;
        const cleanPhone = String(phone || '').trim();
        if (!Array.isArray(state.savedCenters)) state.savedCenters = [];
        const existing = state.savedCenters.find(c => c.name.toLowerCase() === cleanName.toLowerCase());
        if (existing) {
          if (cleanPhone) existing.phone = cleanPhone;
          return;
        }
        state.savedCenters.push({ name: cleanName, phone: cleanPhone });
        if (state.savedCenters.length > 30) state.savedCenters.splice(0, state.savedCenters.length - 30);
      }

      // Fechas de una serie: cada N semanas, en los días elegidos, hasta completar el número de citas.
      function lastDayOfMonth(year, monthIndex) {
        return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
      }

      // Fecha final de una repetición: "1 año", "2 años" o una fecha concreta.
      // Nunca es infinita: así no se llenan de citas que luego nadie revisa.
      function repeatUntilISO(base) {
        const rep = base.repeat;
        if (rep.endMode === 'date' && rep.until && rep.until >= base.date) return rep.until;
        const [y, m, dd] = base.date.split('-').map(Number);
        const years = rep.endMode === 'y2' ? 2 : 1;
        const ty = y + years;
        const day = Math.min(dd, lastDayOfMonth(ty, m - 1));
        return new Date(Date.UTC(ty, m - 1, day)).toISOString().slice(0, 10);
      }

      function buildSeriesDates(base) {
        const rep = base.repeat;
        const until = repeatUntilISO(base);
        const MAX_APPTS = 260;
        const [y, m, dd] = base.date.split('-').map(Number);
        if (rep.every === 'month') {
          // Mismo día cada mes; si el mes no tiene ese día, se usa el último día del mes.
          const monthDates = [];
          for (let i = 0; monthDates.length < MAX_APPTS; i++) {
            const target = new Date(Date.UTC(y, m - 1 + i, 1));
            const day = Math.min(dd, lastDayOfMonth(target.getUTCFullYear(), target.getUTCMonth()));
            const iso = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), day)).toISOString().slice(0, 10);
            if (iso > until) break;
            if (iso >= base.date) monthDates.push(iso);
          }
          return monthDates;
        }
        const start = new Date(Date.UTC(y, m - 1, dd));
        const startWeekday = ((start.getUTCDay() + 6) % 7) + 1;
        const days = rep.weekdays && rep.weekdays.length ? rep.weekdays : [startWeekday];
        const startMonday = new Date(start);
        startMonday.setUTCDate(start.getUTCDate() - (startWeekday - 1));
        const dates = [];
        const cursor = new Date(start);
        for (let guard = 0; dates.length < MAX_APPTS && guard < 366 * 3; guard++) {
          const iso = cursor.toISOString().slice(0, 10);
          if (iso > until) break;
          const weekday = ((cursor.getUTCDay() + 6) % 7) + 1;
          const weeks = Math.floor((cursor - startMonday) / (7 * 86400000));
          if (days.includes(weekday) && weeks % rep.every === 0) {
            dates.push(iso);
          }
          cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
        return dates;
      }

      async function saveWizardAppt() {
        if (isReadOnlyFamilyView()) {
          openDialog({ title: 'Solo puedes ver', body: 'En esta familia tu acceso es solo de lectura. Pide a una persona adulta que añada o cambie citas.' });
          return;
        }
        const d = ui.wizardData;
        if (ui.otherSpecMode && ui.otherCustomText.trim()) {
          d.specialty = ui.otherCustomText.trim();
        }
        if (!d.specialty || !d.specialty.trim()) {
          d.specialty = 'Consulta médica';
        }
        const specClean = d.specialty.trim();
        if (!CORE_SPECIALTIES.includes(specClean) && !state.customSpecialties.includes(specClean)) {
          state.customSpecialties.push(specClean);
        }

        if (!(d.hospital || '').trim()) {
          ui.wizHospitalError = true;
          ui.wizardStep = 2;
          render();
          scrollWizardTop();
          document.getElementById('wizHospitalInput')?.focus();
          return;
        }

        const person = getMember(d.personId);
        if (!d.doctor || !d.doctor.trim()) d.doctor = suggestDoctor(d.personId, d.specialty) || d.doctor || '';
        if (!d.room || !d.room.trim()) d.room = suggestRoom(d.hospital, d.specialty) || d.room || '';
        rememberDoctor(d.personId, d.specialty, d.doctor);
        rememberRoom(d.hospital, d.specialty, d.room);
        let createdIds = [d.id];
        if (ui.wizardEditId) {
          const idx = state.appointments.findIndex(a => a.id === ui.wizardEditId);
          if (idx >= 0) state.appointments[idx] = d;
          addAudit(`Cita editada: ${d.specialty} (${person.name})`);
        } else if (d.repeat && buildSeriesDates(d).length > 1) {
          const dates = buildSeriesDates(d);
          const seriesId = d.id;
          const occurrences = dates.map((date, i) => ({
            ...d,
            id: i === 0 ? d.id : `${seriesId}-${i}`,
            date,
            repeat: null,
            seriesId
          }));
          state.appointments.push(...occurrences);
          createdIds = occurrences.map(o => o.id);
          addAudit(`Serie de ${occurrences.length} citas: ${d.specialty} (${person.name})`);
        } else {
          state.appointments.push({ ...d, repeat: null });
          addAudit(`Nueva cita: ${d.specialty} (${person.name})`);
        }
        rememberCenter(d.hospital, d.phone);
        await saveState();
        for (const id of createdIds) {
          await syncAppointmentToCalendar(id);
        }

        ui.confirmApptId = d.id;
        ui.confirmSeconds = 10;
        if (ui.confirmTimer) clearInterval(ui.confirmTimer);
        if (ui.confirmFrame) cancelAnimationFrame(ui.confirmFrame);
        ui.confirmStartedAt = performance.now();

        const updateConfirmCountdown = (now) => {
          const elapsed = now - ui.confirmStartedAt;
          const remaining = Math.max(0, 10000 - elapsed);
          const seconds = Math.ceil(remaining / 1000);
          const bar = document.getElementById('confirmBarFill');
          const lbl = document.getElementById('confirmSecLabel');

          if (bar) bar.style.width = `${(remaining / 10000) * 100}%`;
          if (lbl && seconds !== ui.confirmSeconds) {
            ui.confirmSeconds = seconds;
            lbl.textContent = `${seconds}s`;
          }

          if (remaining <= 0) {
            ui.confirmFrame = null;
            ui.confirmApptId = null;
            ui.confirmSeconds = 10;
            ui.tab = 'citas';
            render();
            return;
          }

          ui.confirmFrame = requestAnimationFrame(updateConfirmCountdown);
        };

        ui.confirmFrame = requestAnimationFrame(updateConfirmCountdown);
        render();
      }

      async function shareWhatsAppAppt(apptId) {
        const a = state.appointments.find(x => x.id === apptId);
        if (!a) return;
        const p = getMember(a.personId);
        const companion = a.companionId && a.companionId !== 'solo' ? getMember(a.companionId) : null;
        const prep = getPrepInfo(a.prep);
        const where = [a.hospital, a.room].filter(Boolean).join(' · ');
        const lines = [
          `Recordatorio de cita médica`,
          ``,
          `Paciente: ${p ? p.name : 'Familiar'}`,
          `Especialidad: ${a.specialty || 'Consulta médica'}`,
          `Fecha: ${formatShortDate(a.date)}, ${a.time} h`,
          where ? `Centro: ${where}` : '',
          a.doctor ? `Médico/a: ${a.doctor}` : '',
          a.phone ? `Teléfono del centro: ${a.phone}` : '',
          prep && prep.id !== 'none' ? `Preparación: ${prep.label}` : '',
          a.needJustificante ? `Recuerden solicitar el justificante médico.` : '',
          companion ? `Acompañante: ${companion.name}` : '',
          ``,
          `Enviado desde Galenia · Salud Familiar`
        ].filter(line => line !== '');
        try {
          await shareText(lines.join('\n'), 'Recordatorio de cita médica');
        } catch (error) {
          console.error('Galenia no pudo compartir el recordatorio.', error);
          openDialog({
            title: 'No se pudo compartir el recordatorio',
            body: `Comprueba que haya una aplicación disponible para compartir e inténtalo de nuevo. ${error.message}`
          });
        }
      }

      async function exportPersonalData() {
        const exportState = JSON.parse(JSON.stringify(state));
        delete exportState.adminPinHash;
        delete exportState.adminPinSalt;
        delete exportState.adminRecoveryHash;
        delete exportState.adminRecoverySalt;
        exportState.members = (exportState.members || []).map(stripHealthCard);

        const exportDocument = {
          format: 'galenia-personal-data-export',
          version: 1,
          generatedAt: new Date().toISOString(),
          privacyVersion: PRIVACY_VERSION,
          termsVersion: TERMS_VERSION,
          data: exportState
        };
        const blob = new Blob([JSON.stringify(exportDocument, null, 2)], {
          type: 'application/json;charset=utf-8'
        });
        await saveBlob(
          blob,
          `Galenia_datos_personales_${new Date().toISOString().slice(0, 10)}.json`,
          'Exportación de datos personales de Galenia'
        );
      }

      async function downloadICS(apptId) {
        const a = state.appointments.find(x => x.id === apptId);
        if (!a) return;
        const p = getMember(a.personId);
        const dtStart = a.date.replace(/-/g, '') + 'T' + a.time.replace(':', '') + '00';
        const [hh, mm] = a.time.split(':').map(Number);
        const endH = String((hh + 1) % 24).padStart(2, '0');
        const dtEnd = a.date.replace(/-/g, '') + 'T' + endH + String(mm).padStart(2, '0') + '00';
        const comp = a.companionId === 'solo' ? 'Va solo/a' : `Acompañante: ${getMember(a.companionId).name}`;
        const prep = getPrepInfo(a.prep);
        const prepStr = prep.id !== 'none' ? ` | Preparación: ${prep.label}` : '';
        const justStr = a.needJustificante ? ' | Recordar pedir justificante' : '';
        const ics = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//Galenia//Salud Familiar//ES',
          'BEGIN:VEVENT',
          `UID:${a.id}@galenia.app`,
          `DTSTAMP:${dtStart}`,
          `DTSTART:${dtStart}`,
          `DTEND:${dtEnd}`,
          `SUMMARY:${a.specialty} - ${p.name}`,
          `LOCATION:${a.hospital || ''}`,
          `DESCRIPTION:${comp}${prepStr}${justStr}. ${a.notes || ''}`,
          'BEGIN:VALARM',
          'TRIGGER:-P1D',
          'ACTION:DISPLAY',
          `DESCRIPTION:Mañana cita de ${a.specialty} (${p.name})${prepStr}`,
          'END:VALARM',
          'BEGIN:VALARM',
          'TRIGGER:-PT1H',
          'ACTION:DISPLAY',
          `DESCRIPTION:En 1 hora cita de ${a.specialty} (${p.name})`,
          'END:VALARM',
          'END:VEVENT',
          'END:VCALENDAR'
        ].join('\r\n');
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const filename = `Cita_${p.name}_${a.specialty.replace(/\s+/g, '_')}.ics`;
        try {
          await saveBlob(blob, filename, 'Cita médica de Galenia');
        } catch (error) {
          console.error('Galenia no pudo exportar la cita.', error);
          openDialog({
            title: 'No se pudo exportar la cita',
            body: `Comprueba el almacenamiento del dispositivo e inténtalo de nuevo. ${error.message}`
          });
        }
      }

      async function loadCalendarsForSync() {
        ui.calendarLoadError = '';
        ui.availableCalendars = [];
        try {
          const nativePlatform = window.GaleniaPlatform;
          if (!nativePlatform || !nativePlatform.isNative) {
            throw new Error('La sincronización automática requiere instalar Galenia como app para Android o iOS.');
          }
          await nativePlatform.requestCalendarPermissions();
          const result = await nativePlatform.listCalendars();
          ui.availableCalendars = result.calendars || [];
          if (!ui.availableCalendars.length) {
            ui.calendarLoadError = 'No hay calendarios disponibles. Añade o sincroniza tu cuenta de Google en los ajustes del dispositivo e inténtalo de nuevo.';
          }
        } catch (error) {
          ui.calendarLoadError = `No se pudieron consultar los calendarios. Revisa los permisos del dispositivo e inténtalo de nuevo. ${error.message}`;
        }
        render();
      }

      async function enableCalendarSync(calendarId) {
        const calendar = ui.availableCalendars.find(item => item.id === calendarId);
        if (!calendar) {
          openDialog({
            title: 'Selecciona un calendario',
            body: 'Elige primero el calendario familiar en la lista.'
          });
          return;
        }
        state.calendarSyncCalendarId = calendar.id;
        state.calendarSyncCalendarName = calendar.name;
        state.calendarSyncCalendarLabel = calendar.displayName || calendar.name;
        state.calendarSyncEnabled = true;
        await saveState();
        ui.availableCalendars = [];
        ui.calendarLoadError = '';
        showSyncToast(`Sincronización automática activa · ${state.calendarSyncCalendarLabel}`);
        for (const appointment of state.appointments) {
          if (!await syncAppointmentToCalendar(appointment.id)) break;
        }
        await runBidirectionalCalendarSync();
        render();
      }

      function buildCalendarEvent(appointment) {
        const person = getMember(appointment.personId);
        const companion = appointment.companionId === 'solo'
          ? 'Sin acompañante'
          : `Acompaña: ${getMember(appointment.companionId).name}`;
        const startDate = new Date(`${appointment.date}T${appointment.time}:00`).getTime();
        if (!Number.isFinite(startDate)) throw new Error('La fecha o la hora de la cita no son válidas.');
        const event = {
          title: `Cita médica · ${person.name}`,
          location: appointment.hospital || '',
          notes: companion,
          startDate,
          endDate: startDate + 60 * 60 * 1000,
          calendarId: state.calendarSyncCalendarId,
          firstReminderMinutes: 60
        };
        return {
          ...event,
          fingerprint: JSON.stringify([
            event.calendarId,
            event.title,
            event.location,
            event.notes,
            event.startDate,
            event.endDate
          ])
        };
      }

      function getCalendarAppointmentFields(appointment) {
        return {
          personId: appointment.personId,
          hospital: appointment.hospital || '',
          date: appointment.date,
          time: appointment.time,
          companionId: appointment.companionId || 'solo'
        };
      }

      function getCalendarEventFilter(appointment) {
        let previousEvent;
        try {
          previousEvent = JSON.parse(appointment.calendarEventFingerprint || '');
        } catch (error) {
          return null;
        }
        if (!Array.isArray(previousEvent) || previousEvent.length !== 6) return null;
        const [calendarId, title, location, notes, startDate, endDate] = previousEvent;
        if (String(calendarId) !== String(appointment.calendarEventCalendarId)
          || !title || !Number.isFinite(startDate) || !Number.isFinite(endDate)) return null;
        const filter = {
          title,
          startDate,
          endDate,
          calendarName: appointment.calendarEventCalendarName || state.calendarSyncCalendarName
        };
        if (location) filter.location = location;
        if (notes) filter.notes = notes;
        return filter;
      }

      function getCalendarFieldsFromEvent(event, appointment = null) {
        const titlePrefix = 'Cita médica · ';
        if (event.isAllDay || !event.title || !event.title.startsWith(titlePrefix)) return null;
        const personName = event.title.slice(titlePrefix.length).trim();
        const personMatches = state.members.filter(member => member.name === personName);
        const personId = personMatches.find(member => member.id === appointment?.personId)?.id
          || (personMatches.length === 1 ? personMatches[0].id : null);
        const note = (event.notes || '').trim().split('\n')[0].trim();
        let companionId = null;
        if (!note || note === 'Sin acompañante') {
          companionId = 'solo';
        } else if (note.startsWith('Acompaña: ')) {
          const companionName = note.slice('Acompaña: '.length).trim();
          const companionMatches = state.members.filter(member => member.name === companionName);
          companionId = companionMatches.find(member => member.id === appointment?.companionId)?.id
            || (companionMatches.length === 1 ? companionMatches[0].id : null);
        }
        const start = new Date(event.startDate);
        if (!personId || !companionId || !Number.isFinite(start.getTime())) return null;
        return {
          personId,
          hospital: event.location || '',
          date: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`,
          time: `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`,
          companionId
        };
      }

      function getChangedCalendarFields(before, after) {
        return Object.keys(before).filter(key => before[key] !== after[key]);
      }

      function describeCalendarField(field, value) {
        const labels = {
          personId: ['Familiar', getMember(value).name],
          hospital: ['Centro', value || 'Sin indicar'],
          date: ['Fecha', value],
          time: ['Hora', `${value} h`],
          companionId: ['Acompañante', value === 'solo' ? 'Sin acompañante' : getMember(value).name]
        };
        return labels[field] || [field, String(value)];
      }

      function saveCalendarLinkSnapshot(appointment, event) {
        appointment.calendarEventId = event.id;
        appointment.calendarEventCalendarId = state.calendarSyncCalendarId;
        appointment.calendarEventCalendarName = event.calendarName || state.calendarSyncCalendarName;
        appointment.calendarSyncSnapshot = getCalendarAppointmentFields(appointment);
        appointment.calendarEventFingerprint = buildCalendarEvent(appointment).fingerprint;
      }

      async function syncAppointmentToCalendar(apptId) {
        if (!state.calendarSyncEnabled) return true;
        const appointment = state.appointments.find(item => item.id === apptId);
        if (!appointment) return false;
        const nativePlatform = window.GaleniaPlatform;
        let createdEventId = '';
        const previousLink = {
          id: appointment.calendarEventId,
          calendarId: appointment.calendarEventCalendarId,
          calendarName: appointment.calendarEventCalendarName,
          fingerprint: appointment.calendarEventFingerprint,
          snapshot: appointment.calendarSyncSnapshot
        };
        try {
          if (!nativePlatform || !nativePlatform.isNative) {
            throw new Error('La sincronización automática requiere instalar Galenia como app para Android o iOS.');
          }
          const event = buildCalendarEvent(appointment);
          if (appointment.calendarEventId
            && appointment.calendarEventCalendarId === state.calendarSyncCalendarId
            && appointment.calendarEventFingerprint === event.fingerprint) return true;

          const previousEventFilter = getCalendarEventFilter(appointment);
          if (appointment.calendarEventId
            && appointment.calendarEventCalendarId === state.calendarSyncCalendarId
            && previousEventFilter
            && typeof nativePlatform.modifyCalendarEvent === 'function') {
            const fingerprint = event.fingerprint;
            const newEvent = { ...event };
            delete newEvent.fingerprint;
            delete newEvent.calendarId;
            try {
              await nativePlatform.modifyCalendarEvent({
                filter: previousEventFilter,
                newEvent
              });
              appointment.calendarEventFingerprint = fingerprint;
              appointment.calendarSyncSnapshot = getCalendarAppointmentFields(appointment);
              await saveState();
              return true;
            } catch (error) {
              if (error?.code !== 'OS-PLUG-CLDR-0001') throw error;
            }
          }

          const { fingerprint, ...eventOptions } = event;
          const result = await nativePlatform.createCalendarEvent(eventOptions);
          if (!result || !result.id) throw new Error('El calendario no devolvió el identificador de la cita.');
          createdEventId = result.id;
          appointment.calendarEventId = result.id;
          appointment.calendarEventCalendarId = state.calendarSyncCalendarId;
          appointment.calendarEventCalendarName = state.calendarSyncCalendarName;
          appointment.calendarEventFingerprint = fingerprint;
          appointment.calendarSyncSnapshot = getCalendarAppointmentFields(appointment);
          try {
            await saveState();
          } catch (error) {
            appointment.calendarEventId = previousLink.id;
            appointment.calendarEventCalendarId = previousLink.calendarId;
            appointment.calendarEventCalendarName = previousLink.calendarName;
            appointment.calendarEventFingerprint = previousLink.fingerprint;
            appointment.calendarSyncSnapshot = previousLink.snapshot;
            try {
              await nativePlatform.deleteCalendarEvent({ id: createdEventId });
            } catch (cleanupError) {
              console.error('Galenia no pudo limpiar un evento de calendario no vinculado.', cleanupError);
            }
            throw error;
          }
          if (previousLink.id) {
            try {
              await nativePlatform.deleteCalendarEvent({ id: previousLink.id });
            } catch (error) {
              console.error('Galenia no pudo retirar la versión anterior de una cita.', error);
              openDialog({
                title: 'Cita sincronizada con aviso',
                body: `La versión actualizada está en ${state.calendarSyncCalendarLabel || state.calendarSyncCalendarName}, pero no se pudo retirar la versión anterior. Comprueba el calendario para evitar un duplicado. ${error.message}`
              });
              return false;
            }
          }
          return true;
        } catch (error) {
          console.error('Galenia no pudo sincronizar la cita con el calendario.', error);
          openDialog({
            title: 'Cita guardada, pero no sincronizada',
            body: `La cita sigue guardada en Galenia. No se pudo actualizar el calendario ${state.calendarSyncCalendarLabel || state.calendarSyncCalendarName || 'seleccionado'}; revisa los permisos o la cuenta e inténtalo de nuevo. ${error.message}`
          });
          return false;
        }
      }

      async function removeAppointmentFromCalendar(appointment) {
        if (!appointment.calendarEventId) return true;
        const nativePlatform = window.GaleniaPlatform;
        try {
          if (!nativePlatform || !nativePlatform.isNative) {
            // En el navegador no hay acceso al calendario: se borra en Galenia y se avisa al usuario.
            return true;
          }
          await nativePlatform.deleteCalendarEvent({ id: appointment.calendarEventId });
          return true;
        } catch (error) {
          console.error('Galenia no pudo eliminar la cita del calendario.', error);
          openDialog({
            title: 'No se eliminó la cita del calendario',
            body: `La cita no se ha borrado de Galenia para evitar dejar un evento familiar desactualizado. Comprueba los permisos del calendario e inténtalo de nuevo. ${error.message}`
          });
          return false;
        }
      }

      function askHowToHandleDeletedCalendarEvent(appointment) {
        openDialog({
          title: 'La cita ya no está en Google Calendar',
          body: `Galenia conserva la cita de ${getMember(appointment.personId).name}. ¿Quieres volver a crearla en ${state.calendarSyncCalendarLabel || state.calendarSyncCalendarName} o borrarla también de Galenia?`,
          confirmLabel: 'Volver a crear en Google',
          cancelLabel: 'Borrar de Galenia',
          onConfirm: async () => {
            appointment.calendarEventId = '';
            appointment.calendarEventCalendarId = '';
            appointment.calendarEventFingerprint = '';
            appointment.calendarSyncSnapshot = null;
            await saveState();
            if (await syncAppointmentToCalendar(appointment.id)) await runBidirectionalCalendarSync();
          },
          onCancel: async () => {
            state.appointments = state.appointments.filter(item => item.id !== appointment.id);
            addAudit('Cita eliminada tras borrarse del calendario familiar');
            await saveState();
            render();
            await runBidirectionalCalendarSync();
          }
        });
      }

      async function resolveCalendarConflict(apptId, event, remoteFields, source) {
        const appointment = state.appointments.find(item => item.id === apptId);
        if (!appointment) return;
        const localFields = getCalendarAppointmentFields(appointment);
        const base = appointment.calendarSyncSnapshot || localFields;
        const localChanged = getChangedCalendarFields(base, localFields);
        const remoteChanged = getChangedCalendarFields(base, remoteFields);
        const merged = {};
        for (const field of Object.keys(localFields)) {
          merged[field] = remoteChanged.includes(field)
            && (!localChanged.includes(field) || source === 'google')
            ? remoteFields[field]
            : localFields[field];
        }
        Object.assign(appointment, merged);
        if (getChangedCalendarFields(merged, remoteFields).length) {
          if (!await syncAppointmentToCalendar(apptId)) return;
        } else {
          saveCalendarLinkSnapshot(appointment, event);
          await saveState();
        }
        renderPreservingFocus();
        await runBidirectionalCalendarSync();
      }

      function askHowToResolveCalendarConflict(appointment, event, remoteFields, localFields, conflicts) {
        const conflictDetails = conflicts.map(field => {
          const [label, localValue] = describeCalendarField(field, localFields[field]);
          const [, googleValue] = describeCalendarField(field, remoteFields[field]);
          return `${label}: Galenia «${localValue}» · Google «${googleValue}»`;
        }).join('; ');
        openDialog({
          title: 'La cita cambió en ambos sitios',
          body: `${getMember(appointment.personId).name}: ${conflictDetails}. Elige qué valor conservar en los campos que cambiaron en ambos sitios. Los cambios no conflictivos se combinarán.`,
          confirmLabel: 'Usar Google',
          cancelLabel: 'Usar Galenia',
          onConfirm: async () => resolveCalendarConflict(appointment.id, event, remoteFields, 'google'),
          onCancel: async () => resolveCalendarConflict(appointment.id, event, remoteFields, 'galenia')
        });
      }

      async function importCalendarAppointment(event, fields) {
        const appointment = {
          id: `appt-calendar-${Date.now()}-${state.appointments.length}`,
          personId: fields.personId,
          companionId: fields.companionId,
          specialty: 'Consulta médica',
          prep: 'none',
          needJustificante: false,
          justificanteDone: false,
          date: fields.date,
          time: fields.time,
          hospital: fields.hospital,
          phone: '',
          doctor: '',
          room: '',
          notes: '',
          postNotes: '',
          done: false,
          docs: [],
          questions: []
        };
        saveCalendarLinkSnapshot(appointment, event);
        state.appointments.push(appointment);
        addAudit(`Cita importada desde el calendario: ${getMember(fields.personId).name}`);
        await saveState();
      }

      async function runBidirectionalCalendarSync() {
        const nativePlatform = window.GaleniaPlatform;
        if (calendarSyncInProgress || !state.calendarSyncEnabled || !state.loggedIn || ui.isLocked
          || (state.activeFamilyId && !ui.cloudUnlocked)
          || !nativePlatform || !nativePlatform.isNative || Date.now() < calendarSyncRetryAfter) return;
        calendarSyncInProgress = true;
        try {
          const now = Date.now();
          const day = 24 * 60 * 60 * 1000;
          let startDate = now - 183 * day;
          let endDate = now + 730 * day;
          for (const appointment of state.appointments) {
            const appointmentStart = new Date(`${appointment.date}T${appointment.time || '00:00'}:00`).getTime();
            if (!Number.isFinite(appointmentStart)) continue;
            startDate = Math.min(startDate, appointmentStart - day);
            endDate = Math.max(endDate, appointmentStart + 2 * day);
          }
          const result = await nativePlatform.findCalendarEvents({
            startDate,
            endDate,
            calendarName: state.calendarSyncCalendarName
          });
          const events = (result.events || []).filter(event =>
            String(event.calendarId) === String(state.calendarSyncCalendarId)
          );
          let shouldRender = false;
          let pausedForDecision = false;
          const linkedEventIds = new Set(
            state.appointments.map(appointment => appointment.calendarEventId).filter(Boolean)
          );
          for (const appointment of state.appointments.slice()) {
            if (!appointment.calendarEventId) {
              const localFields = getCalendarAppointmentFields(appointment);
              const matchingEvent = events.find(event => {
                if (linkedEventIds.has(event.id)) return false;
                const remoteFields = getCalendarFieldsFromEvent(event, appointment);
                return remoteFields && getChangedCalendarFields(localFields, remoteFields).length === 0;
              });
              if (matchingEvent) {
                saveCalendarLinkSnapshot(appointment, matchingEvent);
                await saveState();
                linkedEventIds.add(matchingEvent.id);
                continue;
              }
              if (!await syncAppointmentToCalendar(appointment.id)) {
                pausedForDecision = true;
                break;
              }
              continue;
            }
            if (appointment.calendarEventCalendarId !== state.calendarSyncCalendarId) {
              if (!await syncAppointmentToCalendar(appointment.id)) {
                pausedForDecision = true;
                break;
              }
              continue;
            }
            const event = events.find(item => item.id === appointment.calendarEventId);
            if (!event) {
              askHowToHandleDeletedCalendarEvent(appointment);
              pausedForDecision = true;
              break;
            }
            const remoteFields = getCalendarFieldsFromEvent(event, appointment);
            if (!remoteFields) {
              openDialog({
                title: 'No se pudo interpretar un cambio del calendario',
                body: `El evento de ${getMember(appointment.personId).name} debe conservar el título «Cita médica · nombre» y la nota de acompañante para que Galenia pueda sincronizarlo. La cita local no se ha cambiado.`
              });
              pausedForDecision = true;
              break;
            }
            const localFields = getCalendarAppointmentFields(appointment);
            const base = appointment.calendarSyncSnapshot || localFields;
            const localChanged = getChangedCalendarFields(base, localFields);
            const remoteChanged = getChangedCalendarFields(base, remoteFields);
            const conflicts = remoteChanged.filter(field =>
              localChanged.includes(field) && localFields[field] !== remoteFields[field]
            );
            if (conflicts.length) {
              askHowToResolveCalendarConflict(appointment, event, remoteFields, localFields, conflicts);
              pausedForDecision = true;
              break;
            }
            const merged = {};
            for (const field of Object.keys(localFields)) {
              merged[field] = remoteChanged.includes(field) && !localChanged.includes(field)
                ? remoteFields[field]
                : localFields[field];
            }
            if (getChangedCalendarFields(localFields, merged).length) shouldRender = true;
            Object.assign(appointment, merged);
            if (getChangedCalendarFields(merged, remoteFields).length) {
              if (!await syncAppointmentToCalendar(appointment.id)) {
                pausedForDecision = true;
                break;
              }
            } else {
              const priorSnapshot = JSON.stringify(appointment.calendarSyncSnapshot || null);
              const priorFingerprint = appointment.calendarEventFingerprint;
              saveCalendarLinkSnapshot(appointment, event);
              if (priorSnapshot !== JSON.stringify(appointment.calendarSyncSnapshot)
                || priorFingerprint !== appointment.calendarEventFingerprint) await saveState();
            }
          }
          if (!pausedForDecision) {
            for (const event of events) {
              if (linkedEventIds.has(event.id) || !event.title?.startsWith('Cita médica · ')) continue;
              const fields = getCalendarFieldsFromEvent(event);
              if (!fields) {
                openDialog({
                  title: 'No se pudo importar una cita del calendario',
                  body: 'Para importar una cita, usa el título «Cita médica · nombre» y la nota «Acompaña: nombre» (o déjala vacía si va sin acompañante). El nombre debe corresponder a un familiar de Galenia.'
                });
                break;
              }
              await importCalendarAppointment(event, fields);
              linkedEventIds.add(event.id);
              shouldRender = true;
            }
          }
          calendarSyncRetryAfter = 0;
          if (shouldRender) renderPreservingFocus();
        } catch (error) {
          calendarSyncRetryAfter = Date.now() + 60_000;
          console.error('Galenia no pudo revisar los cambios del calendario.', error);
          openDialog({
            title: 'No se pudo revisar Google Calendar',
            body: `Las citas siguen guardadas en Galenia. Comprueba los permisos, la conexión y la sincronización de la cuenta del dispositivo; se volverán a revisar al abrir la app. ${error.message}`
          });
        } finally {
          calendarSyncInProgress = false;
        }
      }

      async function scheduleFollowUp(apptId, months) {
        const orig = state.appointments.find(x => x.id === apptId);
        if (!orig) return;
        const [y, m, d] = orig.date.split('-').map(Number);
        const next = new Date(y, m - 1 + months, d);
        const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
        const copy = JSON.parse(JSON.stringify(orig));
        copy.id = 'appt-' + Date.now();
        copy.date = iso;
        copy.done = false;
        copy.justificanteDone = false;
        copy.postNotes = '';
        state.appointments.push(copy);
        addAudit(`Revisión programada (+${months}m): ${copy.specialty}`);
        await saveState();
        await syncAppointmentToCalendar(copy.id);
        ui.selectedApptId = copy.id;
        render();
      }

      const {
        renderFooter, renderPrivacyPolicy,
        renderDrawer, renderGdprConsent, renderLogin, renderAppLock, renderHeader, renderApptCard,
        renderCitasView, renderApptDetail, renderWizardView, renderMedicacionView,
        renderAjustesView, renderDock, renderConflictBanner, renderCloudGate
      } = window.GaleniaModules.views.createRenderers({
        getState: () => state,
        ui, APP_VERSION, ICONS, MEMBER_COLORS, BLOOD_GROUPS, PREP_OPTIONS,
        CORE_SPECIALTIES, EXTRA_SPECIALTIES, TIME_SLOTS, MONTHS_ES, DAYS_SHORT,
        showSyncToast, FAMILY_CODE_MIN, FAMILY_CODE_MAX, BACKUP_PASS_MIN, PRIVACY_VERSION, TERMS_VERSION, MIN_AGE_YEARS, esc, futureDateStr,
        normalizeHexColor, areColorsSimilar,
        formatShortDate, parseApptDateTime, isPastAppt, getDaysDiff, getStatusBadge,
        getPrepInfo, findConflict, getMember
      });
      // Recordatorios: el día anterior a las 20:00 y 2 horas antes. Sin nombres ni especialidad en la notificación (se ve en pantalla de bloqueo).
      let lastReminderKey = '';
      function buildReminderItems() {
        const now = Date.now();
        const items = [];
        const hashId = (text) => {
          let h = 0;
          for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
          return (Math.abs(h) % 2000000000) + 1;
        };
        for (const a of state.appointments) {
          if (a.done || !a.date || !a.time) continue;
          const [y, m, dd] = a.date.split('-').map(Number);
          const [hh, mm] = a.time.split(':').map(Number);
          const when = new Date(y, m - 1, dd, hh, mm).getTime();
          const candidates = [
            { kind: 'dia-antes', at: new Date(y, m - 1, dd - 1, 20, 0).getTime(), title: 'Mañana tienes una cita médica', body: `Cita a las ${a.time} h. Abre Galenia para ver los detalles.` },
            { kind: 'dos-horas', at: when - 2 * 3600000, title: 'En 2 horas tienes una cita médica', body: `Cita a las ${a.time} h. Abre Galenia para ver los detalles.` }
          ];
          for (const c of candidates) {
            if (c.at > now) items.push({ id: hashId(`${a.id}|${c.kind}`), title: c.title, body: c.body, at: new Date(c.at) });
          }
        }
        return items;
      }

      function syncReminders() {
        const platform = window.GaleniaPlatform;
        if (!platform || !platform.isNative) return;
        if (!state.remindersEnabled) {
          lastReminderKey = '';
          return;
        }
        const items = buildReminderItems();
        const key = JSON.stringify(items.map(i => [i.id, i.at.getTime(), i.title]));
        if (key === lastReminderKey) return;
        lastReminderKey = key;
        platform.replaceReminders(items).catch(error => console.error('No se pudieron programar los recordatorios.', error));
      }

      /* Botón "Mostrar" en todos los campos de contraseña y PIN */
      function enhancePasswordFields() {
        document.querySelectorAll('input[type="password"]').forEach(input => {
          if (input.parentElement && input.parentElement.classList.contains('pw-wrap')) return;
          const wrap = document.createElement('span');
          wrap.className = 'pw-wrap';
          if (input.getAttribute('style')) wrap.setAttribute('style', input.getAttribute('style'));
          input.parentNode.insertBefore(wrap, input);
          wrap.appendChild(input);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pw-toggle';
          btn.dataset.action = 'toggle-pw';
          btn.innerHTML = ICONS.eye;
          btn.setAttribute('aria-label', 'Mostrar contraseña');
          btn.title = 'Mostrar contraseña';
          wrap.appendChild(btn);
        });
      }
      function render() {
        renderCore();
        enhancePasswordFields();
      }
      function renderCore() {
        try {
          applyPreferences();
          syncReminders();
          const root = document.getElementById('app');
          if (!root) return;
          if (!state.gdprAccepted || !state.gdprAgeConfirmedAt) {
            root.innerHTML = renderGdprConsent();
            return;
          }
          if (ui.isLocked && state.loggedIn) {
            root.innerHTML = renderAppLock();
            const pinInput = document.getElementById('appUnlockPinInput');
            if (ui.lockReady && pinInput) pinInput.focus();
            return;
          }
          if (!state.loggedIn) {
            root.innerHTML = renderLogin();
            return;
          }
          if (state.activeFamilyId && (!ui.cloudUser || !ui.cloudUnlocked)) {
            if (ui.cloudUser) autoOpenStoredFamily();
            root.innerHTML = renderCloudGate();
            return;
          }

          let mainContent = '';
          if (ui.selectedApptId) {
            mainContent = renderApptDetail();
          } else if (ui.tab === 'citas') {
            mainContent = renderCitasView();
          } else if (ui.tab === 'apuntar') {
            mainContent = renderWizardView();
          } else if (ui.tab === 'medicacion') {
            mainContent = renderMedicacionView();
          } else {
            mainContent = renderAjustesView();
          }

          root.innerHTML = `
            ${ui.syncToastText ? `<div class="sync-toast" role="status" aria-live="polite"><span class="sync-dot"></span> ${esc(ui.syncToastText)}</div>` : ''}
            <div class="app-shell">
              ${renderHeader()}
              ${ui.storageWarning ? `<div class="conflict-banner" style="margin-bottom:12px;" role="alert">${ICONS.alert} <span>${esc(ui.storageWarning)}</span></div>` : ''}
              ${renderConflictBanner()}
              <main id="appMain" tabindex="-1">${mainContent}</main>
              ${renderFooter()}
            </div>
            ${renderDock()}
          `;
        } catch (err) {
          const root = document.getElementById('app');
          if (root) {
            root.innerHTML = `<div style="padding:24px;max-width:500px;margin:24px auto;background:#FFF;border:1px solid #DDD;border-radius:18px;"><h2>Galenia · Recuperación</h2><p>Se ha restablecido la vista inicial.</p><button type="button" id="recoveryReloadBtn" style="padding:12px 18px;background:#0D9488;color:#FFF;border:none;border-radius:12px;font-weight:700;">Recargar</button></div>`;
            document.getElementById('recoveryReloadBtn')?.addEventListener('click', () => window.location.reload());
          }
        }
      }

      window.GaleniaModules.events.register({
        getState: () => state,
        setState: (nextState) => { state = nextState; },
        ui,
        config,
        actions: {
          addAudit, applyRemoteState, closeCipModal, closeDialog, closeEmergencyModal, closePinPrompt,
          closePrivacyPolicy, defaultState, decryptPayload, downloadICS, encryptPayload, flushPendingSave, formatShortDate, generateRecoveryCode,
          areColorsSimilar, normalizeHexColor, hashSecretWithSalt, verifySecretHash, openCipModal, openDialog, openEmergencyModal, openPrivacyPolicy, 
          randomSaltHex, refreshFamilyHash, render, renderCipModalContent,
          acceptCloudInvite, createCloudFamily, createRecoveryCode, saveRecoveryFile, recoverFamilyWithCode, updateProfileName, setMyMemberForFamily, deleteFamilyWithPassphrase, createCloudInvite, openCloudFamily, refreshFamilyMembers, removeCloudMember, cancelCloudInvite, changeFamilyPassphrase, createCloudJoinCode, joinCloudFamilyWithCode,
          refreshCloudFamilies, resolveFamilyConflictLocal, resolveFamilyConflictRemote,
          signInCloudAccount, signInWithGoogleAccount, signOutCloudAccount, signUpCloudAccount, sendCloudPasswordReset,
          completeCloudPasswordRecovery, syncActiveFamilyNow, lockCloudFamily, deleteCloudFamily,
          leaveCloudFamily, deleteCloudAccount, recordGdprConsent, exportPersonalData,
          renderDrawer, renderPreservingFocus, requireAdminAuth, resetDeviceKey, saveState,
          enableCalendarSync, loadCalendarsForSync, removeAppointmentFromCalendar, safeRemoveStorage, saveBlob, saveWizardAppt, isReadOnlyFamilyView, scheduleDebouncedSave, scheduleFollowUp, shareWhatsAppAppt,
          runBidirectionalCalendarSync, syncAppointmentToCalendar,
          resetAppLockTimer,
          showSyncToast, startWizard, toggleDrawer
        },
        get pendingDialogConfirmFn() { return pendingDialogConfirmFn; },
        get pendingDialogCancelFn() { return pendingDialogCancelFn; },
        get pendingAdminActionFn() { return pendingAdminActionFn; },
        get saveDebounceTimer() { return saveDebounceTimer; },
        set saveDebounceTimer(value) { saveDebounceTimer = value; },
        set hasUnsyncedLocalChanges(value) { hasUnsyncedLocalChanges = value; }
      });
      /* Synchronous initial render so the UI displays instantaneously */
      render();
      hydrateEncryptedVaultAsync();
      initializeCloudAccount();
})();
