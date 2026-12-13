import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from '../app.js';
import { detectImageMagic, stripImageMetadata } from '../lib/imageSecurity.js';
import { issueRegistrationToken } from '../lib/registrationToken.js';

function makeJpegWithExif(payloadSize = 64): Buffer {
  const exifData = Buffer.from('Exif\0\0GPS_LAT_SECRET_LOCATION', 'ascii');
  const app1Len = 2 + exifData.length;
  const app1 = Buffer.alloc(2 + app1Len);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(app1Len, 2);
  exifData.copy(app1, 4);

  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x05, 0x08, 0x00, 0x01]);
  const sos = Buffer.concat([
    Buffer.from([0xff, 0xda, 0x00, 0x04, 0x00, 0x00]),
    Buffer.alloc(payloadSize, 0xaa),
    Buffer.from([0xff, 0xd9]),
  ]);

  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof, sos]);
}

function makePngWithText(): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    // dummy CRC bytes for parser unit testing
    return out;
  };
  return Buffer.concat([
    sig,
    chunk('IHDR', Buffer.alloc(13)),
    chunk('tEXt', Buffer.from('Software\0SecretCameraApp', 'ascii')),
    chunk('IDAT', Buffer.from([1, 2, 3, 4])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeWebpWithExif(): Buffer {
  const subchunk = (fourCc: string, data: Buffer) => {
    const pad = data.length % 2;
    const out = Buffer.alloc(8 + data.length + pad);
    out.write(fourCc, 0, 'ascii');
    out.writeUInt32LE(data.length, 4);
    data.copy(out, 8);
    return out;
  };
  const vp8xPayload = Buffer.alloc(10);
  vp8xPayload[0] = 0x08; // EXIF bit set
  const vp8x = subchunk('VP8X', vp8xPayload);
  const exif = subchunk('EXIF', Buffer.from('SECRET_EXIF_BYTES', 'ascii'));
  const vp8 = subchunk('VP8 ', Buffer.from([0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a]));
  const body = Buffer.concat([vp8x, exif, vp8]);
  const out = Buffer.alloc(12 + body.length);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(4 + body.length, 4);
  out.write('WEBP', 8, 'ascii');
  body.copy(out, 12);
  return out;
}

function createUploadMockSupabase() {
  const uploadedObjects: Array<{ path: string; body: Buffer; contentType: string }> = [];
  const savedProofUrls: Record<string, string> = {};

  const players = [
    { id: 'pl-1', ff_uid: '10000001', role: 'player' },
    { id: 'pl-2', ff_uid: '10000002', role: 'player' },
    { id: 'pl-3', ff_uid: '10000003', role: 'player' },
    { id: 'pl-4', ff_uid: '10000004', role: 'player' },
  ];

  const client = {
    uploadedObjects,
    savedProofUrls,
    from(table: string) {
      let filterId = '';
      let patch: Record<string, unknown> = {};
      let op: 'select' | 'update' = 'select';
      return {
        select() { return this; },
        update(p: Record<string, unknown>) { op = 'update'; patch = p; return this; },
        eq(_c: string, v: string) { filterId = v; return this; },
        maybeSingle() {
          if (table === 'squads') {
            return Promise.resolve({ data: { id: filterId, status: 'pending_payment' }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then<T>(cb: (res: { data: unknown; error: null }) => T): Promise<T> {
          if (table === 'players' && op === 'select') {
            return Promise.resolve({ data: players, error: null }).then(cb);
          }
          if (table === 'players' && op === 'update') {
            savedProofUrls[filterId] = String(patch.proof_url ?? '');
            return Promise.resolve({ data: null, error: null }).then(cb);
          }
          return Promise.resolve({ data: null, error: null }).then(cb);
        },
      };
    },
    storage: {
      from() {
        return {
          async upload(path: string, body: Buffer, opts: { contentType: string }) {
            uploadedObjects.push({ path, body, contentType: opts.contentType });
            return { error: null };
          },
        };
      },
    },
  };

  return client;
}

test('SEC-05: detectImageMagic and stripImageMetadata handle JPEG/PNG/WebP and reject non-images', () => {
  assert.equal(detectImageMagic(Buffer.from('<html><script>alert(1)</script></html>')), null);
  assert.equal(detectImageMagic(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(detectImageMagic(Buffer.from('%PDF-1.7')), null);

  const jpg = makeJpegWithExif();
  assert.deepEqual(detectImageMagic(jpg), { mime: 'image/jpeg', ext: 'jpg' });
  const cleanJpg = stripImageMetadata(jpg, 'image/jpeg');
  assert.deepEqual(detectImageMagic(cleanJpg), { mime: 'image/jpeg', ext: 'jpg' });
  assert.equal(cleanJpg.includes('GPS_LAT_SECRET_LOCATION'), false);

  const png = makePngWithText();
  assert.deepEqual(detectImageMagic(png), { mime: 'image/png', ext: 'png' });
  const cleanPng = stripImageMetadata(png, 'image/png');
  assert.deepEqual(detectImageMagic(cleanPng), { mime: 'image/png', ext: 'png' });
  assert.equal(cleanPng.includes('SecretCameraApp'), false);

  const webp = makeWebpWithExif();
  assert.deepEqual(detectImageMagic(webp), { mime: 'image/webp', ext: 'webp' });
  const cleanWebp = stripImageMetadata(webp, 'image/webp');
  assert.deepEqual(detectImageMagic(cleanWebp), { mime: 'image/webp', ext: 'webp' });
  assert.equal(cleanWebp.includes('SECRET_EXIF_BYTES'), false);
});

test('SEC-05: upload endpoint rejects spoofed MIME / >3MB and accepts real large phone JPEG, PNG, and WebP photos', async () => {
  const mock = createUploadMockSupabase();
  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient, razorpayClient: null });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  const regToken = issueRegistrationToken('11111111-1111-4111-8111-111111111111')!;
  try {
    // 1. Reject spoofed HTML claiming Content-Type: image/png
    const spoofForm = new FormData();
    spoofForm.append('squadId', '11111111-1111-4111-8111-111111111111');
    spoofForm.append('registrationToken', regToken);
    spoofForm.append(
      'proof_10000001',
      new Blob(['<html>not an image</html>'], { type: 'image/png' }),
      'evil.png'
    );
    const spoofRes = await fetch(`${base}/api/players/upload-proofs`, { method: 'POST', body: spoofForm });
    assert.equal(spoofRes.status, 400);
    assert.equal(mock.uploadedObjects.length, 0);

    // 2. Reject file exceeding 3 MB size limit
    const bigForm = new FormData();
    bigForm.append('squadId', '11111111-1111-4111-8111-111111111111');
    bigForm.append('registrationToken', regToken);
    bigForm.append(
      'proof_10000001',
      new Blob([makeJpegWithExif(3 * 1024 * 1024 + 512)], { type: 'image/jpeg' }),
      'too_big.jpg'
    );
    const bigRes = await fetch(`${base}/api/players/upload-proofs`, { method: 'POST', body: bigForm });
    assert.equal(bigRes.status, 400);

    // 3. Accept large (~2.4 MB) phone JPEG, PNG, and WebP together with EXIF/metadata stripped
    const okForm = new FormData();
    okForm.append('squadId', '11111111-1111-4111-8111-111111111111');
    okForm.append('registrationToken', regToken);
    okForm.append('proof_10000001', new Blob([makeJpegWithExif(2_400_000)], { type: 'image/jpeg' }), 'phone_photo.jpg');
    okForm.append('proof_10000002', new Blob([makePngWithText()], { type: 'image/png' }), 'screenshot.png');
    okForm.append('proof_10000003', new Blob([makeWebpWithExif()], { type: 'image/webp' }), 'compressed.webp');

    const okRes = await fetch(`${base}/api/players/upload-proofs`, { method: 'POST', body: okForm });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as { uploaded: Array<{ ff_uid: string; path: string }> };
    assert.equal(okJson.uploaded.length, 3);
    assert.equal(mock.uploadedObjects.length, 3);
    assert.equal(mock.uploadedObjects[0].contentType, 'image/jpeg');
    assert.equal(mock.uploadedObjects[0].body.includes('GPS_LAT_SECRET_LOCATION'), false);
    assert.equal(mock.uploadedObjects[1].contentType, 'image/png');
    assert.equal(mock.uploadedObjects[1].body.includes('SecretCameraApp'), false);
    assert.equal(mock.uploadedObjects[2].contentType, 'image/webp');
    assert.equal(mock.uploadedObjects[2].body.includes('SECRET_EXIF_BYTES'), false);
  } finally {
    server.close();
  }
});
