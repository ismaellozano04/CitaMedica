// Cada paso empieza arriba, después del render (así no hay que subir a mano).
/* Confirmación visual en el propio botón (Copiado ✓ / Guardado ✓) */
/* Bloqueo de intentos de PIN: persistente en el dispositivo.
   Tras cada 5 fallos la espera crece: 30 s, 1 min, 2 min, 5 min, 15 min, 30 min, 1 h. */
const PIN_LOCK_KEY = 'galenia_pin_lock_v1';
const PIN_LOCK_STEPS_SEC = [30, 60, 120, 300, 900, 1800, 3600];
function readPinLock() {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_LOCK_KEY) || 'null');
    if (v && Number.isFinite(v.fails) && Number.isFinite(v.retryAt)) return v;
  } catch (e) {}
  return { fails: 0, retryAt: 0 };
}
function writePinLock(v) {
  try { localStorage.setItem(PIN_LOCK_KEY, JSON.stringify(v)); } catch (e) {}
}
/* Devuelve el texto de espera si el PIN está bloqueado, o '' si se puede probar. */
function pinLockMessage() {
  const lock = readPinLock();
  const left = lock.retryAt - Date.now();
  if (left <= 0) return '';
  const seconds = Math.ceil(left / 1000);
  const human = seconds >= 60 ? `${Math.ceil(seconds / 60)} minutos` : `${seconds} segundos`;
  return `Demasiados intentos. Espera ${human} antes de probar otra vez.`;
}
/* Registra el resultado de un intento de PIN. */
function recordPinResult(ok) {
  if (ok) { writePinLock({ fails: 0, retryAt: 0 }); return ''; }
  const lock = readPinLock();
  lock.fails += 1;
  let msg = 'PIN incorrecto. Comprueba los 6 dígitos e inténtalo de nuevo.';
  if (lock.fails % 5 === 0) {
    const level = Math.min(Math.floor(lock.fails / 5) - 1, PIN_LOCK_STEPS_SEC.length - 1);
    const waitSec = PIN_LOCK_STEPS_SEC[level];
    lock.retryAt = Date.now() + waitSec * 1000;
    msg = `PIN incorrecto. Se bloquean los intentos durante ${waitSec >= 60 ? Math.round(waitSec / 60) + ' minutos' : waitSec + ' segundos'}.`;
  }
  writePinLock(lock);
  return msg;
}

function flashButtonLabel(btn, text) {
  if (!btn || btn.dataset.flashing === '1') return;
  const original = btn.innerHTML;
  btn.dataset.flashing = '1';
  btn.classList.add('copy-done', 'flash-ok');
  btn.textContent = text;
  setTimeout(() => {
    btn.innerHTML = original;
    btn.classList.remove('copy-done', 'flash-ok');
    delete btn.dataset.flashing;
  }, 2000);
}

