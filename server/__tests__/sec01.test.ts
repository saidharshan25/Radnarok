import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { checkFirebasePlaceholder, checkUpiPlaceholder, createApp } from '../app.js';
import { buildUpiLink, isValidUpiId, sanitizeUpiRemark } from '../../src/lib/upi.js';

const execFileAsync = promisify(execFile);

test('SEC-01 & SEC-09: firebase.json configures security headers, CSP, concrete Render origin, noindex rules, and SPA rewrite without /api proxy', () => {
  const firebaseRaw = fs.readFileSync(path.resolve(process.cwd(), 'firebase.json'), 'utf8');
  assert.equal(firebaseRaw.includes('/api/'), false, 'firebase.json must not contain an /api rewrite');

  const firebase = JSON.parse(firebaseRaw) as {
    hosting?: {
      public?: string;
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites?: Array<{ source: string; destination: string }>;
    };
  };

  assert.equal(firebase.hosting?.public, 'dist');
  const headerRules = firebase.hosting?.headers ?? [];
  assert.ok(headerRules.length > 0);
  const globalRule = headerRules.find((r) => r.source === '**');
  assert.ok(globalRule, 'Missing global ** security header rule');
  const headerMap = new Map(globalRule.headers.map((h) => [h.key, h.value]));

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
  assert.ok(csp.includes('https://ragnarok-api-9lak.onrender.com'));
  assert.equal(csp.includes('RENDER_URL'), false, 'CSP must not keep the RENDER_URL placeholder');

  for (const privRoute of [
    '/admin',
    '/status',
    '/payment-pending',
    '/403',
    '/unauthorized',
    '/maintenance',
    '/styleguide',
  ]) {
    const rule = headerRules.find((r) => r.source === privRoute);
    assert.ok(rule, `Missing noindex header rule for ${privRoute}`);
    assert.equal(
      rule.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')),
      true,
      `Expected X-Robots-Tag noindex on ${privRoute}`
    );
  }

  assert.deepEqual(firebase.hosting?.rewrites, [{ source: '**', destination: '/index.html' }]);
});

test('SEC-09: checkFirebasePlaceholder passes on the repo firebase.json and flags RENDER_URL placeholders', () => {
  const realCheck = checkFirebasePlaceholder(process.cwd());
  assert.equal(realCheck.ok, true, realCheck.message);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ragnarok-firebase-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'firebase.json'),
      JSON.stringify({
        hosting: {
          public: 'dist',
          headers: [{ source: '**', headers: [{ key: 'Content-Security-Policy', value: "connect-src 'self' https://RENDER_URL" }] }],
        },
      })
    );
    const placeholderCheck = checkFirebasePlaceholder(tmpDir);
    assert.equal(placeholderCheck.ok, false);
    assert.ok(placeholderCheck.message?.includes('RENDER_URL'));

    fs.writeFileSync(
      path.join(tmpDir, 'firebase.json'),
      JSON.stringify({
        hosting: {
          public: 'dist',
          headers: [{ source: '**', headers: [{ key: 'Content-Security-Policy', value: "connect-src 'self' https://ragnarok-api-9lak.onrender.com" }] }],
        },
      })
    );
    const cleanCheck = checkFirebasePlaceholder(tmpDir);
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

test('SEC-09: vite build fails loudly on invalid UPI_ID and a CSP that omits the VITE_API_URL origin', async () => {
  await assert.rejects(
    async () => {
      await execFileAsync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          STRICT_DEPLOY_CHECK: '1',
          UPI_ID: 'YOUR-UPI-ID@bank',
          VITE_API_URL: 'https://not-in-csp.example.com',
        },
      });
    },
    (err: { stderr?: string; message?: string }) => {
      const output = `${err.stderr ?? ''}\n${err.message ?? ''}`;
      return (
        output.includes('VITE_API_URL') &&
        output.includes('UPI_ID') &&
        output.includes('DEPLOY CONFIG ERROR')
      );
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

test('SEC-09: production CORS allows tournament.velomvisuals.com and Firebase Hosting origins while blocking unknown origins', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAllowedOrigins = process.env.ALLOWED_ORIGINS;
  process.env.NODE_ENV = 'production';
  process.env.ALLOWED_ORIGINS = '';

  const app = createApp({ supabaseClient: null });
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    for (const origin of [
      'https://tournament.velomvisuals.com',
      'https://ragnarok-e9fd0.web.app',
      'https://ragnarok-e9fd0.firebaseapp.com',
    ]) {
      const res = await fetch(`http://127.0.0.1:${port}/api/health?ping=1`, {
        headers: { Origin: origin },
      });
      assert.equal(res.status, 200, `Expected 200 for allowed origin ${origin}`);
      assert.equal(res.headers.get('access-control-allow-origin'), origin);
    }

    const blocked = await fetch(`http://127.0.0.1:${port}/api/health?ping=1`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(blocked.status, 403);
  } finally {
    server.close();
    if (prevNodeEnv !== undefined) {
      process.env.NODE_ENV = prevNodeEnv;
    } else {
      delete process.env.NODE_ENV;
    }
    if (prevAllowedOrigins !== undefined) {
      process.env.ALLOWED_ORIGINS = prevAllowedOrigins;
    } else {
      delete process.env.ALLOWED_ORIGINS;
    }
  }
});

test('Tournament config & pages reflect the 13 official rules and Normal Clash Squad match format without BO1/BO3/BO5 placeholders', () => {
  const root = process.cwd();
  const eventSource = fs.readFileSync(path.join(root, 'src', 'config', 'event.ts'), 'utf8');
  const rulesPageSource = fs.readFileSync(path.join(root, 'src', 'pages', 'RulesPage.tsx'), 'utf8');
  const tournamentPageSource = fs.readFileSync(
    path.join(root, 'src', 'pages', 'TournamentPage.tsx'),
    'utf8'
  );

  for (const needle of [
    "mode: 'Normal Clash Squad'",
    "teamSize: '4 vs 4'",
    'totalRounds: 15',
    'winningTarget: 8',
    '1. Only registered players allowed.',
  ]) {
    if (needle.startsWith('1. ')) continue;
    assert.equal(eventSource.includes(needle), true, `Expected ${needle} in src/config/event.ts`);
  }

  const expectedRules = [
    'Only registered players allowed.',
    'No PC players are allowed.',
    'No hacks, cheats or scripts.',
    'No bug abuse.',
    'No team switching.',
    'No intentional disconnect.',
    'No abusive language.',
    'No outside assistance.',
    'Players must join on time.',
    'Only team captains can communicate with organizers regarding disputes.',
    'Screenshot proof must be provided for complaints.',
    'Any cheating will result in disqualification.',
    "Organizer's decision is final.",
  ];
  let cursor = 0;
  for (const rule of expectedRules) {
    const idx = eventSource.indexOf(rule, cursor);
    assert.ok(idx > -1, `Expected rule in order: ${rule}`);
    cursor = idx + rule.length;
  }

  for (const stale of ['BO1', 'BO3', 'BO5', 'TO BE ANNOUNCED']) {
    assert.equal(eventSource.includes(stale), false, `Found stale ${stale} in event.ts`);
  }

  assert.equal(rulesPageSource.includes('EVENT_CONFIG.tournament'), true);
  assert.equal(rulesPageSource.includes('EVENT_CONFIG.rules.map'), true);
  assert.equal(tournamentPageSource.includes('tournament.formatDetails.specs'), true);
});
