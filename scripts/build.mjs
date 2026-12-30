import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const outputDirectory = fileURLToPath(new URL('../www/', import.meta.url));
const outputAssetsDirectory = fileURLToPath(new URL('../www/assets/', import.meta.url));

const supabaseUrl = (process.env.SUPABASE_URL || 'https://ajywkhgdqpetyanmidih.supabase.co').replace(/\/+$/, '');
const supabaseWsUrl = supabaseUrl.replace(/^https:\/\//, 'wss://').replace(/^http:\/\//, 'ws://');

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputAssetsDirectory, { recursive: true });

const indexHtml = await readFile(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const compiledIndexHtml = indexHtml
  .replaceAll('%%SUPABASE_ORIGIN%%', supabaseUrl)
  .replaceAll('%%SUPABASE_WS_ORIGIN%%', supabaseWsUrl);
await writeFile(fileURLToPath(new URL('../www/index.html', import.meta.url)), compiledIndexHtml, 'utf8');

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