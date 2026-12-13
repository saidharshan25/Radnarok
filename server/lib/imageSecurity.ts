export type SafeImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type SafeImageExt = 'jpg' | 'png' | 'webp';

export interface DetectedImageType {
  mime: SafeImageMime;
  ext: SafeImageExt;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const STRIPPED_PNG_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
const STRIPPED_JPEG_MARKERS = new Set([0xe1, 0xed, 0xfe]); // APP1 (EXIF/XMP), APP13 (IPTC), COM

/**
 * Verifies real image magic bytes rather than trusting client-supplied MIME headers.
 */
export function detectImageMagic(buf: Buffer): DetectedImageType | null {
  if (!Buffer.isBuffer(buf)) return null;

  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { mime: 'image/png', ext: 'png' };
  }

  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

function stripJpegMetadata(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;

  const parts: Buffer[] = [buf.subarray(0, 2)];
  let pos = 2;
  let strippedAny = false;

  while (pos + 1 < buf.length) {
    if (buf[pos] !== 0xff) {
      return strippedAny ? Buffer.concat([...parts, buf.subarray(pos)]) : buf;
    }

    // Skip fill bytes (0xFF)
    while (pos + 1 < buf.length && buf[pos + 1] === 0xff) {
      pos += 1;
    }
    if (pos + 1 >= buf.length) break;

    const marker = buf[pos + 1];

    // Standalone markers without length (RST0-RST7, TEM, SOI, EOI)
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd9)) {
      if (marker === 0xd9) {
        parts.push(buf.subarray(pos, pos + 2));
        break;
      }
      parts.push(buf.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }

    // SOS (Start of Scan): remainder is compressed scan data + EOI
    if (marker === 0xda) {
      parts.push(buf.subarray(pos));
      return strippedAny ? Buffer.concat(parts) : buf;
    }

    if (pos + 4 > buf.length) return buf;
    const segLen = buf.readUInt16BE(pos + 2);
    if (segLen < 2 || pos + 2 + segLen > buf.length) return buf;

    if (STRIPPED_JPEG_MARKERS.has(marker)) {
      strippedAny = true;
    } else {
      parts.push(buf.subarray(pos, pos + 2 + segLen));
    }

    pos += 2 + segLen;
  }

  return strippedAny ? Buffer.concat(parts) : buf;
}

function stripPngMetadata(buf: Buffer): Buffer {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return buf;

  const parts: Buffer[] = [buf.subarray(0, 8)];
  let pos = 8;
  let strippedAny = false;

  while (pos + 12 <= buf.length) {
    const dataLen = buf.readUInt32BE(pos);
    const totalLen = 12 + dataLen;
    if (dataLen > 0x7fffffff || pos + totalLen > buf.length) {
      return buf;
    }

    const chunkType = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (STRIPPED_PNG_CHUNKS.has(chunkType)) {
      strippedAny = true;
    } else {
      parts.push(buf.subarray(pos, pos + totalLen));
    }

    pos += totalLen;
    if (chunkType === 'IEND') break;
  }

  return strippedAny ? Buffer.concat(parts) : buf;
}

function stripWebpMetadata(buf: Buffer): Buffer {
  if (
    buf.length < 12 ||
    buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buf.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return buf;
  }

  const subchunks: Buffer[] = [];
  let pos = 12;
  let strippedAny = false;

  while (pos + 8 <= buf.length) {
    const fourCc = buf.subarray(pos, pos + 4).toString('ascii');
    const chunkSize = buf.readUInt32LE(pos + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const totalLen = 8 + paddedSize;

    if (pos + totalLen > buf.length) {
      return buf;
    }

    if (fourCc === 'EXIF' || fourCc === 'XMP ') {
      strippedAny = true;
    } else {
      const copy = Buffer.from(buf.subarray(pos, pos + totalLen));
      if (fourCc === 'VP8X' && chunkSize >= 10) {
        // Clear EXIF (0x08) and XMP (0x04) metadata flags in VP8X header
        copy[8] = copy[8] & ~0x0c;
      }
      subchunks.push(copy);
    }

    pos += totalLen;
  }

  if (!strippedAny) return buf;

  const body = Buffer.concat(subchunks);
  const out = Buffer.alloc(12 + body.length);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(4 + body.length, 4);
  out.write('WEBP', 8, 'ascii');
  body.copy(out, 12);
  return out;
}

/**
 * Strips common EXIF/IPTC/XMP/comment metadata chunks from JPEG, PNG, and WebP
 * buffers without altering pixel data or breaking real phone photos.
 */
export function stripImageMetadata(buf: Buffer, mime: SafeImageMime): Buffer {
  if (mime === 'image/jpeg') return stripJpegMetadata(buf);
  if (mime === 'image/png') return stripPngMetadata(buf);
  return stripWebpMetadata(buf);
}
