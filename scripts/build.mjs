import { cp, copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const outputDirectory = fileURLToPath(new URL('../www/', import.meta.url));
const outputAssetsDirectory = fileURLToPath(new URL('../www/assets/', import.meta.url));

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputAssetsDirectory, { recursive: true });
await copyFile(
  fileURLToPath(new URL('../index.html', import.meta.url)),
  fileURLToPath(new URL('../www/index.html', import.meta.url))
);
await cp(
  fileURLToPath(new URL('../assets/', import.meta.url)),
  outputAssetsDirectory,
  { recursive: true }
);
await build({
  entryPoints: {
    'native-bridge': fileURLToPath(new URL('./capacitor-bridge.mjs', import.meta.url)),
    'supabase-bridge': fileURLToPath(new URL('./supabase-bridge.mjs', import.meta.url))
  },
  bundle: true,
  format: 'iife',
  outdir: fileURLToPath(new URL('../www/assets/js/', import.meta.url)),
  platform: 'browser',
  target: ['es2022']
});
