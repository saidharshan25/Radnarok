import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type Razorpay from 'razorpay';
import { cleanupExpiredPendingSquads, createApp } from '../app.js';

interface MockSquad {
  id: string;
  squad_code: string;
  squad_name: string;
  captain_email: string;
  captain_auth_user_id: string | null;
  status: string;
  expires_at: string;
  is_test: boolean;
  manual_payment_claimed_at: string | null;
  manual_payment_status: string;
}

interface MockPlayer {
  id: string;
  squad_id: string;
  player_name: string;
  player_phone: string;
  player_email: string;
  role: 'player' | 'substitute';
}

interface MockPayment {
  id: string;
  squad_id: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  amount: number;
  status: string;
  verified_at: string | null;
  created_at: string;
}

interface MockOrphanPayment {
  id: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string;
  amount: number;
  currency: string;
  source: string;
  reason: string;
  squad_code: string | null;
  squad_id: string | null;
  payer_email: string | null;
  payer_phone: string | null;
  resolved: boolean;
}

type TableRow = Record<string, unknown>;

function createMockSupabase(initial?: {
  squads?: MockSquad[];
  players?: MockPlayer[];
  payments?: MockPayment[];
}) {
  const tables: Record<string, TableRow[]> = {
    settings: [{ id: 1, registration_open: true, max_squads: 32, use_manual_payment: false }],
    squads: (initial?.squads ?? []).map((s) => ({ ...s })),
    players: (initial?.players ?? []).map((p) => ({ ...p })),
    payments: (initial?.payments ?? []).map((p) => ({ ...p })),
    orphan_payments: [],
  };

  let seq = 1;

  class QueryBuilder implements PromiseLike<{ data: unknown; error: unknown; count?: number | null }> {
    private table: string;
    private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    private payload: unknown = null;
    private filters: Array<(row: TableRow) => boolean> = [];
    private wantSingle: 'single' | 'maybeSingle' | null = null;
    private wantHead = false;
    private wantCount = false;
    private upsertOpts?: { onConflict?: string; ignoreDuplicates?: boolean };

    constructor(table: string) {
      this.table = table;
    }

    select(_cols?: string, opts?: { count?: string; head?: boolean }) {
      if (opts?.head) this.wantHead = true;
      if (opts?.count) this.wantCount = true;
      return this;
    }

    insert(rows: TableRow | TableRow[]) {
      this.op = 'insert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }

    update(patch: TableRow) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }

    delete() {
      this.op = 'delete';
      return this;
    }

    upsert(row: TableRow, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
      this.op = 'upsert';
      this.payload = row;
      this.upsertOpts = opts;
      return this;
    }

    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }

    lt(col: string, val: string) {
      this.filters.push((r) => String(r[col] ?? '') < val);
      return this;
    }

    in(col: string, vals: unknown[]) {
      const set = new Set(vals);
      this.filters.push((r) => set.has(r[col]));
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

    private exec(): { data: unknown; error: unknown; count?: number | null } {
      const rows = tables[this.table] ?? [];

      if (this.op === 'insert') {
        const list = this.payload as TableRow[];
        const inserted = list.map((item) => {
          const row = { id: `${this.table}-${seq++}`, created_at: new Date().toISOString(), ...item };
          rows.push(row);
          return { ...row };
        });
        return {
          data: this.wantSingle ? inserted[0] : inserted,
          error: null,
        };
      }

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

      if (this.op === 'delete') {
        tables[this.table] = rows.filter((r) => !matches.includes(r));
        return { data: matches, error: null };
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
      return Promise.resolve(this.exec()).then(onfulfilled ?? undefined, onrejected ?? undefined);
    }
  }

  const client = {
    tables,
    from(table: string) {
      return new QueryBuilder(table);
    },
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'Missing test RPC (exercises fallback)' } };
    },
    auth: {
      admin: {
        async createUser() {
          return { data: { user: { id: 'auth-test-1' } }, error: null };
        },
      },
    },
  };

  return client;
}

