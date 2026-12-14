import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('SEC-12: unused @supabase/server and razorpay are removed; hosting configs are present', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  assert.equal('@supabase/server' in (pkg.dependencies ?? {}), false);
  assert.equal('@supabase/server' in (pkg.devDependencies ?? {}), false);
  assert.equal('razorpay' in (pkg.dependencies ?? {}), false);
  assert.equal('razorpay' in (pkg.devDependencies ?? {}), false);
  assert.equal(fs.existsSync(path.join(root, 'firebase.json')), true);

  // Vercel hosting config is optional, but when present it must route the API.
  const vercelPath = path.join(root, 'vercel.json');
  if (fs.existsSync(vercelPath)) {
    const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8')) as {
      rewrites?: Array<{ source?: string }>;
    };
    assert.ok(
      (config.rewrites ?? []).some((rule) => (rule.source ?? '').includes('/api')),
      'vercel.json must rewrite /api requests to the server function'
    );
  }
});
