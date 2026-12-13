import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from '../app.js';

type TableRow = Record<string, unknown>;

function createConcurrentMockSupabase(opts: {
  maxSquads: number;
  squads: TableRow[];
  players: TableRow[];
  payments: TableRow[];
}) {
  const tables: Record<string, TableRow[]> = {
    settings: [{ id: 1, registration_open: true, max_squads: opts.maxSquads, use_manual_payment: false }],
    squads: opts.squads.map((s) => ({ ...s })),
    players: opts.players.map((p) => ({ ...p })),
    payments: opts.payments.map((p) => ({ ...p })),
    orphan_payments: [],
  };

  let seq = 1;

  class QueryBuilder implements PromiseLike<{ data: unknown; error: unknown; count?: number | null }> {
    private table: string;
    private op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
    private payload: unknown = null;
    private filters: Array<(row: TableRow) => boolean> = [];
    private wantSingle: 'single' | 'maybeSingle' | null = null;
    private wantHead = false;
    private wantCount = false;
    private upsertOpts?: { onConflict?: string; ignoreDuplicates?: boolean };

    constructor(table: string) {
      this.table = table;
    }

    select(_cols?: string, selectOpts?: { count?: string; head?: boolean }) {
      if (selectOpts?.head) this.wantHead = true;
      if (selectOpts?.count) this.wantCount = true;
      return this;
    }

    update(patch: TableRow) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }

    upsert(row: TableRow, upsertOpts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
      this.op = 'upsert';
      this.payload = row;
      this.upsertOpts = upsertOpts;
      return this;
    }

    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }

    order() {
      return this;
    }

    maybeSingle() {
      this.wantSingle = 'maybeSingle';
      return this;
    }

    single() {
      this.wantSingle = 'single';
      return this;
    }

    private async execAsync(): Promise<{ data: unknown; error: unknown; count?: number | null }> {
      // Yield a tick to actively expose any unlocked concurrency races
      await new Promise((r) => setTimeout(r, 5));
      const rows = tables[this.table] ?? [];

      if (this.op === 'upsert') {
        const item = this.payload as TableRow;
        const conflictCol = this.upsertOpts?.onConflict ?? 'id';
        const existing = rows.find((r) => r[conflictCol] === item[conflictCol]);
        if (existing) {
          if (!this.upsertOpts?.ignoreDuplicates) {
            Object.assign(existing, item);
          }
          return { data: existing, error: null };
        }
        const row = {
          id: `${this.table}-${seq++}`,
          resolved: false,
          created_at: new Date().toISOString(),
          ...item,
        };
        rows.push(row);
        return { data: row, error: null };
      }

      const matches = rows.filter((r) => this.filters.every((fn) => fn(r)));

      if (this.op === 'update') {
        const patch = this.payload as TableRow;
        for (const r of matches) {
          Object.assign(r, patch);
        }
        if (this.wantSingle === 'single') {
          return matches[0]
            ? { data: { ...matches[0] }, error: null }
            : { data: null, error: { message: 'Not found', code: 'PGRST116' } };
        }
        if (this.wantSingle === 'maybeSingle') {
          return { data: matches[0] ? { ...matches[0] } : null, error: null };
        }
        return { data: matches.map((r) => ({ ...r })), error: null };
      }

      if (this.wantHead && this.wantCount) {
        return { data: null, error: null, count: matches.length };
      }
      if (this.wantSingle === 'single') {
        return matches[0]
          ? { data: { ...matches[0] }, error: null }
          : { data: null, error: { message: 'Not found', code: 'PGRST116' } };
      }
      if (this.wantSingle === 'maybeSingle') {
        return { data: matches[0] ? { ...matches[0] } : null, error: null };
      }
      return { data: matches.map((r) => ({ ...r })), error: null, count: matches.length };
    }

    then<TResult1 = { data: unknown; error: unknown; count?: number | null }, TResult2 = never>(
      onfulfilled?: ((value: { data: unknown; error: unknown; count?: number | null }) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ): Promise<TResult1 | TResult2> {
      return this.execAsync().then(onfulfilled ?? undefined, onrejected ?? undefined);
    }
  }

  return {
    tables,
    from(table: string) {
      return new QueryBuilder(table);
    },
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'Use serialized JS fallback lock' } };
    },
  };
}

function signCheckout(orderId: string, paymentId: string) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(body: string) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!)
    .update(body)
    .digest('hex');
}

