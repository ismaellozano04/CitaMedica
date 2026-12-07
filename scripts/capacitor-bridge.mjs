import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const isNative = Capacitor.isNativePlatform();

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('No se pudo preparar el archivo para compartir.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('El archivo no se pudo convertir a un formato compartible.'));
        return;
      }
      const separator = reader.result.indexOf(',');
      if (separator < 0) {
        reject(new Error('El formato del archivo generado no es válido.'));
        return;
      }
      resolve(reader.result.slice(separator + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function sanitizeFilename(filename) {
  const safeName = filename
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .replace(/^\.+/, '_')
    .trim();
  if (!safeName) throw new Error('El nombre del archivo no es válido.');
  return safeName;
}

async function shareFile({ blob, filename, title }) {
  if (!isNative) throw new Error('No hay un dispositivo nativo disponible para compartir archivos.');
  if (!(blob instanceof Blob)) throw new TypeError('Se esperaba un archivo Blob para compartir.');

  const path = `${Date.now()}_${sanitizeFilename(filename)}`;
  const base64 = await blobToBase64(blob);
  const savedFile = await Filesystem.writeFile({
    path,
    data: base64,
    directory: Directory.Cache
  });

  try {
    await Share.share({
      title,
      text: title,
      files: [savedFile.uri],
      dialogTitle: title
    });
  } finally {
    await Filesystem.deleteFile({ path, directory: Directory.Cache });
  }
}

async function shareText({ text, title }) {
  if (!isNative) throw new Error('No hay un dispositivo nativo disponible para compartir texto.');
  await Share.share({ title, text, dialogTitle: title });
}

window.GaleniaPlatform = Object.freeze({ isNative, shareFile, shareText });
