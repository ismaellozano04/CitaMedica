import { cp, copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const outputDirectory = fileURLToPath(new URL('../www/', import.meta.url));
const outputAssetsDirectory = fileURLToPath(new URL('../www/assets/', import.meta.url));

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputAssetsDirectory, { recursive: true });
await copyFile(
  fileURLToPath(new URL('../Galenia.html', import.meta.url)),
  fileURLToPath(new URL('../www/index.html', import.meta.url))
);
await cp(
  fileURLToPath(new URL('../assets/', import.meta.url)),
  outputAssetsDirectory,
  { recursive: true }
);
await build({
  entryPoints: [fileURLToPath(new URL('./capacitor-bridge.mjs', import.meta.url))],
  bundle: true,
  format: 'iife',
  outfile: fileURLToPath(new URL('../www/assets/js/native-bridge.js', import.meta.url)),
  platform: 'browser',
  target: ['es2022']
});
