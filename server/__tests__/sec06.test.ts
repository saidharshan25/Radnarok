import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import type Razorpay from 'razorpay';
import { createApp } from '../app.js';
import { issueRegistrationToken, verifyRegistrationToken } from '../lib/registrationToken.js';

function makeValidPng(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
}

function createSec06MockSupabase() {
  const settings = { id: 1, registration_open: true, max_squads: 32, use_manual_payment: false };
  const squads: Array<Record<string, unknown>> = [];
  const players: Array<Record<string, unknown>> = [];
  const payments: Array<Record<string, unknown>> = [];
  let seq = 1;

  return {
    settings,
    squads,
    players,
    payments,
    from(table: string) {
      let op: 'select' | 'insert' | 'update' = 'select';
      let payload: unknown = null;
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let wantHead = false;
      let wantCount = false;

      const exec = (): { data: unknown; error: unknown; count?: number | null } => {
        if (table === 'settings') {
          return { data: settings, error: null };
        }
        const rows =
          table === 'squads' ? squads : table === 'players' ? players : table === 'payments' ? payments : [];

        if (op === 'insert') {
          const item = { id: `${table}-${seq++}`, created_at: new Date().toISOString(), ...(payload as Record<string, unknown>) };
          rows.push(item);
          return { data: item, error: null };
        }
        const matches = rows.filter((r) => filters.every((f) => f(r)));
        if (op === 'update') {
          for (const m of matches) Object.assign(m, payload as Record<string, unknown>);
          return { data: matches[0] ?? null, error: null };
        }
        if (wantHead && wantCount) {
          return { data: null, error: null, count: matches.length };
        }
        return { data: matches, error: null };
      };

      const builder = {
        select(_c?: string, opts?: { count?: string; head?: boolean }) {
          if (opts?.head) wantHead = true;
          if (opts?.count) wantCount = true;
          return builder;
        },
        insert(p: unknown) { op = 'insert'; payload = p; return builder; },
        update(p: unknown) { op = 'update'; payload = p; return builder; },
        eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return builder; },
        order() { return builder; },
        maybeSingle() {
          const r = exec();
          return Promise.resolve({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null });
        },
        single() {
          const r = exec();
          return Promise.resolve({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null });
        },
        then<T>(fn: (res: { data: unknown; error: unknown; count?: number | null }) => T): Promise<T> {
          return Promise.resolve(exec()).then(fn);
        },
      };
      return builder;
    },
    async rpc(name: string, params: Record<string, unknown>) {
      if (name === 'register_squad') {
        const phone = String(params.p_captain_phone);
        const sqName = String(params.p_squad_name).toLowerCase();
        const expiryMin = Number(params.p_expiry_minutes ?? 30);
        const existing = squads.find(
          (s) => s.status === 'pending_payment' && s.captain_phone === phone && String(s.squad_name).toLowerCase() === sqName
        );
        if (existing) {
          const nextExp = new Date(Math.max(new Date(String(existing.expires_at)).getTime(), Date.now() + expiryMin * 60_000)).toISOString();
          existing.expires_at = nextExp;
          return { data: [{ squad_id: existing.id, squad_code: existing.squad_code, status: 'pending_payment' }], error: null };
        }
        const newSq = {
          id: `11111111-1111-4111-8111-00000000000${seq++}`,
          squad_code: params.p_squad_code,
          squad_name: params.p_squad_name,
          captain_phone: phone,
          captain_email: params.p_captain_email,
          status: 'pending_payment',
          expires_at: new Date(Date.now() + expiryMin * 60_000).toISOString(),
        };
        squads.push(newSq);
        for (const p of (params.p_players as Array<Record<string, unknown>>)) {
          players.push({ id: `pl-${seq++}`, squad_id: newSq.id, proof_url: null, ...p });
        }
        return { data: [{ squad_id: newSq.id, squad_code: newSq.squad_code, status: 'pending_payment' }], error: null };
      }
      return { data: null, error: null };
    },
    storage: {
      from() {
        return {
          async upload() { return { error: null }; },
        };
      },
    },
  };
}

test('SEC-06: verifyRegistrationToken enforces signature, squadId binding, and expiry', () => {
  const tok = issueRegistrationToken('sq-123');
  assert.ok(tok);
  assert.equal(verifyRegistrationToken(tok, 'sq-123').ok, true);

  const wrongSquad = verifyRegistrationToken(tok, 'sq-other');
  assert.equal(wrongSquad.ok, false);
  if (!wrongSquad.ok) assert.equal(wrongSquad.status, 403);

  const tampered = `${tok.slice(0, -1)}x`;
  const badSig = verifyRegistrationToken(tampered, 'sq-123');
  assert.equal(badSig.ok, false);
  if (!badSig.ok) assert.equal(badSig.status, 401);

  const expired = verifyRegistrationToken(tok, 'sq-123', Date.now() + 3 * 60 * 60 * 1000);
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.status, 401);
});

