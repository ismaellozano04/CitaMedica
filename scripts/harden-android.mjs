// Endurece el proyecto Android generado por Capacitor (carpeta android/, no versionada).
// Es idempotente: se puede ejecutar tras cada `cap sync android`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', 'android', 'app');
const manifestPath = resolve(root, 'src/main/AndroidManifest.xml');
const filePathsPath = resolve(root, 'src/main/res/xml/file_paths.xml');
const gradlePath = resolve(root, 'build.gradle');

if (!existsSync(manifestPath)) {
  console.error('No existe android/. Ejecuta primero: npx cap add android');
  process.exit(1);
}

// 1) Sin copias de seguridad del sistema: los datos médicos no salen del dispositivo por esa vía.
let manifest = readFileSync(manifestPath, 'utf8');
manifest = manifest.replace(/android:allowBackup="true"/, 'android:allowBackup="false"');
if (!manifest.includes('android:usesCleartextTraffic')) {
  manifest = manifest.replace(
    /(<application\n)/,
    '$1        android:usesCleartextTraffic="false"\n'
  );
}
writeFileSync(manifestPath, manifest);

// 2) FileProvider solo sobre la caché donde se preparan los archivos que se comparten.
writeFileSync(filePathsPath, `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="shared_files" path="." />
</paths>
`);

// 3) Aviso si el identificador de la app sigue siendo el de ejemplo.
if (existsSync(gradlePath) && readFileSync(gradlePath, 'utf8').includes('com.example.')) {
  console.warn('AVISO: el applicationId sigue siendo com.example.*. Cámbialo antes de publicar.');
}

console.log('Android endurecido: allowBackup=false, cleartext=false, FileProvider solo caché.');
