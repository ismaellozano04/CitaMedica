(function (modules) {
  const { META_KEY } = modules.config;
/* Safe storage & non-blocking crypto helpers */
function safeGetStorage(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function safeSetStorage(key, val) {
  try {
    localStorage.setItem(key, val);
    return true;
  } catch (e) {
    return false;
  }
}
function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (e) {
    return false;
  }
}


function loadMeta() {
  try {
    const raw = safeGetStorage(META_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {
    gdprAccepted: false,
    gdprAgeConfirmedAt: '',
    gdprServerRecordedFor: '',
    darkMode: false,
    fontScale: 'normal',
    onboarded: false,
    loggedIn: false,
    appLockEnabled: false,
    privacyAcceptedVersion: '',
    termsAcceptedVersion: '',
    privacyAcceptedAt: '',
    healthConsentAcceptedAt: '',
    biometricEnabled: false,
    cloudSyncConsentAcceptedAt: '',
    cloudSyncConsentEndpoint: ''
  };
}

function saveMeta(meta) {
  return safeSetStorage(META_KEY, JSON.stringify(meta));
}
  modules.storage = Object.freeze({ safeGetStorage, safeSetStorage, safeRemoveStorage, loadMeta, saveMeta });
})(window.GaleniaModules || (window.GaleniaModules = {}));