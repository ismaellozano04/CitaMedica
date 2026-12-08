import { access, copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const iosAppDirectory = fileURLToPath(new URL('../ios/App/', import.meta.url));
const sourceManifest = fileURLToPath(new URL('../privacy/PrivacyInfo.xcprivacy', import.meta.url));
const targetManifest = fileURLToPath(new URL('../ios/App/PrivacyInfo.xcprivacy', import.meta.url));
const infoPlist = fileURLToPath(new URL('../ios/App/App/Info.plist', import.meta.url));

try {
  await access(iosAppDirectory);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  console.info('iOS project not generated yet; the privacy manifest will be copied after it is added.');
  process.exit(0);
}

await copyFile(sourceManifest, targetManifest);
let plist = await readFile(infoPlist, 'utf8');
const calendarPrivacyEntries = [
  ['NSCalendarsFullAccessUsageDescription', 'Galenia2.0 necesita consultar tu calendario para sincronizar las citas familiares.'],
  ['NSCalendarsWriteOnlyAccessUsageDescription', 'Galenia2.0 necesita añadir y actualizar citas en el calendario que elijas.'],
  ['NSCalendarsUsageDescription', 'Galenia2.0 necesita acceder al calendario para sincronizar las citas familiares.']
];
let plistChanged = false;
for (const [key, description] of calendarPrivacyEntries) {
  if (plist.includes(`<key>${key}</key>`)) continue;
  const rootDictEnd = plist.lastIndexOf('</dict>');
  if (rootDictEnd < 0) throw new Error('No se encontró el elemento dict raíz de Info.plist.');
  plist = `${plist.slice(0, rootDictEnd)}    <key>${key}</key>\n    <string>${description}</string>\n  ${plist.slice(rootDictEnd)}`;
  plistChanged = true;
}
if (plistChanged) await writeFile(infoPlist, plist);
console.info('Installed the iOS privacy manifest and calendar permission descriptions.');
