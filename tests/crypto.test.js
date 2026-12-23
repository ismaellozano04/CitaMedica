'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

async function loadCrypto() {
  const file = path.join(__dirname, '..', 'assets', 'js', 'services', 'crypto.js');
  const sandbox = {
    window: { crypto: globalThis.crypto },
    crypto: globalThis.crypto,
    TextEncoder, TextDecoder, btoa, atob, console, setTimeout, clearTimeout, Promise, Uint8Array, JSON, Math, Date, parseInt
  };
  sandbox.window.GaleniaModules = { config: { IDB_NAME: 'test', IDB_STORE: 'keys', IDB_KEY_ID: 'key' } };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
  return { C: sandbox.window.GaleniaModules.crypto, sandbox };
}

async function run() {
  const { C, sandbox } = await loadCrypto();
  const salt = 'ab'.repeat(16);

  const h = await C.hashSecretWithSalt('123456', salt);
  assert(h.startsWith('pbkdf2$') && h.length === 'pbkdf2$'.length + 64, 'formato pbkdf2');
  assert.strictEqual((await C.verifySecretHash('123456', salt, h)).ok, true, 'PIN correcto');
  assert.strictEqual((await C.verifySecretHash('123457', salt, h)).ok, false, 'PIN incorrecto');
  assert.strictEqual((await C.verifySecretHash('123456', salt, h)).legacy, false, 'hash nuevo no es legacy');

  const legacy = await C.sha256Hex(`galenia-admin-v1:${salt}:123456`);
  const v = await C.verifySecretHash('123456', salt, legacy);
  assert(v.ok === true && v.legacy === true, 'hash antiguo válido y marcado legacy');
  assert.strictEqual((await C.verifySecretHash('000000', salt, legacy)).ok, false, 'hash antiguo incorrecto');

  const env = await C.encryptPayload(JSON.stringify({ a: 1, n: 'héllo' }), 'frase-de-prueba-larga');
  const parsed = JSON.parse(env);
  assert(parsed.v === 4 && parsed.iter === 600000, 'sobre v4 con iteraciones');
  assert.strictEqual(JSON.parse(await C.decryptPayload(env, 'frase-de-prueba-larga')).n, 'héllo', 'ida y vuelta v4');
  let failed = false;
  try { await C.decryptPayload(env, 'otra-frase-equivocada-xx'); } catch (e) { failed = true; }
  assert(failed, 'frase incorrecta debe fallar');

  const enc = new TextEncoder();
  const s3 = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const km = await globalThis.crypto.subtle.importKey('raw', enc.encode('frase-antigua-de-16+'), 'PBKDF2', false, ['deriveKey']);
  const key = await globalThis.crypto.subtle.deriveKey({ name: 'PBKDF2', salt: s3, iterations: 120000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode('{"members":[]}'));
  const b64 = (u) => Buffer.from(u).toString('base64');
  const oldEnv = JSON.stringify({ v: 3, alg: 'AES-GCM-256', salt: b64(s3), iv: b64(iv), ct: b64(new Uint8Array(ct)) });
  assert.strictEqual(await C.decryptPayload(oldEnv, 'frase-antigua-de-16+'), '{"members":[]}', 'sobre v3 antiguo');

  const saved = sandbox.window.crypto;
  sandbox.window.crypto = {};
  let threw = false;
  try { await C.sha256Hex('x'); } catch (e) { threw = true; }
  sandbox.window.crypto = saved;
  assert(threw, 'sha256Hex sin Web Crypto debe lanzar error');
}

module.exports = { run };
