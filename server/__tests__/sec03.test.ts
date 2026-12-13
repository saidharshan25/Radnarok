import test from 'node:test';
import assert from 'node:assert/strict';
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
    settings: [{ id: 1, registration_open: true, max_squads: opts.maxSquads }],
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
    auth: {
      async getUser() {
        return {
          data: {
            user: {
              id: 'admin-user-1',
              email: 'admin@velomvisuals.com',
              app_metadata: { role: 'admin' },
            },
          },
          error: null,
        };
      },
    },
    from(table: string) {
      return new QueryBuilder(table);
    },
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'Use serialized JS fallback lock' } };
    },
  };
}

test('SEC-03.1 & 03.3: two concurrent admin payment confirmations with 1 slot left confirm only 1, record "paid, no slot", then recover when admin raises max_squads', async () => {
  const now = new Date().toISOString();
  const payAId = '11111111-1111-4111-8111-00000000000a';
  const payBId = '11111111-1111-4111-8111-00000000000b';
  const mock = createConcurrentMockSupabase({
    maxSquads: 2,
    squads: [
      { id: 'sq-existing', squad_code: 'RGN-EXIST', squad_name: 'Existing Squad', captain_email: 'e@test.local', captain_phone: '9000000001', is_test: true, status: 'confirmed' },
      { id: 'sq-race-a', squad_code: 'RGN-RACEA', squad_name: 'Race Alpha', captain_email: 'a@test.local', captain_phone: '9000000002', is_test: true, status: 'pending_payment', manual_payment_status: 'under_review' },
      { id: 'sq-race-b', squad_code: 'RGN-RACEB', squad_name: 'Race Beta', captain_email: 'b@test.local', captain_phone: '9000000003', is_test: true, status: 'pending_payment', manual_payment_status: 'under_review' },
    ],
    players: [
      { id: 'pl-a1', squad_id: 'sq-race-a', player_name: 'Alpha One', player_phone: '9111111101', player_email: 'a1@test.local', role: 'player' },
      { id: 'pl-b1', squad_id: 'sq-race-b', player_name: 'Beta One', player_phone: '9222222201', player_email: 'b1@test.local', role: 'player' },
    ],
    payments: [
      { id: payAId, squad_id: 'sq-race-a', razorpay_order_id: null, razorpay_payment_id: null, utr: '412345678901', payment_method: 'upi_qr', amount: 14900, status: 'submitted', submitted_at: now, verified_at: null, created_at: now },
      { id: payBId, squad_id: 'sq-race-b', razorpay_order_id: null, razorpay_payment_id: null, utr: '412345678902', payment_method: 'upi_qr', amount: 14900, status: 'submitted', submitted_at: now, verified_at: null, created_at: now },
    ],
  });

  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' };

  try {
    const [resA, resB] = await Promise.all([
      fetch(`${base}/api/admin/payments/${payAId}/confirm`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ amount_received: 149 }),
      }),
      fetch(`${base}/api/admin/payments/${payBId}/confirm`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ amount_received: 149 }),
      }),
    ]);

    const bodyA = (await resA.json()) as { ok?: boolean; capacityFull?: boolean; orphanRecorded?: boolean; error?: string };
    const bodyB = (await resB.json()) as { ok?: boolean; capacityFull?: boolean; orphanRecorded?: boolean; error?: string };

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const loserBody = resA.status === 409 ? bodyA : bodyB;
    assert.equal(loserBody.capacityFull, true);
    assert.equal(loserBody.orphanRecorded, true);

    const confirmedNow = mock.tables.squads.filter((s) => s.status === 'confirmed');
    assert.equal(confirmedNow.length, 2, 'Confirmed squads must never exceed max_squads=2');

    assert.equal(mock.tables.orphan_payments.length, 1);
    assert.equal(mock.tables.orphan_payments[0].reason, 'paid, no slot (capacity full)');
    assert.equal(mock.tables.orphan_payments[0].source, 'upi_qr');
    assert.equal(mock.tables.orphan_payments[0].resolved, false);

    // Admin raises max_squads 2 -> 3 and re-confirms the Needs refund payment
    mock.tables.settings[0].max_squads = 3;
    const loserPayId = resA.status === 409 ? payAId : payBId;

    const retryRes = await fetch(`${base}/api/admin/payments/${loserPayId}/confirm`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ amount_received: 149 }),
    });
    assert.equal(retryRes.status, 200);
    const retryJson = (await retryRes.json()) as { ok: boolean; confirmed: { status: string } };
    assert.equal(retryJson.ok, true);
    assert.equal(retryJson.confirmed.status, 'confirmed');
    assert.equal(mock.tables.squads.filter((s) => s.status === 'confirmed').length, 3);
    assert.equal(mock.tables.orphan_payments[0].resolved, true);
  } finally {
    server.close();
  }
});

