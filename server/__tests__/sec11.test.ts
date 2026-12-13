import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp, validateStreamUrl } from '../app.js';

function createSec11MockSupabase() {
  return {
    auth: {
      async getUser() {
        return {
          data: { user: { id: 'admin-1', app_metadata: { role: 'admin' } } },
          error: null,
        };
      },
    },
    from(table: string) {
      let patchData: unknown = null;
      const builder = {
        select() { return builder; },
        update(d: unknown) { patchData = d; return builder; },
        insert(d: unknown) { patchData = d; return builder; },
        delete() { return builder; },
        eq() { return builder; },
        single() {
          return Promise.resolve({
            data: { id: '11111111-1111-4111-8111-111111111111', table, ...(patchData as Record<string, unknown> ?? {}) },
            error: null,
          });
        },
        maybeSingle() {
          return Promise.resolve({
            data: { id: '11111111-1111-4111-8111-111111111111' },
            error: null,
          });
        },
      };
      return builder;
    },
  };
}

test('SEC-11: validateStreamUrl accepts HTTPS YouTube URLs and rejects HTTP/javascript/non-YouTube hosts', () => {
  assert.deepEqual(validateStreamUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), {
    ok: true,
    value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  });
  assert.deepEqual(validateStreamUrl('https://youtu.be/dQw4w9WgXcQ'), {
    ok: true,
    value: 'https://youtu.be/dQw4w9WgXcQ',
  });
  assert.deepEqual(validateStreamUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), {
    ok: true,
    value: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  });
  assert.deepEqual(validateStreamUrl(''), { ok: true, value: null });

  assert.equal(validateStreamUrl('http://www.youtube.com/watch?v=abc').ok, false);
  assert.equal(validateStreamUrl('javascript:alert(1)').ok, false);
  assert.equal(validateStreamUrl('https://evil.example/watch?v=abc').ok, false);
  assert.equal(validateStreamUrl('https://youtube.com.evil.example/watch?v=abc').ok, false);
});

test('SEC-11: admin endpoints enforce UUID params, enums, and HTTPS YouTube stream URLs', async () => {
  const mock = createSec11MockSupabase();
  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;
  const auth = { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' };
  const validUuid = '11111111-1111-4111-8111-111111111111';

  try {
    // 1. Invalid UUID route params
    for (const [method, url] of [
      ['PATCH', '/api/admin/squads/not-a-uuid'],
      ['PATCH', '/api/admin/players/bad-id'],
      ['DELETE', '/api/admin/matches/bad-id'],
      ['DELETE', '/api/admin/announcements/bad-id'],
      ['POST', '/api/admin/payments/bad-id/confirm'],
      ['POST', '/api/admin/payments/bad-id/reject'],
      ['POST', '/api/admin/orphan-payments/bad-id/resolve'],
    ] as const) {
      const r = await fetch(`${base}${url}`, {
        method,
        headers: auth,
        body: method === 'DELETE' ? undefined : JSON.stringify({ status: 'confirmed', verified: true }),
      });
      assert.equal(r.status, 400, `${method} ${url} should return 400`);
    }

    // 2. Invalid enums / FK UUIDs
    const badSqStatus = await fetch(`${base}/api/admin/squads/${validUuid}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ status: 'hacked' }),
    });
    assert.equal(badSqStatus.status, 400);

    const badAnnTag = await fetch(`${base}/api/admin/announcements`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ title: 'Hi', body: 'World', tag: 'SPAM' }),
    });
    assert.equal(badAnnTag.status, 400);

    const badMatchFk = await fetch(`${base}/api/admin/matches`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ round: 'QF1', squad_a: 'not-uuid' }),
    });
    assert.equal(badMatchFk.status, 400);

    // 3. Stream URL enforcement on settings & matches
    const badSettingsUrl = await fetch(`${base}/api/admin/settings`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ registration_open: true, max_squads: 32, stream_url: 'https://evil.example/live' }),
    });
    assert.equal(badSettingsUrl.status, 400);

    const okSettingsUrl = await fetch(`${base}/api/admin/settings`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({
        registration_open: true,
        max_squads: 32,
        stream_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      }),
    });
    assert.equal(okSettingsUrl.status, 200);
  } finally {
    server.close();
  }
});
