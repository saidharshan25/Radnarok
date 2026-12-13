#!/usr/bin/env node
/**
 * Real-backend + real-Supabase E2E smoke script for the UPI QR payment flow.
 *
 * SAFETY GUARD:
 * - Never run against your live production site or live tournament database.
 * - Requires E2E_CONFIRM_TEST_PROJECT=1 and refuses production hostnames.
 * - Uses fake data marked is_test = true across squads, players, and payments.
 * - Tracks every created record ID and deletes only those recorded IDs (and any
 *   test Auth user provisioned during the run) inside the finally cleanup block.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';

/**
 * Add any live production frontend, backend, or Supabase hostnames here so this
 * script refuses to run against production even if credentials are loaded.
 */
const PRODUCTION_HOSTS = [
  'tournament.velomvisuals.com',
  'www.tournament.velomvisuals.com',
  'ragnarok-api.onrender.com',
  'cxtveavneuoylmvyqtpw.supabase.co',
];

function loadEnvFileIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFileIfPresent(path.resolve(process.cwd(), '.env'));
loadEnvFileIfPresent(path.resolve(process.cwd(), 'server', '.env'));

function requireEnv(name) {
  const val = (process.env[name] ?? '').trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

function assertNotProductionUrl(rawUrl, label) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL for ${label}: ${rawUrl}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (PRODUCTION_HOSTS.some((prodHost) => host === prodHost.toLowerCase())) {
    throw new Error(
      `Refusing to run: ${label} hostname "${host}" is in PRODUCTION_HOSTS.`
    );
  }
}

function randomDigits(len) {
  let out = '';
  while (out.length < len) {
    out += String(crypto.randomInt(0, 10));
  }
  return out;
}

