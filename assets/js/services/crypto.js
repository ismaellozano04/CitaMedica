(function (modules) {
  const { IDB_NAME, IDB_STORE, IDB_KEY_ID } = modules.config;
  let deviceCryptoKey = null;
function generateRandomCode(prefix) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  try {
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
  } catch (e) {
    for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) part1 += chars[bytes[i] % chars.length];
  for (let i = 4; i < 8; i++) part2 += chars[bytes[i] % chars.length];
  return `${prefix}-${part1}-${part2}`;
}

function generateRandomFamilyCode() {
  return generateRandomCode('FAM');
}

function generateRecoveryCode() {
  return generateRandomCode('REC');
}


/* Non-blocking IndexedDB Device Keystore with 400ms timeout & in-memory fallback */
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), ms))
  ]);
}

function openKeystoreDB() {
  return withTimeout(new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        return reject(new Error('No IndexedDB'));
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        } catch (e) {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IDB error'));
      req.onblocked = () => reject(new Error('IDB blocked'));
    } catch (e) {
      reject(e);
    }
  }), 400);
}

async function getOrCreateDeviceKey() {
  if (deviceCryptoKey) return deviceCryptoKey;
  if (!window.crypto || !window.crypto.subtle) return null;
  try {
    const db = await openKeystoreDB();
    const existing = await withTimeout(new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_KEY_ID);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      } catch (e) { reject(e); }
    }), 400);
    if (existing) {
      deviceCryptoKey = existing;
      return deviceCryptoKey;
    }
    const newKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    await withTimeout(new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).put(newKey, IDB_KEY_ID);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      } catch (e) { reject(e); }
    }), 400);
    deviceCryptoKey = newKey;
    return deviceCryptoKey;
  } catch (e) {
    /* Fallback to in-memory CryptoKey if IndexedDB is blocked in sandboxed iframe */
    try {
      if (!deviceCryptoKey && window.crypto && window.crypto.subtle) {
        deviceCryptoKey = await crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      }
      return deviceCryptoKey;
    } catch (err) {
      return null;
    }
  }
}

async function resetDeviceKey() {
  deviceCryptoKey = null;
  const db = await openKeystoreDB();
  try {
    await withTimeout(new Promise((resolve, reject) => {
      let tx;
      try {
        tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_KEY_ID);
      } catch (error) {
        reject(error);
        return;
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('No se pudo borrar la clave del dispositivo.'));
      tx.onabort = () => reject(tx.error || new Error('Se canceló el borrado de la clave del dispositivo.'));
    }), 400);
  } finally {
    db.close();
  }
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function encryptWithDeviceKey(plainText) {
  const key = await getOrCreateDeviceKey();
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainText)
  );
  return JSON.stringify({
    v: 4,
    alg: 'AES-GCM-256-DEVICE',
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(cipherBuf))
  });
}

async function decryptWithDeviceKey(envelopeStr) {
  const key = await getOrCreateDeviceKey();
  if (!key) return null;
  const env = JSON.parse(envelopeStr);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(env.iv) },
    key,
    b64ToBytes(env.ct)
  );
  return new TextDecoder().decode(plainBuf);
}


/* Web Crypto API: PBKDF2 + AES-GCM 256 bits & SHA-256 con sal */
async function sha256Hex(text) {
  try {
    if (window.crypto && window.crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) {}
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function randomSaltHex() {
  const bytes = new Uint8Array(16);
  try {
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
  } catch (e) {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function hashSecretWithSalt(secret, saltHex) {
  return sha256Hex(`galenia-admin-v1:${saltHex}:${secret.trim().toUpperCase()}`);
}

async function deriveAesKey(passphrase, saltBytes) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptPayload(plainText, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainText)
  );
  return JSON.stringify({
    v: 3,
    alg: 'AES-GCM-256',
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(cipherBuf))
  });
}

async function decryptPayload(envelopeStr, passphrase) {
  const env = JSON.parse(envelopeStr);
  const key = await deriveAesKey(passphrase, b64ToBytes(env.salt));
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(env.iv) },
    key,
    b64ToBytes(env.ct)
  );
  return new TextDecoder().decode(plainBuf);
}
  modules.crypto = Object.freeze({
    generateRandomFamilyCode,
    generateRecoveryCode,
    resetDeviceKey,
    encryptWithDeviceKey,
    decryptWithDeviceKey,
    sha256Hex,
    randomSaltHex,
    hashSecretWithSalt,
    encryptPayload,
    decryptPayload
  });
})(window.GaleniaModules || (window.GaleniaModules = {}));