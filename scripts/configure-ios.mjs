import { access, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const iosAppDirectory = fileURLToPath(new URL('../ios/App/', import.meta.url));
const sourceManifest = fileURLToPath(new URL('../privacy/PrivacyInfo.xcprivacy', import.meta.url));
const targetManifest = fileURLToPath(new URL('../ios/App/PrivacyInfo.xcprivacy', import.meta.url));

try {
  await access(iosAppDirectory);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  console.info('iOS project not generated yet; the privacy manifest will be copied after it is added.');
  process.exit(0);
}

await copyFile(sourceManifest, targetManifest);
console.info('Installed the iOS privacy manifest required by the Filesystem plugin.');