async function apiJson(baseUrl, route, init = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function main() {
  if (process.env.E2E_CONFIRM_TEST_PROJECT !== '1') {
    throw new Error(
      'Refusing to run: set E2E_CONFIRM_TEST_PROJECT=1 after verifying SUPABASE_URL and E2E_API_URL point to a TEST/staging environment (never production).'
    );
  }

  const apiBase = requireEnv('E2E_API_URL').replace(/\/+$/, '');
  const supabaseUrl = requireEnv('SUPABASE_URL').replace(/\/+$/, '');
  const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!anonKey) {
    throw new Error('Missing SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_PUBLISHABLE_KEY.');
  }

  const adminEmail = requireEnv('E2E_ADMIN_EMAIL').toLowerCase();
  const adminPassword = requireEnv('E2E_ADMIN_PASSWORD');

  assertNotProductionUrl(apiBase, 'E2E_API_URL');
  assertNotProductionUrl(supabaseUrl, 'SUPABASE_URL');

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const runSuffix = randomDigits(6);
  const createdSquadIds = [];
  const createdPlayerIds = [];
  const createdPaymentIds = [];
  const createdAuthUserIds = [];
  const testEmails = new Set();

  const markPlayersTest = async (squadId) => {
    const { data: rows } = await supabase
      .from('players')
      .update({ is_test: true })
      .eq('squad_id', squadId)
      .select('id');
    for (const r of rows ?? []) {
      if (r.id) createdPlayerIds.push(r.id);
    }
  };

  try {
    console.log(`Starting real-Supabase UPI E2E check against ${apiBase} (run ${runSuffix})...`);

    // 0. Authenticate TEST admin account & verify admin role
    const authRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    const authJson = await authRes.json();
    assert.equal(authRes.status, 200, `Test admin login failed: ${JSON.stringify(authJson)}`);
    assert.equal(
      authJson?.user?.app_metadata?.role,
      'admin',
      'E2E_ADMIN_EMAIL must have app_metadata.role === "admin"'
    );
    const adminJwt = authJson.access_token;

    // 1. Register Squad A (fake test data)
    const sqACapEmail = `e2e-cap-a-${runSuffix}@example.com`;
    testEmails.add(sqACapEmail);
    const sqACapPhone = `9000${runSuffix.slice(0, 6)}`;
    const sqA = {
      squad_name: `E2E Test Alpha ${runSuffix}`,
      captain_name: 'E2E Captain Alpha',
      captain_phone: sqACapPhone,
      captain_whatsapp: sqACapPhone,
      captain_email: sqACapEmail,
      consent: true,
      players: [
        { name: 'Test Player A1', mobile: sqACapPhone, email: `e2e-a1-${runSuffix}@example.com`, role: 'player' },
        { name: 'Test Player A2', mobile: `9001${runSuffix.slice(0, 6)}`, email: `e2e-a2-${runSuffix}@example.com`, role: 'player' },
        { name: 'Test Player A3', mobile: `9002${runSuffix.slice(0, 6)}`, email: `e2e-a3-${runSuffix}@example.com`, role: 'player' },
        { name: 'Test Player A4', mobile: `9003${runSuffix.slice(0, 6)}`, email: `e2e-a4-${runSuffix}@example.com`, role: 'player' },
      ],
    };

    const regA = await apiJson(apiBase, '/api/register', {
      method: 'POST',
      body: JSON.stringify(sqA),
    });
    assert.equal(regA.status, 201, `Register A failed: ${JSON.stringify(regA.json)}`);
    assert.ok(regA.json?.squadCode?.startsWith('RGN-'));
    createdSquadIds.push(regA.json.squadId);
    await supabase.from('squads').update({ is_test: true }).eq('id', regA.json.squadId);
    await markPlayersTest(regA.json.squadId);

    // 2. Submit UTR for Squad A
    const utrA = `99${randomDigits(10)}`;
    const subA = await apiJson(apiBase, '/api/payment/submit-utr', {
      method: 'POST',
      body: JSON.stringify({
        squadId: regA.json.squadId,
        registrationToken: regA.json.registrationToken,
        utr: ` ${utrA.slice(0, 4)} ${utrA.slice(4, 8)} ${utrA.slice(8)} `,
        payerNote: 'E2E Test Payer A',
      }),
    });
    assert.equal(subA.status, 201, `Submit UTR A failed: ${JSON.stringify(subA.json)}`);
    assert.equal(subA.json?.manualPaymentStatus, 'under_review');
    createdPaymentIds.push(subA.json.paymentId);
    await supabase.from('payments').update({ is_test: true }).eq('id', subA.json.paymentId);

    // 3. Register Squad B & test duplicate UTR rejection (409)
    const sqBCapEmail = `e2e-cap-b-${runSuffix}@example.com`;
    testEmails.add(sqBCapEmail);
    const sqBCapPhone = `9004${runSuffix.slice(0, 6)}`;
    const sqB = {
      squad_name: `E2E Test Beta ${runSuffix}`,
      captain_name: 'E2E Captain Beta',
      captain_phone: sqBCapPhone,
      captain_whatsapp: sqBCapPhone,
      captain_email: sqBCapEmail,
      consent: true,
      players: [
        { name: 'Test Player B1', mobile: sqBCapPhone, email: `e2e-b1-${runSuffix}@example.com`, role: 'player' },
        { name: 'Test Player B2', mobile: `9005${runSuffix.slice(0, 6)}`, email: `e2e-b2-${runSuffix}@example.com`, role: 'player' },
        { name: 'Test Player B3', mobile: `9006${runSuffix.slice(0, 6)}`, email: `e2e-b3-${runSuffix}@example.com`, role: 'player' },
        { name: 'Test Player B4', mobile: `9007${runSuffix.slice(0, 6)}`, email: `e2e-b4-${runSuffix}@example.com`, role: 'player' },
      ],
    };

    const regB = await apiJson(apiBase, '/api/register', {
      method: 'POST',
      body: JSON.stringify(sqB),
    });
    assert.equal(regB.status, 201, `Register B failed: ${JSON.stringify(regB.json)}`);
    createdSquadIds.push(regB.json.squadId);
    await supabase.from('squads').update({ is_test: true }).eq('id', regB.json.squadId);
    await markPlayersTest(regB.json.squadId);

    const dupUtr = await apiJson(apiBase, '/api/payment/submit-utr', {
      method: 'POST',
      body: JSON.stringify({
        squadId: regB.json.squadId,
        registrationToken: regB.json.registrationToken,
        utr: utrA,
      }),
    });
    assert.equal(dupUtr.status, 409);
    assert.equal(dupUtr.json?.error, 'This transaction ID is already used by another squad');

    // Submit valid unique UTR for Squad B
    const utrB = `98${randomDigits(10)}`;
    const subB = await apiJson(apiBase, '/api/payment/submit-utr', {
      method: 'POST',
      body: JSON.stringify({
        squadId: regB.json.squadId,
        registrationToken: regB.json.registrationToken,
        utr: utrB,
      }),
    });
    assert.equal(subB.status, 201);
    createdPaymentIds.push(subB.json.paymentId);
    await supabase.from('payments').update({ is_test: true }).eq('id', subB.json.paymentId);

    // 4. Admin lists pending payments & sees both A and B
    const adminHeaders = { Authorization: `Bearer ${adminJwt}` };
    const listRes = await apiJson(apiBase, '/api/admin/payments', { headers: adminHeaders });
    assert.equal(listRes.status, 200);
    const pendingIds = new Set((listRes.json?.pending ?? []).map((p) => p.id));
    assert.ok(pendingIds.has(subA.json.paymentId));
    assert.ok(pendingIds.has(subB.json.paymentId));

    // 5. Admin confirms Squad A
    const confirmA = await apiJson(
      apiBase,
      `/api/admin/payments/${subA.json.paymentId}/confirm`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ amount_received: 149 }),
      }
    );
    assert.equal(confirmA.status, 200, `Confirm A failed: ${JSON.stringify(confirmA.json)}`);
    assert.equal(confirmA.json?.squad?.status, 'confirmed');
    if (confirmA.json?.squad?.captain_auth_user_id) {
      createdAuthUserIds.push(confirmA.json.squad.captain_auth_user_id);
    }

    // 6. Admin rejects Squad B with reason -> lookup shows reason -> resubmit succeeds
    const rejectB = await apiJson(
      apiBase,
      `/api/admin/payments/${subB.json.paymentId}/reject`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ reason: 'E2E test rejection reason' }),
      }
    );
    assert.equal(rejectB.status, 200, `Reject B failed: ${JSON.stringify(rejectB.json)}`);

    const lookupB = await apiJson(apiBase, '/api/status/lookup', {
      method: 'POST',
      body: JSON.stringify({ squadCode: regB.json.squadCode, phone: sqBCapPhone }),
    });
    assert.equal(lookupB.status, 200);
    assert.equal(lookupB.json?.manualPaymentStatus, 'rejected');
    assert.equal(lookupB.json?.rejectReason, 'E2E test rejection reason');
    assert.ok(lookupB.json?.registrationToken);

    const utrB2 = `97${randomDigits(10)}`;
    const resubB = await apiJson(apiBase, '/api/payment/submit-utr', {
      method: 'POST',
      body: JSON.stringify({
        squadId: lookupB.json.squadId,
        registrationToken: lookupB.json.registrationToken,
        utr: utrB2,
      }),
    });
    assert.equal(resubB.status, 201);
    createdPaymentIds.push(resubB.json.paymentId);
    await supabase.from('payments').update({ is_test: true }).eq('id', resubB.json.paymentId);

    console.log('Real-Supabase UPI E2E passed all checks!');
  } finally {
    const deleted = {
      orphan_payments: [],
      payments: [],
      players: [],
      squads: [],
      auth_users: [],
    };

    if (createdSquadIds.length > 0) {
      const { data: orphanRows } = await supabase
        .from('orphan_payments')
        .select('id')
        .in('squad_id', createdSquadIds);
      const orphanIds = (orphanRows ?? []).map((r) => r.id).filter(Boolean);
      if (orphanIds.length > 0) {
        await supabase.from('orphan_payments').delete().in('id', orphanIds);
        deleted.orphan_payments = orphanIds;
      }

      if (createdPaymentIds.length > 0) {
        await supabase.from('payments').delete().in('id', createdPaymentIds);
        deleted.payments = [...createdPaymentIds];
      }

      if (createdPlayerIds.length > 0) {
        await supabase.from('players').delete().in('id', createdPlayerIds);
        deleted.players = [...createdPlayerIds];
      }

      await supabase.from('squads').delete().in('id', createdSquadIds);
      deleted.squads = [...createdSquadIds];
    }

    // Remove any Auth users provisioned during this test run (by tracked ID or matching test email)
    try {
      const targetUserIds = new Set(createdAuthUserIds);
      const { data: usersData } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const u of usersData?.users ?? []) {
        if (u.email && testEmails.has(u.email.toLowerCase())) {
          targetUserIds.add(u.id);
        }
      }
      for (const uid of targetUserIds) {
        await supabase.auth.admin.deleteUser(uid);
        deleted.auth_users.push(uid);
      }
    } catch (cleanupAuthErr) {
      console.warn('Auth user cleanup warning:', cleanupAuthErr);
    }

    console.log('E2E cleanup complete. Deleted IDs:', JSON.stringify(deleted, null, 2));
  }
}

main().catch((err) => {
  console.error('E2E script failed:', err);
  process.exit(1);
});
