import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { checkVercelPlaceholder } from '../app.js';

const execFileAsync = promisify(execFile);

test('SEC-01 & SEC-09: vercel.json configures security headers, CSP, RENDER_URL placeholder, and safe SPA fallback', () => {
  const vercelRaw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
  const vercel = JSON.parse(vercelRaw) as {
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    rewrites?: Array<{ source: string; destination: string }>;
  };

  assert.ok(Array.isArray(vercel.headers) && vercel.headers.length > 0);
  const headerMap = new Map(vercel.headers[0].headers.map((h) => [h.key, h.value]));

  for (const key of [
    'Content-Security-Policy',
    'Strict-Transport-Security',
    'X-Content-Type-Options',
    'X-Frame-Options',
    'Referrer-Policy',
    'Permissions-Policy',
  ]) {
    assert.ok(headerMap.has(key), `Missing security header: ${key}`);
  }

  const csp = headerMap.get('Content-Security-Policy')!;
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.equal(csp.includes('razorpay.com'), false, 'Razorpay must be removed from CSP');
  assert.ok(csp.includes('https://*.supabase.co'));
  assert.ok(csp.includes('wss://*.supabase.co'));
  assert.ok(csp.includes('https://fonts.googleapis.com'));
  assert.ok(csp.includes('https://fonts.gstatic.com'));
  assert.ok(csp.includes('https://www.youtube.com'));
  assert.ok(csp.includes('https://www.youtube-nocookie.com'));
  assert.ok(csp.includes('https://RENDER_URL'));

  assert.ok(Array.isArray(vercel.rewrites) && vercel.rewrites.length >= 2);
  assert.equal(vercel.rewrites[0].source, '/api/(.*)');
  assert.equal(vercel.rewrites[0].destination, 'https://RENDER_URL/api/$1');
  assert.ok(vercel.rewrites[1].source.includes('(?!api|'));
});

test('SEC-09: checkVercelPlaceholder flags RENDER_URL and passes once replaced', () => {
  const realCheck = checkVercelPlaceholder(process.cwd());
  assert.equal(realCheck.ok, false);
  assert.ok(realCheck.message?.includes('RENDER_URL'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ragnarok-vercel-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'vercel.json'),
      JSON.stringify({ rewrites: [{ source: '/api/(.*)', destination: 'https://ragnarok-api.onrender.com/api/$1' }] })
    );
    const cleanCheck = checkVercelPlaceholder(tmpDir);
    assert.equal(cleanCheck.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SEC-09: vite build fails loudly when VERCEL=1 and vercel.json still contains RENDER_URL', async () => {
  await assert.rejects(
    async () => {
      await execFileAsync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
        cwd: process.cwd(),
        env: { ...process.env, VERCEL: '1' },
      });
    },
    (err: { stderr?: string; message?: string }) => {
      const output = `${err.stderr ?? ''}\n${err.message ?? ''}`;
      return output.includes('RENDER_URL') && output.includes('DEPLOY CONFIG ERROR');
    }
  );
});
