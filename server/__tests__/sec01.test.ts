import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { checkUpiPlaceholder, checkVercelPlaceholder } from '../app.js';
import { buildUpiLink, isValidUpiId, sanitizeUpiRemark } from '../../src/lib/upi.js';

const execFileAsync = promisify(execFile);

test('SEC-01 & SEC-09: vercel.json configures security headers, CSP, valid backend host, and safe SPA fallback', () => {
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
  assert.equal(csp.includes('RENDER_URL'), false, 'RENDER_URL placeholder must be replaced');
  assert.ok(csp.includes('https://tournament.velomvisuals.com'));

  assert.ok(Array.isArray(vercel.rewrites) && vercel.rewrites.length >= 2);
  assert.equal(vercel.rewrites[0].source, '/api/(.*)');
  assert.equal(vercel.rewrites[0].destination, 'https://tournament.velomvisuals.com/api/$1');
  assert.ok(vercel.rewrites[1].source.includes('(?!api|'));
});

test('SEC-09: checkVercelPlaceholder passes on repo vercel.json and flags RENDER_URL in temp fixture', () => {
  const realCheck = checkVercelPlaceholder(process.cwd());
  assert.equal(realCheck.ok, true, realCheck.message);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ragnarok-vercel-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'vercel.json'),
      JSON.stringify({ rewrites: [{ source: '/api/(.*)', destination: 'https://RENDER_URL/api/$1' }] })
    );
    const placeholderCheck = checkVercelPlaceholder(tmpDir);
    assert.equal(placeholderCheck.ok, false);
    assert.ok(placeholderCheck.message?.includes('RENDER_URL'));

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

test('SEC-09: isValidUpiId & checkUpiPlaceholder reject placeholder/missing/malformed UPI IDs and accept valid name@handle VPAs', () => {
  assert.equal(isValidUpiId('YOUR-UPI-ID@bank'), false);
  assert.equal(isValidUpiId(' your-upi-id@bank '), false);
  assert.equal(isValidUpiId(''), false);
  assert.equal(isValidUpiId(null), false);
  assert.equal(isValidUpiId(undefined), false);
  assert.equal(isValidUpiId('invalid-without-at'), false);
  assert.equal(isValidUpiId('bad handle@bank'), false);
  assert.equal(isValidUpiId('a@b'), false);
  assert.equal(isValidUpiId('velom.visuals@okicici'), true);
  assert.equal(isValidUpiId('9952995466@ybl'), true);

  const realUpiCheck = checkUpiPlaceholder(process.cwd());
  assert.equal(realUpiCheck.ok, true, realUpiCheck.message);
  assert.equal(checkUpiPlaceholder(process.cwd(), 'YOUR-UPI-ID@bank').ok, false);
  assert.equal(checkUpiPlaceholder(process.cwd(), 'velomvisuals@okaxis').ok, true);

  const prevEnvUpi = process.env.UPI_ID;
  delete process.env.UPI_ID;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ragnarok-upi-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src', 'config'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'src', 'config', 'event.ts'),
      "export const UPI_ID = 'velomvisuals@okaxis';\n"
    );
    assert.equal(checkUpiPlaceholder(tmpDir, undefined).ok, true);

    fs.writeFileSync(
      path.join(tmpDir, 'src', 'config', 'event.ts'),
      "export const UPI_ID = 'not-a-upi-id';\n"
    );
    assert.equal(checkUpiPlaceholder(tmpDir, undefined).ok, false);
  } finally {
    if (prevEnvUpi !== undefined) {
      process.env.UPI_ID = prevEnvUpi;
    } else {
      delete process.env.UPI_ID;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SEC-09: buildUpiLink outputs minimal pa/pn/am/cu/tn UPI URI matching UPI_PAYEE_NAME without extra params', () => {
  const eventSource = fs.readFileSync(path.resolve(process.cwd(), 'src', 'config', 'event.ts'), 'utf8');
  assert.match(eventSource, /export\s+const\s+UPI_PAYEE_NAME\s*=\s*'Sai Dharshan';/);

  const sampleLink = buildUpiLink('RGN-4K9M2', {
    pa: 'saidharshan0800@okaxis',
    pn: 'Sai Dharshan',
    am: 149,
  });

  assert.equal(
    sampleLink,
    'upi://pay?pa=saidharshan0800@okaxis&pn=Sai%20Dharshan&am=149.00&cu=INR&tn=RGN-4K9M2'
  );

  const query = sampleLink.slice('upi://pay?'.length);
  const keys = query.split('&').map((part) => part.split('=')[0]);
  assert.deepEqual(keys, ['pa', 'pn', 'am', 'cu', 'tn']);
  for (const forbidden of ['tr', 'mc', 'url', 'mode']) {
    assert.equal(keys.includes(forbidden), false);
  }

  assert.equal(sanitizeUpiRemark(' RGN_4K*9M2! '), 'RGN-4K-9M2');
  assert.equal(sanitizeUpiRemark('!!!'), 'RAGNAROK');
  assert.ok(sanitizeUpiRemark('A'.repeat(60)).length <= 32);

  const sanitizedLink = buildUpiLink(' squad #01 / test! ', {
    pa: 'saidharshan0800@okaxis',
    pn: 'Sai Dharshan',
    am: 149,
  });
  const tnValue = sanitizedLink.split('tn=')[1];
  assert.match(tnValue, /^[A-Za-z0-9-]+$/);
  assert.equal(tnValue, 'squad-01-test');
});

test('SEC-09: vite build fails loudly on STRICT_DEPLOY_CHECK=1 UPI_ID=YOUR-UPI-ID@bank and VERCEL=1', async () => {
  await assert.rejects(
    async () => {
      await execFileAsync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
        cwd: process.cwd(),
        env: { ...process.env, STRICT_DEPLOY_CHECK: '1', UPI_ID: 'YOUR-UPI-ID@bank' },
      });
    },
    (err: { stderr?: string; message?: string }) => {
      const output = `${err.stderr ?? ''}\n${err.message ?? ''}`;
      return output.includes('UPI_ID') && output.includes('DEPLOY CONFIG ERROR');
    }
  );
});

test('SEC-09: production startup stops with non-zero exit when UPI_ID is placeholder/invalid, and succeeds when valid', async () => {
  const bootSnippet = "import { createApp } from './server/app.js'; createApp({ supabaseClient: null });";

  await assert.rejects(
    async () => {
      await execFileAsync(process.execPath, ['--import', 'tsx', '-e', bootSnippet], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'production', UPI_ID: 'YOUR-UPI-ID@bank' },
      });
    },
    (err: { code?: number; stderr?: string; message?: string }) => {
      const output = `${err.stderr ?? ''}\n${err.message ?? ''}`;
      return err.code === 1 && output.includes('DEPLOY CONFIG ERROR') && output.includes('UPI_ID');
    }
  );

  const okRes = await execFileAsync(process.execPath, ['--import', 'tsx', '-e', bootSnippet], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production', UPI_ID: 'velomvisuals@okaxis' },
  });
  assert.ok(okRes);
});
