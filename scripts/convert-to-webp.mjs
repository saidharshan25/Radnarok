/**
 * Converts PNG background art in public/images/ to compressed WebP (< 300 KB each).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const IMAGES_DIR = path.resolve('public/images');
const TARGETS = ['fortress-gate', 'rune-chalice', 'relic-altar', 'rune-arena'];
const MAX_BYTES = 300 * 1024;

async function convertOne(name) {
  const input = path.join(IMAGES_DIR, `${name}.png`);
  const output = path.join(IMAGES_DIR, `${name}.webp`);

  if (!fs.existsSync(input)) {
    throw new Error(`Missing source image: ${input}`);
  }

  const attempts = [
    { width: 1600, quality: 80 },
    { width: 1600, quality: 72 },
    { width: 1440, quality: 70 },
    { width: 1440, quality: 62 },
    { width: 1280, quality: 62 },
    { width: 1280, quality: 54 },
  ];

  for (const cfg of attempts) {
    await sharp(input)
      .resize({ width: cfg.width, withoutEnlargement: true })
      .webp({ quality: cfg.quality, effort: 6 })
      .toFile(output);

    const size = fs.statSync(output).size;
    if (size <= MAX_BYTES || cfg === attempts[attempts.length - 1]) {
      console.log(
        `${name}.webp -> ${(size / 1024).toFixed(1)} KB (width=${cfg.width}, quality=${cfg.quality})`
      );
      break;
    }
  }
}

async function main() {
  for (const name of TARGETS) {
    await convertOne(name);
  }
}

main();
