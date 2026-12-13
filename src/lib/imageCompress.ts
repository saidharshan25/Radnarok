const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_DIMENSION = 1200;

export interface CompressedProof {
  file: File;
  previewUrl: string;
  sizeKb: number;
}

export async function compressProfileScreenshot(inputFile: File): Promise<CompressedProof> {
  if (!ALLOWED_TYPES.has(inputFile.type)) {
    throw new Error('Only JPG, PNG, or WebP screenshots are allowed.');
  }

  if (inputFile.size > MAX_RAW_BYTES) {
    throw new Error('Screenshot must be 3 MB or smaller.');
  }

  const bitmapUrl = URL.createObjectURL(inputFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outputMime = inputFile.type === 'image/png' ? 'image/webp' : inputFile.type;
    const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Image compression failed.'));
        },
        outputMime,
        0.8
      );
    });

    const compressedFile = new File([blob], `proof.${ext}`, { type: outputMime });
    const previewUrl = URL.createObjectURL(compressedFile);

    return {
      file: compressedFile,
      previewUrl,
      sizeKb: Math.max(1, Math.round(compressedFile.size / 1024)),
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
