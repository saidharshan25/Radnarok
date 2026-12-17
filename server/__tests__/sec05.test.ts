import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp, maskMobile, normalizeIndianMobile } from '../app.js';
import { issueRegistrationToken } from '../lib/registrationToken.js';

type Row = Record<string, unknown>;

function createPlayerValidationMockSupabase(initial?: {
  squads?: Row[];
  players?: Row[];
  payments?: Row[];
}) {
  const tables: Record<string, Row[]> = {
    settings: [{ id: 1, registration_open: true, max_squads: 32, use_manual_payment: false }],
    squads: (initial?.squads ?? []).map((s) => ({ ...s })),
    players: (initial?.players ?? []).map((p) => ({ ...p })),
    payments: (initial?.payments ?? []).map((p) => ({ ...p })),
    orphan_payments: [],
  };
  let seq = 1;

  class QB implements PromiseLike<{ data: unknown; error: unknown; count?: number | null }> {
    private table: string;
    private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private payload: unknown = null;
    private filters: Array<(r: Row) => boolean> = [];
    private wantSingle: 'single' | 'maybeSingle' | null = null;
    private wantHead = false;
    private wantCount = false;

    constructor(table: string) {
      this.table = table;
    }

    select(_cols?: string, opts?: { count?: string; head?: boolean }) {
      if (opts?.head) this.wantHead = true;
      if (opts?.count) this.wantCount = true;
      return this;
    }
    insert(rows: Row | Row[]) {
      this.op = 'insert';
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }
    update(patch: Row) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }
    delete() {
      this.op = 'delete';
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
    lt(col: string, val: string) {
      this.filters.push((r) => String(r[col] ?? '') < val);
      return this;
    }
    gte(col: string, val: string) {
      this.filters.push((r) => String(r[col] ?? '') >= val);
      return this;
    }
    ilike(col: string, val: string) {
      const target = val.toLowerCase();
      this.filters.push((r) => String(r[col] ?? '').toLowerCase() === target);
      return this;
    }
    in(col: string, vals: unknown[]) {
      const set = new Set(vals);
      this.filters.push((r) => set.has(r[col]));
      return this;
    }
    limit() {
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
        const inserted = (this.payload as Row[]).map((item) => {
          const row = { id: `${this.table}-${seq++}`, created_at: new Date().toISOString(), ...item };
          rows.push(row);
          return { ...row };
        });
        return { data: this.wantSingle ? inserted[0] : inserted, error: null };
      }
      const matches = rows.filter((r) => this.filters.every((fn) => fn(r)));
      if (this.op === 'update') {
        for (const r of matches) Object.assign(r, this.payload as Row);
        if (this.wantSingle === 'single') {
          return matches[0] ? { data: { ...matches[0] }, error: null } : { data: null, error: { code: 'PGRST116' } };
        }
        return { data: matches, error: null };
      }
      if (this.op === 'delete') {
        tables[this.table] = rows.filter((r) => !matches.includes(r));
        return { data: matches, error: null };
      }
      if (this.wantHead && this.wantCount) {
        return { data: null, error: null, count: matches.length };
      }
      if (this.wantSingle === 'single') {
        return matches[0] ? { data: { ...matches[0] }, error: null } : { data: null, error: { code: 'PGRST116' } };
      }
      if (this.wantSingle === 'maybeSingle') {
        return { data: matches[0] ? { ...matches[0] } : null, error: null };
      }
      return { data: matches.map((r) => ({ ...r })), error: null, count: matches.length };
    }

    then<TResult1 = { data: unknown; error: unknown; count?: number | null }>(
      onfulfilled?: ((value: { data: unknown; error: unknown; count?: number | null }) => TResult1 | PromiseLike<TResult1>) | null
    ): Promise<TResult1> {
      return Promise.resolve(this.exec()).then(onfulfilled ?? undefined);
    }
  }

  return {
    tables,
    from(table: string) {
      return new QB(table);
    },
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'Use fallback path' } };
    },
  };
}

test('SEC-05: normalizeIndianMobile & maskMobile enforce 10-digit Indian rules and +91 normalization', () => {
  assert.equal(normalizeIndianMobile('9876543210'), '9876543210');
  assert.equal(normalizeIndianMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeIndianMobile('919876543210'), '9876543210');
  assert.equal(normalizeIndianMobile('6000000001'), '6000000001');
  assert.equal(normalizeIndianMobile('5876543210'), null);
  assert.equal(normalizeIndianMobile('09876543210'), null);
  assert.equal(normalizeIndianMobile('+19876543210'), null);
  assert.equal(normalizeIndianMobile('987654321'), null);
  assert.equal(maskMobile('9876543210'), '98XXXXXX10');
});