test('SEC-03.2: concurrent confirm calls on the same last-slot payment remain idempotent and never report no_slot', async () => {
  const now = new Date().toISOString();
  const paySameId = '11111111-1111-4111-8111-00000000000c';
  const mock = createConcurrentMockSupabase({
    maxSquads: 1,
    squads: [
      { id: 'sq-same', squad_code: 'RGN-SAME1', squad_name: 'Same Payment Squad', captain_email: 's@test.local', captain_phone: '9000000010', is_test: true, status: 'pending_payment', manual_payment_status: 'under_review' },
    ],
    players: [
      { id: 'pl-s1', squad_id: 'sq-same', player_name: 'Same One', player_phone: '9333333301', player_email: 's1@test.local', role: 'player' },
    ],
    payments: [
      { id: paySameId, squad_id: 'sq-same', razorpay_order_id: null, razorpay_payment_id: null, utr: '412345678903', payment_method: 'upi_qr', amount: 14900, status: 'submitted', submitted_at: now, verified_at: null, created_at: now },
    ],
  });

  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' };

  try {
    const [res1, res2] = await Promise.all([
      fetch(`${base}/api/admin/payments/${paySameId}/confirm`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ amount_received: 149 }),
      }),
      fetch(`${base}/api/admin/payments/${paySameId}/confirm`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ amount_received: 149 }),
      }),
    ]);

    assert.equal(res1.status, 200);
    assert.equal(res2.status, 200);
    assert.equal(mock.tables.squads.filter((s) => s.status === 'confirmed').length, 1);
    assert.equal(mock.tables.orphan_payments.length, 0);
  } finally {
    server.close();
  }
});

test('SEC-03.4: confirming a receipt for an already-admitted squad reconciles the payment instead of returning 409', async () => {
  const now = new Date().toISOString();
  const payId = '11111111-1111-4111-8111-00000000000d';
  const mock = createConcurrentMockSupabase({
    maxSquads: 32,
    squads: [
      {
        id: 'sq-admitted',
        squad_code: 'RGN-ADMIT',
        squad_name: 'Admitted Squad',
        captain_email: 'admitted@test.local',
        captain_phone: '9000000020',
        is_test: true,
        status: 'confirmed',
        manual_payment_status: 'under_review',
      },
    ],
    players: [],
    payments: [
      {
        id: payId,
        squad_id: 'sq-admitted',
        razorpay_order_id: null,
        razorpay_payment_id: null,
        utr: '412345678904',
        payment_method: 'upi_qr',
        amount: 14900,
        status: 'submitted',
        submitted_at: now,
        verified_at: null,
        created_at: now,
      },
    ],
  });

  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' };

  try {
    const res = await fetch(`${base}/api/admin/payments/${payId}/confirm`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ amount_received: 149 }),
    });

    assert.equal(res.status, 200);
    const json = (await res.json()) as { ok: boolean; reconciled?: boolean; payment?: TableRow };
    assert.equal(json.ok, true);
    assert.equal(json.reconciled, true);
    assert.equal(json.payment?.status, 'paid');
    assert.equal(json.payment?.amount_received, 149);
    assert.equal(json.payment?.confirmed_by, 'admin@velomvisuals.com');

    // Receipt reconciliation must never change the squad's already-confirmed slot.
    assert.equal(mock.tables.squads.filter((s) => s.status === 'confirmed').length, 1);
    assert.equal(mock.tables.squads[0].manual_payment_status, 'confirmed');
  } finally {
    server.close();
  }
});
