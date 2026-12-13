// Generates responsive WebP + AVIF derivatives for the four background artworks.
// Run: node scripts/optimize-images.mjs
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const IMAGES_DIR = path.resolve('public/images');
const WIDTHS = [480, 768, 1200, 1600];
const SOURCES = ['fortress-gate.png', 'relic-altar.png', 'rune-arena.png', 'rune-chalice.png'];

async function main() {
  const existing = new Set(await readdir(IMAGES_DIR));

  for (const file of SOURCES) {
    if (!existing.has(file)) {
      console.warn(`skip missing ${file}`);
      continue;
    }

    const input = path.join(IMAGES_DIR, file);
    const base = file.replace(/\.png$/i, '');

    for (const width of WIDTHS) {
      const resized = sharp(input).resize({ width, withoutEnlargement: false });

      const webpOut = path.join(IMAGES_DIR, `${base}-${width}.webp`);
      await resized.clone().webp({ quality: 74, effort: 4 }).toFile(webpOut);

      const avifOut = path.join(IMAGES_DIR, `${base}-${width}.avif`);
      await resized.clone().avif({ quality: 52, effort: 4 }).toFile(avifOut);

      console.log(`✓ ${base}-${width}.webp / .avif`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