test('SEC-05: removed upload-proofs route returns 404 JSON', async () => {
  const mock = createPlayerValidationMockSupabase();
  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${base}/api/players/upload-proofs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadId: 'sq-1', registrationToken: issueRegistrationToken('sq-1') }),
    });
    assert.equal(res.status, 404);
    const json = (await res.json()) as { error: string };
    assert.ok(json.error.includes('not found'));
  } finally {
    server.close();
  }
});

test('SEC-05: verify-players & register enforce mobile rules, active-squad duplicates, resume, substitute, and consent; public endpoints hide PII/UTR', async () => {
  const future = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const past = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

  const mock = createPlayerValidationMockSupabase({
    squads: [
      {
        id: 'sq-confirmed',
        squad_code: 'RGN-CONF1',
        squad_name: 'Confirmed Squad',
        captain_phone: '9000000001',
        captain_email: 'conf@example.com',
        status: 'confirmed',
        expires_at: future,
        manual_payment_claimed_at: null,
        manual_payment_status: 'confirmed',
      },
      {
        id: 'sq-inflight',
        squad_code: 'RGN-INFL1',
        squad_name: 'Inflight Payment Squad',
        captain_phone: '9000000002',
        captain_email: 'inflight@example.com',
        status: 'pending_payment',
        expires_at: past,
        manual_payment_claimed_at: past,
        manual_payment_status: 'under_review',
      },
      {
        id: 'sq-cancelled',
        squad_code: 'RGN-CANC1',
        squad_name: 'Cancelled Squad',
        captain_phone: '9000000003',
        captain_email: 'canc@example.com',
        status: 'cancelled',
        expires_at: future,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-resume',
        squad_code: 'RGN-RESM1',
        squad_name: 'Resumable Squad',
        captain_phone: '9888888888',
        captain_email: 'resume@example.com',
        captain_whatsapp: '9888888888',
        status: 'pending_payment',
        expires_at: future,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-expired',
        squad_code: 'RGN-EXP01',
        squad_name: 'Expired Hold Squad',
        captain_phone: '9000000099',
        captain_email: 'expired@example.com',
        status: 'pending_payment',
        expires_at: past,
        manual_payment_claimed_at: null,
        manual_payment_status: 'none',
      },
      {
        id: 'sq-rejected',
        squad_code: 'RGN-REJ01',
        squad_name: 'Rejected Payment Squad',
        captain_phone: '9000000088',
        captain_email: 'rejected@example.com',
        status: 'pending_payment',
        expires_at: future,
        manual_payment_claimed_at: null,
        manual_payment_status: 'rejected',
      },
    ],
    players: [
      { id: 'p-conf-1', squad_id: 'sq-confirmed', player_name: 'Conf One', player_phone: '9876543210', player_email: 'c1@example.com', role: 'player' },
      { id: 'p-infl-1', squad_id: 'sq-inflight', player_name: 'Infl One', player_phone: '9777777777', player_email: 'i1@example.com', role: 'player' },
      { id: 'p-canc-1', squad_id: 'sq-cancelled', player_name: 'Canc One', player_phone: '9666666666', player_email: 'x1@example.com', role: 'player' },
      { id: 'p-res-1', squad_id: 'sq-resume', player_name: 'Res One', player_phone: '9888888801', player_email: 'r1@example.com', role: 'player' },
      { id: 'p-res-2', squad_id: 'sq-resume', player_name: 'Res Two', player_phone: '9888888802', player_email: 'r2@example.com', role: 'player' },
      { id: 'p-res-3', squad_id: 'sq-resume', player_name: 'Res Three', player_phone: '9888888803', player_email: 'r3@example.com', role: 'player' },
      { id: 'p-res-4', squad_id: 'sq-resume', player_name: 'Res Four', player_phone: '9888888804', player_email: 'r4@example.com', role: 'player' },
      { id: 'p-rej-1', squad_id: 'sq-rejected', player_name: 'Rej One', player_phone: '9000000081', player_email: 'rj1@example.com', role: 'player' },
    ],
    payments: [
      {
        id: 'pay-infl-1',
        squad_id: 'sq-inflight',
        payment_method: 'upi_qr',
        utr: '412345678901',
        payer_note: 'secret-payer-upi@okaxis',
        amount: 14900,
        status: 'submitted',
      },
      {
        id: 'pay-rej-1',
        squad_id: 'sq-rejected',
        payment_method: 'upi_qr',
        utr: '412345678999',
        payer_note: 'rejected-payer@okaxis',
        amount: 14900,
        status: 'rejected',
        reject_reason: 'Amount ₹100 received instead of ₹149',
      },
    ],
  });

  const app = createApp({ supabaseClient: mock as unknown as SupabaseClient });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. verify-players rejects invalid mobile (starts with 5) and intra-squad duplicates on BOTH players
    const vpBad = await fetch(`${base}/api/verify-players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadName: 'New Squad',
        captainPhone: '9555555555',
        players: [
          { name: 'Player One', mobile: '5123456789', email: 'P1@Example.com', role: 'player' },
          { name: 'Player Two', mobile: '+91 95555 55502', email: 'dup@example.com', role: 'player' },
          { name: 'Player Three', mobile: '9555555502', email: 'DUP@example.com', role: 'player' },
          { name: 'Player Four', mobile: '9876543210', email: 'p4@example.com', role: 'player' },
        ],
      }),
    });
    assert.equal(vpBad.status, 200);
    const vpBadJson = (await vpBad.json()) as {
      allValid: boolean;
      results: Array<{ index: number; status: string; mobileError?: string; emailError?: string }>;
    };
    assert.equal(vpBadJson.allValid, false);
    assert.equal(vpBadJson.results[0].status, 'invalid');
    assert.ok(vpBadJson.results[0].mobileError?.includes('Indian mobile'));
    assert.ok(vpBadJson.results[1].mobileError?.includes('Duplicate mobile'));
    assert.ok(vpBadJson.results[2].mobileError?.includes('Duplicate mobile'));
    assert.ok(vpBadJson.results[1].emailError?.includes('Duplicate email'));
    assert.ok(vpBadJson.results[2].emailError?.includes('Duplicate email'));
    assert.equal(vpBadJson.results[3].status, 'duplicate_in_tournament');
    assert.equal(vpBadJson.results[3].mobileError, 'Mobile 98XXXXXX10 is already registered in another squad');

    // 2. Payment-in-progress expired pending squad STILL blocks its player mobile; cancelled squad does NOT
    const vpInflight = await fetch(`${base}/api/verify-players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadName: 'Fresh Squad',
        captainPhone: '9555555550',
        players: [
          { name: 'Player One', mobile: '+91 9777777777', email: 'f1@example.com', role: 'player' },
          { name: 'Player Two', mobile: '9666666666', email: 'f2@example.com', role: 'player' },
          { name: 'Player Three', mobile: '9555555503', email: 'f3@example.com', role: 'player' },
          { name: 'Player Four', mobile: '9555555504', email: 'f4@example.com', role: 'player' },
        ],
      }),
    });
    const vpInflightJson = (await vpInflight.json()) as {
      allValid: boolean;
      results: Array<{ index: number; status: string; mobileError?: string }>;
    };
    assert.equal(vpInflightJson.allValid, false);
    assert.equal(vpInflightJson.results[0].status, 'duplicate_in_tournament');
    assert.equal(vpInflightJson.results[0].mobileError, 'Mobile 97XXXXXX77 is already registered in another squad');
    assert.equal(vpInflightJson.results[1].status, 'ok');

    // 3. Resuming squad does NOT self-conflict with its own player mobiles
    const vpResume = await fetch(`${base}/api/verify-players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadName: 'resumable squad',
        captainPhone: '9888888888',
        players: [
          { name: 'Res One', mobile: '+91 9888888801', email: 'r1@example.com', role: 'player' },
          { name: 'Res Two', mobile: '9888888802', email: 'r2@example.com', role: 'player' },
          { name: 'Res Three', mobile: '9888888803', email: 'r3@example.com', role: 'player' },
          { name: 'Res Four', mobile: '9888888804', email: 'r4@example.com', role: 'player' },
          { name: '', mobile: '', email: '', role: 'substitute' },
        ],
      }),
    });
    const vpResumeJson = (await vpResume.json()) as { allValid: boolean };
    assert.equal(vpResumeJson.allValid, true);

    // 3b. Captain-only registration is accepted; blank rows are skipped and slot indices are preserved.
    const vpEmpty = await fetch(`${base}/api/verify-players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadName: 'Captain Only Squad',
        captainPhone: '9555555599',
        players: [],
      }),
    });
    assert.equal(vpEmpty.status, 200);
    const vpEmptyJson = (await vpEmpty.json()) as { allValid: boolean; results: unknown[] };
    assert.equal(vpEmptyJson.allValid, true);
    assert.deepEqual(vpEmptyJson.results, []);

    const vpPartial = await fetch(`${base}/api/verify-players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadName: 'Partial Squad',
        captainPhone: '9555555598',
        players: [
          {
            name: 'Only Three',
            mobile: '9222222203',
            email: 'only3@example.com',
            role: 'player',
            slot: 2,
          },
        ],
      }),
    });
    assert.equal(vpPartial.status, 200);
    const vpPartialJson = (await vpPartial.json()) as {
      allValid: boolean;
      results: Array<{ index: number; status: string }>;
    };
    assert.equal(vpPartialJson.allValid, true);
    assert.deepEqual(vpPartialJson.results.map((r) => r.index), [2]);

    // 4. Register rejects missing consent (400) and partial substitute (400)
    const baseRegBody = {
      squad_name: 'Brand New Squad',
      captain_name: 'Captain New',
      captain_phone: '9444444440',
      captain_whatsapp: '9444444440',
      captain_email: 'newcap@example.com',
      players: [
        { name: 'Alpha One', mobile: '+91 9444444401', email: 'A1@Example.com', role: 'player' },
        { name: 'Alpha Two', mobile: '9444444402', email: 'a2@example.com', role: 'player' },
        { name: 'Alpha Three', mobile: '9444444403', email: 'a3@example.com', role: 'player' },
        { name: 'Alpha Four', mobile: '9666666666', email: 'a4@example.com', role: 'player' },
      ],
    };

    const noConsentRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseRegBody),
    });
    assert.equal(noConsentRes.status, 400);
    const noConsentJson = (await noConsentRes.json()) as { error: string };
    assert.ok(noConsentJson.error.toLowerCase().includes('permission'));

    const partialSubRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...baseRegBody,
        consent: true,
        players: [
          ...baseRegBody.players,
          { name: 'Sub Only Name', mobile: '', email: '', role: 'substitute' },
        ],
      }),
    });
    assert.equal(partialSubRes.status, 400);
    const partialSubJson = (await partialSubRes.json()) as { error: string };
    assert.ok(partialSubJson.error.includes('Substitute'));

    // 5. Register succeeds with empty substitute + normalizes +91 and lowercases email
    const okRegRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...baseRegBody,
        consent: true,
        players: [
          ...baseRegBody.players,
          { name: '', mobile: '', email: '', role: 'substitute' },
        ],
      }),
    });
    assert.equal(okRegRes.status, 201);
    const okRegJson = (await okRegRes.json()) as { squadId: string; squadCode: string };

    const insertedPlayers = mock.tables.players.filter((p) => p.squad_id === okRegJson.squadId);
    assert.equal(insertedPlayers.length, 4);
    assert.equal(insertedPlayers[0].player_phone, '9444444401');
    assert.equal(insertedPlayers[0].player_email, 'a1@example.com');

    // 6. Resume via /api/register succeeds without self-conflict
    const resumeRegRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squad_name: 'Resumable Squad',
        captain_name: 'Captain Resume',
        captain_phone: '9888888888',
        captain_whatsapp: '9888888888',
        captain_email: 'resume@example.com',
        consent: true,
        players: [
          { name: 'Res One', mobile: '9888888801', email: 'r1@example.com', role: 'player' },
          { name: 'Res Two', mobile: '9888888802', email: 'r2@example.com', role: 'player' },
          { name: 'Res Three', mobile: '9888888803', email: 'r3@example.com', role: 'player' },
          { name: 'Res Four', mobile: '9888888804', email: 'r4@example.com', role: 'player' },
        ],
      }),
    });
    assert.equal(resumeRegRes.status, 201);
    const resumeRegJson = (await resumeRegRes.json()) as { squadId: string };
    assert.equal(resumeRegJson.squadId, 'sq-resume');

    // 7. Public endpoints & lookup never expose raw player phones, emails, UTRs, or payer notes
    const statusConfRes = await fetch(`${base}/api/status/RGN-CONF1`);
    assert.equal(statusConfRes.status, 200);
    const statusConfText = await statusConfRes.text();
    assert.equal(statusConfText.includes('9876543210'), false);
    assert.equal(statusConfText.includes('c1@example.com'), false);

    const statusPubRes = await fetch(`${base}/api/status/RGN-INFL1`);
    assert.equal(statusPubRes.status, 200);
    const statusPubText = await statusPubRes.text();
    assert.equal(statusPubText.includes('9777777777'), false);
    assert.equal(statusPubText.includes('412345678901'), false);
    assert.equal(statusPubText.includes('secret-payer-upi@okaxis'), false);

    const availRes = await fetch(`${base}/api/registration/availability`);
    assert.equal(availRes.status, 200);
    const availText = await availRes.text();
    assert.equal(availText.includes('9876543210'), false);
    assert.equal(availText.includes('c1@example.com'), false);
    assert.equal(availText.includes('412345678901'), false);
    assert.equal(availText.includes('useManualPayment'), false);

    const lookupConfRes = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-CONF1', phone: '9000000001' }),
    });
    assert.equal(lookupConfRes.status, 200);
    const lookupConfText = await lookupConfRes.text();
    assert.equal(lookupConfText.includes('9876543210'), false);
    assert.equal(lookupConfText.includes('c1@example.com'), false);
    assert.equal(lookupConfText.includes('98XXXXXX10'), true);
    assert.equal(lookupConfText.includes('412345678901'), false);

    const lookupPendingRes = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-INFL1', phone: '9000000002' }),
    });
    assert.equal(lookupPendingRes.status, 200);
    const lookupPendingText = await lookupPendingRes.text();
    assert.equal(lookupPendingText.includes('412345678901'), false);
    assert.equal(lookupPendingText.includes('secret-payer-upi@okaxis'), false);
    assert.equal(lookupPendingText.includes('9777777777'), false);
    assert.equal(lookupPendingText.includes('97XXXXXX77'), true);

    // Cleanup already removed sq-expired -> 404 expiredOrMissing prompts re-registration
    const lookupExpiredDeleted = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-EXP01', phone: '9000000099' }),
    });
    assert.equal(lookupExpiredDeleted.status, 404);
    const lookupDeletedJson = (await lookupExpiredDeleted.json()) as {
      error: string;
      expiredOrMissing?: boolean;
    };
    assert.equal(lookupDeletedJson.expiredOrMissing, true);
    assert.ok(lookupDeletedJson.error.toLowerCase().includes('register'));

    // Unpaid expired row still present before cleanup -> 200 holdExpired: true without token
    mock.tables.squads.push({
      id: 'sq-expired-2',
      squad_code: 'RGN-EXP02',
      squad_name: 'Expired Still In DB',
      captain_name: 'Cap Exp',
      captain_phone: '9000000098',
      captain_email: 'exp2@example.com',
      status: 'pending_payment',
      expires_at: past,
      manual_payment_claimed_at: null,
      manual_payment_status: 'none',
    });
    const lookupExpiredRow = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-EXP02', phone: '9000000098' }),
    });
    assert.equal(lookupExpiredRow.status, 200);
    const lookupExpiredJson = (await lookupExpiredRow.json()) as {
      holdExpired?: boolean;
      registrationToken?: string;
    };
    assert.equal(lookupExpiredJson.holdExpired, true);
    assert.equal(lookupExpiredJson.registrationToken, undefined);

    // Rejected active squad -> returns 200 with rejectReason, holdExpired: false, registrationToken (never utr/payer_note)
    const lookupRejected = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-REJ01', phone: '9000000088' }),
    });
    assert.equal(lookupRejected.status, 200);
    const lookupRejText = await lookupRejected.text();
    assert.equal(lookupRejText.includes('412345678999'), false);
    assert.equal(lookupRejText.includes('rejected-payer@okaxis'), false);
    const lookupRejJson = JSON.parse(lookupRejText) as {
      holdExpired?: boolean;
      manualPaymentStatus?: string;
      rejectReason?: string | null;
      registrationToken?: string;
    };
    assert.equal(lookupRejJson.holdExpired, false);
    assert.equal(lookupRejJson.manualPaymentStatus, 'rejected');
    assert.equal(lookupRejJson.rejectReason, 'Amount ₹100 received instead of ₹149');
    assert.ok(lookupRejJson.registrationToken);

    // Wrong phone on existing code returns identical 404 body as missing code (enumeration check)
    const lookupWrongPhone = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: 'RGN-REJ01', phone: '9999999999' }),
    });
    assert.equal(lookupWrongPhone.status, 404);
    const lookupWrongJson = await lookupWrongPhone.json();
    assert.deepEqual(lookupWrongJson, lookupDeletedJson);
  } finally {
    server.close();
  }
});
