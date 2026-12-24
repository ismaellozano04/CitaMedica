import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Calendar } from '@capacitor/calendar';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { LocalNotifications } from '@capacitor/local-notifications';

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

async function requestCalendarPermissions() {
  if (!isNative) throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
  return Calendar.requestPermissions({ permissions: ['readCalendar', 'writeCalendar'] });
}

async function listCalendars() {
  if (!isNative) throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
  return Calendar.listCalendars();
}

async function createCalendarEvent(options) {
  if (!isNative) throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
  return Calendar.createEvent(options);
}

async function modifyCalendarEvent(options) {
  if (!isNative) throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
  return Calendar.modifyEvent(options);
}

async function findCalendarEvents(options) {
  if (!isNative) throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
  return Calendar.findEvents(options);
}

async function deleteCalendarEvent(options) {
  if (!isNative) throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
  return Calendar.deleteEvent(options);
}

async function checkBiometry() {
  if (!isNative) throw new Error('La autenticación biométrica solo está disponible en la app instalada.');
  return BiometricAuth.checkBiometry();
}

async function authenticateBiometry(options = {}) {
  if (!isNative) throw new Error('La autenticación biométrica solo está disponible en la app instalada.');
  await BiometricAuth.authenticate({
    reason: options.reason || 'Accede a tus datos médicos',
    cancelTitle: 'Cancelar',
    allowDeviceCredential: true,
    iosFallbackTitle: 'Usar código del dispositivo',
    androidTitle: 'Galenia',
    androidSubtitle: options.reason || 'Accede a tus datos médicos'
  });
  return true;
}


const REMINDER_TAG = 'galenia-reminder';

async function requestReminderPermission() {
  if (!isNative) throw new Error('Los recordatorios solo están disponibles en la app instalada.');
  const result = await LocalNotifications.requestPermissions();
  return result.display === 'granted';
}

// Sustituye todos los recordatorios de Galenia por la lista nueva (cancela los anteriores).
async function replaceReminders(items) {
  if (!isNative) return false;
  const pending = await LocalNotifications.getPending();
  const ours = pending.notifications.filter(n => n.extra && n.extra.tag === REMINDER_TAG);
  if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
  if (!items.length) return true;
  await LocalNotifications.schedule({
    notifications: items.map(item => ({
      id: item.id,
      title: item.title,
      body: item.body,
      schedule: { at: item.at, allowWhileIdle: true },
      extra: { tag: REMINDER_TAG }
    }))
  });
  return true;
}

window.GaleniaPlatform = Object.freeze({
  isNative,
  shareFile,
  shareText,
  requestCalendarPermissions,
  listCalendars,
  createCalendarEvent,
  modifyCalendarEvent,
  findCalendarEvents,
  deleteCalendarEvent,
  checkBiometry,
  authenticateBiometry,
  requestReminderPermission,
  replaceReminders
});
