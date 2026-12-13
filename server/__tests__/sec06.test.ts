import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createApp } from '../app.js';
import { issueRegistrationToken, verifyRegistrationToken } from '../lib/registrationToken.js';

function createSec06MockSupabase() {
  const settings = { id: 1, registration_open: true, max_squads: 32 };
  const squads: Array<Record<string, unknown>> = [];
  const players: Array<Record<string, unknown>> = [];
  const payments: Array<Record<string, unknown>> = [];
  const orphanPayments: Array<Record<string, unknown>> = [];
  let seq = 1;

  const uuidFor = (n: number) =>
    `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;

  return {
    settings,
    squads,
    players,
    payments,
    orphanPayments,
    auth: {
      async getUser(token?: string) {
        if (token === 'admin-jwt') {
          return {
            data: { user: { id: 'admin-1', email: 'organizer@velomvisuals.com', app_metadata: { role: 'admin' } } },
            error: null,
          };
        }
        if (token === 'captain-jwt') {
          return {
            data: { user: { id: 'cap-1', email: 'cap@example.com', app_metadata: {} } },
            error: null,
          };
        }
        return { data: { user: null }, error: { message: 'Invalid token' } };
      },
      admin: {
        async createUser() {
          return { data: { user: { id: 'auth-test-1' } }, error: null };
        },
      },
    },
    from(table: string) {
      let op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
      let payload: unknown = null;
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let wantHead = false;
      let wantCount = false;

      const exec = (): { data: unknown; error: unknown; count?: number | null } => {
        if (table === 'settings') {
          return { data: settings, error: null };
        }
        const rows =
          table === 'squads'
            ? squads
            : table === 'players'
              ? players
              : table === 'payments'
                ? payments
                : table === 'orphan_payments'
                  ? orphanPayments
                  : [];

        if (op === 'upsert') {
          const item = { id: uuidFor(seq++), resolved: false, created_at: new Date().toISOString(), ...(payload as Record<string, unknown>) };
          rows.push(item);
          return { data: item, error: null };
        }
        if (op === 'insert') {
          const raw = payload as Record<string, unknown>;
          if (table === 'payments' && raw.utr) {
            const dup = payments.find(
              (p) => String(p.utr ?? '').toLowerCase() === String(raw.utr).toLowerCase()
            );
            if (dup) {
              return { data: null, error: { code: '23505', message: 'duplicate utr', details: '' } };
            }
          }
          const item = { id: uuidFor(seq++), created_at: new Date().toISOString(), ...raw };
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
        upsert(p: unknown) { op = 'upsert'; payload = p; return builder; },
        eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return builder; },
        neq(c: string, v: unknown) { filters.push((r) => r[c] !== v); return builder; },
        limit() { return builder; },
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
        const expiryMin = Number(params.p_expiry_minutes ?? 2880);
        const existing = squads.find(
          (s) => s.status === 'pending_payment' && s.captain_phone === phone && String(s.squad_name).toLowerCase() === sqName
        );
        if (existing) {
          const nextExp = new Date(Math.max(new Date(String(existing.expires_at)).getTime(), Date.now() + expiryMin * 60_000)).toISOString();
          existing.expires_at = nextExp;
          return { data: [{ squad_id: existing.id, squad_code: existing.squad_code, status: 'pending_payment' }], error: null };
        }
        const newSq = {
          id: uuidFor(seq++),
          squad_code: params.p_squad_code,
          squad_name: params.p_squad_name,
          captain_name: params.p_captain_name,
          captain_phone: phone,
          captain_email: params.p_captain_email,
          status: 'pending_payment',
          manual_payment_status: 'none',
          expires_at: new Date(Date.now() + expiryMin * 60_000).toISOString(),
        };
        squads.push(newSq);
        for (const p of (params.p_players as Array<{ name: string; mobile: string; email: string; role: string }>)) {
          players.push({
            id: `pl-${seq++}`,
            squad_id: newSq.id,
            player_name: p.name,
            player_phone: p.mobile,
            player_email: p.email,
            role: p.role,
          });
        }
        return { data: [{ squad_id: newSq.id, squad_code: newSq.squad_code, status: 'pending_payment' }], error: null };
      }
      return { data: null, error: { code: 'PGRST202', message: 'Missing test RPC' } };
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

test('SEC-06: submit-utr, duplicate UTR, amount mismatch, confirm/reject idempotency, admin-only access, and removed Razorpay routes', async () => {
  const mock = createSec06MockSupabase();
  const app = createApp({
    supabaseClient: mock as unknown as SupabaseClient,
  });
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 0. Removed Razorpay & manual-claim routes return 404 JSON
    for (const url of [
      '/api/payment/create-order',
      '/api/payment/verify',
      '/api/payment/webhook',
      '/api/register/manual-claim',
    ]) {
      const r404 = await fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(r404.status, 404, `${url} should return 404`);
    }

    // 1. Register two squads -> both receive RGN- code, registrationToken, and 48h hold
    const reg1Payload = {
      squad_name: 'Token Squad',
      captain_name: 'Captain Token',
      captain_phone: '9876543210',
      captain_whatsapp: '9876543210',
      captain_email: 'token@example.com',
      consent: true,
      players: [
        { name: 'Token One', mobile: '9500000001', email: 't1@example.com', role: 'player' },
        { name: 'Token Two', mobile: '9500000002', email: 't2@example.com', role: 'player' },
        { name: 'Token Three', mobile: '9500000003', email: 't3@example.com', role: 'player' },
        { name: 'Token Four', mobile: '9500000004', email: 't4@example.com', role: 'player' },
      ],
    };

    const regRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify(reg1Payload),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as { squadId: string; squadCode: string; registrationToken: string; paymentMode: string };
    assert.ok(regJson.registrationToken);
    assert.ok(regJson.squadCode.startsWith('RGN-'));
    assert.equal(regJson.paymentMode, 'upi_qr');
    assert.ok(new Date(String(mock.squads[0].expires_at)).getTime() >= Date.now() + 47 * 60 * 60 * 1000);

    // Register second squad
    const reg2Res = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squad_name: 'Second Squad',
        captain_name: 'Captain Two',
        captain_phone: '9876500000',
        captain_whatsapp: '9876500000',
        captain_email: 'two@example.com',
        consent: true,
        players: [
          { name: 'Two One', mobile: '9500000011', email: 's1@example.com', role: 'player' },
          { name: 'Two Two', mobile: '9500000012', email: 's2@example.com', role: 'player' },
          { name: 'Two Three', mobile: '9500000013', email: 's3@example.com', role: 'player' },
          { name: 'Two Four', mobile: '9500000014', email: 's4@example.com', role: 'player' },
        ],
      }),
    });
    assert.equal(reg2Res.status, 201);
    const reg2Json = (await reg2Res.json()) as { squadId: string; squadCode: string; registrationToken: string };

    // 2. Resume squad 1 returns fresh registrationToken
    const resumeRes = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify(reg1Payload),
    });
    assert.equal(resumeRes.status, 201);
    assert.equal(resumeRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const resumeJson = (await resumeRes.json()) as { squadId: string; registrationToken: string };
    assert.equal(resumeJson.squadId, regJson.squadId);

    // 3. submit-utr enforces token & 12-digit UTR format
    const noTok = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadId: resumeJson.squadId, utr: '412345678901' }),
    });
    assert.equal(noTok.status, 401);

    const wrongTok = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: resumeJson.squadId,
        registrationToken: issueRegistrationToken('11111111-1111-4111-8111-999999999999'),
        utr: '412345678901',
      }),
    });
    assert.equal(wrongTok.status, 403);

    for (const badUtr of ['12345', '41234567890A', '4123456789012']) {
      const badUtrRes = await fetch(`${base}/api/payment/submit-utr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          squadId: resumeJson.squadId,
          registrationToken: resumeJson.registrationToken,
          utr: badUtr,
        }),
      });
      assert.equal(badUtrRes.status, 400, `Bad UTR "${badUtr}" must be rejected`);
    }

    // Valid UTR with spaces gets trimmed and accepted
    const okUtr = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: resumeJson.squadId,
        registrationToken: resumeJson.registrationToken,
        utr: ' 4123 4567 8901 ',
        payerNote: 'Ravi GPay',
      }),
    });
    assert.equal(okUtr.status, 201);
    const okUtrJson = (await okUtr.json()) as { paymentId: string; manualPaymentStatus: string };
    assert.equal(okUtrJson.manualPaymentStatus, 'under_review');
    assert.equal(mock.payments[0].utr, '412345678901');
    assert.equal(mock.payments[0].payment_method, 'upi_qr');

    // Duplicate UTR on second squad must be rejected with clear message
    const dupUtrRes = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: reg2Json.squadId,
        registrationToken: reg2Json.registrationToken,
        utr: '412345678901',
      }),
    });
    assert.equal(dupUtrRes.status, 409);
    const dupUtrJson = (await dupUtrRes.json()) as { error: string };
    assert.equal(dupUtrJson.error, 'This transaction ID is already used by another squad');

    // Second squad submits its own valid UTR
    const ok2Utr = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: reg2Json.squadId,
        registrationToken: reg2Json.registrationToken,
        utr: '498765432100',
      }),
    });
    assert.equal(ok2Utr.status, 201);
    const ok2Json = (await ok2Utr.json()) as { paymentId: string };

    // 4. Admin-only access checks
    for (const [method, url] of [
      ['GET', '/api/admin/payments'],
      ['POST', `/api/admin/payments/${okUtrJson.paymentId}/confirm`],
      ['POST', `/api/admin/payments/${okUtrJson.paymentId}/reject`],
    ] as const) {
      const noAuth = await fetch(`${base}${url}`, { method, headers: { 'Content-Type': 'application/json' } });
      assert.equal(noAuth.status, 401);
      const nonAdmin = await fetch(`${base}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer captain-jwt' },
      });
      assert.equal(nonAdmin.status, 403);
    }

    const adminHeaders = { 'Content-Type': 'application/json', Authorization: 'Bearer admin-jwt' };

    // 5. GET /api/admin/payments lists pending payments
    const listRes = await fetch(`${base}/api/admin/payments`, { headers: adminHeaders });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { pending: Array<{ id: string }>; payments: Array<{ id: string }> };
    assert.equal(listJson.pending.length, 2);

    // 6. Amount mismatch requires Confirm anyway + written note
    const mismatchBlocked = await fetch(`${base}/api/admin/payments/${okUtrJson.paymentId}/confirm`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ amount_received: 100 }),
    });
    assert.equal(mismatchBlocked.status, 400);
    const mismatchJson = (await mismatchBlocked.json()) as { amountMismatch?: boolean };
    assert.equal(mismatchJson.amountMismatch, true);

    const mismatchNoNote = await fetch(`${base}/api/admin/payments/${okUtrJson.paymentId}/confirm`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ amount_received: 100, confirm_anyway: true, note: '' }),
    });
    assert.equal(mismatchNoNote.status, 400);

    const mismatchOk = await fetch(`${base}/api/admin/payments/${okUtrJson.paymentId}/confirm`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ amount_received: 100, confirm_anyway: true, note: 'Paid ₹49 cash remainder' }),
    });
    assert.equal(mismatchOk.status, 200);
    assert.equal(mock.payments[0].confirmed_by, 'organizer@velomvisuals.com');
    assert.ok(mock.payments[0].confirmed_at);
    assert.equal(mock.payments[0].amount_received, 100);

    // Confirm idempotency
    const confirmReplay = await fetch(`${base}/api/admin/payments/${okUtrJson.paymentId}/confirm`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ amount_received: 149 }),
    });
    assert.equal(confirmReplay.status, 200);
    const confirmReplayJson = (await confirmReplay.json()) as { idempotent?: boolean };
    assert.equal(confirmReplayJson.idempotent, true);

    // 7. Reject requires reason, is idempotent, and captain can lookup + resubmit new UTR
    const badReject = await fetch(`${base}/api/admin/payments/${ok2Json.paymentId}/reject`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ reason: '' }),
    });
    assert.equal(badReject.status, 400);

    const okReject = await fetch(`${base}/api/admin/payments/${ok2Json.paymentId}/reject`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ reason: 'UTR not found in bank statement' }),
    });
    assert.equal(okReject.status, 200);
    assert.equal(mock.payments[1].reject_reason, 'UTR not found in bank statement');
    assert.equal(mock.payments[1].confirmed_by, 'organizer@velomvisuals.com');
    assert.ok(mock.payments[1].confirmed_at);

    const rejectReplay = await fetch(`${base}/api/admin/payments/${ok2Json.paymentId}/reject`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ reason: 'Different reason ignored on replay' }),
    });
    assert.equal(rejectReplay.status, 200);
    const rejectReplayJson = (await rejectReplay.json()) as { idempotent?: boolean };
    assert.equal(rejectReplayJson.idempotent, true);

    // Status lookup returns rejectReason + fresh registrationToken (never utr)
    const lookupRes = await fetch(`${base}/api/status/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ squadCode: reg2Json.squadCode, phone: '9876500000' }),
    });
    assert.equal(lookupRes.status, 200);
    const lookupJson = (await lookupRes.json()) as {
      manualPaymentStatus: string;
      rejectReason?: string | null;
      squadId?: string;
      registrationToken?: string;
    };
    assert.equal(lookupJson.manualPaymentStatus, 'rejected');
    assert.equal(lookupJson.rejectReason, 'UTR not found in bank statement');
    assert.ok(lookupJson.squadId && lookupJson.registrationToken);

    const resubmit = await fetch(`${base}/api/payment/submit-utr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        squadId: lookupJson.squadId,
        registrationToken: lookupJson.registrationToken,
        utr: '499988887777',
      }),
    });
    assert.equal(resubmit.status, 201);
  } finally {
    server.close();
  }
});
