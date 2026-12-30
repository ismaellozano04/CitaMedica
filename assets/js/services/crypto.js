(function (modules) {
  const { IDB_NAME, IDB_STORE, IDB_KEY_ID } = modules.config;
  const DEVICE_KEY_TIMEOUT_MS = 4000;
  let deviceCryptoKey = null;
function generateRandomCode(prefix) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (!window.crypto || !window.crypto.getRandomValues) {
    throw new Error('Este dispositivo no tiene generador seguro de números aleatorios.');
  }
  window.crypto.getRandomValues(bytes);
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

/* Clave de recuperación de familia: 16 caracteres (80 bits), 4 grupos */
function generateLongRecoveryCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  if (!window.crypto || !window.crypto.getRandomValues) {
    throw new Error('Este dispositivo no tiene generador seguro de números aleatorios.');
  }
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < 16; i++) raw += chars[bytes[i] % chars.length];
  return `REC-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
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
  }), DEVICE_KEY_TIMEOUT_MS);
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
    }), DEVICE_KEY_TIMEOUT_MS);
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
    }), DEVICE_KEY_TIMEOUT_MS);
    deviceCryptoKey = newKey;
    return deviceCryptoKey;
  } catch (e) {
    /* Sin almacén persistente no se usa una clave en memoria: los datos cifrados con ella
       no sobrevivirían a una recarga y se sobrescribirían al volver a guardar. */
    deviceCryptoKey = null;
    return null;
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
    }), DEVICE_KEY_TIMEOUT_MS);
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
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error('Este dispositivo no ofrece cifrado seguro (Web Crypto).');
  }
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomSaltHex() {
  const bytes = new Uint8Array(16);
  if (!window.crypto || !window.crypto.getRandomValues) {
    throw new Error('Este dispositivo no tiene generador seguro de números aleatorios.');
  }
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

const SECRET_HASH_PREFIX = 'pbkdf2$';
const SECRET_HASH_ITERATIONS = 600000;

function hexToBytes(hex) {
  const clean = String(hex || '');
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
  return bytes;
}

async function hashSecretWithSalt(secret, saltHex) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`galenia-admin-v2:${secret.trim().toUpperCase()}`),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: SECRET_HASH_ITERATIONS, hash: 'SHA-256' },
    material,
    256
  );
  return SECRET_HASH_PREFIX + Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}

/* Hash antiguo (SHA-256 simple). Solo se usa para comprobar PIN guardados por versiones anteriores. */
async function legacySha256Secret(secret, saltHex) {
  return sha256Hex(`galenia-admin-v1:${saltHex}:${secret.trim().toUpperCase()}`);
}

/* Devuelve { ok, legacy }. legacy=true indica que hay que volver a guardar el hash con el formato nuevo. */
async function verifySecretHash(secret, saltHex, storedHash) {
  if (!storedHash) return { ok: false, legacy: false };
  if (storedHash.startsWith(SECRET_HASH_PREFIX)) {
    return { ok: (await hashSecretWithSalt(secret, saltHex)) === storedHash, legacy: false };
  }
  const ok = (await legacySha256Secret(secret, saltHex)) === storedHash;
  return { ok, legacy: ok };
}

async function deriveAesKey(passphrase, saltBytes, iterations) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

const PAYLOAD_ITERATIONS = 600000;
const LEGACY_PAYLOAD_ITERATIONS = 120000;

async function encryptPayload(plainText, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PAYLOAD_ITERATIONS);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainText)
  );
  return JSON.stringify({
    v: 4,
    alg: 'AES-GCM-256',
    iter: PAYLOAD_ITERATIONS,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(cipherBuf))
  });
}

async function decryptPayload(envelopeStr, passphrase) {
  const env = JSON.parse(envelopeStr);
  const iterations = Number(env.iter) || LEGACY_PAYLOAD_ITERATIONS;
  const key = await deriveAesKey(passphrase, b64ToBytes(env.salt), iterations);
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
    generateLongRecoveryCode,
    resetDeviceKey,
    encryptWithDeviceKey,
    decryptWithDeviceKey,
    sha256Hex,
    randomSaltHex,
    hashSecretWithSalt,
    verifySecretHash,
    encryptPayload,
    decryptPayload
  });
})(window.GaleniaModules || (window.GaleniaModules = {}));