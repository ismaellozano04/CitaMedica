(function () {
  const { config, storage, crypto: security, utils, platform } = window.GaleniaModules;
  const {
    APP_VERSION, STORAGE_KEY, CIPHER_KEY, META_KEY,
    CHANNEL_NAME, FAMILY_CODE_MIN, FAMILY_CODE_MAX, CLOUD_SYNC_AVAILABLE, CLOUD_PASS_MIN, BACKUP_PASS_MIN, DEBOUNCE_SAVE_MS,
    MEMBER_COLORS, BLOOD_GROUPS, PREP_OPTIONS, CORE_SPECIALTIES, EXTRA_SPECIALTIES,
    TIME_SLOTS, MONTHS_ES, DAYS_SHORT, ICONS
  } = config;
  const { safeGetStorage, safeSetStorage, safeRemoveStorage, loadMeta, saveMeta } = storage;
  const { saveBlob, shareText } = platform;
  const {
    generateRandomFamilyCode, generateRecoveryCode, resetDeviceKey, encryptWithDeviceKey,
    decryptWithDeviceKey, sha256Hex, randomSaltHex, hashSecretWithSalt, encryptPayload, decryptPayload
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
      let pendingAdminActionFn = null;
      const modalReturnFocus = new Map();
      let pendingCloudSyncConsent = null;
      let drawerReturnFocus = null;
      let appLockTimer = null;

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

      function storedCloudSyncConsentMatches(endpoint) {
        const meta = loadMeta();
        return !!meta.cloudSyncConsentAcceptedAt
          && meta.cloudSyncConsentEndpoint === endpoint;
      }

      function hasCloudSyncConsentFor(endpoint) {
        return !!pendingCloudSyncConsent && pendingCloudSyncConsent.endpoint === endpoint
          || storedCloudSyncConsentMatches(endpoint);
      }

      function stageCloudSyncConsent(endpoint) {
        pendingCloudSyncConsent = {
          acceptedAt: new Date().toISOString(),
          endpoint
        };
      }

      function revokeCloudSyncConsent() {
        pendingCloudSyncConsent = null;
        const meta = loadMeta();
        return saveMeta({
          ...meta,
          cloudSyncConsentAcceptedAt: '',
          cloudSyncConsentEndpoint: ''
        });
      }

      /* Custom Modal Dialogs (no native alert() or confirm()) */
      function openDialog({ title, body, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, onConfirm = null }) {
        pendingDialogConfirmFn = onConfirm;
        const content = document.getElementById('dialogContent');
        if (!content) return;
        content.innerHTML = `
          <div class="stack-md">
            <div>
              <h2 style="margin:0;font-size:1.12rem;">${esc(title)}</h2>
              <p class="sm-text muted" style="margin:8px 0 0;line-height:1.48;">${esc(body)}</p>
            </div>
            ${onConfirm ? `
              <div class="datetime-row">
                <button type="button" class="btn btn-secondary btn-sm" data-action="close-dialog">${esc(cancelLabel)}</button>
                <button type="button" class="btn ${danger ? 'btn-danger-soft' : 'btn-primary'} btn-sm" data-action="confirm-dialog">${esc(confirmLabel)}</button>
              </div>
            ` : `
              <button type="button" class="btn btn-primary btn-block btn-sm" data-action="close-dialog">Entendido</button>
            `}
          </div>
        `;
        openModal(document.getElementById('dialogModal'), '[data-action="close-dialog"]');
      }

      function closeDialog() {
        pendingDialogConfirmFn = null;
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
          familyCode: generateRandomFamilyCode(),
          appLockEnabled: !!meta.appLockEnabled,
          darkMode: !!meta.darkMode,
          fontScale: meta.fontScale || 'normal',
          privacy: false,
          simpleReadOnlyMode: false,
          adminPinHash: '',
          adminPinSalt: '',
          adminRecoveryHash: '',
          adminRecoverySalt: '',
          cloudSyncEnabled: false,
          cloudEndpoint: '',
          cloudAnonKey: '',
          updatedAt: Date.now(),
          members: [],
          customSpecialties: [],
          appointments: [],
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
              if (typeof parsed.loggedIn === 'boolean') merged.loggedIn = parsed.loggedIn;
              if (!CLOUD_SYNC_AVAILABLE || !storedCloudSyncConsentMatches(merged.cloudEndpoint)) merged.cloudSyncEnabled = false;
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
        selectedApptId: null,
        cipMemberId: '',
        confirmApptId: null,
        confirmSeconds: 15,
        confirmTimer: null,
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
        accMembersOpen: state.members.length === 0,
        accSecurityOpen: false,
        accPwaOpen: false,
        newMemberName: '',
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
        backupPassphrase: '',
        backupConfirmPassphrase: '',
        cloudPassphrase: '',
        pinSetupError: '',
        showPinSetup: false,
        deviceEncrypted: false,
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

      /* Background hydration for IndexedDB encrypted vault (never blocks initial render) */
      async function hydrateEncryptedVaultAsync() {
        try {
          const cipherStr = safeGetStorage(CIPHER_KEY);
          if (cipherStr) {
            const plain = await decryptWithDeviceKey(cipherStr);
            if (plain) {
              const parsed = JSON.parse(plain);
              if (parsed && Array.isArray(parsed.members)) {
                state = Object.assign(defaultState(), parsed);
                state.appLockEnabled = !!loadMeta().appLockEnabled;
                if (!CLOUD_SYNC_AVAILABLE || !storedCloudSyncConsentMatches(state.cloudEndpoint)) state.cloudSyncEnabled = false;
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

      /* Multi-tab & Cloud E2EE Sync */
      let liveChannel = null;
      const clientInstanceId = 'dev-' + Math.random().toString(36).slice(2, 9);

      try {
        if ('BroadcastChannel' in window) {
          liveChannel = new BroadcastChannel(CHANNEL_NAME);
          liveChannel.onmessage = (ev) => {
            if (!ev || !ev.data || ev.data.sender === clientInstanceId) return;
            if (ev.data.familyCode === state.familyCode && ev.data.payload) {
              handleIncomingRemoteState(ev.data.payload, 'Actualizado desde otra pestaña');
            }
          };
        }
      } catch (e) {}

      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        ui.deferredInstallPrompt = e;
        render();
      });

      function handleIncomingRemoteState(remote, toastMsg) {
        if (!CLOUD_SYNC_AVAILABLE || !state.cloudSyncEnabled || !storedCloudSyncConsentMatches(state.cloudEndpoint)) return;
        if (hasUnsyncedLocalChanges || saveDebounceTimer) {
          ui.conflictRemoteState = remote;
          renderPreservingFocus();
          return;
        }
        applyRemoteState(remote, toastMsg);
      }

      async function applyRemoteState(remote, toastMsg) {
        const keepOnboarded = state.onboarded;
        const keepGdpr = state.gdprAccepted;
        const keepAppLockEnabled = state.appLockEnabled;
        const keepDark = state.darkMode;
        const keepFont = state.fontScale;
        state = Object.assign(defaultState(), remote);
        state.appLockEnabled = keepAppLockEnabled;
        if (!CLOUD_SYNC_AVAILABLE || !storedCloudSyncConsentMatches(state.cloudEndpoint)) state.cloudSyncEnabled = false;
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
        const full = await sha256Hex('galenia-eu-v4:' + (state.familyCode || ''));
        ui.familyHashShort = full.slice(0, 12);
        return full;
      }

      function getCloudPassphrase() {
        return (ui.cloudPassphrase || '').trim();
      }

      async function pushCloudE2EE() {
        if (!CLOUD_SYNC_AVAILABLE || !state.cloudSyncEnabled) {
          ui.syncStatusText = ui.deviceEncrypted ? 'Cifrado en dispositivo' : 'Local';
          return;
        }
        const fullHash = await refreshFamilyHash();
        const cloudPass = getCloudPassphrase();
        if (!state.cloudSyncEnabled || !ui.isOnline || !storedCloudSyncConsentMatches(state.cloudEndpoint)) {
          ui.syncStatusText = ui.deviceEncrypted ? 'Cifrado en dispositivo' : 'Local';
          return;
        }
        const syncState = Object.assign({}, state);
        delete syncState.appLockEnabled;
        try {
          if (liveChannel) {
            liveChannel.postMessage({
              sender: clientInstanceId,
              familyCode: state.familyCode,
              familyHash: fullHash,
              payload: syncState
            });
          }
        } catch (e) {}

        if (state.cloudEndpoint && state.cloudAnonKey && cloudPass.length >= CLOUD_PASS_MIN && window.crypto && window.crypto.subtle) {
          try {
            ui.syncStatusText = 'Sincronizando...';
            const sharedSecret = state.familyCode + ':' + cloudPass;
            const cipherEnvelope = await encryptPayload(JSON.stringify(syncState), sharedSecret);
            const url = `${state.cloudEndpoint.replace(/\/$/, '')}/rest/v1/galenia_families?on_conflict=family_hash`;
            const res = await fetch(url, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'apikey': state.cloudAnonKey,
                'Authorization': `Bearer ${state.cloudAnonKey}`,
                'Prefer': 'resolution=merge-duplicates'
              },
              body: JSON.stringify({
                family_hash: fullHash,
                cipher_payload: cipherEnvelope,
                updated_at: new Date(state.updatedAt || Date.now()).toISOString()
              })
            });
            if (res.ok) {
              lastKnownRemoteUpdatedAt = state.updatedAt || Date.now();
              ui.syncStatusText = 'Nube cifrada';
            } else {
              ui.syncStatusText = 'Error de nube';
            }
          } catch (e) {
            ui.syncStatusText = ui.deviceEncrypted ? 'Cifrado en dispositivo' : 'Local';
          }
        } else {
          ui.syncStatusText = ui.deviceEncrypted ? 'Cifrado en dispositivo' : 'Local';
        }
      }

      async function pullCloudE2EE(manual) {
        if (!CLOUD_SYNC_AVAILABLE) {
          if (manual) {
            openDialog({
              title: 'Sincronización desactivada',
              body: 'La sincronización remota está temporalmente desactivada en esta versión. Tus datos permanecen en este dispositivo.'
            });
          }
          return;
        }
        const fullHash = await refreshFamilyHash();
        const cloudPass = getCloudPassphrase();
        if (!state.cloudSyncEnabled || !storedCloudSyncConsentMatches(state.cloudEndpoint) || !ui.isOnline || cloudPass.length < CLOUD_PASS_MIN) {
          if (manual) {
            openDialog({
              title: 'Sincronización no disponible',
              body: `Activa la sincronización con tu consentimiento, configura el servidor y usa una frase de cifrado de al menos ${CLOUD_PASS_MIN} caracteres con conexión a internet.`
            });
          }
          return;
        }
        if (state.cloudEndpoint && state.cloudAnonKey && window.crypto && window.crypto.subtle) {
          try {
            if (manual) {
              ui.syncStatusText = 'Comprobando...';
              renderPreservingFocus();
            }
            const metaUrl = `${state.cloudEndpoint.replace(/\/$/, '')}/rest/v1/galenia_families?family_hash=eq.${fullHash}&select=updated_at`;
            const metaRes = await fetch(metaUrl, {
              headers: {
                'apikey': state.cloudAnonKey,
                'Authorization': `Bearer ${state.cloudAnonKey}`
              }
            });
            if (!metaRes.ok) {
              ui.syncStatusText = 'Error de nube';
              if (manual) renderPreservingFocus();
              return;
            }
            const metaRows = await metaRes.json();
            if (!metaRows || !metaRows[0]) {
              ui.syncStatusText = 'Nube cifrada';
              if (manual) showSyncToast('Sincronización al día');
              return;
            }
            const remoteTs = Date.parse(metaRows[0].updated_at || '') || 0;
            if (!manual && remoteTs <= Math.max(state.updatedAt || 0, lastKnownRemoteUpdatedAt)) {
              return;
            }

            const url = `${state.cloudEndpoint.replace(/\/$/, '')}/rest/v1/galenia_families?family_hash=eq.${fullHash}&select=cipher_payload,updated_at`;
            const res = await fetch(url, {
              headers: {
                'apikey': state.cloudAnonKey,
                'Authorization': `Bearer ${state.cloudAnonKey}`
              }
            });
            if (res.ok) {
              const rows = await res.json();
              if (rows && rows[0] && rows[0].cipher_payload) {
                const sharedSecret = state.familyCode + ':' + cloudPass;
                const plain = await decryptPayload(rows[0].cipher_payload, sharedSecret);
                const remote = JSON.parse(plain);
                if ((remote.updatedAt || 0) > (state.updatedAt || 0)) {
                  handleIncomingRemoteState(remote, 'Datos actualizados desde la nube');
                } else if (manual) {
                  showSyncToast('Ya tienes la última versión');
                }
              }
              ui.syncStatusText = 'Nube cifrada';
            }
          } catch (e) {
            ui.syncStatusText = ui.deviceEncrypted ? 'Cifrado en dispositivo' : 'Local';
            if (manual) {
              openDialog({
                title: 'Error de conexión o descifrado',
                body: 'No se pudo conectar o descifrar desde el servidor configurado. Comprueba la URL HTTPS, la clave pública y la frase de paso.'
              });
            }
          }
        } else if (manual) {
          showSyncToast('Cifrado de dispositivo activo');
        }
        if (manual) renderPreservingFocus();
      }

      setInterval(() => {
        if (CLOUD_SYNC_AVAILABLE && state.loggedIn && state.cloudSyncEnabled && storedCloudSyncConsentMatches(state.cloudEndpoint) && state.cloudEndpoint && getCloudPassphrase().length >= CLOUD_PASS_MIN && ui.isOnline) {
          pullCloudE2EE(false);
        }
      }, 20000);

      window.addEventListener('online', () => { ui.isOnline = true; pushCloudE2EE(); renderPreservingFocus(); });
      window.addEventListener('offline', () => { ui.isOnline = false; ui.syncStatusText = 'Sin conexión'; renderPreservingFocus(); });
      document.addEventListener('pointerdown', resetAppLockTimer, { passive: true });
      document.addEventListener('keydown', resetAppLockTimer);
      document.addEventListener('touchstart', resetAppLockTimer, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) lockApp();
        else resetAppLockTimer();
      });
      window.addEventListener('pageshow', (event) => {
        if (event.persisted && state.appLockEnabled && state.loggedIn) lockApp();
        else resetAppLockTimer();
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
        if (!CLOUD_SYNC_AVAILABLE) state.cloudSyncEnabled = false;
        if (state.cloudSyncEnabled && !hasCloudSyncConsentFor(state.cloudEndpoint)) {
          state.cloudSyncEnabled = false;
        }
        state.updatedAt = Date.now();
        memoryFallback = state;
        const existingMeta = loadMeta();
        saveMeta({
          ...existingMeta,
          gdprAccepted: !!state.gdprAccepted,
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
        if (pendingCloudSyncConsent) {
          const meta = loadMeta();
          const accepted = pendingCloudSyncConsent;
          if (!saveMeta({
            ...meta,
            cloudSyncConsentAcceptedAt: accepted.acceptedAt,
            cloudSyncConsentEndpoint: accepted.endpoint
          })) {
            pendingCloudSyncConsent = null;
            state.cloudSyncEnabled = false;
            openDialog({
              title: 'No se guardó el consentimiento',
              body: 'El almacenamiento del navegador no permitió guardar tu autorización. La sincronización permanece desactivada.'
            });
            throw new Error('No se pudo guardar el consentimiento de sincronización.');
          }
          pendingCloudSyncConsent = null;
        }
        ui.deviceEncrypted = true;
        ui.storageWarning = '';
        hasUnsyncedLocalChanges = false;
        await pushCloudE2EE();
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
              <div class="cip-big-code">${esc(m.healthCard || 'Sin número registrado')}</div>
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
            <div class="row-between">
              <div class="row-wrap">
                <span class="icon-btn emergency-btn" style="width:40px;height:40px;">${ICONS.crossShield}</span>
                <div>
                  <h2 style="margin:0;font-size:1.15rem;">Ficha de Emergencia</h2>
                  <div class="xs-text muted">Alergias, grupo sanguíneo y tarjetas</div>
                </div>
              </div>
              <a href="tel:112" class="btn btn-sm" style="background:var(--danger);color:#FFF;">
                ${ICONS.phone} Llamar 112
              </a>
            </div>
            <div class="stack-sm">
              ${state.members.length ? state.members.map(m => `
                <div class="card" style="padding:13px 15px;">
                  <div class="row-between">
                    <div class="row-wrap">
                      <span class="person-avatar sm" style="--person-color:${m.color}">${esc(m.name[0])}</span>
                      <strong>${esc(m.name)}</strong>
                    </div>
                    <span class="status-pill" style="font-weight:800;">Grupo ${esc(m.blood || '—')}</span>
                  </div>
                  <div class="sm-text stack-xs" style="margin-top:8px;">
                    <div><span class="muted">Alergias:</span> <strong style="color:var(--danger);">${esc(m.allergies || 'Ninguna conocida')}</strong></div>
                    <div class="row-between">
                      <span><span class="muted">Tarjeta local:</span> <strong>${esc(m.healthCard || 'Sin registrar')}</strong></span>
                      ${m.healthCard ? `<button type="button" class="btn btn-secondary btn-xs no-print" data-action="copy-text" data-text="${esc(m.healthCard)}">Copiar</button>` : ''}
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

      async function saveWizardAppt() {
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

        const person = getMember(d.personId);
        if (ui.wizardEditId) {
          const idx = state.appointments.findIndex(a => a.id === ui.wizardEditId);
          if (idx >= 0) state.appointments[idx] = d;
          addAudit(`Cita editada: ${d.specialty} (${person.name})`);
        } else {
          state.appointments.push(d);
          addAudit(`Nueva cita: ${d.specialty} (${person.name})`);
        }
        await saveState();

        ui.confirmApptId = d.id;
        ui.confirmSeconds = 15;
        if (ui.confirmTimer) clearInterval(ui.confirmTimer);
        ui.confirmTimer = setInterval(() => {
          ui.confirmSeconds--;
          if (ui.confirmSeconds <= 0) {
            clearInterval(ui.confirmTimer);
            ui.confirmTimer = null;
            ui.confirmApptId = null;
            ui.tab = 'citas';
            render();
          } else {
            const bar = document.getElementById('confirmBarFill');
            const lbl = document.getElementById('confirmSecLabel');
            if (bar) bar.style.width = `${(ui.confirmSeconds / 15) * 100}%`;
            if (lbl) lbl.textContent = `${ui.confirmSeconds}s`;
          }
        }, 1000);
        render();
      }

      async function shareWhatsAppAppt(apptId) {
        const a = state.appointments.find(x => x.id === apptId);
        if (!a) return;
        const p = getMember(a.personId);
        const comp = a.companionId === 'solo' ? 'Va solo/a' : `Acompaña: ${getMember(a.companionId).name}`;
        const prep = getPrepInfo(a.prep);
        const lines = [
          `*Recordatorio de cita médica*`,
          `Familiar: *${p.name}*`,
          `Consulta: *${a.specialty}*`,
          `Fecha: *${formatShortDate(a.date)}* a las *${a.time} h*`,
          a.hospital ? `Centro: ${a.hospital}` : '',
          prep.id !== 'none' ? `Preparación: *${prep.label}*` : '',
          a.needJustificante ? `Recordatorio: Pedir justificante médico` : '',
          comp
        ].filter(Boolean);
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
        ui.selectedApptId = copy.id;
        render();
      }

      const {
        renderFooter, renderPrivacyPolicy,
        renderDrawer, renderGdprConsent, renderLogin, renderAppLock, renderHeader, renderApptCard,
        renderCitasView, renderApptDetail, renderWizardView, renderMedicacionView,
        renderAjustesView, renderDock, renderConflictBanner
      } = window.GaleniaModules.views.createRenderers({
        getState: () => state,
        ui, APP_VERSION, ICONS, MEMBER_COLORS, BLOOD_GROUPS, PREP_OPTIONS,
        CORE_SPECIALTIES, EXTRA_SPECIALTIES, TIME_SLOTS, MONTHS_ES, DAYS_SHORT,
        FAMILY_CODE_MIN, FAMILY_CODE_MAX, BACKUP_PASS_MIN, esc, futureDateStr,
        normalizeHexColor, areColorsSimilar,
        formatShortDate, parseApptDateTime, isPastAppt, getDaysDiff, getStatusBadge,
        getPrepInfo, findConflict, getMember
      });
      function render() {
        try {
          applyPreferences();
          const root = document.getElementById('app');
          if (!root) return;
          if (!state.gdprAccepted) {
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
            root.innerHTML = `<div style="padding:24px;max-width:500px;margin:24px auto;background:#FFF;border:1px solid #DDD;border-radius:18px;"><h2>Galenia · Recuperación</h2><p>Se ha restablecido la vista inicial.</p><button type="button" onclick="location.reload()" style="padding:12px 18px;background:#0D9488;color:#FFF;border:none;border-radius:12px;font-weight:700;">Recargar</button></div>`;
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
          areColorsSimilar, normalizeHexColor, hashSecretWithSalt, openCipModal, openDialog, openEmergencyModal, openPrivacyPolicy, pullCloudE2EE,
          pushCloudE2EE, randomSaltHex, refreshFamilyHash, render, renderCipModalContent,
          renderDrawer, renderPreservingFocus, requireAdminAuth, resetDeviceKey, saveState,
          revokeCloudSyncConsent, safeRemoveStorage, saveBlob, saveWizardAppt, scheduleDebouncedSave, scheduleFollowUp, shareWhatsAppAppt,
          stageCloudSyncConsent, resetAppLockTimer,
          showSyncToast, startWizard, toggleDrawer
        },
        get pendingDialogConfirmFn() { return pendingDialogConfirmFn; },
        get pendingAdminActionFn() { return pendingAdminActionFn; },
        get saveDebounceTimer() { return saveDebounceTimer; },
        set saveDebounceTimer(value) { saveDebounceTimer = value; },
        set hasUnsyncedLocalChanges(value) { hasUnsyncedLocalChanges = value; }
      });
      /* Synchronous initial render so the UI displays instantaneously */
      render();
      hydrateEncryptedVaultAsync();
})();