test('SEC-02.1: fallback cleanup never deletes squads with created/authorized/captured/paid payments or manual claims', async () => {
  const past = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const mock = createMockSupabase({
    squads: [
      {
        id: 'sq-created',
        squad_code: 'TMP-00001',
        squad_name: 'Created Squad',
        captain_email: 'c1@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-authorized',
        squad_code: 'TMP-00002',
        squad_name: 'Authorized Squad',
        captain_email: 'c2@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-captured',
        squad_code: 'TMP-00003',
        squad_name: 'Captured Squad',
        captain_email: 'c3@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-paid',
        squad_code: 'TMP-00004',
        squad_name: 'Paid Squad',
        captain_email: 'c4@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-manual',
        squad_code: 'RGN-MAN05',
        squad_name: 'Manual Review Squad',
        captain_email: 'c5@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: past,
        manual_payment_status: 'under_review',
      },
      {
        id: 'sq-abandoned',
        squad_code: 'TMP-00006',
        squad_name: 'Abandoned Squad',
        captain_email: 'c6@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
    ],
    payments: [
      { id: 'p1', squad_id: 'sq-created', razorpay_order_id: 'ord_1', razorpay_payment_id: null, amount: 14900, status: 'created', verified_at: null, created_at: past },
      { id: 'p2', squad_id: 'sq-authorized', razorpay_order_id: 'ord_2', razorpay_payment_id: 'pay_2', amount: 14900, status: 'authorized', verified_at: null, created_at: past },
      { id: 'p3', squad_id: 'sq-captured', razorpay_order_id: 'ord_3', razorpay_payment_id: 'pay_3', amount: 14900, status: 'captured', verified_at: null, created_at: past },
      { id: 'p4', squad_id: 'sq-paid', razorpay_order_id: 'ord_4', razorpay_payment_id: 'pay_4', amount: 14900, status: 'paid', verified_at: past, created_at: past },
    ],
  });

  await cleanupExpiredPendingSquads(mock as unknown as SupabaseClient);

  const remainingIds = new Set(mock.tables.squads.map((s) => s.id as string));
  assert.equal(remainingIds.has('sq-created'), true);
  assert.equal(remainingIds.has('sq-authorized'), true);
  assert.equal(remainingIds.has('sq-captured'), true);
  assert.equal(remainingIds.has('sq-paid'), true);
  assert.equal(remainingIds.has('sq-manual'), true);
  assert.equal(remainingIds.has('sq-abandoned'), false);
});

test('SEC-02.2 & 02.3: create-order sets 24h grace and verify confirms even after hold expired', async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_local';
  process.env.RAZORPAY_KEY_SECRET = 'secret_test_123456';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret_123456';

  const past = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const future = new Date(Date.now() + 25 * 60 * 1000).toISOString();
  const mock = createMockSupabase({
    squads: [
      {
        id: 'sq-hold',
        squad_code: 'TMP-HOLD2',
        squad_name: 'Hold Squad',
        captain_email: 'hold@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: future,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
    ],
    players: [
      { id: 'pl-1', squad_id: 'sq-hold', player_name: 'Player One', player_phone: '9000000101', player_email: 'p1@test.local', role: 'player' },
      { id: 'pl-2', squad_id: 'sq-hold', player_name: 'Player Two', player_phone: '9000000102', player_email: 'p2@test.local', role: 'player' },
      { id: 'pl-3', squad_id: 'sq-hold', player_name: 'Player Three', player_phone: '9000000103', player_email: 'p3@test.local', role: 'player' },
      { id: 'pl-4', squad_id: 'sq-hold', player_name: 'Player Four', player_phone: '9000000104', player_email: 'p4@test.local', role: 'player' },
    ],
  });

  const mockRazorpay = {
    orders: {
      async create() {
        return { id: 'order_test_grace_1', amount: 14900, currency: 'INR' };
      },
    },
  } as unknown as Razorpay;

  const app = createApp({
    supabaseClient: mock as unknown as SupabaseClient,
    razorpayClient: mockRazorpay,
  });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const orderRes = await fetch(`${base}/api/payment/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadId: 'sq-hold' }),
    });
    assert.equal(orderRes.status, 200);
    const sqRow = mock.tables.squads[0];
    const expiryMs = new Date(String(sqRow.expires_at)).getTime();
    assert.ok(expiryMs >= Date.now() + 23 * 60 * 60 * 1000, 'expires_at should include ~24h grace period');

    // Simulate hold expiring again before delayed verify arrives
    sqRow.expires_at = past;

    const paymentId = 'pay_delayed_ok_1';
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`order_test_grace_1|${paymentId}`)
      .digest('hex');

    const verifyRes = await fetch(`${base}/api/payment/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_test_grace_1',
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as { verified: boolean; squad: { status: string; squadCode: string } };
    assert.equal(verifyJson.verified, true);
    assert.equal(verifyJson.squad.status, 'confirmed');
    assert.ok(verifyJson.squad.squadCode.startsWith('RGN-'));
  } finally {
    server.close();
  }
});

test('SEC-02.4 & 02.5: missing squad during verify or webhook records orphan_payments idempotently', async () => {
  process.env.RAZORPAY_KEY_ID = 'rzp_test_local';
  process.env.RAZORPAY_KEY_SECRET = 'secret_test_123456';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret_123456';

  const mock = createMockSupabase();
  const app = createApp({
    supabaseClient: mock as unknown as SupabaseClient,
    razorpayClient: null,
  });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Checkout verify where order/squad row is missing
    const orderId = 'order_missing_999';
    const payId = 'pay_orphan_checkout_999';
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${payId}`)
      .digest('hex');

    const verifyRes = await fetch(`${base}/api/payment/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: orderId,
        razorpay_payment_id: payId,
        razorpay_signature: sig,
      }),
    });
    assert.equal(verifyRes.status, 202);
    const verifyJson = (await verifyRes.json()) as { verified: boolean; orphanRecorded: boolean };
    assert.equal(verifyJson.verified, true);
    assert.equal(verifyJson.orphanRecorded, true);
    assert.equal(mock.tables.orphan_payments.length, 1);
    const firstOrphan = mock.tables.orphan_payments[0] as unknown as MockOrphanPayment;
    assert.equal(firstOrphan.razorpay_payment_id, payId);
    assert.equal(firstOrphan.source, 'checkout');

    // 2. Payment Page webhook where matched squad code RGN-G4NE9 does not exist (and replay is idempotent)
    const hookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_orphan_pp_777',
            amount: 14900,
            email: 'captain@example.com',
            contact: '9876543210',
            notes: { squad_code: 'RGN-G4NE9' },
          },
        },
      },
    });
    const hookSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(hookBody)
      .digest('hex');

    for (let attempt = 0; attempt < 2; attempt++) {
      const hookRes = await fetch(`${base}/api/payment/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': hookSig,
        },
        body: hookBody,
      });
      assert.equal(hookRes.status, 200);
      const hookJson = (await hookRes.json()) as { received: boolean; orphanRecorded?: boolean };
      assert.equal(hookJson.received, true);
      assert.equal(hookJson.orphanRecorded, true);
    }

    assert.equal(mock.tables.orphan_payments.length, 2);
    const ppOrphan = mock.tables.orphan_payments[1] as unknown as MockOrphanPayment;
    assert.equal(ppOrphan.razorpay_payment_id, 'pay_orphan_pp_777');
    assert.equal(ppOrphan.squad_code, 'RGN-G4NE9');
    assert.equal(ppOrphan.source, 'payment_page');
    assert.equal(ppOrphan.reason, 'squad_missing');
  } finally {
    server.close();
  }
});
