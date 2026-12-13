import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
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
  utr?: string | null;
  payer_note?: string | null;
  payment_method?: string | null;
  amount: number;
  amount_received?: number | null;
  status: string;
  submitted_at?: string | null;
  verified_at: string | null;
  created_at: string;
}

type TableRow = Record<string, unknown>;

function createMockSupabase(initial?: {
  squads?: MockSquad[];
  players?: MockPlayer[];
  payments?: MockPayment[];
}) {
  const tables: Record<string, TableRow[]> = {
    settings: [{ id: 1, registration_open: true, max_squads: 32 }],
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

    neq(col: string, val: unknown) {
      this.filters.push((r) => r[col] !== val);
      return this;
    }

    ilike(col: string, val: string) {
      const target = val.toLowerCase();
      this.filters.push((r) => String(r[col] ?? '').toLowerCase() === target);
      return this;
    }

    lt(col: string, val: string) {
      this.filters.push((r) => String(r[col] ?? '') < val);
      return this;
    }

    gte(col: string, val: string) {
      this.filters.push((r) => String(r[col] ?? '') >= val);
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

    limit() {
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

test('SEC-02.1: fallback cleanup protects submitted/paid/under_review squads and deletes abandoned expired unpaid squads', async () => {
  const past = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const mock = createMockSupabase({
    squads: [
      {
        id: 'sq-submitted',
        squad_code: 'RGN-00001',
        squad_name: 'Submitted UTR Squad',
        captain_email: 'c1@test.local',
        captain_auth_user_id: null,
        status: 'pending_payment',
        expires_at: past,
        is_test: true,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-paid',
        squad_code: 'RGN-00004',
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
        squad_code: 'RGN-00006',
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
      {
        id: 'p1',
        squad_id: 'sq-submitted',
        razorpay_order_id: null,
        razorpay_payment_id: null,
        utr: '412345678901',
        payment_method: 'upi_qr',
        amount: 14900,
        status: 'submitted',
        submitted_at: past,
        verified_at: null,
        created_at: past,
      },
      {
        id: 'p4',
        squad_id: 'sq-paid',
        razorpay_order_id: null,
        razorpay_payment_id: null,
        utr: '412345678904',
        payment_method: 'upi_qr',
        amount: 14900,
        status: 'paid',
        submitted_at: past,
        verified_at: past,
        created_at: past,
      },
    ],
  });

  await cleanupExpiredPendingSquads(mock as unknown as SupabaseClient);

  const remainingIds = new Set(mock.tables.squads.map((s) => s.id as string));
  assert.equal(remainingIds.has('sq-submitted'), true);
  assert.equal(remainingIds.has('sq-paid'), true);
  assert.equal(remainingIds.has('sq-manual'), true);
  assert.equal(remainingIds.has('sq-abandoned'), false);
});

test('SEC-02.2 & 02.3: register grants 48h unpaid hold with RGN code and submit-utr extends hold to 30 days under review', async () => {
  const mock = createMockSupabase();
  const app = createApp({
    supabaseClient: mock as unknown as SupabaseClient,
  });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const regRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squad_name: 'Hold Squad',
        captain_name: 'Captain Hold',
        captain_phone: '9000000100',
        captain_whatsapp: '9000000100',
        captain_email: 'hold@example.com',
        consent: true,
        players: [
          { name: 'Player One', mobile: '9000000101', email: 'p1@example.com', role: 'player' },
          { name: 'Player Two', mobile: '9000000102', email: 'p2@example.com', role: 'player' },
          { name: 'Player Three', mobile: '9000000103', email: 'p3@example.com', role: 'player' },
          { name: 'Player Four', mobile: '9000000104', email: 'p4@example.com', role: 'player' },
        ],
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as {
      squadId: string;
      squadCode: string;
      registrationToken: string;
      paymentMode: string;
    };
    assert.ok(regJson.squadCode.startsWith('RGN-'));
    assert.equal(regJson.paymentMode, 'upi_qr');

    // Note: createMockSupabase returns non-UUID ids in insert (`squads-1`), so update sq.id to a valid UUID or accept UUID from createMock
    const sqRow = mock.tables.squads[0];
    const validUuid = '11111111-1111-4111-8111-111111111101';
    sqRow.id = validUuid;
    for (const p of mock.tables.players) p.squad_id = validUuid;

    const expiry48hMs = new Date(String(sqRow.expires_at)).getTime();
    assert.ok(expiry48hMs >= Date.now() + 47 * 60 * 60 * 1000, 'expires_at should hold for ~48h');

    // Re-issue or register/resume with UUID so token matches UUID
    const resumeRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squad_name: 'Hold Squad',
        captain_name: 'Captain Hold',
        captain_phone: '9000000100',
        captain_whatsapp: '9000000100',
        captain_email: 'hold@example.com',
        consent: true,
        players: [
          { name: 'Player One', mobile: '9000000101', email: 'p1@example.com', role: 'player' },
          { name: 'Player Two', mobile: '9000000102', email: 'p2@example.com', role: 'player' },
          { name: 'Player Three', mobile: '9000000103', email: 'p3@example.com', role: 'player' },
          { name: 'Player Four', mobile: '9000000104', email: 'p4@example.com', role: 'player' },
        ],
      }),
    });
    assert.equal(resumeRes.status, 201);
    const resumeJson = (await resumeRes.json()) as { squadId: string; registrationToken: string };

    const submitRes = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: resumeJson.squadId,
        registrationToken: resumeJson.registrationToken,
        utr: '4123 4567 8999',
        payerNote: 'Captain UPI',
      }),
    });
    assert.equal(submitRes.status, 201);
    assert.equal(sqRow.manual_payment_status, 'under_review');
    const reviewExpiryMs = new Date(String(sqRow.expires_at)).getTime();
    assert.ok(reviewExpiryMs >= Date.now() + 29 * 24 * 60 * 60 * 1000, 'under_review extends hold to ~30 days');

    // Simulate cleanup attempt: under_review + submitted payment must NEVER be auto-deleted
    await cleanupExpiredPendingSquads(mock as unknown as SupabaseClient);
    assert.equal(mock.tables.squads.length, 1);
  } finally {
    server.close();
  }
});
