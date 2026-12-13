import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from '../app.js';

function createSec0708MockSupabase(opts?: { failHealth?: boolean }) {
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
      let codeFilter = '';
      const builder = {
        select() { return builder; },
        eq(col: string, val: string) {
          if (col === 'squad_code') codeFilter = val;
          return builder;
        },
        order() { return builder; },
        upsert() { return Promise.resolve({ error: null }); },
        maybeSingle() {
          if (table === 'squads' && codeFilter === 'RGN-V4LID') {
            return Promise.resolve({
              data: {
                id: 'sq-1',
                squad_code: 'RGN-V4LID',
                squad_name: 'Valid Squad',
                captain_email: 'real.captain@example.com',
                status: 'confirmed',
              },
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        },
        single() {
          return Promise.resolve({
            data: null,
            error: { message: 'violates check constraint "secret_schema_leak"' },
          });
        },
        then<T>(fn: (res: { data: unknown; error: unknown }) => T): Promise<T> {
          if (table === 'settings' && opts?.failHealth) {
            return Promise.resolve({
              data: null,
              error: { message: 'FATAL password authentication failed for internal_db' },
            }).then(fn);
          }
          return Promise.resolve({
            data: null,
            error: { message: 'relation "public.internal_secret" failure' },
          }).then(fn);
        },
      };
      return builder;
    },
  };
}

test('SEC-07: webhook logs redact PII and /api/health + admin routes omit raw error.message', async () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret_123456';
  const mock = createSec0708MockSupabase({ failHealth: true });
  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient, razorpayClient: null });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  const loggedStrings: string[] = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...args: unknown[]) => { loggedStrings.push(args.map((a) => JSON.stringify(a)).join(' ')); };
  console.error = (...args: unknown[]) => { loggedStrings.push(args.map((a) => JSON.stringify(a)).join(' ')); };

  try {
    // 1. Webhook PII should never be logged
    const body = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_log_test_1',
            amount: 14900,
            email: 'sensitive.payer@example.com',
            contact: '9876501234',
            notes: { secretNote: 'private-upi-vpa@okaxis' },
          },
        },
      },
    });
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(body)
      .digest('hex');

    const hookRes = await fetch(`${base}/api/payment/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
      body,
    });
    assert.equal(hookRes.status, 200);

    const combinedLogs = loggedStrings.join('\n');
    assert.equal(combinedLogs.includes('sensitive.payer@example.com'), false);
    assert.equal(combinedLogs.includes('9876501234'), false);
    assert.equal(combinedLogs.includes('private-upi-vpa@okaxis'), false);
    assert.equal(combinedLogs.includes('pay_log_test_1'), true);

    // 2. /api/health never returns raw DB error strings
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 500);
    const healthJson = (await healthRes.json()) as { error: string };
    assert.equal(healthJson.error.includes('internal_db'), false);
    assert.equal(healthJson.error, 'Database connection check failed.');

    // 3. Admin routes never return raw SQL error.message
    const overviewRes = await fetch(`${base}/api/admin/overview`, {
      headers: { Authorization: 'Bearer fake-admin-jwt' },
    });
    assert.equal(overviewRes.status, 500);
    const overviewJson = (await overviewRes.json()) as { error: string };
    assert.equal(overviewJson.error.includes('internal_secret'), false);
    assert.equal(overviewJson.error, 'Failed to load admin overview.');
  } finally {
    console.log = origLog;
    console.error = origErr;
    server.close();
  }
});

test('SEC-08: captain-auth returns identical 403 response for unknown code, invalid code, and mismatched email', async () => {
  const mock = createSec0708MockSupabase();
  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient, razorpayClient: null });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const unknownRes = await fetch(`${base}/api/live/captain-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-NOPE1', email: 'nobody@example.com' }),
    });
    const wrongEmailRes = await fetch(`${base}/api/live/captain-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-V4LID', email: 'wrong@example.com' }),
    });
    const malformedRes = await fetch(`${base}/api/live/captain-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'BAD', email: 'test@example.com' }),
    });

    assert.equal(unknownRes.status, 403);
    assert.equal(wrongEmailRes.status, 403);
    assert.equal(malformedRes.status, 403);

    const unknownBody = await unknownRes.text();
    const wrongEmailBody = await wrongEmailRes.text();
    const malformedBody = await malformedRes.text();
    assert.equal(unknownBody, wrongEmailBody);
    assert.equal(unknownBody, malformedBody);

    const validRes = await fetch(`${base}/api/live/captain-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-V4LID', email: 'real.captain@example.com' }),
    });
    assert.equal(validRes.status, 200);
  } finally {
    server.close();
  }
});
