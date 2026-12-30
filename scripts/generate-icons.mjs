import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const svgPath = fileURLToPath(new URL('../assets/img/galenia-heart.svg', import.meta.url));
const outDir = fileURLToPath(new URL('../assets/', import.meta.url));
const PRIMARY = '#0D9488';
const BG_DARK = '#171918';

await mkdir(outDir, { recursive: true });
const svgBuffer = await readFile(svgPath);

// Logo redimensionado con margen seguro (60% del icono para que Android no lo recorte)
const logoIcon = await sharp(svgBuffer, { density: 300 })
  .resize(620, 620, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

// 1. icon-only.png (1024x1024, fondo sólido para iOS y web)
await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: PRIMARY }
})
  .composite([{ input: logoIcon, gravity: 'center' }])
  .png()
  .toFile(`${outDir}icon-only.png`);

// 2. icon-foreground.png (1024x1024, transparente para Android adaptativo)
await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
})
  .composite([{ input: logoIcon, gravity: 'center' }])
  .png()
  .toFile(`${outDir}icon-foreground.png`);

// 3. icon-background.png (1024x1024, fondo sólido para Android adaptativo)
await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: PRIMARY }
})
  .png()
  .toFile(`${outDir}icon-background.png`);

// Logo para splash (2732x2732)
const logoSplash = await sharp(svgBuffer, { density: 300 })
  .resize(520, 520, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

// 4. splash.png (modo claro)
await sharp({
  create: { width: 2732, height: 2732, channels: 4, background: PRIMARY }
})
  .composite([{ input: logoSplash, gravity: 'center' }])
  .png()
  .toFile(`${outDir}splash.png`);

// 5. splash-dark.png (modo oscuro)
await sharp({
  create: { width: 2732, height: 2732, channels: 4, background: BG_DARK }
})
  .composite([{ input: logoSplash, gravity: 'center' }])
  .png()
  .toFile(`${outDir}splash-dark.png`);

console.log('Imágenes base generadas en assets/ (icon-*.png, splash*.png)');