test('SEC-03.1 & 03.3: two concurrent confirmations with 1 slot left confirm only 1, record "paid, no slot", then recover when admin raises max_squads', async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_local';
  process.env.RAZORPAY_KEY_SECRET = 'secret_test_123456';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret_123456';

  const now = new Date().toISOString();
  const mock = createConcurrentMockSupabase({
    maxSquads: 2,
    squads: [
      { id: 'sq-existing', squad_code: 'RGN-EXIST', squad_name: 'Existing Squad', captain_email: 'e@test.local', captain_phone: '9000000001', is_test: true, status: 'confirmed' },
      { id: 'sq-race-a', squad_code: 'TMP-RACEA', squad_name: 'Race Alpha', captain_email: 'a@test.local', captain_phone: '9000000002', is_test: true, status: 'pending_payment' },
      { id: 'sq-race-b', squad_code: 'TMP-RACEB', squad_name: 'Race Beta', captain_email: 'b@test.local', captain_phone: '9000000003', is_test: true, status: 'pending_payment' },
    ],
    players: [
      { id: 'pl-a1', squad_id: 'sq-race-a', player_name: 'Alpha One', player_phone: '9111111101', player_email: 'a1@test.local', role: 'player' },
      { id: 'pl-b1', squad_id: 'sq-race-b', player_name: 'Beta One', player_phone: '9222222201', player_email: 'b1@test.local', role: 'player' },
    ],
    payments: [
      { id: 'pay-a', squad_id: 'sq-race-a', razorpay_order_id: 'ord_race_a', razorpay_payment_id: null, amount: 14900, status: 'created', verified_at: null, created_at: now },
      { id: 'pay-b', squad_id: 'sq-race-b', razorpay_order_id: 'ord_race_b', razorpay_payment_id: null, amount: 14900, status: 'created', verified_at: null, created_at: now },
    ],
  });

  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient, razorpayClient: null });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const [resA, resB] = await Promise.all([
      fetch(`${base}/api/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: 'ord_race_a',
          razorpay_payment_id: 'pay_race_a',
          razorpay_signature: signCheckout('ord_race_a', 'pay_race_a'),
        }),
      }),
      fetch(`${base}/api/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: 'ord_race_b',
          razorpay_payment_id: 'pay_race_b',
          razorpay_signature: signCheckout('ord_race_b', 'pay_race_b'),
        }),
      }),
    ]);

    const bodyA = (await resA.json()) as { verified?: boolean; capacityFull?: boolean; error?: string; message?: string; squad?: { id: string } };
    const bodyB = (await resB.json()) as { verified?: boolean; capacityFull?: boolean; error?: string; message?: string; squad?: { id: string } };

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const loserBody = resA.status === 409 ? bodyA : bodyB;
    assert.equal(loserBody.capacityFull, true);
    assert.equal(loserBody.error, 'Slots filled while you were paying, we will refund you.');
    assert.equal(loserBody.message, 'Slots filled while you were paying, we will refund you.');

    const confirmedNow = mock.tables.squads.filter((s) => s.status === 'confirmed');
    assert.equal(confirmedNow.length, 2, 'Confirmed squads must never exceed max_squads=2');

    assert.equal(mock.tables.orphan_payments.length, 1);
    assert.equal(mock.tables.orphan_payments[0].reason, 'paid, no slot (capacity full)');
    assert.equal(mock.tables.orphan_payments[0].resolved, false);

    // Now admin raises capacity max_squads from 2 -> 3 afterwards
    mock.tables.settings[0].max_squads = 3;
    const loserOrderId = resA.status === 409 ? 'ord_race_a' : 'ord_race_b';
    const loserPayId = resA.status === 409 ? 'pay_race_a' : 'pay_race_b';

    const retryRes = await fetch(`${base}/api/payment/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: loserOrderId,
        razorpay_payment_id: loserPayId,
        razorpay_signature: signCheckout(loserOrderId, loserPayId),
      }),
    });
    assert.equal(retryRes.status, 200);
    const retryJson = (await retryRes.json()) as { verified: boolean; squad: { status: string } };
    assert.equal(retryJson.verified, true);
    assert.equal(retryJson.squad.status, 'confirmed');
    assert.equal(mock.tables.squads.filter((s) => s.status === 'confirmed').length, 3);
    assert.equal(mock.tables.orphan_payments[0].resolved, true);
  } finally {
    server.close();
  }
});

test('SEC-03.2: simultaneous webhook and verify for the same last-slot payment stay idempotent and never report no slot', async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_local';
  process.env.RAZORPAY_KEY_SECRET = 'secret_test_123456';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret_123456';

  const now = new Date().toISOString();
  const mock = createConcurrentMockSupabase({
    maxSquads: 1,
    squads: [
      { id: 'sq-same', squad_code: 'TMP-SAME1', squad_name: 'Same Payment Squad', captain_email: 's@test.local', captain_phone: '9000000010', is_test: true, status: 'pending_payment' },
    ],
    players: [
      { id: 'pl-s1', squad_id: 'sq-same', player_name: 'Same One', player_phone: '9333333301', player_email: 's1@test.local', role: 'player' },
    ],
    payments: [
      { id: 'pay-same', squad_id: 'sq-same', razorpay_order_id: 'ord_same_1', razorpay_payment_id: null, amount: 14900, status: 'created', verified_at: null, created_at: now },
    ],
  });

  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient, razorpayClient: null });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const hookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_same_1',
            order_id: 'ord_same_1',
            amount: 14900,
          },
        },
      },
    });

    const [hookRes, verifyRes] = await Promise.all([
      fetch(`${base}/api/payment/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': signWebhook(hookBody),
        },
        body: hookBody,
      }),
      fetch(`${base}/api/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: 'ord_same_1',
          razorpay_payment_id: 'pay_same_1',
          razorpay_signature: signCheckout('ord_same_1', 'pay_same_1'),
        }),
      }),
    ]);

    assert.equal(hookRes.status, 200);
    const hookJson = (await hookRes.json()) as { received: boolean; orphanRecorded?: boolean };
    assert.equal(hookJson.received, true);
    assert.equal(hookJson.orphanRecorded, undefined);

    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as { verified: boolean; squad: { status: string; squadCode: string } };
    assert.equal(verifyJson.verified, true);
    assert.equal(verifyJson.squad.status, 'confirmed');
    assert.ok(verifyJson.squad.squadCode.startsWith('RGN-'));

    assert.equal(mock.tables.squads.filter((s) => s.status === 'confirmed').length, 1);
    assert.equal(mock.tables.orphan_payments.length, 0);
  } finally {
    server.close();
  }
});