function scrollWizardTop() {
  const go = () => {
    window.scrollTo(0, 0);
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  };
  go();
  requestAnimationFrame(go);
  setTimeout(go, 60);
}
(function (modules) {
  modules.events = Object.freeze({
    register(context) {
      const { ui } = context;
      const {
        STORAGE_KEY, CIPHER_KEY, META_KEY, FAMILY_CODE_MIN, FAMILY_CODE_MAX,
        CLOUD_PASS_MIN, BACKUP_PASS_MIN, BACKUP_FORMAT, MEMBER_COLORS, CORE_SPECIALTIES, EXTRA_SPECIALTIES, ICONS,
        PRIVACY_VERSION, TERMS_VERSION, MIN_AGE_YEARS
      } = context.config;
      const {
        applyRemoteState, closeCipModal, closeDialog, closeEmergencyModal, closePinPrompt,
        closePrivacyPolicy,
        defaultState, downloadICS, flushPendingSave, formatShortDate, generateRecoveryCode,
        areColorsSimilar, decryptPayload, encryptPayload, normalizeHexColor, hashSecretWithSalt, verifySecretHash,
        openCipModal, openDialog, openEmergencyModal, openPrivacyPolicy, 
        randomSaltHex, refreshFamilyHash, render, renderCipModalContent,
        renderDrawer, renderPreservingFocus, requireAdminAuth, resetDeviceKey, saveState,
        safeRemoveStorage, saveBlob, saveWizardAppt, isReadOnlyFamilyView, scheduleDebouncedSave, scheduleFollowUp, shareWhatsAppAppt,
        resetAppLockTimer,
        acceptCloudInvite, createCloudFamily, createRecoveryCode, saveRecoveryFile, recoverFamilyWithCode, updateProfileName, setMyMemberForFamily, deleteFamilyWithPassphrase, createCloudInvite, openCloudFamily, refreshFamilyMembers, removeCloudMember, cancelCloudInvite, changeFamilyPassphrase, createCloudJoinCode, joinCloudFamilyWithCode,
        refreshCloudFamilies, resolveFamilyConflictLocal, resolveFamilyConflictRemote,
        signInCloudAccount, signInWithGoogleAccount, signOutCloudAccount, signUpCloudAccount, syncActiveFamilyNow, lockCloudFamily,
        deleteCloudFamily, leaveCloudFamily, deleteCloudAccount, recordGdprConsent, exportPersonalData,
        sendCloudPasswordReset, completeCloudPasswordRecovery,
        enableCalendarSync, loadCalendarsForSync, removeAppointmentFromCalendar, runBidirectionalCalendarSync, syncAppointmentToCalendar,
        showSyncToast, startWizard, toggleDrawer
      } = context.actions;
      const addAudit = () => {
        if (context.getState()) context.getState().auditLog = [];
      };
      const state = new Proxy(Object.create(null), {
        get: (_, property) => context.getState()[property],
        set: (_, property, value) => { context.getState()[property] = value; return true; },
        ownKeys: () => Reflect.ownKeys(context.getState()),
        getOwnPropertyDescriptor: (_, property) => {
          const descriptor = Object.getOwnPropertyDescriptor(context.getState(), property);
          return descriptor ? { ...descriptor, configurable: true } : undefined;
        }
      });

      function findSimilarMemberColor(color, excludedIndex = -1) {
        return state.members.find((member, index) =>
          index !== excludedIndex && areColorsSimilar(color, member.color)
        );
      }

      function reportSimilarMemberColor(color, excludedIndex = -1) {
        const member = findSimilarMemberColor(color, excludedIndex);
        if (!member) return false;
        openDialog({
          title: 'Color demasiado parecido',
          body: `Ese color se parece demasiado al que usa ${member.name}. Elige un tono distinto; no se ha guardado ningún cambio.`
        });
        return true;
      }

      let cloudEmailCooldownTimer = null;

      function startCloudEmailCooldown(duration, message) {
        ui.cloudEmailCooldownUntil = Date.now() + duration;
        ui.cloudEmailCooldownMessage = message;
        if (cloudEmailCooldownTimer) clearTimeout(cloudEmailCooldownTimer);
        cloudEmailCooldownTimer = setTimeout(() => {
          ui.cloudEmailCooldownUntil = 0;
          ui.cloudEmailCooldownMessage = '';
          cloudEmailCooldownTimer = null;
          renderPreservingFocus();
        }, duration);
      }

      function hideAdminRecoveryLater() {
        clearTimeout(ui.adminRecTimer);
        ui.adminRecTimer = setTimeout(() => { ui.generatedRecoveryCode = ''; render(); }, 60000);
      }

      async function runCloudAction(action) {
        ui.cloudBusy = true;
        ui.cloudError = '';
        ui.cloudMessage = '';
        renderPreservingFocus();
        try {
          await action();
          if (ui.cloudUnlocked && state.activeFamilyId) await refreshFamilyMembers().catch(() => {});
          if (ui.cloudMessage) {
            const okMessage = ui.cloudMessage;
            ui.cloudMessage = '';
            showSyncToast(okMessage);
          }
        } catch (error) {
          const errorMessage = error.message || 'No se pudo completar la operación de Supabase.';
          const rateLimitDetails = `${error.code || ''} ${errorMessage}`.toLowerCase();
          const emailRateLimited = rateLimitDetails.includes('over_email_send_rate_limit')
            || (rateLimitDetails.includes('email') && rateLimitDetails.includes('rate limit'));
          if (emailRateLimited) {
            const cooldownMessage = 'Supabase ha limitado los correos del proyecto. No vuelvas a solicitar uno durante al menos una hora; configura SMTP propio para aumentar el límite.';
            startCloudEmailCooldown(60 * 60 * 1000, cooldownMessage);
            ui.cloudError = cooldownMessage;
          } else {
            ui.cloudError = errorMessage;
          }
          console.error('Galenia no pudo completar una operación de familia en Supabase.', error);
        } finally {
          ui.cloudBusy = false;
          renderPreservingFocus();
        }
      }

      async function runCloudEmailAction(action) {
        if (Date.now() < ui.cloudEmailCooldownUntil) {
          ui.cloudError = ui.cloudEmailCooldownMessage || 'Espera antes de solicitar otro correo.';
          renderPreservingFocus();
          return;
        }
        await runCloudAction(action);
        if (!ui.cloudError) {
          startCloudEmailCooldown(60 * 1000, 'Espera un minuto antes de solicitar otro correo.');
          renderPreservingFocus();
        }
      }

      function isValidEmailAddress(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      }

      function restoreBackup(backupState, legacyPlaintext) {
        requireAdminAuth(
          'Restaurar copia de seguridad',
          'Autoriza con el PIN de administrador para reemplazar los datos actuales',
          async () => {
            await flushPendingSave();
            const keepPinHash = state.adminPinHash;
            const keepPinSalt = state.adminPinSalt;
            const keepRecHash = state.adminRecoveryHash;
            const keepRecSalt = state.adminRecoverySalt;
            const keepAppLockEnabled = state.appLockEnabled;
            context.setState(Object.assign(defaultState(), backupState));
            state.adminPinHash = keepPinHash;
            state.adminPinSalt = keepPinSalt;
            state.adminRecoveryHash = keepRecHash;
            state.adminRecoverySalt = keepRecSalt;
            state.appLockEnabled = keepAppLockEnabled;
            state.loggedIn = true;
            state.onboarded = true;
            state.gdprAccepted = true;
            addAudit(legacyPlaintext ? 'Copia JSON antigua restaurada' : 'Copia cifrada restaurada');
            ui.localVaultUnreadable = false;
            await saveState();
            clearBackupPassphrases();
            showSyncToast(legacyPlaintext ? 'Copia antigua restaurada · conviértela en cifrada' : 'Copia cifrada restaurada ✓');
            render();
          }
        );
      }

      function confirmBackupRestore(backupState, legacyPlaintext) {
        openDialog({
          title: legacyPlaintext ? 'Restaurar copia JSON sin cifrar' : 'Restaurar copia cifrada',
          body: legacyPlaintext
            ? 'Este archivo antiguo no está cifrado. Importarlo reemplazará los datos actuales; después, protégelo y crea una nueva copia cifrada.'
            : 'Esta acción reemplazará los datos actuales con el contenido de la copia cifrada.',
          confirmLabel: 'Continuar',
          danger: true,
          onConfirm: () => restoreBackup(backupState, legacyPlaintext)
        });
      }

      function clearBackupPassphrases() {
        ui.backupPassphrase = '';
        ui.backupConfirmPassphrase = '';
        const passphraseInput = document.getElementById('backupPassphraseInput');
        const confirmationInput = document.getElementById('backupConfirmPassphraseInput');
        if (passphraseInput) passphraseInput.value = '';
        if (confirmationInput) confirmationInput.value = '';
      }

      function isValidBackupState(value) {
        return !!value
          && typeof value === 'object'
          && !Array.isArray(value)
          && Array.isArray(value.members)
          && Array.isArray(value.appointments);
      }
/* Keyboard support for role="button" */
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute('role') === 'button') {
    e.preventDefault();
    e.target.click();
  }
});

/* Event Delegation */
// El selector de fecha se abre al pulsar el campo, no solo el icono.
document.addEventListener('click', (e) => {
  const input = e.target;
  if (input && input.classList && input.classList.contains('date-native-overlay') && input.showPicker) {
    try { input.showPicker(); } catch (err) { /* algunos navegadores solo lo permiten desde el icono */ }
  }
});

// Recuerda si cada bloque plegable de familia está abierto, para que un re-render no lo cambie.
document.addEventListener('toggle', (e) => {
  const section = e.target && e.target.dataset ? e.target.dataset.section : '';
  if (section && ui.cloudSections) ui.cloudSections[section] = e.target.open;
}, true);

document.addEventListener('click', async (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'cloud-toggle-password') {
    const input = document.getElementById(target.dataset.passwordTarget);
    if (!input) return;
    const isVisible = input.type === 'password';
    input.type = isVisible ? 'text' : 'password';
    const label = isVisible ? 'Ocultar contraseña' : 'Mostrar contraseña';
    target.innerHTML = isVisible ? ICONS.eyeOff : ICONS.eye;
    target.setAttribute('aria-label', label);
    target.title = label;
    target.setAttribute('aria-pressed', String(isVisible));
    return;
  }
  if (action === 'cloud-google-signin') {
    await runCloudAction(signInWithGoogleAccount);
    return;
  }
  if (action === 'cloud-reset-password') {
    const email = document.getElementById('cloudAccountEmailInput')?.value || '';
    await runCloudEmailAction(() => sendCloudPasswordReset(email));
    return;
  }
  if (action === 'cloud-sign-out') {
    openDialog({
      title: 'Cerrar sesión de Galenia',
      body: 'Se sincronizarán primero los cambios pendientes. Después se retirarán de este dispositivo los datos de la familia abierta; la copia cifrada de Supabase no se borrará.',
      confirmLabel: 'Cerrar sesión',
      onConfirm: () => runCloudAction(signOutCloudAccount)
    });
    return;
  }
  if (action === 'open-terms') {
    openDialog({
      title: 'Términos de uso',
      body: `Galenia es una herramienta de organización personal y familiar. No sustituye el criterio médico profesional. Eres responsable de los datos que introduces, incluidos los de las personas a tu cargo. Las personas menores de ${MIN_AGE_YEARS} años deben usar Galenia a través de una persona adulta responsable, que gestiona sus datos. Los términos completos están pendientes de revisión legal antes de publicar la app.`
    });
    return;
  }

  if (action === 'save-admin-recovery-file') {
    saveRecoveryFile(ui.generatedRecoveryCode, 'Clave de recuperación');
    flashButtonLabel(target, 'Guardado ✓');
    return;
  }
  if (action === 'cloud-save-recovery-file') {
    saveRecoveryFile(ui.cloudRecoveryCode);
    flashButtonLabel(target, 'Guardado ✓');
    return;
  }
  if (action === 'cloud-create-recovery') {
    await runCloudAction(() => createRecoveryCode());
    return;
  }
  if (action === 'cloud-hide-recovery-code') {
    ui.cloudRecoveryCode = '';
    render();
    return;
  }
  if (action === 'cloud-toggle-recover') {
    ui.cloudRecoverOpen = !ui.cloudRecoverOpen;
    ui.cloudError = '';
    render();
    return;
  }
  if (action === 'cloud-open-delete-family') {
    ui.cloudDeleteOpen = true;
    ui.cloudError = '';
    render();
    return;
  }

  if (action === 'cloud-close-delete-family') {
    ui.cloudDeleteOpen = false;
    render();
    return;
  }

  if (action === 'pro-preview-plan') {
    ui.proPlanPreview = target.dataset.plan;
    render();
    return;
  }

  if (action === 'cloud-retry-open') {
    ui.cloudAutoOpenFailed = false;
    ui.cloudError = '';
    render();
    return;
  }

  if (action === 'cloud-refresh-families') {
    await runCloudAction(refreshCloudFamilies);
    return;
  }
  if (action === 'cloud-sync-now') {
    await runCloudAction(syncActiveFamilyNow);
    return;
  }
  if (action === 'cloud-refresh-members') {
    await runCloudAction(refreshFamilyMembers);
    return;
  }
  if (action === 'remove-family-member') {
    const userId = target.dataset.user;
    openDialog({
      title: 'Quitar miembro de la familia',
      body: '¿Seguro que quieres quitar a esta persona de la familia? Perderá acceso a los cambios futuros, pero lo que ya tenga descargado en su dispositivo no se borrará.',
      confirmLabel: 'Sí, quitar',
      cancelLabel: 'Cancelar',
      danger: true,
      onConfirm: async () => {
        await runCloudAction(() => removeCloudMember(userId));
      }
    });
    return;
  }
  if (action === 'cloud-generate-join-code') {
    await runCloudAction(createCloudJoinCode);
    return;
  }
  if (action === 'cancel-family-invite') {
    await runCloudAction(() => cancelCloudInvite(target.dataset.invite));
    return;
  }
  if (action === 'cloud-toggle-passphrase-view') {
    if (ui.cloudShowPassphrase) {
      ui.cloudShowPassphrase = false;
      render();
      return;
    }
    if (!state.adminPinHash || !state.adminPinSalt) {
      openDialog({ title: 'Falta el PIN de administrador', body: 'Para ver la contraseña de la familia, primero crea un PIN de administrador de 6 dígitos en Ajustes → Seguridad.' });
      render();
      return;
    }
    render();
    requireAdminAuth('Mostrar contraseña de la familia', 'Introduce tu PIN de administrador para ver la contraseña de esta familia.', () => {
      ui.cloudShowPassphrase = true;
      render();
    });
    return;
  }
  if (action === 'open-invite-mail') {
    const to = ui.cloudLastInviteEmail || '';
    const subject = 'Invitación a una familia en Galenia';
    const body = [
      'Te invito a unirte a mi familia en Galenia.',
      '',
      `Código de invitación: ${ui.cloudLastInviteToken}`,
      '',
      'Abre Galenia, inicia sesión con este correo y usa «Aceptar invitación».',
      'Te enviaré la contraseña de la familia por otro medio, no por correo.'
    ].join('\n');
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return;
  }

  if (action === 'open-privacy-policy') { openPrivacyPolicy(); return; }
  if (action === 'close-privacy-bg' && e.target === target) { closePrivacyPolicy(); return; }
  if (action === 'close-privacy') { closePrivacyPolicy(); return; }

  if (action === 'close-drawer-bg' && e.target === target) { toggleDrawer(false); return; }
  if (action === 'close-emergency-bg' && e.target === target) { closeEmergencyModal(); return; }
  if (action === 'close-emergency') { closeEmergencyModal(); return; }
  if (action === 'print-emergency') { window.print(); return; }
  if (action === 'open-emergency') { openEmergencyModal(); return; }
  if (action === 'open-drawer') { toggleDrawer(true); return; }

  if (action === 'close-dialog-bg' && e.target === target) { closeDialog(); return; }
  if (action === 'cancel-dialog') {
    const fn = context.pendingDialogCancelFn;
    closeDialog();
    if (typeof fn === 'function') await fn();
    return;
  }
  if (action === 'close-dialog') { closeDialog(); return; }
  if (action === 'confirm-dialog') {
    const fn = context.pendingDialogConfirmFn;
    closeDialog();
    if (typeof fn === 'function') await fn();
    return;
  }

  if (action === 'close-pin-prompt-bg' && e.target === target) { closePinPrompt(); return; }
  if (action === 'close-pin-prompt') { closePinPrompt(); return; }

  if (action === 'toggle-recovery-box') {
    const box = document.getElementById('adminRecoveryBox');
    if (box) {
      box.style.display = box.style.display === 'none' ? 'flex' : 'none';
      const rInp = document.getElementById('adminRecoveryInput');
      if (rInp && box.style.display === 'flex') rInp.focus();
    }
    return;
  }

  if (action === 'verify-recovery-code') {
    const rInp = document.getElementById('adminRecoveryInput');
    const newPinInp = document.getElementById('adminRecoveryNewPinInput');
    const errEl = document.getElementById('adminVerifyError');
    const code = rInp ? rInp.value.trim().toUpperCase() : '';
    const newPin = newPinInp ? newPinInp.value.trim() : '';
    if (!code) {
      if (errEl) { errEl.textContent = 'Introduce tu clave de recuperación (REC-XXXX-XXXX).'; errEl.style.display = 'flex'; }
      return;
    }
    if (!/^\d{6}$/.test(newPin)) {
      if (errEl) { errEl.textContent = 'El nuevo PIN debe tener exactamente 6 cifras numéricas.'; errEl.style.display = 'flex'; }
      return;
    }
    const recoveryCheck = await verifySecretHash(code, state.adminRecoverySalt || '', state.adminRecoveryHash);
    if (recoveryCheck.ok) {
      const fn = context.pendingAdminActionFn;
      closePinPrompt();
      const pinSalt = randomSaltHex();
      const nextRecCode = generateRecoveryCode();
      const nextRecSalt = randomSaltHex();
      state.adminPinSalt = pinSalt;
      state.adminPinHash = await hashSecretWithSalt(newPin, pinSalt);
      state.adminRecoverySalt = nextRecSalt;
      state.adminRecoveryHash = await hashSecretWithSalt(nextRecCode, nextRecSalt);
      ui.generatedRecoveryCode = nextRecCode;
      hideAdminRecoveryLater();
      ui.accSecurityOpen = true;
      addAudit('PIN restablecido con clave de recuperación');
      await saveState();
      if (ui.isLocked) {
        ui.isLocked = false;
        ui.appLockError = '';
        ui.appLockAttempts = 0;
      }
      showSyncToast('Nuevo PIN guardado · Guarda la nueva clave');
      resetAppLockTimer();
      if (typeof fn === 'function') await fn();
      render();
    } else if (errEl) {
      errEl.textContent = 'Clave de recuperación incorrecta.';
      errEl.style.display = 'flex';
    }
    return;
  }

  if (action === 'toggle-recovery-panel') {
    ui.showRecoveryPanel = !ui.showRecoveryPanel;
    ui.settingsRecoveryError = '';
    render();
    return;
  }

  if (action === 'recover-pin-from-settings') {
    const codeInp = document.getElementById('settingsRecoveryCodeInput');
    const pinInp = document.getElementById('settingsRecoveryNewPinInput');
    const code = (codeInp ? codeInp.value : ui.settingsRecoveryCodeInput).trim().toUpperCase();
    const newPin = (pinInp ? pinInp.value : ui.settingsRecoveryNewPinInput).trim();
    if (!code) {
      ui.settingsRecoveryError = 'Introduce tu clave de recuperación (REC-XXXX-XXXX).';
      render();
      return;
    }
    if (!/^\d{6}$/.test(newPin)) {
      ui.settingsRecoveryError = 'Introduce un nuevo PIN de exactamente 6 cifras numéricas.';
      render();
      return;
    }
    const recoveryCheck = await verifySecretHash(code, state.adminRecoverySalt || '', state.adminRecoveryHash);
    if (!recoveryCheck.ok) {
      ui.settingsRecoveryError = 'La clave de recuperación no coincide. Comprueba los caracteres.';
      render();
      return;
    }
    const pinSalt = randomSaltHex();
    const nextRecCode = generateRecoveryCode();
    const nextRecSalt = randomSaltHex();
    state.adminPinSalt = pinSalt;
    state.adminPinHash = await hashSecretWithSalt(newPin, pinSalt);
    state.adminRecoverySalt = nextRecSalt;
    state.adminRecoveryHash = await hashSecretWithSalt(nextRecCode, nextRecSalt);
    ui.generatedRecoveryCode = nextRecCode;
    hideAdminRecoveryLater();
    ui.settingsRecoveryCodeInput = '';
    ui.settingsRecoveryNewPinInput = '';
    ui.settingsRecoveryError = '';
    ui.showRecoveryPanel = false;
    addAudit('PIN de administrador restablecido mediante clave de recuperación');
    await saveState();
    if (ui.isLocked) {
      ui.isLocked = false;
      ui.appLockError = '';
      ui.appLockAttempts = 0;
    }
    showSyncToast('Nuevo PIN guardado ✓ · Copia tu nueva clave');
    resetAppLockTimer();
    render();
    return;
  }

  if (action === 'close-cip-bg' && e.target === target) { closeCipModal(); return; }
  if (action === 'close-cip') { closeCipModal(); return; }
  if (action === 'open-cip') { openCipModal(); return; }
  if (action === 'open-cip-person') { openCipModal(target.dataset.person); return; }
  if (action === 'select-cip-member') {
    ui.cipMemberId = target.dataset.person;
    renderCipModalContent();
    return;
  }
  if (action === 'go-add-member-from-modal') {
    closeCipModal();
    ui.selectedApptId = null;
    ui.tab = 'ajustes';
    ui.accMembersOpen = true;
    render();
    return;
  }

  if (action === 'resolve-conflict-local') {
    if (ui.cloudConflictRevision) {
      await runCloudAction(resolveFamilyConflictLocal);
      return;
    }
    ui.conflictRemoteState = null;
    await flushPendingSave();
    await saveState();
    showSyncToast('Tus cambios locales se han conservado');
    render();
    return;
  }
  if (action === 'resolve-conflict-remote') {
    if (ui.cloudConflictRevision) {
      await runCloudAction(resolveFamilyConflictRemote);
      return;
    }
    if (context.saveDebounceTimer) { clearTimeout(context.saveDebounceTimer); context.saveDebounceTimer = null; }
    context.hasUnsyncedLocalChanges = false;
    if (ui.conflictRemoteState) {
      await applyRemoteState(ui.conflictRemoteState, 'Versión remota aplicada');
    }
    return;
  }

  if (action === 'toggle-pw') {
    const input = target.parentElement && target.parentElement.querySelector('input');
    if (input) {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      target.innerHTML = show ? ICONS.eyeOff : ICONS.eye;
      target.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
      target.title = show ? 'Ocultar contraseña' : 'Mostrar contraseña';
    }
    return;
  }
  if (action === 'toggle-name-form') {
    ui.showNameForm = !ui.showNameForm;
    render();
    return;
  }
  if (action === 'copy-text') {
    const txt = target.dataset.text || '';
    if (txt) {
      const btn = target;
      const showCopied = () => flashButtonLabel(btn, 'Copiado ✓');
      const fallbackCopy = () => {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (err) {}
        document.body.removeChild(ta);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(showCopied).catch(() => { fallbackCopy(); showCopied(); });
      } else {
        fallbackCopy();
        showCopied();
      }
    }
    return;
  }
  if (action === 'accept-gdpr') {
    const termsAccepted = document.getElementById('gdprTermsConsentInput')?.checked;
    const healthAccepted = document.getElementById('gdprHealthConsentInput')?.checked;
    const ageConfirmed = document.getElementById('gdprAgeConsentInput')?.checked;
    if (!ageConfirmed) {
      openDialog({
        title: 'Confirma tu edad',
        body: `Para usar Galenia necesitas tener al menos ${MIN_AGE_YEARS} años. Si tienes menos, una persona adulta de tu familia puede gestionar Galenia y tus datos por ti. Gracias por entenderlo.`
      });
      return;
    }
    if (!termsAccepted || !healthAccepted) {
      openDialog({
        title: 'Aceptación obligatoria',
        body: 'Debes marcar las dos casillas para aceptar los términos y el tratamiento cifrado de datos identificativos y de salud.'
      });
      return;
    }
    const acceptedAt = new Date().toISOString();
    state.gdprAccepted = true;
    state.gdprAcceptedAt = acceptedAt;
    state.gdprAgeConfirmedAt = acceptedAt;
    state.gdprPrivacyVersion = PRIVACY_VERSION;
    state.gdprTermsVersion = TERMS_VERSION;
    addAudit('Uso local de Galenia aceptado');
    await saveState();
    await recordGdprConsent();
    render();
    return;
  }

  if (action === 'toggle-dark') { state.darkMode = !state.darkMode; await saveState(); render(); return; }
  if (action === 'toggle-dark-drawer') { state.darkMode = !state.darkMode; await saveState(); renderDrawer(); render(); return; }

  if (action === 'cycle-font') {
    const order = ['normal', 'lg', 'xl'];
    state.fontScale = order[(order.indexOf(state.fontScale) + 1) % order.length];
    await saveState();
    render();
    return;
  }
  if (action === 'cycle-font-drawer') {
    const order = ['normal', 'lg', 'xl'];
    state.fontScale = order[(order.indexOf(state.fontScale) + 1) % order.length];
    await saveState();
    renderDrawer();
    render();
    return;
  }

  if (action === 'toggle-privacy') { state.privacy = !state.privacy; await saveState(); render(); return; }
  if (action === 'toggle-privacy-drawer') { state.privacy = !state.privacy; await saveState(); renderDrawer(); render(); return; }
  if (action === 'load-calendar-options') { await loadCalendarsForSync(); return; }
  if (action === 'enable-calendar-sync') {
    const calendarSelect = document.getElementById('calendarSyncSelect');
    await enableCalendarSync(calendarSelect ? calendarSelect.value : '');
    return;
  }
  if (action === 'disable-calendar-sync') {
    state.calendarSyncEnabled = false;
    await saveState();
    showSyncToast('Sincronización automática desactivada ✓');
    render();
    return;
  }
  if (action === 'sync-existing-appointments') {
    for (const appointment of state.appointments) {
      if (!await syncAppointmentToCalendar(appointment.id)) break;
    }
    await runBidirectionalCalendarSync();
    return;
  }

  if (action === 'logout') {
    await flushPendingSave();
    if (state.activeFamilyId && ui.cloudUnlocked) {
      try {
        await syncActiveFamilyNow();
      } catch (error) {
        ui.cloudError = error.message || 'No se pudieron sincronizar los cambios antes de salir.';
        openDialog({
          title: 'No se cerró la sesión local',
          body: 'No se pudo confirmar la sincronización. Resuelve el conflicto o vuelve a intentarlo para no perder cambios familiares.'
        });
        render();
        return;
      }
      lockCloudFamily();
    }
    toggleDrawer(false);
    ui.isLocked = false;
    if (ui.confirmTimer) { clearInterval(ui.confirmTimer); ui.confirmTimer = null; }
    if (ui.confirmFrame) { cancelAnimationFrame(ui.confirmFrame); ui.confirmFrame = null; }
    ui.selectedApptId = null;
    ui.confirmApptId = null;
    ui.confirmSeconds = 10;
    ui.loginError = '';
    state.loggedIn = false;
    await saveState();
    resetAppLockTimer();
    render();
    return;
  }

  if (action === 'unlock-biometric') {
    try {
      await window.GaleniaPlatform.authenticateBiometry({
        reason: 'Confirma tu identidad para abrir Galenia'
      });
      ui.isLocked = false;
      ui.lockReady = true;
      ui.appLockError = '';
      resetAppLockTimer();
      render();
    } catch (error) {
      ui.appLockError = error.message || 'No se pudo confirmar tu identidad.';
      render();
    }
    return;
  }

  if (action === 'toggle-biometric-lock') {
    requireAdminAuth('Proteger el acceso biométrico', 'Autoriza el cambio con el PIN de administrador', async () => {
      if (!window.GaleniaPlatform?.isNative) {
        openDialog({
          title: 'Solo disponible en la app instalada',
          body: 'Face ID o la huella están disponibles en las versiones Android e iOS instaladas, no en el navegador web.'
        });
        return;
      }
      if (!state.biometricEnabled) {
        try {
          const availability = await window.GaleniaPlatform.checkBiometry();
          if (!availability.isAvailable) {
            throw new Error('No hay biometría o credenciales del dispositivo configuradas.');
          }
          await window.GaleniaPlatform.authenticateBiometry({
            reason: 'Confirma tu identidad para activar el bloqueo biométrico'
          });
        } catch (error) {
          openDialog({
            title: 'No se activó la biometría',
            body: error.message || 'Este dispositivo no pudo confirmar tu identidad.'
          });
          return;
        }
      }
      state.biometricEnabled = !state.biometricEnabled;
      addAudit(`Bloqueo biométrico ${state.biometricEnabled ? 'activado' : 'desactivado'}`);
      await saveState();
      render();
    });
    return;
  }

  if (action === 'toggle-app-lock') {
    if (!state.adminPinHash || !state.adminPinSalt) {
      openDialog({
        title: 'Configura primero el PIN de administrador',
        body: 'El bloqueo de la app utiliza el mismo PIN de administrador. Configúralo en esta pantalla antes de activar el bloqueo.'
      });
      return;
    }
    requireAdminAuth(
      state.appLockEnabled ? 'Desactivar bloqueo de la app' : 'Activar bloqueo de la app',
      'Autoriza con el PIN de administrador para cambiar esta protección',
      async () => {
        state.appLockEnabled = !state.appLockEnabled;
        if (!state.appLockEnabled) ui.isLocked = false;
        addAudit(`Bloqueo de app ${state.appLockEnabled ? 'activado' : 'desactivado'}`);
        await saveState();
        resetAppLockTimer();
        render();
      }
    );
    return;
  }

  if (action === 'switch-tab') {
    await flushPendingSave();
    if (ui.confirmTimer) { clearInterval(ui.confirmTimer); ui.confirmTimer = null; }
    if (ui.confirmFrame) { cancelAnimationFrame(ui.confirmFrame); ui.confirmFrame = null; }
    ui.confirmSeconds = 10;
    const tab = target.dataset.tab;
    if (tab === 'apuntar' && state.simpleReadOnlyMode) {
      requireAdminAuth('Modo lectura sencillo activo', 'Introduce el PIN de administrador para apuntar una nueva cita', () => {
        ui.selectedApptId = null;
        ui.confirmApptId = null;
        startWizard(null);
      });
      return;
    }
    ui.selectedApptId = null;
    ui.confirmApptId = null;
    ui.tab = tab;
    if (tab === 'ajustes' && state.members.length === 0) {
      ui.accMembersOpen = true;
    }
    if (tab === 'apuntar') startWizard(null);
    else render();
    return;
  }

  if (action === 'filter-person') { ui.filterPerson = target.dataset.person; render(); return; }
  if (action === 'appt-more') { ui.apptListLimit += 8; render(); return; }
  if (action === 'wiz-repeat-day') {
    const day = Number(target.dataset.day);
    const rep = ui.wizardData.repeat;
    if (rep) {
      rep.weekdays = rep.weekdays.includes(day)
        ? rep.weekdays.filter(x => x !== day)
        : [...rep.weekdays, day].sort();
    }
    render();
    return;
  }
  if (action === 'clear-search') { ui.searchQuery = ''; render(); return; }
  if (action === 'toggle-med-card') {
    const pid = target.dataset.person;
    ui.expandedMedicalId = ui.expandedMedicalId === pid ? null : pid;
    render();
    return;
  }
  if (action === 'status-tab') { ui.statusTab = target.dataset.status; render(); return; }
  if (action === 'select-appt') { ui.selectedApptId = target.dataset.id; render(); return; }
  if (action === 'back-citas') { await flushPendingSave(); ui.selectedApptId = null; render(); return; }

  if (action === 'edit-appt') {
    await flushPendingSave();
    const a = state.appointments.find(x => x.id === target.dataset.id);
    if (!a) return;
    if (state.simpleReadOnlyMode) {
      requireAdminAuth('Editar cita médica', 'Autoriza con el PIN de administrador para modificar esta cita', () => startWizard(a));
      return;
    }
    startWizard(a);
    return;
  }

  if (action === 'set-companion') {
    const a = state.appointments.find(x => x.id === target.dataset.id);
    if (a) {
      a.companionId = target.dataset.comp;
      await saveState();
      await syncAppointmentToCalendar(a.id);
      render();
    }
    return;
  }

  if (action === 'share-wa') { await shareWhatsAppAppt(target.dataset.id); return; }
  if (action === 'download-ics') { await downloadICS(target.dataset.id); return; }

  if (action === 'toggle-detail-justificante') {
    const a = state.appointments.find(x => x.id === target.dataset.id);
    if (a) {
      a.justificanteDone = !a.justificanteDone;
      if (a.justificanteDone) a.needJustificante = true;
      await saveState();
      render();
    }
    return;
  }

  if (action === 'toggle-detail-doc') {
    const a = state.appointments.find(x => x.id === target.dataset.id);
    const idx = Number(target.dataset.idx);
    if (a && a.docs[idx]) { a.docs[idx].checked = !a.docs[idx].checked; await saveState(); render(); }
    return;
  }
  if (action === 'toggle-detail-q') {
    const a = state.appointments.find(x => x.id === target.dataset.id);
    const idx = Number(target.dataset.idx);
    if (a && a.questions[idx]) { a.questions[idx].checked = !a.questions[idx].checked; await saveState(); render(); }
    return;
  }

  if (action === 'followup') { await scheduleFollowUp(target.dataset.id, Number(target.dataset.months)); return; }

  if (action === 'toggle-done') {
    await flushPendingSave();
    const a = state.appointments.find(x => x.id === target.dataset.id);
    if (a) {
      if (!a.done && a.needJustificante && !a.justificanteDone) {
        openDialog({
          title: 'Justificante médico pendiente',
          body: 'Habías marcado que necesitabas pedir justificante médico para esta consulta. ¿Ya lo has pedido?',
          confirmLabel: 'Sí, ya lo pedí',
          cancelLabel: 'Aún no',
          onConfirm: async () => {
            a.justificanteDone = true;
            a.done = true;
            addAudit(`Cita completada con justificante: ${a.specialty}`);
            await saveState();
            render();
          }
        });
        return;
      }
      a.done = !a.done;
      addAudit(`Cita ${a.done ? 'completada' : 'reabierta'}: ${a.specialty}`);
      await saveState();
      render();
    }
    return;
  }

  if ((action === 'delete-person-appts' || action === 'delete-appt') && isReadOnlyFamilyView()) {
    openDialog({ title: 'Solo puedes ver', body: 'En esta familia tu acceso es solo de lectura. Pide a una persona adulta que borre citas.' });
    return;
  }

  if (action === 'delete-person-appts') {
    const personId = target.dataset.person;
    const spec = target.dataset.spec || '';
    const person = state.members.find(m => m.id === personId);
    const mine = state.appointments.filter(a => a.personId === personId && (!spec || a.specialty === spec));
    if (!person || !mine.length) return;
    openDialog({
      title: spec ? `Eliminar citas de ${spec}` : 'Eliminar todas las citas',
      body: spec
        ? `¿Seguro que quieres eliminar las ${mine.length} citas de ${spec} de ${person.name}? Se quitarán también de la agenda del calendario. Esta acción no se puede deshacer.`
        : `¿Seguro que quieres eliminar las ${mine.length} citas de ${person.name}? Se quitarán también de la agenda del calendario. Esta acción no se puede deshacer.`,
      confirmLabel: spec ? 'Eliminar citas' : 'Eliminar todas',
      danger: true,
      onConfirm: async () => {
        const failed = [];
        for (const a of mine) {
          if (!await removeAppointmentFromCalendar(a)) failed.push(a.id);
        }
        const removedIds = new Set(mine.map(a => a.id).filter(id => !failed.includes(id)));
        state.appointments = state.appointments.filter(a => !removedIds.has(a.id));
        ui.selectedApptId = null;
        addAudit(`Citas eliminadas de ${person.name}${spec ? ` (${spec})` : ''}: ${removedIds.size}`);
        await saveState();
        render();
        const withCalendar = mine.some(a => a.calendarEventId && removedIds.has(a.id));
        if (withCalendar && !(window.GaleniaPlatform && window.GaleniaPlatform.isNative)) {
          window.alert('Las citas se han borrado de Galenia. Si se crearon en el calendario del móvil, bórralas también allí.');
        }
        if (failed.length) window.alert(`No se pudieron quitar ${failed.length} citas del calendario. Siguen en la app.`);
      }
    });
    return;
  }
  if (action === 'delete-appt') {
    const apptId = target.dataset.id;
    openDialog({
      title: 'Eliminar cita',
      body: '¿Seguro que deseas eliminar esta cita médica de la agenda familiar?',
      confirmLabel: 'Eliminar',
      danger: true,
      onConfirm: async () => {
        const appointment = state.appointments.find(x => x.id === apptId);
        if (appointment && !await removeAppointmentFromCalendar(appointment)) return;
        state.appointments = state.appointments.filter(x => x.id !== apptId);
        ui.selectedApptId = null;
        addAudit('Cita eliminada');
        await saveState();
        render();
        if (appointment && appointment.calendarEventId && !(window.GaleniaPlatform && window.GaleniaPlatform.isNative)) {
          window.alert('La cita se ha borrado de Galenia. Si se creó en el calendario del móvil, bórrala también allí.');
        }
      }
    });
    return;
  }

  if (action === 'finish-confirm') {
    if (ui.confirmTimer) { clearInterval(ui.confirmTimer); ui.confirmTimer = null; }
    if (ui.confirmFrame) { cancelAnimationFrame(ui.confirmFrame); ui.confirmFrame = null; }
    ui.confirmApptId = null;
    ui.confirmSeconds = 10;
    ui.tab = 'citas';
    render();
    return;
  }

  /* Wizard Actions */
  if (action === 'wiz-person') {
    ui.wizardData.personId = target.dataset.person;
    if (ui.wizardData.companionId === ui.wizardData.personId) ui.wizardData.companionId = 'solo';
    render();
    return;
  }
  if (action === 'wiz-companion') { ui.wizardData.companionId = target.dataset.comp; render(); return; }
  if (action === 'wiz-prep') { ui.wizardData.prep = target.dataset.prep; render(); return; }
  if (action === 'wiz-toggle-justificante') { ui.wizardData.needJustificante = !ui.wizardData.needJustificante; render(); return; }
  if (action === 'wiz-core-spec') { ui.otherSpecMode = false; ui.wizardData.specialty = target.dataset.spec; render(); return; }
  if (action === 'wiz-other-spec') {
    ui.otherSpecMode = true;
    if ([...CORE_SPECIALTIES, ...state.customSpecialties].includes(ui.wizardData.specialty)) {
      ui.wizardData.specialty = EXTRA_SPECIALTIES[0];
    }
    render();
    return;
  }
  if (action === 'wiz-step') {
    const nextStep = Number(target.dataset.step);
    // El hospital es obligatorio antes de pasar al paso 3.
    if (nextStep === 3 && !(ui.wizardData.hospital || '').trim()) {
      ui.wizHospitalError = true;
      ui.wizardStep = 2;
      render();
      scrollWizardTop();
      document.getElementById('wizHospitalInput')?.focus();
      return;
    }
    ui.wizHospitalError = false;
    ui.wizardStep = nextStep;
    render();
    scrollWizardTop();
    return;
  }
  if (action === 'wiz-toggle-doc') { const i = Number(target.dataset.idx); ui.wizardData.docs[i].checked = !ui.wizardData.docs[i].checked; render(); return; }
  if (action === 'wiz-del-doc') { ui.wizardData.docs.splice(Number(target.dataset.idx), 1); render(); return; }
  if (action === 'wiz-add-doc') {
    if (ui.newDocText.trim()) {
      ui.wizardData.docs.push({ id: 'd' + Date.now(), text: ui.newDocText.trim(), checked: false });
      ui.newDocText = '';
      render();
    }
    return;
  }
  if (action === 'wiz-toggle-q') { const i = Number(target.dataset.idx); ui.wizardData.questions[i].checked = !ui.wizardData.questions[i].checked; render(); return; }
  if (action === 'wiz-del-q') { ui.wizardData.questions.splice(Number(target.dataset.idx), 1); render(); return; }
  if (action === 'wiz-add-q') {
    if (ui.newQuestionText.trim()) {
      ui.wizardData.questions.push({ id: 'q' + Date.now(), text: ui.newQuestionText.trim(), checked: false });
      ui.newQuestionText = '';
      render();
    }
    return;
  }
  if (action === 'wiz-save') { await saveWizardAppt(); return; }

  /* Medications & Vaccines */
  if (action === 'med-box') {
    const m = state.meds.find(x => x.id === target.dataset.id);
    if (m) { m.boxes = Math.max(0, m.boxes + Number(target.dataset.delta)); await saveState(); render(); }
    return;
  }
  if (action === 'del-med') {
    state.meds = state.meds.filter(x => x.id !== target.dataset.id);
    await saveState();
    render();
    return;
  }
  if (action === 'del-vac') {
    state.vaccines = state.vaccines.filter(x => x.id !== target.dataset.id);
    await saveState();
    render();
    return;
  }

  /* Settings Accordions */
  if (action === 'toggle-acc') {
    const key = target.dataset.acc;
    if (key && key in ui) {
      ui[key] = !ui[key];
      render();
    }
    return;
  }

  if (action === 'toggle-member-details') {
    const memberId = target.dataset.memberId;
    if (!memberId || !state.members.some(member => member.id === memberId)) {
      openDialog({
        title: 'No se pudo abrir la ficha',
        body: 'Vuelve a abrir Ajustes e inténtalo de nuevo.'
      });
      return;
    }
    ui.expandedMemberId = ui.expandedMemberId === memberId ? null : memberId;
    renderPreservingFocus();
    return;
  }

  if (action === 'install-pwa-now' && ui.deferredInstallPrompt) {
    ui.deferredInstallPrompt.prompt();
    await ui.deferredInstallPrompt.userChoice;
    ui.deferredInstallPrompt = null;
    render();
    return;
  }

  if (action === 'save-family-code') {
    const inp = document.getElementById('familyCodeEditInput');
    const cleanCode = inp ? inp.value.trim().toUpperCase() : '';
    if (cleanCode.length < FAMILY_CODE_MIN || cleanCode.length > FAMILY_CODE_MAX) {
      openDialog({
        title: 'Longitud de clave no válida',
        body: `La clave de familia debe tener entre ${FAMILY_CODE_MIN} y ${FAMILY_CODE_MAX} caracteres.`
      });
      return;
    }
    requireAdminAuth('Cambiar clave familiar', 'Autoriza con el PIN de administrador', async () => {
      state.familyCode = cleanCode;
      await refreshFamilyHash();
      addAudit(`Clave familiar actualizada: ${state.familyCode}`);
      await saveState();
      showSyncToast('Clave de familia actualizada ✓');
      render();
    });
    return;
  }

  if (action === 'del-custom-spec') {
    const sp = target.dataset.spec;
    state.customSpecialties = state.customSpecialties.filter(x => x !== sp);
    await saveState();
    render();
    return;
  }

  if (action === 'add-custom-spec') {
    const val = ui.specSearchInput.trim();
    if (val && !CORE_SPECIALTIES.includes(val) && !state.customSpecialties.includes(val)) {
      state.customSpecialties.push(val);
      ui.specSearchInput = '';
      await saveState();
      render();
    }
    return;
  }

  if (action === 'add-suggested-spec') {
    const s = target.dataset.spec;
    if (s && !CORE_SPECIALTIES.includes(s) && !state.customSpecialties.includes(s)) {
      state.customSpecialties.push(s);
      ui.specSearchInput = '';
      await saveState();
      render();
    }
    return;
  }

  if (action === 'pick-member-color') {
    const color = normalizeHexColor(target.dataset.color);
    if (!color || !MEMBER_COLORS.some(option => option.hex === color)) {
      openDialog({ title: 'Color no disponible', body: 'Elige uno de los colores mostrados para el familiar.' });
      return;
    }
    if (reportSimilarMemberColor(color)) return;
    ui.newMemberColor = color;
    ui.newMemberColorChosen = true;
    renderPreservingFocus();
    return;
  }

  if (action === 'save-member-name') {
    const memberIndex = Number(target.dataset.memberIndex);
    const member = Number.isInteger(memberIndex) ? state.members[memberIndex] : null;
    const nameInput = document.getElementById(`memberName_${memberIndex}`);
    const name = nameInput ? nameInput.value.trim() : '';
    if (!member) {
      openDialog({
        title: 'No se pudo actualizar el nombre',
        body: 'Vuelve a abrir Ajustes e inténtalo de nuevo.'
      });
      return;
    }
    if (!name) {
      openDialog({
        title: 'Falta el nombre',
        body: 'Escribe un nombre antes de guardar los cambios.'
      });
      return;
    }
    if (member.name === name) return;
    member.name = name;
    addAudit(`Nombre de familiar actualizado: ${name}`);
    await saveState();
    for (const appointment of state.appointments) {
      if (appointment.personId === member.id || appointment.companionId === member.id) {
        await syncAppointmentToCalendar(appointment.id);
      }
    }
    showSyncToast('Nombre del familiar actualizado ✓');
    render();
    return;
  }

  if (action === 'save-member-email') {
    const memberIndex = Number(target.dataset.memberIndex);
    const member = Number.isInteger(memberIndex) ? state.members[memberIndex] : null;
    const emailInput = document.getElementById(`memberEmail_${memberIndex}`);
    const email = emailInput ? emailInput.value.trim() : '';
    if (!member) {
      openDialog({
        title: 'No se pudo actualizar el correo',
        body: 'Vuelve a abrir Ajustes e inténtalo de nuevo.'
      });
      return;
    }
    if (email && !isValidEmailAddress(email)) {
      openDialog({
        title: 'Correo no válido',
        body: 'Revisa la dirección de correo. No se ha guardado ningún cambio.'
      });
      return;
    }
    member.email = email;
    addAudit('Correo para invitaciones actualizado');
    await saveState();
    showSyncToast('Correo guardado ✓');
    render();
    return;
  }

  if (action === 'change-member-color') {
    const memberIndex = Number(target.dataset.memberIndex);
    const color = normalizeHexColor(target.dataset.color);
    const member = Number.isInteger(memberIndex) ? state.members[memberIndex] : null;
    if (!member || !color || !MEMBER_COLORS.some(option => option.hex === color)) {
      openDialog({
        title: 'No se pudo actualizar el color',
        body: 'Vuelve a abrir Ajustes e inténtalo de nuevo.'
      });
      return;
    }
    if (normalizeHexColor(member.color) === color) return;
    if (reportSimilarMemberColor(color, memberIndex)) return;
    member.color = color;
    addAudit('Color identificativo de familiar actualizado');
    await saveState();
    showSyncToast('Color del familiar actualizado ✓');
    return;
  }

  if (action === 'add-member') {
    const nameInp = document.getElementById('newMemberNameInput');
    const name = (nameInp ? nameInp.value : ui.newMemberName).trim();
    if (!name) {
      openDialog({
        title: 'Falta el nombre',
        body: 'Escribe el nombre del familiar antes de añadirlo.'
      });
      return;
    }
    const cardInp = document.getElementById('newMemberCardInput');
    const allgInp = document.getElementById('newMemberAllergiesInput');
    const emailInp = document.getElementById('newMemberEmailInput');
    const cardVal = (cardInp ? cardInp.value : ui.newMemberHealthCard).trim();
    const allgVal = (allgInp ? allgInp.value : ui.newMemberAllergies).trim() || 'Ninguna conocida';
    const emailVal = (emailInp ? emailInp.value : ui.newMemberEmail).trim();
    if (emailVal && !isValidEmailAddress(emailVal)) {
      openDialog({
        title: 'Correo no válido',
        body: 'Revisa la dirección de correo del familiar. No se ha añadido ningún perfil.'
      });
      return;
    }

    const doAdd = async () => {
      const color = normalizeHexColor(ui.newMemberColor);
      if (!color) {
        openDialog({ title: 'Color no válido', body: 'Elige un color válido para el familiar.' });
        return;
      }
      if (reportSimilarMemberColor(color)) return;
      const memberId = 'm-' + Date.now();
      state.members.push({
        id: memberId,
        name,
        email: emailVal,
        color,
        blood: ui.newMemberBlood || 'Desconocido',
        healthCard: cardVal,
        allergies: allgVal,
        conditions: 'Sin notas'
      });
      ui.newMemberName = '';
      ui.newMemberEmail = '';
      ui.newMemberHealthCard = '';
      ui.newMemberAllergies = '';
      ui.newMemberColorChosen = false;
      ui.expandedMemberId = memberId;
      addAudit(`Familiar añadido: ${name}`);
      await saveState();
      showSyncToast(`${name} añadido a la familia ✓`);
      render();
    };

    if (state.simpleReadOnlyMode) {
      requireAdminAuth('Añadir familiar', 'Modo lectura sencillo activo: autoriza con el PIN de administrador', doAdd);
    } else {
      await doAdd();
    }
    return;
  }

  if (action === 'del-member') {
    const idx = Number(target.dataset.idx);
    const member = state.members[idx];
    if (!member) return;
    const apptsCount = state.appointments.filter(a => a.personId === member.id).length;
    const extraMsg = apptsCount > 0
      ? ` Tiene ${apptsCount} ${apptsCount === 1 ? 'cita registrada' : 'citas registradas'}.`
      : '';
    requireAdminAuth(`Quitar a ${member.name}`, 'Esta acción eliminará su ficha médica de la familia', () => {
      openDialog({
        title: `Confirmar eliminación de ${member.name}`,
        body: `¿Seguro que quieres quitar a ${member.name} de la lista familiar?${extraMsg} Esta acción no se puede deshacer.`,
        confirmLabel: 'Quitar familiar',
        cancelLabel: 'Cancelar',
        danger: true,
        onConfirm: async () => {
          state.members.splice(idx, 1);
          if (ui.expandedMemberId === member.id) ui.expandedMemberId = null;
          if (ui.filterPerson !== 'all' && !state.members.some(m => m.id === ui.filterPerson)) {
            ui.filterPerson = 'all';
          }
          addAudit(`Familiar eliminado: ${member.name}`);
          await saveState();
          render();
        }
      });
    });
    return;
  }

  if (action === 'toggle-pin-setup') {
    ui.showPinSetup = !ui.showPinSetup;
    ui.pinSetupError = '';
    render();
    if (ui.showPinSetup) {
      const pinEl = document.getElementById('newPinInput');
      if (pinEl) pinEl.focus();
    }
    return;
  }

  if (action === 'change-admin-pin') {
    requireAdminAuth('Cambiar PIN de administrador', 'Introduce tu PIN actual o clave de recuperación para definir uno nuevo', () => {
      ui.showPinSetup = true;
      ui.pinSetupError = '';
      render();
      const pinEl = document.getElementById('newPinInput');
      if (pinEl) pinEl.focus();
    });
    return;
  }

  if (action === 'save-new-pin') {
    const pinEl = document.getElementById('newPinInput');
    const rawPin = (pinEl ? pinEl.value : ui.newPinInput).trim();
    if (!/^\d{6}$/.test(rawPin)) {
      ui.pinSetupError = 'Introduce exactamente 6 cifras numéricas (por ejemplo: 482910).';
      render();
      const retryEl = document.getElementById('newPinInput');
      if (retryEl) retryEl.focus();
      return;
    }
    const pinSalt = randomSaltHex();
    const recCode = generateRecoveryCode();
    const recSalt = randomSaltHex();
    state.adminPinSalt = pinSalt;
    state.adminPinHash = await hashSecretWithSalt(rawPin, pinSalt);
    state.adminRecoverySalt = recSalt;
    state.adminRecoveryHash = await hashSecretWithSalt(recCode, recSalt);
    ui.generatedRecoveryCode = recCode;
    hideAdminRecoveryLater();
    ui.newPinInput = '';
    ui.pinSetupError = '';
    ui.showPinSetup = false;
    addAudit('PIN de administrador (6 dígitos) y clave de recuperación activados');
    await saveState();
    showSyncToast('PIN de administrador activado ✓');
    render();
    return;
  }

  if (action === 'remove-pin') {
    requireAdminAuth('Quitar PIN de administrador', 'Las acciones delicadas dejarán de pedir PIN de 6 dígitos', () => {
      openDialog({
        title: 'Confirmar desactivación de PIN',
        body: '¿Seguro que deseas quitar el PIN de administrador de 6 dígitos?',
        confirmLabel: 'Quitar PIN',
        danger: true,
        onConfirm: async () => {
          state.adminPinHash = '';
          state.adminPinSalt = '';
          state.adminRecoveryHash = '';
          state.adminRecoverySalt = '';
          state.appLockEnabled = false;
          ui.isLocked = false;
          ui.generatedRecoveryCode = '';
          ui.showRecoveryPanel = false;
          addAudit('PIN de administrador desactivado');
          await saveState();
          resetAppLockTimer();
          showSyncToast('PIN desactivado');
          render();
        }
      });
    });
    return;
  }

  if (action === 'toggle-simple-mode') {
    if (!state.simpleReadOnlyMode) {
      // Activar no pide PIN: el modo solo evita cambios por error.
      state.simpleReadOnlyMode = true;
      addAudit('Modo lectura sencillo activado');
      await saveState();
      showSyncToast('Modo lectura sencillo activo ✓');
      render();
      return;
    }
    // Desactivar sí pide el PIN de administrador.
    requireAdminAuth('Desactivar modo lectura sencillo', 'Introduce el PIN de administrador para volver al modo de edición completo', async () => {
      state.simpleReadOnlyMode = false;
      addAudit('Modo lectura sencillo desactivado');
      await saveState();
      showSyncToast('Modo edición completo activo');
      render();
    });
    return;
  }

  if (action === 'select-backup') {
    const input = document.getElementById('importBackupInput');
    if (input) input.click();
    return;
  }

  if (action === 'export-encrypted-backup') {
    const passphrase = (document.getElementById('backupPassphraseInput')?.value || ui.backupPassphrase).trim();
    const confirmation = (document.getElementById('backupConfirmPassphraseInput')?.value || ui.backupConfirmPassphrase).trim();
    if (!window.crypto || !window.crypto.subtle) {
      openDialog({
        title: 'Cifrado no disponible',
        body: 'Este navegador no permite cifrar la copia de seguridad. No se descargó ningún archivo sin cifrar.'
      });
      return;
    }
    if (passphrase.length < BACKUP_PASS_MIN) {
      openDialog({
        title: 'Frase de copia demasiado corta',
        body: `Usa una frase secreta de al menos ${BACKUP_PASS_MIN} caracteres. No se guardará en Galenia y no se podrá recuperar si la olvidas.`
      });
      return;
    }
    if (passphrase !== confirmation) {
      openDialog({
        title: 'Las frases no coinciden',
        body: 'Escribe la misma frase secreta en ambos campos antes de crear la copia.'
      });
      return;
    }
    ui.backupPassphrase = '';
    ui.backupConfirmPassphrase = '';
    const passphraseInput = document.getElementById('backupPassphraseInput');
    const confirmationInput = document.getElementById('backupConfirmPassphraseInput');
    if (passphraseInput) passphraseInput.value = '';
    if (confirmationInput) confirmationInput.value = '';
    requireAdminAuth('Exportar copia cifrada', 'Autoriza con el PIN de administrador para proteger y guardar o compartir la copia', async () => {
      await flushPendingSave();
      const exportObj = JSON.parse(JSON.stringify(state));
      delete exportObj.adminPinHash;
      delete exportObj.adminPinSalt;
      delete exportObj.adminRecoveryHash;
      delete exportObj.adminRecoverySalt;
      delete exportObj.appLockEnabled;
      delete exportObj.familyKeys;
      let payload;
      try {
        payload = await encryptPayload(JSON.stringify(exportObj), passphrase);
      } catch (error) {
        console.error('Galenia no pudo cifrar la copia de seguridad.', error);
        openDialog({
          title: 'No se pudo cifrar la copia',
          body: 'No se creó ningún archivo. Comprueba que Web Crypto esté disponible e inténtalo de nuevo.'
        });
        return;
      }
      const backupFile = {
        format: BACKUP_FORMAT,
        version: 1,
        createdAt: new Date().toISOString(),
        payload
      };
      const blob = new Blob([JSON.stringify(backupFile, null, 2)], { type: 'application/json' });
      let deliveryMode;
      try {
        deliveryMode = await saveBlob(
          blob,
          `Galenia_${state.familyCode}_cifrada.galenia`,
          'Copia cifrada de Galenia'
        );
      } catch (error) {
        console.error('Galenia no pudo guardar o compartir la copia cifrada.', error);
        openDialog({
          title: 'No se pudo exportar la copia',
          body: `No se creó ningún archivo exportado. Comprueba el almacenamiento del dispositivo e inténtalo de nuevo. ${error.message}`
        });
        return;
      }
      addAudit('Copia cifrada preparada para exportar');
      await saveState();
      showSyncToast(deliveryMode === 'shared' ? 'Copia cifrada lista para compartir ✓' : 'Copia cifrada descargada ✓');
    });
    return;
  }

  if (action === 'export-personal-data') {
    openDialog({
      title: 'Exportación cifrada',
      body: 'Por seguridad, tus datos solo se exportan como copia cifrada con una frase secreta. Ve a Ajustes, en «Copia cifrada», y crea la copia desde ahí. Sin la frase no se puede abrir.'
    });
    return;
  }
  if (action === 'remove-center') {
    const idx = Number(target.dataset.idx);
    const center = state.savedCenters[idx];
    if (!center) return;
    openDialog({
      title: `Quitar ${center.name}`,
      body: `¿Seguro que quieres quitar el centro «${center.name}» de la lista guardada? Las citas ya creadas no se borrarán.`,
      confirmLabel: 'Quitar centro',
      cancelLabel: 'Cancelar',
      danger: true,
      onConfirm: async () => {
        state.savedCenters.splice(idx, 1);
        addAudit(`Centro eliminado: ${center.name}`);
        await saveState();
        render();
      }
    });
    return;
  }

  if (action === 'remove-room') {
    const idx = Number(target.dataset.idx);
    const room = state.savedRooms[idx];
    if (!room) return;
    openDialog({
      title: 'Quitar planta o consulta',
      body: `¿Seguro que quieres quitar «${room.room}» (${room.hospital} · ${room.specialty}) de la lista guardada?`,
      confirmLabel: 'Quitar planta',
      cancelLabel: 'Cancelar',
      danger: true,
      onConfirm: async () => {
        state.savedRooms.splice(idx, 1);
        addAudit(`Planta eliminada: ${room.hospital} · ${room.specialty}`);
        await saveState();
        render();
      }
    });
    return;
  }

  if (action === 'remove-doctor') {
    const idx = Number(target.dataset.idx);
    const doc = state.savedDoctors[idx];
    if (!doc) return;
    openDialog({
      title: `Quitar a ${doc.doctor}`,
      body: `¿Seguro que quieres quitar a «${doc.doctor}» (${doc.specialty}) de la lista guardada? Las citas ya creadas no se borrarán.`,
      confirmLabel: 'Quitar médico',
      cancelLabel: 'Cancelar',
      danger: true,
      onConfirm: async () => {
        state.savedDoctors.splice(idx, 1);
        addAudit(`Médico eliminado: ${doc.doctor} (${doc.specialty})`);
        await saveState();
        render();
      }
    });
    return;
  }
  if (action === 'toggle-doctor-person') {
    const pid = target.dataset.person;
    ui.expandedDoctorPersonId = ui.expandedDoctorPersonId === pid ? null : pid;
    render();
    return;
  }
  if (action === 'doctor-more') {
    const pid = target.dataset.person;
    if (!ui.doctorListLimits) ui.doctorListLimits = {};
    ui.doctorListLimits[pid] = (ui.doctorListLimits[pid] || 3) + 3;
    render();
    return;
  }
  if (action === 'toggle-reminders') {
    const platform = window.GaleniaPlatform;
    if (!platform || !platform.isNative) {
      openDialog({ title: 'Recordatorios', body: 'Los recordatorios solo funcionan en la app instalada en el móvil.' });
      return;
    }
    if (!state.remindersEnabled) {
      const granted = await platform.requestReminderPermission();
      if (!granted) {
        openDialog({ title: 'Sin permiso de notificaciones', body: 'Activa las notificaciones de Galenia en los ajustes del móvil para recibir recordatorios.' });
        return;
      }
      state.remindersEnabled = true;
    } else {
      state.remindersEnabled = false;
      await platform.replaceReminders([]);
    }
    await saveState();
    render();
    return;
  }
  if (action === 'leave-family') {
    openDialog({
      title: 'Salir de esta familia',
      body: 'Tu cuenta dejará de pertenecer a la familia compartida. Sus citas, medicación y vacunas se quitarán de este dispositivo. La familia seguirá disponible para sus demás miembros.',
      confirmLabel: 'Salir de la familia',
      danger: true,
      onConfirm: async () => {
        try {
          await leaveCloudFamily();
          openDialog({ title: 'Has salido de la familia', body: 'Tu membresía remota fue retirada.' });
        } catch (error) {
          openDialog({ title: 'No se pudo salir', body: error.message });
        }
      }
    });
    return;
  }

  if (action === 'delete-cloud-account') {
    requireAdminAuth('Eliminar cuenta y datos remotos', 'Esta acción eliminará tu cuenta de acceso y todas las familias que administras.', () => {
      openDialog({
        title: 'Confirmar eliminación de cuenta',
        body: 'Se eliminarán tu registro de acceso, tus datos remotos de membresías y las familias que hayas creado. Esta operación no se puede deshacer.',
        confirmLabel: 'Eliminar cuenta definitivamente',
        danger: true,
        onConfirm: async () => {
          try {
            await deleteCloudAccount();
            openDialog({
              title: 'Cuenta eliminada',
              body: 'Se ha solicitado la eliminación remota de tu cuenta y las familias asociadas.'
            });
            await saveState();
            render();
          } catch (error) {
            openDialog({
              title: 'No se pudo eliminar la cuenta',
              body: `Comprueba la conexión e inténtalo de nuevo. ${error.message}`
            });
          }
        }
      });
    });
    return;
  }

  if (action === 'erase-all-data') {
    requireAdminAuth('Borrar todos los datos', 'Esta acción eliminará los perfiles, citas y copias en el dispositivo y la familia abierta de este dispositivo', () => {
      openDialog({
        title: 'Confirmar borrado definitivo',
        body: 'Se eliminarán los datos médicos de este dispositivo. Si existe una copia remota de una configuración anterior, se intentará borrar y se te avisará si no se puede confirmar. El borrado local no se puede deshacer.',
        confirmLabel: 'Borrar todo definitivamente',
        danger: true,
        onConfirm: async () => {
          if (context.saveDebounceTimer) { clearTimeout(context.saveDebounceTimer); context.saveDebounceTimer = null; }
          let cloudStatus = '';
          if (ui.cloudUnlocked) {
            try {
              await deleteCloudFamily();
              cloudStatus = ' Bóveda familiar remota eliminada correctamente.';
            } catch (error) {
              cloudStatus = ` No se pudo confirmar el borrado de la bóveda familiar: ${error.message}`;
            }
          }
          const localStorageCleared = [
            safeRemoveStorage(STORAGE_KEY),
            safeRemoveStorage(CIPHER_KEY),
            safeRemoveStorage(META_KEY)
          ].every(Boolean);
          let keyStoreCleared = true;
          let keyStoreError = '';
          try {
            await resetDeviceKey();
          } catch (error) {
            keyStoreCleared = false;
            keyStoreError = ` No se pudo confirmar el borrado de la clave del dispositivo: ${error.message}`;
          }
          ui.cloudPassphrase = '';
          ui.generatedRecoveryCode = '';
          ui.localVaultUnreadable = false;
          context.setState(defaultState());
          context.hasUnsyncedLocalChanges = false;
          render();
          if (!localStorageCleared || !keyStoreCleared) {
            openDialog({
              title: 'Borrado local incompleto',
              body: 'Galenia no pudo confirmar que se eliminaran todos los datos de este dispositivo. Comprueba el almacenamiento del navegador y vuelve a intentarlo.' + keyStoreError + cloudStatus
            });
            return;
          }
          openDialog({
            title: 'Datos eliminados',
            body: 'Se han borrado todos los datos locales de este dispositivo.' + cloudStatus
          });
        }
      });
    });
    return;
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'backupPassphraseInput') { ui.backupPassphrase = el.value; return; }
  if (el.id === 'backupConfirmPassphraseInput') { ui.backupConfirmPassphrase = el.value; return; }
  if (el.id === 'searchApptInput') { ui.searchQuery = el.value; renderPreservingFocus(); return; }
  if (el.id === 'loginCodeInput') {
    state.familyCode = el.value.toUpperCase();
    const c = document.getElementById('loginCodeCounter');
    if (c) c.textContent = `${state.familyCode.length}/${FAMILY_CODE_MAX} · Mín. ${FAMILY_CODE_MIN}`;
    return;
  }
  if (el.id === 'familyCodeEditInput') {
    const val = el.value.toUpperCase();
    const c = document.getElementById('settingsCodeCounter');
    if (c) c.textContent = `${val.length}/${FAMILY_CODE_MAX} · Mín. ${FAMILY_CODE_MIN}`;
    return;
  }
  if (el.id === 'adminPinCheckInput') {
    el.value = el.value.replace(/\D/g, '').slice(0, 6);
    return;
  }
  if (el.id === 'appUnlockPinInput') {
    el.value = el.value.replace(/\D/g, '').slice(0, 6);
    return;
  }
  if (el.id === 'adminRecoveryNewPinInput') {
    el.value = el.value.replace(/\D/g, '').slice(0, 6);
    return;
  }
  if (el.id === 'settingsRecoveryCodeInput') {
    ui.settingsRecoveryCodeInput = el.value.toUpperCase();
    return;
  }
  if (el.id === 'settingsRecoveryNewPinInput') {
    ui.settingsRecoveryNewPinInput = el.value.replace(/\D/g, '').slice(0, 6);
    el.value = ui.settingsRecoveryNewPinInput;
    return;
  }
  if (el.id === 'newPinInput') {
    ui.newPinInput = el.value.replace(/\D/g, '').slice(0, 6);
    el.value = ui.newPinInput;
    return;
  }
  if (el.id === 'cloudPassphraseInput') { ui.cloudPassphrase = el.value; return; }
  if (el.id === 'wizCustomSpecInput') { ui.otherCustomText = el.value; ui.wizardData.specialty = el.value; return; }
  if (el.id === 'wizHospitalInput') {
    ui.wizardData.hospital = el.value;
    if (el.value.trim()) ui.wizHospitalError = false;
    const match = (state.savedCenters || []).find(c => c.name.toLowerCase() === el.value.trim().toLowerCase());
    if (match && match.phone) {
      ui.wizardData.phone = match.phone;
      const phoneEl = document.getElementById('wizPhoneInput');
      if (phoneEl) phoneEl.value = match.phone;
    }
    return;
  }
  if (el.id === 'wizPhoneInput') { ui.wizardData.phone = el.value; return; }
  if (el.id === 'wizRoomInput') { ui.wizardData.room = el.value; return; }
  if (el.id === 'wizDoctorInput') { ui.wizardData.doctor = el.value; return; }
  if (el.id === 'wizNotesInput') { ui.wizardData.notes = el.value; return; }
  if (el.id === 'wizNewDocInput') { ui.newDocText = el.value; return; }
  if (el.id === 'wizNewQInput') { ui.newQuestionText = el.value; return; }
  if (el.id === 'specSearchInput') { ui.specSearchInput = el.value; renderPreservingFocus(); return; }
  if (el.id === 'newMemberNameInput') { ui.newMemberName = el.value; return; }
  if (el.id === 'newMemberEmailInput') { ui.newMemberEmail = el.value; return; }
  if (el.id === 'newMemberCardInput') { ui.newMemberHealthCard = el.value; return; }
  if (el.id === 'newMemberAllergiesInput') { ui.newMemberAllergies = el.value; return; }

  if (el.dataset.memberCard !== undefined) {
    state.members[Number(el.dataset.memberCard)].healthCard = el.value;
    scheduleDebouncedSave();
    return;
  }

  if (el.dataset.postnotesId) {
    const a = state.appointments.find(x => x.id === el.dataset.postnotesId);
    if (a) { a.postNotes = el.value; scheduleDebouncedSave(); }
    return;
  }
  if (el.dataset.memberAllergies !== undefined) {
    state.members[Number(el.dataset.memberAllergies)].allergies = el.value;
    scheduleDebouncedSave();
    return;
  }
  if (el.dataset.memberConditions !== undefined) {
    state.members[Number(el.dataset.memberConditions)].conditions = el.value;
    scheduleDebouncedSave();
    return;
  }
});

document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (el && (el.dataset.postnotesId || el.dataset.memberCard !== undefined || el.dataset.memberAllergies !== undefined || el.dataset.memberConditions !== undefined)) {
    flushPendingSave();
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'proTermsInput') {
    const btn = document.getElementById('proContinueBtn');
    if (btn) {
      btn.disabled = !el.checked;
      btn.textContent = el.checked ? 'Disponible cuando se active Pro' : 'Acepta los términos para continuar';
    }
    return;
  }
  if (el.id === 'cloudMyMemberSelect') {
    setMyMemberForFamily(el.value);
    scheduleDebouncedSave();
    render();
    return;
  }

  if (el.id === 'cloudFamilySelect') {
    ui.cloudSelectedFamilyId = el.value;
    state.lastCloudFamilyId = el.value;
    saveState();
    render();
    return;
  }
  if (el.dataset.action === 'pick-member-custom-color') {
    const color = normalizeHexColor(el.value);
    const hasMemberIndex = el.dataset.memberIndex !== undefined;
    const memberIndex = Number(el.dataset.memberIndex);
    const member = hasMemberIndex && Number.isInteger(memberIndex) ? state.members[memberIndex] : null;
    if (!color || (hasMemberIndex && !member)) {
      openDialog({
        title: 'No se pudo actualizar el color',
        body: 'Elige un color válido y vuelve a intentarlo.'
      });
      renderPreservingFocus();
      return;
    }
    if (reportSimilarMemberColor(color, hasMemberIndex ? memberIndex : -1)) {
      renderPreservingFocus();
      return;
    }

    if (hasMemberIndex) {
      if (normalizeHexColor(member.color) === color) return;
      member.color = color;
      addAudit('Color identificativo de familiar actualizado');
      await saveState();
      showSyncToast('Color del familiar actualizado ✓');
      render();
    } else {
      ui.newMemberColor = color;
      ui.newMemberColorChosen = true;
      renderPreservingFocus();
    }
    return;
  }
  if (el.id === 'wizOtherSelect') {
    if (el.value === '__custom__') {
      ui.wizardData.specialty = ui.otherCustomText.trim() || '';
    } else {
      ui.otherCustomText = '';
      ui.wizardData.specialty = el.value;
    }
    render();
    return;
  }
  if (el.id === 'wizDateInput') { ui.wizardData.date = el.value; render(); return; }
  if (el.id === 'wizTimeSelect') { ui.wizardData.time = el.value; return; }
  if (el.id === 'wizRepeatSelect') {
    const d = ui.wizardData;
    const prev = d.repeat || {};
    const endMode = prev.endMode || 'y1';
    if (el.value === '0') {
      d.repeat = null;
    } else if (el.value === 'month') {
      d.repeat = { every: 'month', weekdays: [], endMode, until: prev.until || '' };
    } else {
      const [y, m, dd] = d.date.split('-').map(Number);
      const weekday = ((new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7) + 1;
      d.repeat = { every: Number(el.value), weekdays: [weekday], endMode, until: prev.until || '' };
    }
    render();
    return;
  }
  if (el.id === 'wizRepeatEnd' && ui.wizardData.repeat) {
    const rep = ui.wizardData.repeat;
    rep.endMode = el.value;
    if (el.value === 'date' && !rep.until) {
      const [y, m, dd] = ui.wizardData.date.split('-').map(Number);
      rep.until = new Date(Date.UTC(y + 1, m - 1, dd)).toISOString().slice(0, 10);
    }
    render();
    return;
  }
  if (el.id === 'wizRepeatUntil' && ui.wizardData.repeat) {
    ui.wizardData.repeat.until = el.value;
    return;
  }
  if (el.dataset.centerIdx !== undefined) {
    const c = state.savedCenters[Number(el.dataset.centerIdx)];
    if (c) {
      const value = el.value.trim();
      if (el.dataset.centerField === 'name' && value) c.name = value;
      if (el.dataset.centerField === 'phone') c.phone = value;
      scheduleDebouncedSave();
    }
    return;
  }
  if (el.dataset.roomIdx !== undefined) {
    const r = state.savedRooms[Number(el.dataset.roomIdx)];
    if (r) { r.room = el.value; scheduleDebouncedSave(); }
    return;
  }
  if (el.dataset.doctorIdx !== undefined) {
    const x = state.savedDoctors[Number(el.dataset.doctorIdx)];
    if (x) { x.doctor = el.value; scheduleDebouncedSave(); }
    return;
  }
  if (el.id === 'vacDoneInput') {
    const l = document.getElementById('vacDoneLabel');
    if (l) l.textContent = el.value ? formatShortDate(el.value) : '—';
    return;
  }
  if (el.id === 'vacNextInput') {
    const l = document.getElementById('vacNextLabel');
    if (l) {
      l.textContent = el.value ? formatShortDate(el.value) : 'Opcional';
      l.classList.toggle('placeholder', !el.value);
    }
    return;
  }
  if (el.id === 'newMemberBloodSelect') { ui.newMemberBlood = el.value; return; }
  if (el.dataset.memberBlood !== undefined) {
    state.members[Number(el.dataset.memberBlood)].blood = el.value;
    saveState();
    return;
  }
  if (el.id === 'importBackupInput' && el.files && el.files[0]) {
    const file = el.files[0];
    el.value = '';
    if (file.size > 5 * 1024 * 1024) {
      openDialog({
        title: 'Archivo demasiado grande',
        body: 'La copia de seguridad supera 5 MB y no es una copia de Galenia válida.'
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      if (typeof ev.target.result !== 'string') {
        clearBackupPassphrases();
        openDialog({
          title: 'Error de lectura',
          body: 'El archivo seleccionado no se pudo leer como texto.'
        });
        return;
      }
      let imported;
      try {
        imported = JSON.parse(ev.target.result);
      } catch (error) {
        clearBackupPassphrases();
        openDialog({
          title: 'Archivo no válido',
          body: 'El archivo seleccionado no contiene un JSON válido.'
        });
        return;
      }

      if (imported && imported.format === BACKUP_FORMAT) {
        if (imported.version !== 1 || typeof imported.payload !== 'string') {
          clearBackupPassphrases();
          openDialog({
            title: 'Formato de copia no compatible',
            body: 'La versión de esta copia cifrada no es compatible con esta versión de Galenia.'
          });
          return;
        }
        const passphrase = ui.backupPassphrase.trim();
        if (!passphrase) {
          openDialog({
            title: 'Falta la frase secreta',
            body: 'Escribe la frase secreta de la copia en Ajustes y vuelve a seleccionar el archivo.'
          });
          return;
        }
        let backupState;
        try {
          backupState = JSON.parse(await decryptPayload(imported.payload, passphrase));
        } catch (error) {
          console.warn('Galenia no pudo descifrar la copia seleccionada.', error);
          clearBackupPassphrases();
          openDialog({
            title: 'No se pudo descifrar la copia',
            body: 'La frase puede ser incorrecta o el archivo puede estar dañado. Comprueba la frase e inténtalo de nuevo.'
          });
          return;
        }
        clearBackupPassphrases();
        if (!isValidBackupState(backupState)) {
          openDialog({
            title: 'Datos de copia no válidos',
            body: 'El contenido descifrado no tiene una estructura válida de Galenia.'
          });
          return;
        }
        confirmBackupRestore(backupState, false);
        return;
      }

      if (imported && imported.format) {
        clearBackupPassphrases();
        openDialog({
          title: 'Formato de copia no compatible',
          body: 'El archivo usa un formato de copia que esta versión de Galenia no reconoce.'
        });
        return;
      }
      if (!isValidBackupState(imported)) {
        clearBackupPassphrases();
        openDialog({
          title: 'Archivo no válido',
          body: 'El archivo seleccionado no contiene una estructura válida de Galenia.'
        });
        return;
      }
      clearBackupPassphrases();
      confirmBackupRestore(imported, true);
    };
    reader.onerror = () => {
      clearBackupPassphrases();
      openDialog({
        title: 'Error de lectura',
        body: 'No se pudo leer el archivo seleccionado. Vuelve a intentarlo.'
      });
    };
    reader.readAsText(file);
  }
});

document.addEventListener('submit', async (e) => {
  if (e.target.id === 'cloudPasswordRecoveryForm') {
    e.preventDefault();
    const password = document.getElementById('cloudRecoveryPasswordInput')?.value || '';
    const repeatedPassword = document.getElementById('cloudRecoveryPasswordConfirmInput')?.value || '';
    await runCloudAction(() => completeCloudPasswordRecovery(password, repeatedPassword));
    return;
  }

  if (e.target.id === 'cloudAuthForm') {
    e.preventDefault();
    const email = document.getElementById('cloudAccountEmailInput')?.value || '';
    const passwordInput = document.getElementById('cloudAccountPasswordInput');
    const password = passwordInput?.value || '';
    const mode = e.submitter?.dataset.cloudAuth;
    const authAction = () => mode === 'signup'
      ? signUpCloudAccount(email, password)
      : signInCloudAccount(email, password);
    await (mode === 'signup' ? runCloudEmailAction(authAction) : runCloudAction(authAction));
    const refreshedPasswordInput = document.getElementById('cloudAccountPasswordInput');
    if (refreshedPasswordInput) refreshedPasswordInput.value = '';
    return;
  }

  if (e.target.id === 'cloudCreateFamilyForm') {
    e.preventDefault();
    const name = document.getElementById('cloudFamilyNameInput')?.value || '';
    const passphrase = document.getElementById('cloudNewFamilyPassphraseInput')?.value || '';
    const repeatedPassphrase = document.getElementById('cloudConfirmFamilyPassphraseInput')?.value || '';
    const adultConfirmed = document.getElementById('cloudCreateAdultInput')?.checked;
    if (!adultConfirmed) {
      ui.cloudError = 'Solo una persona de 18 años o más puede crear y administrar la familia.';
      renderPreservingFocus();
      return;
    }
    const consent = document.getElementById('cloudCreateConsentInput')?.checked;
    if (!consent) {
      ui.cloudError = 'Confirma que quieres subir los datos actuales cifrados antes de crear la familia.';
      renderPreservingFocus();
      return;
    }
    if (passphrase !== repeatedPassphrase) {
      ui.cloudError = 'Las frases de cifrado no coinciden.';
      renderPreservingFocus();
      return;
    }
    await runCloudAction(() => createCloudFamily(name, passphrase));
    return;
  }

  if (e.target.id === 'cloudUnlockForm') {
    e.preventDefault();
    const familyId = document.getElementById('cloudFamilySelect')?.value || '';
    const passphrase = document.getElementById('cloudUnlockPassphraseInput')?.value || (state.familyKeys || {})[familyId] || '';
    if (!passphrase) {
      ui.cloudError = 'Escribe la contraseña de la familia de esta familia.';
      render();
      return;
    }
    const hasLocalData = !state.activeFamilyId && (
      state.members.length || state.appointments.length || state.meds.length || state.vaccines.length
    );
    const openSelectedFamily = () => runCloudAction(() => openCloudFamily(familyId, passphrase));
    if (hasLocalData) {
      openDialog({
        title: 'Reemplazar los datos locales visibles',
        body: 'Al abrir esta familia, la pantalla mostrará sus datos de Supabase en lugar de los datos locales actuales. Si quieres conservar estos últimos, exporta antes una copia cifrada.',
        confirmLabel: 'Abrir familia',
        onConfirm: openSelectedFamily
      });
    } else {
      await openSelectedFamily();
    }
    return;
  }

  if (e.target.id === 'cloudAcceptInviteForm') {
    e.preventDefault();
    const token = document.getElementById('cloudInviteTokenInput')?.value || '';
    await runCloudAction(() => acceptCloudInvite(token));
    return;
  }

  if (e.target.id === 'cloudInviteForm') {
    e.preventDefault();
    const email = document.getElementById('cloudInviteEmailInput')?.value || '';
    const role = document.getElementById('cloudInviteRoleInput')?.value === 'viewer' ? 'viewer' : 'member';
    await runCloudAction(() => createCloudInvite(email, role));
    return;
  }

  if (e.target.id === 'cloudDeleteFamilyForm') {
    e.preventDefault();
    const typed = document.getElementById('cloudDeletePassInput')?.value || '';
    const confirmed = document.getElementById('cloudDeleteConfirmInput')?.checked;
    if (!confirmed) {
      ui.cloudError = 'Marca la casilla para confirmar que entiendes lo que se borrará.';
      renderPreservingFocus();
      return;
    }
    if (!ui.cloudPassphrase || typed !== ui.cloudPassphrase) {
      ui.cloudError = 'La contraseña de la familia no coincide.';
      renderPreservingFocus();
      return;
    }
    if (!state.adminPinHash || !state.adminPinSalt) {
      ui.cloudError = 'Antes crea el PIN de administrador en Ajustes → Seguridad. Hace falta para eliminar una familia.';
      renderPreservingFocus();
      return;
    }
    openDialog({
      title: '¿Eliminar la familia para todos?',
      body: 'Esta acción no se puede deshacer. Pulsa confirmar para introducir el PIN de administrador.',
      confirmLabel: 'Sí, eliminar',
      danger: true,
      onConfirm: () => requireAdminAuth(
        'Eliminar familia',
        'Introduce el PIN de administrador para eliminar la familia para todos sus miembros.',
        () => runCloudAction(async () => {
          await deleteCloudFamily();
          ui.cloudDeleteOpen = false;
          ui.cloudMessage = 'Familia eliminada. Sus miembros ya no tienen acceso a ella.';
        })
      )
    });
    return;
  }

  if (e.target.id === 'cloudJoinForm') {
    e.preventDefault();
    const code = document.getElementById('cloudJoinCodeInput')?.value || '';
    await runCloudAction(() => joinCloudFamilyWithCode(code));
    return;
  }

  if (e.target.id === 'cloudDeleteSelectedForm') {
    e.preventDefault();
    const familyId = document.getElementById('cloudFamilySelect')?.value || '';
    const typed = document.getElementById('cloudDeleteSelectedPassInput')?.value || '';
    const confirmed = document.getElementById('cloudDeleteSelectedConfirmInput')?.checked;
    if (!confirmed) {
      ui.cloudError = 'Marca la casilla para confirmar que entiendes lo que se borrará.';
      renderPreservingFocus();
      return;
    }
    if (!typed) {
      ui.cloudError = 'Escribe la contraseña de la familia.';
      renderPreservingFocus();
      return;
    }
    if (!state.adminPinHash || !state.adminPinSalt) {
      ui.cloudError = 'Antes crea el PIN de administrador en Ajustes → Seguridad. Hace falta para eliminar una familia.';
      renderPreservingFocus();
      return;
    }
    openDialog({
      title: '¿Eliminar la familia para todos?',
      body: 'Esta acción no se puede deshacer. Pulsa confirmar para introducir el PIN de administrador.',
      confirmLabel: 'Sí, eliminar',
      danger: true,
      onConfirm: () => requireAdminAuth(
        'Eliminar familia',
        'Introduce el PIN de administrador para eliminar la familia para todos sus miembros.',
        () => runCloudAction(async () => {
          await deleteFamilyWithPassphrase(familyId, typed);
          ui.cloudMessage = 'Familia eliminada. Sus miembros ya no tienen acceso a ella.';
        })
      )
    });
    return;
  }

  if (e.target.id === 'cloudProfileForm') {
    e.preventDefault();
    const name = document.getElementById('cloudProfileNameInput')?.value || '';
    await runCloudAction(() => updateProfileName(name));
    if (!ui.cloudError) { ui.showNameForm = false; render(); }
    return;
  }

  if (e.target.id === 'cloudRecoverForm') {
    e.preventDefault();
    const familyId = document.getElementById('cloudFamilySelect')?.value || '';
    const recoveryCode = (document.getElementById('cloudRecoveryCodeInput')?.value || '').trim().toUpperCase();
    if (!familyId || !recoveryCode) {
      ui.cloudError = 'Escribe la clave de recuperación de esta familia.';
      render();
      return;
    }
    await runCloudAction(() => recoverFamilyWithCode(familyId, recoveryCode));
    return;
  }

  if (e.target.id === 'cloudChangePassphraseForm') {
    e.preventDefault();
    const first = document.getElementById('cloudChangePassInput')?.value || '';
    const second = document.getElementById('cloudChangePassConfirmInput')?.value || '';
    if (first !== second) {
      ui.cloudError = 'Las dos frases no coinciden.';
      render();
      return;
    }
    await runCloudAction(() => changeFamilyPassphrase(first));
    return;
  }

  if (e.target.id === 'appUnlockForm') {
    e.preventDefault();
    const pinInput = document.getElementById('appUnlockPinInput');
    const errorEl = document.getElementById('appUnlockError');
    const pin = pinInput ? pinInput.value.trim() : '';
    if (!/^\d{6}$/.test(pin)) {
      if (errorEl) {
        errorEl.textContent = 'Introduce el PIN de administrador de 6 cifras.';
        errorEl.hidden = false;
      }
      if (pinInput) pinInput.focus();
      return;
    }
    const waitMsg = pinLockMessage();
    if (waitMsg) {
      if (errorEl) {
        errorEl.textContent = waitMsg;
        errorEl.hidden = false;
      }
      return;
    }
    const pinCheck = await verifySecretHash(pin, state.adminPinSalt || '', state.adminPinHash);
    if (pinCheck.ok) {
      if (pinCheck.legacy) {
        state.adminPinHash = await hashSecretWithSalt(pin, state.adminPinSalt || '');
        await saveState();
      }
      recordPinResult(true);
      ui.isLocked = false;
      ui.appLockError = '';
      ui.appLockAttempts = 0;
      ui.appLockRetryAt = 0;
      render();
      await runBidirectionalCalendarSync();
      const main = document.getElementById('appMain');
      if (main) main.focus();
      resetAppLockTimer();
      return;
    }
    ui.appLockAttempts += 1;
    const failMsg = recordPinResult(false);
    if (pinInput) {
      pinInput.value = '';
      pinInput.focus();
    }
    if (errorEl) {
      errorEl.textContent = failMsg;
      errorEl.hidden = false;
    }
    return;
  }

  if (e.target.id === 'adminVerifyForm') {
    e.preventDefault();
    const pinInp = document.getElementById('adminPinCheckInput');
    const errEl = document.getElementById('adminVerifyError');
    const pinVal = pinInp ? pinInp.value.trim() : '';
    if (!/^\d{6}$/.test(pinVal)) {
      if (errEl) { errEl.textContent = 'Introduce el PIN de administrador de 6 dígitos.'; errEl.style.display = 'flex'; }
      return;
    }
    const waitMsg = pinLockMessage();
    if (waitMsg) {
      if (errEl) { errEl.textContent = waitMsg; errEl.style.display = 'flex'; }
      return;
    }
    const pinCheck = await verifySecretHash(pinVal, state.adminPinSalt || '', state.adminPinHash);
    if (pinCheck.ok) {
      if (pinCheck.legacy) {
        state.adminPinHash = await hashSecretWithSalt(pinVal, state.adminPinSalt || '');
        await saveState();
      }
      recordPinResult(true);
      const fn = context.pendingAdminActionFn;
      closePinPrompt();
      if (typeof fn === 'function') await fn();
    } else if (errEl) {
      const failMsg = recordPinResult(false);
      errEl.textContent = failMsg.startsWith('PIN incorrecto. Comprueba')
        ? 'PIN incorrecto. Puedes usar tu clave de recuperación si lo olvidaste.'
        : failMsg;
      errEl.style.display = 'flex';
    }
    return;
  }

  if (e.target.id === 'onboardingForm') {
    e.preventDefault();
    const codeInp = document.getElementById('loginCodeInput');
    const codeVal = codeInp && codeInp.value.trim() ? codeInp.value.trim().toUpperCase() : state.familyCode;

    if (codeVal.length < FAMILY_CODE_MIN || codeVal.length > FAMILY_CODE_MAX) {
      ui.loginError = `El código de familia debe tener entre ${FAMILY_CODE_MIN} y ${FAMILY_CODE_MAX} caracteres.`;
      render();
      return;
    }

    state.familyCode = codeVal;
    ui.loginError = '';
    state.loggedIn = true;
    state.onboarded = true;
    ui.isLocked = !!state.appLockEnabled;
    ui.lockReady = true;
    ui.appLockError = '';
    ui.accMembersOpen = state.members.length === 0;
    await refreshFamilyHash();
    addAudit('Acceso al espacio familiar');
    await saveState();
    resetAppLockTimer();
    await runBidirectionalCalendarSync();
    render();
    return;
  }

  if (e.target.id === 'addMedForm') {
    e.preventDefault();
    const f = e.target;
    const n = f.medName.value.trim();
    if (!n) return;
    state.meds.push({
      id: 'm' + Date.now(),
      personId: f.medPerson.value,
      name: n,
      schedule: f.medSched.value.trim() || 'Según pauta',
      boxes: Number(f.medBoxes.value) || 1
    });
    addAudit(`Medicación añadida: ${n}`);
    await saveState();
    render();
    return;
  }

  if (e.target.id === 'addVacForm') {
    e.preventDefault();
    const f = e.target;
    const v = f.vacName.value.trim();
    if (!v) return;
    state.vaccines.push({
      id: 'v' + Date.now(),
      personId: f.vacPerson.value,
      name: v,
      dateDone: f.vacDone.value,
      nextDate: f.vacNext.value
    });
    addAudit(`Vacuna registrada: ${v}`);
    await saveState();
    render();
  }
});
    }
  });
})(window.GaleniaModules || (window.GaleniaModules = {}));