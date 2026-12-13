import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('SEC-10: sitemap.xml excludes all private/utility routes and robots.txt disallows them', () => {
  const root = process.cwd();
  const sitemap = fs.readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8');
  const robots = fs.readFileSync(path.join(root, 'public/robots.txt'), 'utf8');

  for (const priv of ['/admin', '/status', '/payment-pending', '/403', '/unauthorized', '/maintenance', '/styleguide']) {
    assert.equal(sitemap.includes(priv), false, `sitemap.xml must exclude ${priv}`);
    assert.equal(robots.includes(`Disallow: ${priv}`), true, `robots.txt must disallow ${priv}`);
  }
});

test('SEC-10: noIndex prop is wired via PageMeta on every private/utility page and captain vault', () => {
  const root = process.cwd();
  for (const file of [
    'src/pages/AdminPage.tsx',
    'src/pages/StatusPage.tsx',
    'src/pages/PaymentPendingPage.tsx',
    'src/pages/UnauthorizedPage.tsx',
    'src/pages/MaintenancePage.tsx',
    'src/pages/StyleguidePage.tsx',
    'src/pages/LiveArenaPage.tsx',
  ]) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.equal(src.includes('<PageMeta'), true, `${file} must render <PageMeta />`);
    assert.equal(/\bnoIndex\b/.test(src), true, `${file} must pass noIndex to PageMeta`);
  }
});
