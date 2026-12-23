'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { run: runCrypto } = require('./crypto.test.js');

const root = path.join(__dirname, '..');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : full.endsWith('.js') ? [full] : [];
  });
}

(async () => {
  let failures = 0;
  for (const file of [...walk(path.join(root, 'assets', 'js')), ...walk(path.join(root, 'tests'))]) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (error) {
      failures++;
      console.error(`Error de sintaxis en ${path.relative(root, file)}`);
      console.error(String(error.stderr || error.message));
    }
  }
  console.log(failures ? `Sintaxis: ${failures} fichero(s) con errores` : 'Sintaxis: todos los ficheros OK');

  try {
    await runCrypto();
    console.log('Cifrado: todas las pruebas OK');
  } catch (error) {
    failures++;
    console.error('Cifrado: FALLO —', error.message);
  }
  process.exit(failures ? 1 : 0);
})();