test('SEC-06: upload-proofs and manual-claim enforce token while preserving resume, retry-payment, CORS, and 30m/24h holds', async () => {
  const mock = createSec06MockSupabase();
  let orderCounter = 1;
  const mockRazorpay = {
    orders: {
      async create() {
        return { id: `order_sec06_${orderCounter++}`, amount: 14900, currency: 'INR' };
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
    // 1. Register squad -> receives registrationToken + 30m initial hold
    const regPayload = {
      squad_name: 'Token Squad',
      captain_name: 'Captain Token',
      captain_phone: '9876543210',
      captain_whatsapp: '9876543210',
      captain_email: 'token@example.com',
      players: [
        { ign: 'T1', ff_uid: '50000001', role: 'player' },
        { ign: 'T2', ff_uid: '50000002', role: 'player' },
        { ign: 'T3', ff_uid: '50000003', role: 'player' },
        { ign: 'T4', ff_uid: '50000004', role: 'player' },
      ],
    };

    const regRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify(regPayload),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as { squadId: string; registrationToken: string };
    assert.ok(regJson.registrationToken);

    // 2. Upload without token MUST fail (401), with wrong squad token MUST fail (403)
    const noTokForm = new FormData();
    noTokForm.append('squadId', regJson.squadId);
    noTokForm.append('proof_50000001', new Blob([makeValidPng()], { type: 'image/png' }), 'p1.png');
    const noTokRes = await fetch(`${base}/api/players/upload-proofs`, { method: 'POST', body: noTokForm });
    assert.equal(noTokRes.status, 401);

    const wrongTokForm = new FormData();
    wrongTokForm.append('squadId', regJson.squadId);
    wrongTokForm.append('registrationToken', issueRegistrationToken('other-squad-id')!);
    wrongTokForm.append('proof_50000001', new Blob([makeValidPng()], { type: 'image/png' }), 'p1.png');
    const wrongTokRes = await fetch(`${base}/api/players/upload-proofs`, { method: 'POST', body: wrongTokForm });
    assert.equal(wrongTokRes.status, 403);

    // 3. Valid upload with registrationToken in FormData (cross-origin CORS style) succeeds
    const validForm = new FormData();
    validForm.append('squadId', regJson.squadId);
    validForm.append('registrationToken', regJson.registrationToken);
    for (let i = 1; i <= 4; i++) {
      validForm.append(`proof_5000000${i}`, new Blob([makeValidPng()], { type: 'image/png' }), `p${i}.png`);
    }
    const upRes = await fetch(`${base}/api/players/upload-proofs`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
      body: validForm,
    });
    assert.equal(upRes.status, 200);
    assert.equal(upRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    // 4. Create order -> extends hold to 24h; retry-payment reuses same order
    const ord1 = await fetch(`${base}/api/payment/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadId: regJson.squadId }),
    });
    assert.equal(ord1.status, 200);
    const ord1Json = (await ord1.json()) as { orderId: string };

    const holdAfterOrder = new Date(String(mock.squads[0].expires_at)).getTime();
    assert.ok(holdAfterOrder >= Date.now() + 23 * 60 * 60 * 1000, '24h grace hold preserved');

    const ord2 = await fetch(`${base}/api/payment/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadId: regJson.squadId }),
    });
    assert.equal(ord2.status, 200);
    const ord2Json = (await ord2.json()) as { orderId: string };
    assert.equal(ord2Json.orderId, ord1Json.orderId);

    // 5. Simulate page reload & resume -> returns fresh registrationToken and preserves 24h hold
    const resumeRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    assert.equal(resumeRes.status, 201);
    const resumeJson = (await resumeRes.json()) as { squadId: string; registrationToken: string };
    assert.equal(resumeJson.squadId, regJson.squadId);
    assert.ok(resumeJson.registrationToken);
    assert.ok(new Date(String(mock.squads[0].expires_at)).getTime() >= Date.now() + 23 * 60 * 60 * 1000);

    // 6. Manual claim rejects missing token (401) and accepts valid resumed token (200)
    const badClaim = await fetch(`${base}/api/register/manual-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadId: resumeJson.squadId }),
    });
    assert.equal(badClaim.status, 401);

    const okClaim = await fetch(`${base}/api/register/manual-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: resumeJson.squadId,
        registrationToken: resumeJson.registrationToken,
      }),
    });
    assert.equal(okClaim.status, 200);
  } finally {
    server.close();
  }
});
