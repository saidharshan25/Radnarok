import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('SEC-12: unused @supabase/server, razorpay, and legacy Firebase config files are removed', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  assert.equal('@supabase/server' in (pkg.dependencies ?? {}), false);
  assert.equal('@supabase/server' in (pkg.devDependencies ?? {}), false);
  assert.equal('razorpay' in (pkg.dependencies ?? {}), false);
  assert.equal('razorpay' in (pkg.devDependencies ?? {}), false);
  assert.equal(fs.existsSync(path.join(root, 'firebase.json')), false);
  assert.equal(fs.existsSync(path.join(root, '.firebaserc')), false);
  assert.equal(fs.existsSync(path.join(root, '.firebase')), false);
});
