import './load-env.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import Razorpay from 'razorpay';
import type { SupabaseClient } from '@supabase/supabase-js';
import { issueRegistrationToken, verifyRegistrationToken } from './lib/registrationToken.js';
import { getSupabaseServiceClient } from './lib/supabase.js';

const ENTRY_FEE_PAISE = 14900; // ₹149 server-enforced
const ORDER_GRACE_MS = 24 * 60 * 60 * 1000; // 24-hour grace hold for unfinished Razorpay orders
const PROTECTED_PAYMENT_STATUSES = ['created', 'authorized', 'captured', 'paid'] as const;
const NO_SLOT_ORPHAN_REASON = 'paid, no slot (capacity full)';
const NO_SLOT_PLAYER_MESSAGE = 'Slots filled while you were paying, we will refund you.';
const REGISTRATION_DEADLINE_ISO = '2026-12-18T23:59:00+05:30';
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PRODUCTION_DOMAIN = 'https://ragnarok.velomvisuals.com';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SQUAD_STATUS_SET = new Set(['pending_payment', 'confirmed', 'cancelled', 'disqualified']);
const MATCH_STATUS_SET = new Set(['scheduled', 'live', 'completed']);
const ANNOUNCEMENT_TAG_SET = new Set(['INFO', 'URGENT', 'MATCH', 'RESULT']);
const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

function requireUuidParam(raw: unknown, res: Response, label = 'identifier'): string | null {
  const val = String(raw ?? '').trim();
  if (!UUID_RE.test(val)) {
    res.status(400).json({ error: `Invalid ${label} format.` });
    return null;
  }
  return val;
}

export function validateStreamUrl(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  const trimmed = String(raw).trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Stream URL must use HTTPS and point to youtube.com, youtu.be, or youtube-nocookie.com.',
    };
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      error: 'Stream URL must use HTTPS and point to youtube.com, youtu.be, or youtube-nocookie.com.',
    };
  }
  return { ok: true, value: parsed.toString() };
}

function sanitizeText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PlayerPayload {
  name?: string;
  mobile?: string;
  email?: string;
  role?: 'player' | 'substitute' | string;
}

interface RegisterBody {
  squad_name?: string;
  captain_name?: string;
  captain_phone?: string;
  captain_email?: string;
  captain_whatsapp?: string;
  players?: PlayerPayload[];
  consent?: boolean;
}

function generateCode(prefix: 'RGN' | 'TMP'): string {
  const bytes = crypto.randomBytes(5);
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${suffix}`;
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Normalizes an Indian mobile number (accepts optional +91 / 91 prefix and separators)
 * and validates that it is a 10-digit number starting with 6, 7, 8, or 9.
 */
export function normalizeIndianMobile(raw: string): string | null {
  const stripped = raw.trim().replace(/[\s\-().]/g, '');
  let digits = stripped;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (/^91[6-9]\d{9}$/.test(digits)) {
    digits = digits.slice(2);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/**
 * Masks a 10-digit mobile number for non-admin displays (e.g. 9876543210 -> 98XXXXXX10).
 */
export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return 'XXXXXX';
  return `${digits.slice(0, 2)}${'X'.repeat(Math.max(2, digits.length - 4))}${digits.slice(-2)}`;
}

function isDeadlinePassed(): boolean {
  return Date.now() > new Date(REGISTRATION_DEADLINE_ISO).getTime();
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getRazorpayClient(): Razorpay | null {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

interface ValidatedPlayer {
  name: string;
  mobile: string;
  email: string;
  role: 'player' | 'substitute';
}

interface ValidatedRegistration {
  squad_name: string;
  captain_name: string;
  captain_phone: string;
  captain_email: string;
  captain_whatsapp: string;
  players: ValidatedPlayer[];
}

function validateRegisterInput(
  body: RegisterBody
): { ok: true; data: ValidatedRegistration } | { ok: false; error: string } {
  const squadName = sanitizeText(body.squad_name ?? '');
  if (squadName.length < 2 || squadName.length > 40) {
    return { ok: false, error: 'Squad name must be between 2 and 40 characters.' };
  }

  const captainName = sanitizeText(body.captain_name ?? '');
  if (captainName.length < 2 || captainName.length > 60) {
    return { ok: false, error: 'Captain name must be between 2 and 60 characters.' };
  }

  const captainPhone = normalizePhone(body.captain_phone ?? '');
  if (!/^\d{10,15}$/.test(captainPhone)) {
    return { ok: false, error: 'Captain phone number must be 10 to 15 digits.' };
  }

  const captainEmail = sanitizeText(body.captain_email ?? '').toLowerCase();
  if (!EMAIL_RE.test(captainEmail)) {
    return { ok: false, error: 'Enter a valid captain email address.' };
  }

  const captainWhatsapp = normalizePhone(body.captain_whatsapp ?? '');
  if (!/^\d{10,15}$/.test(captainWhatsapp)) {
    return { ok: false, error: 'Captain WhatsApp number must be 10 to 15 digits.' };
  }

  if (!Array.isArray(body.players)) {
    return { ok: false, error: 'Players list is required.' };
  }

  const normalizedPlayers: ValidatedPlayer[] = [];
  const seenMobiles = new Set<string>();
  const seenEmails = new Set<string>();

  for (let i = 0; i < body.players.length; i++) {
    const p = body.players[i];
    const role = p?.role === 'substitute' ? 'substitute' : 'player';
    const label = role === 'substitute' ? 'Substitute' : `Player ${i + 1}`;
    const name = sanitizeText(p?.name ?? '');
    const rawMobile = String(p?.mobile ?? '').trim();
    const email = sanitizeText(p?.email ?? '').toLowerCase();

    if (role === 'substitute' && !name && !rawMobile && !email) {
      continue;
    }

    if (role === 'substitute' && (!name || !rawMobile || !email)) {
      return {
        ok: false,
        error: 'Substitute: if any field is filled, full name, mobile number, and email are all required.',
      };
    }

    if (name.length < 2 || name.length > 60) {
      return { ok: false, error: `${label} full name must be 2 to 60 characters.` };
    }

    const mobile = normalizeIndianMobile(rawMobile);
    if (!mobile) {
      return {
        ok: false,
        error: `${label}: Enter a valid 10-digit Indian mobile number starting with 6–9.`,
      };
    }

    if (!EMAIL_RE.test(email) || email.length > 254) {
      return { ok: false, error: `${label}: Enter a valid email address.` };
    }

    if (seenMobiles.has(mobile)) {
      return {
        ok: false,
        error: `Duplicate mobile number (${maskMobile(mobile)}) inside the same squad.`,
      };
    }
    seenMobiles.add(mobile);

    if (seenEmails.has(email)) {
      return {
        ok: false,
        error: `Duplicate email address (${email}) inside the same squad.`,
      };
    }
    seenEmails.add(email);

    normalizedPlayers.push({ name, mobile, email, role });
  }

  const mainPlayers = normalizedPlayers.filter((p) => p.role === 'player');
  const subs = normalizedPlayers.filter((p) => p.role === 'substitute');

  if (mainPlayers.length !== 4) {
    return { ok: false, error: 'Exactly 4 main players (role: "player") are required.' };
  }
  if (subs.length > 1) {
    return { ok: false, error: 'At most 1 substitute player is allowed.' };
  }

  if (body.consent !== true) {
    return {
      ok: false,
      error:
        'Please confirm you have permission from each player to share their name, mobile number, and email.',
    };
  }

  return {
    ok: true,
    data: {
      squad_name: squadName,
      captain_name: captainName,
      captain_phone: captainPhone,
      captain_email: captainEmail,
      captain_whatsapp: captainWhatsapp,
      players: normalizedPlayers,
    },
  };
}

interface SupabaseLikeError {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}

function logSupabaseError(step: string, err: unknown): void {
  const e = (err ?? {}) as SupabaseLikeError;
  console.error(`[SUPABASE ERROR] step="${step}"`, {
    message: e.message ?? String(err),
    code: e.code ?? null,
    details: e.details ?? null,
    hint: e.hint ?? null,
  });
}

function mapRegistrationError(err: unknown): { status: number; error: string } {
  const e = (err ?? {}) as SupabaseLikeError;
  const msg = e.message ?? '';
  const details = e.details ?? '';
  const combined = `${msg} ${details}`.toLowerCase();

  if (msg.includes('DUPLICATE_SQUAD_NAME')) {
    return { status: 409, error: 'This squad name is already taken' };
  }
  if (msg.includes('DUPLICATE_PHONE')) {
    return { status: 409, error: 'This phone number is already registered' };
  }
  if (msg.includes('DUPLICATE_EMAIL')) {
    return {
      status: 409,
      error: 'This email is already the captain of another squad. Use a different email.',
    };
  }
  if (msg.includes('DUPLICATE_PLAYER_MOBILE:')) {
    const mobile = msg.split('DUPLICATE_PLAYER_MOBILE:')[1]?.trim().split(/\s+/)[0] ?? '';
    return {
      status: 409,
      error: mobile
        ? `Mobile ${maskMobile(mobile)} is already registered in another squad`
        : 'Player mobile number is already registered in another squad',
    };
  }
  if (msg.includes('REGISTRATION_PAUSED')) {
    return { status: 403, error: 'Registrations are currently closed by organizers.' };
  }
  if (msg.includes('CAPACITY_FULL')) {
    return { status: 409, error: 'Tournament squad capacity has been reached.' };
  }

  if (e.code === '23505') {
    if (combined.includes('squad_name') || combined.includes('idx_squads_name_ci')) {
      return { status: 409, error: 'This squad name is already taken' };
    }
    if (combined.includes('captain_phone') || combined.includes('idx_squads_phone_active')) {
      return { status: 409, error: 'This phone number is already registered' };
    }
    if (combined.includes('captain_email') || combined.includes('idx_squads_email_active')) {
      return {
        status: 409,
        error: 'This email is already the captain of another squad. Use a different email.',
      };
    }
    if (combined.includes('player_phone')) {
      const phoneMatch = details.match(/\(player_phone\)=\(([^)]+)\)/i);
      const phone = phoneMatch?.[1];
      return {
        status: 409,
        error: phone
          ? `Mobile ${maskMobile(phone)} is already registered in another squad`
          : 'Player mobile number is already registered in another squad',
      };
    }
  }

  return { status: 500, error: 'Registration failed, please try again' };
}

async function findActiveConflictingPlayerMobiles(
  supabase: SupabaseClient,
  mobiles: string[],
  excludeSquadId: string | null
): Promise<{ ok: true; takenMobiles: Set<string> } | { ok: false; error: unknown }> {
  const uniqueMobiles = Array.from(new Set(mobiles.filter(Boolean)));
  if (uniqueMobiles.length === 0) {
    return { ok: true, takenMobiles: new Set() };
  }

  let query = supabase
    .from('players')
    .select('player_phone, squad_id')
    .in('player_phone', uniqueMobiles);

  if (excludeSquadId) {
    query = query.neq('squad_id', excludeSquadId);
  }

  const { data: playerRows, error: playerErr } = await query;
  if (playerErr) {
    return { ok: false, error: playerErr };
  }

  const rows = (playerRows ?? []) as Array<{ player_phone?: string | null; squad_id?: string | null }>;
  if (rows.length === 0) {
    return { ok: true, takenMobiles: new Set() };
  }

  const candidateSquadIds = Array.from(
    new Set(rows.map((r) => r.squad_id).filter((id): id is string => Boolean(id)))
  );
  if (candidateSquadIds.length === 0) {
    return { ok: true, takenMobiles: new Set() };
  }

  const { data: squadRows, error: squadErr } = await supabase
    .from('squads')
    .select('id, status, expires_at, manual_payment_claimed_at, manual_payment_status')
    .in('id', candidateSquadIds);

  if (squadErr) {
    return { ok: false, error: squadErr };
  }

  const nowMs = Date.now();
  const activeSquadIds = new Set<string>();
  const expiredPendingIds: string[] = [];

  for (const sq of (squadRows ?? []) as Array<{
    id: string;
    status: string;
    expires_at?: string | null;
    manual_payment_claimed_at?: string | null;
    manual_payment_status?: string | null;
  }>) {
    if (sq.status === 'confirmed') {
      activeSquadIds.add(sq.id);
      continue;
    }
    if (sq.status === 'pending_payment') {
      const expiresMs = sq.expires_at ? new Date(sq.expires_at).getTime() : 0;
      const manuallyClaimed =
        Boolean(sq.manual_payment_claimed_at) ||
        (sq.manual_payment_status ?? 'none') === 'under_review';
      if (expiresMs >= nowMs || manuallyClaimed) {
        activeSquadIds.add(sq.id);
      } else {
        expiredPendingIds.push(sq.id);
      }
    }
  }

  if (expiredPendingIds.length > 0) {
    const { data: payRows, error: payErr } = await supabase
      .from('payments')
      .select('squad_id')
      .in('squad_id', expiredPendingIds)
      .in('status', [...PROTECTED_PAYMENT_STATUSES]);

    if (payErr) {
      return { ok: false, error: payErr };
    }

    for (const p of (payRows ?? []) as Array<{ squad_id?: string | null }>) {
      if (p.squad_id) activeSquadIds.add(p.squad_id);
    }
  }

  const takenMobiles = new Set<string>();
  for (const row of rows) {
    if (row.player_phone && row.squad_id && activeSquadIds.has(row.squad_id)) {
      takenMobiles.add(row.player_phone);
    }
  }

  return { ok: true, takenMobiles };
}

export async function cleanupExpiredPendingSquads(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc('cleanup_expired_pending_squads');
  if (!error) return;

  if (error.code === 'PGRST202' || error.code === '42883') {
    const nowIso = new Date().toISOString();
    const { data: candidates, error: fetchErr } = await supabase
      .from('squads')
      .select('id, manual_payment_claimed_at, manual_payment_status')
      .eq('status', 'pending_payment')
      .lt('expires_at', nowIso);

    if (fetchErr) {
      logSupabaseError('fallback cleanup fetch candidates', fetchErr);
      return;
    }

    const unclaimedIds = (candidates ?? [])
      .filter(
        (s) =>
          !s.manual_payment_claimed_at &&
          (s.manual_payment_status ?? 'none') !== 'under_review'
      )
      .map((s) => s.id as string);

    if (unclaimedIds.length === 0) return;

    const { data: protectedPayments, error: payErr } = await supabase
      .from('payments')
      .select('squad_id')
      .in('squad_id', unclaimedIds)
      .in('status', [...PROTECTED_PAYMENT_STATUSES]);

    if (payErr) {
      logSupabaseError('fallback cleanup check protected payments (aborted)', payErr);
      return;
    }

    const protectedSquadIds = new Set(
      (protectedPayments ?? []).map((p) => p.squad_id as string)
    );
    const deletableIds = unclaimedIds.filter((id) => !protectedSquadIds.has(id));
    if (deletableIds.length === 0) return;

    const { error: delErr } = await supabase
      .from('squads')
      .delete()
      .eq('status', 'pending_payment')
      .in('id', deletableIds);
    if (delErr) {
      logSupabaseError('fallback cleanup expired pending squads', delErr);
    }
    return;
  }

  logSupabaseError('rpc cleanup_expired_pending_squads', error);
}

interface OrphanPaymentInput {
  orderId?: string | null;
  paymentId: string;
  amount?: number | null;
  source: 'checkout' | 'webhook' | 'payment_page';
  reason: string;
  squadCode?: string | null;
  squadId?: string | null;
  payerEmail?: string | null;
  payerPhone?: string | null;
  rawNotes?: unknown;
}

async function recordOrphanPayment(
  supabase: SupabaseClient,
  input: OrphanPaymentInput
): Promise<void> {
  const supportEmail = process.env.SUPPORT_EMAIL || 'hello@velomvisuals.com';
  console.error('[ORPHAN PAYMENT ALERT]', {
    paymentId: input.paymentId,
    orderId: input.orderId ?? null,
    source: input.source,
    reason: input.reason,
    squadCode: input.squadCode ?? null,
    amount: input.amount ?? ENTRY_FEE_PAISE,
    notifyEmail: supportEmail,
  });

  const { error } = await supabase
    .from('orphan_payments')
    .upsert(
      {
        razorpay_order_id: input.orderId || null,
        razorpay_payment_id: input.paymentId,
        amount: input.amount && input.amount > 0 ? input.amount : ENTRY_FEE_PAISE,
        currency: 'INR',
        source: input.source,
        reason: input.reason,
        squad_code: input.squadCode || null,
        squad_id: input.squadId || null,
        payer_email: input.payerEmail || null,
        payer_phone: input.payerPhone || null,
        raw_notes:
          input.rawNotes && typeof input.rawNotes === 'object' ? input.rawNotes : null,
      },
      { onConflict: 'razorpay_payment_id', ignoreDuplicates: true }
    );

  if (error) {
    logSupabaseError('record orphan_payments', error);
  }
}

async function findAuthUserByEmail(
  supabase: SupabaseClient,
  email: string
): Promise<{ id: string; app_metadata?: Record<string, unknown> } | null> {
  const target = email.trim().toLowerCase();
  const perPage = 1000;
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users || data.users.length === 0) break;
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match) return match;
    if (data.users.length < perPage && !data.nextPage) break;
    page += 1;
  }
  return null;
}

async function ensureCaptainAuthUser(
  supabase: SupabaseClient,
  squad: {
    id: string;
    squad_code: string;
    captain_email: string;
    captain_auth_user_id?: string | null;
  }
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  try {
    const email = squad.captain_email.trim().toLowerCase();
    if (!email) {
      return { ok: false, error: 'Captain email is missing.' };
    }

    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      email_confirm: true,
      app_metadata: {
        squad_id: squad.id,
        squad_code: squad.squad_code,
      },
    });

    let authUserId: string | null = created?.user?.id ?? null;

    if (createErr) {
      const errMsg = (createErr.message ?? '').toLowerCase();
      const alreadyExists =
        createErr.code === 'email_exists' ||
        errMsg.includes('already') ||
        errMsg.includes('exists') ||
        errMsg.includes('registered');

      if (!alreadyExists) {
        logSupabaseError(`auth.admin.createUser (${squad.id})`, createErr);
        return { ok: false, error: 'Failed to create captain auth user.' };
      }

      let existingUser: { id: string; app_metadata?: Record<string, unknown> } | null = null;
      if (squad.captain_auth_user_id) {
        const { data: byId } = await supabase.auth.admin.getUserById(squad.captain_auth_user_id);
        existingUser = byId?.user ?? null;
      }
      if (!existingUser) {
        existingUser = await findAuthUserByEmail(supabase, email);
      }
      if (!existingUser) {
        return { ok: false, error: `Auth account exists for ${email}, but lookup returned null.` };
      }

      const nextAppMeta: Record<string, unknown> = {
        ...(existingUser.app_metadata ?? {}),
        squad_id: squad.id,
        squad_code: squad.squad_code,
      };

      const { data: updated, error: updateErr } = await supabase.auth.admin.updateUserById(
        existingUser.id,
        {
          email_confirm: true,
          app_metadata: nextAppMeta,
        }
      );

      if (updateErr || !updated?.user) {
        logSupabaseError(`auth.admin.updateUserById (${existingUser.id})`, updateErr);
        return {
          ok: false,
          error: updateErr?.message || 'Failed to update captain app_metadata.',
        };
      }

      authUserId = updated.user.id;
    }

    if (!authUserId) {
      return { ok: false, error: 'Supabase Auth did not return a user ID.' };
    }

    const { error: linkErr } = await supabase
      .from('squads')
      .update({ captain_auth_user_id: authUserId })
      .eq('id', squad.id);

    if (linkErr) {
      logSupabaseError(`link captain_auth_user_id on squad ${squad.id}`, linkErr);
      return { ok: false, error: linkErr.message };
    }

    return { ok: true, userId: authUserId };
  } catch (err) {
    logSupabaseError(`ensureCaptainAuthUser (${squad.id})`, err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected captain auth error.',
    };
  }
}

let confirmationLockTail: Promise<void> = Promise.resolve();

async function withConfirmationLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = confirmationLockTail;
  let release!: () => void;
  confirmationLockTail = new Promise<void>((res) => {
    release = res;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

interface ConfirmMetadata {
  source?: 'checkout' | 'webhook' | 'payment_page';
  payerEmail?: string | null;
  payerPhone?: string | null;
  rawNotes?: unknown;
}

type ConfirmOutcome =
  | {
      outcome: 'confirmed';
      squad: {
        id: string;
        squadCode: string;
        squadName: string;
        status: 'confirmed';
        players: Array<{ name: string; mobile: string; role: string }>;
      };
    }
  | {
      outcome: 'no_slot';
      paymentId: string;
      confirmedCount: number;
      maxSquads: number;
    };

async function confirmSquadAndPayment(
  supabase: SupabaseClient,
  orderId: string,
  paymentId: string,
  paymentRowId?: string,
  meta?: ConfirmMetadata
): Promise<ConfirmOutcome> {
  let paymentQuery = supabase
    .from('payments')
    .select('id, squad_id, amount, status');

  paymentQuery = paymentRowId
    ? paymentQuery.eq('id', paymentRowId)
    : paymentQuery.eq('razorpay_order_id', orderId);

  const { data: paymentRow, error: payFetchErr } = await paymentQuery.maybeSingle();

  if (payFetchErr) {
    logSupabaseError(
      paymentRowId ? 'fetch payment by id' : 'fetch payment by razorpay_order_id',
      payFetchErr
    );
    throw payFetchErr;
  }
  if (!paymentRow) {
    throw new Error('Payment order record not found');
  }
  if (paymentRow.amount !== ENTRY_FEE_PAISE) {
    throw new Error(`Unexpected payment amount: ${paymentRow.amount}`);
  }

  const candidateCodes = Array.from({ length: 5 }, () => generateCode('RGN'));
  let confirmedSquadId = paymentRow.squad_id as string;
  let confirmedCode = '';
  let confirmedSquadName = '';
  let squadEmail = '';
  let squadPhone = '';
  let squadAuthUserId: string | null = null;
  let squadIsTest = false;
  let justConfirmed = false;
  let usedRpc = false;

  const { data: rpcRows, error: rpcErr } = await supabase.rpc('confirm_squad_with_capacity', {
    p_squad_id: paymentRow.squad_id,
    p_order_id: orderId || null,
    p_payment_id: paymentId,
    p_payment_row_id: paymentRowId ?? null,
    p_candidate_codes: candidateCodes,
  });

  if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]) {
    usedRpc = true;
    const row = rpcRows[0] as {
      outcome: string;
      squad_id: string;
      squad_code: string | null;
      squad_name: string | null;
      confirmed_count: number;
      max_squads: number;
    };

    if (row.outcome === 'order_missing' || row.outcome === 'squad_missing') {
      throw new Error('Squad or payment record not found during confirmation');
    }

    const { data: sqMeta } = await supabase
      .from('squads')
      .select('id, squad_code, squad_name, captain_email, captain_phone, captain_auth_user_id, is_test')
      .eq('id', row.squad_id)
      .maybeSingle();

    confirmedSquadId = row.squad_id;
    confirmedCode = row.squad_code ?? (sqMeta?.squad_code as string | undefined) ?? '';
    confirmedSquadName = row.squad_name ?? (sqMeta?.squad_name as string | undefined) ?? '';
    squadEmail = (sqMeta?.captain_email as string | undefined) ?? '';
    squadPhone = (sqMeta?.captain_phone as string | undefined) ?? '';
    squadAuthUserId = (sqMeta?.captain_auth_user_id as string | null | undefined) ?? null;
    squadIsTest = Boolean(sqMeta?.is_test);

    if (row.outcome === 'no_slot') {
      await recordOrphanPayment(supabase, {
        orderId: orderId || null,
        paymentId,
        amount: paymentRow.amount,
        source: meta?.source ?? 'checkout',
        reason: NO_SLOT_ORPHAN_REASON,
        squadCode: confirmedCode || null,
        squadId: confirmedSquadId,
        payerEmail: meta?.payerEmail ?? (squadEmail || null),
        payerPhone: meta?.payerPhone ?? (squadPhone || null),
        rawNotes: meta?.rawNotes,
      });

      return {
        outcome: 'no_slot',
        paymentId,
        confirmedCount: row.confirmed_count,
        maxSquads: row.max_squads,
      };
    }

    if (row.outcome === 'invalid_status') {
      throw new Error('Squad cannot be confirmed in its current status.');
    }

    justConfirmed = row.outcome === 'confirmed';
  } else if (rpcErr && rpcErr.code !== 'PGRST202' && rpcErr.code !== '42883') {
    logSupabaseError('rpc confirm_squad_with_capacity', rpcErr);
    throw rpcErr;
  }

  if (!usedRpc) {
    const fallbackResult = await withConfirmationLock(async (): Promise<ConfirmOutcome | null> => {
      const nowIso = new Date().toISOString();

      const { error: payUpdateErr } = await supabase
        .from('payments')
        .update({
          razorpay_payment_id: paymentId,
          status: 'paid',
          verified_at: nowIso,
        })
        .eq('id', paymentRow.id);

      if (payUpdateErr) {
        logSupabaseError('update payment status to paid', payUpdateErr);
        throw payUpdateErr;
      }

      const { data: settingsRow, error: setErr } = await supabase
        .from('settings')
        .select('max_squads')
        .eq('id', 1)
        .maybeSingle();

      if (setErr) {
        logSupabaseError('confirm fetch settings max_squads', setErr);
        throw setErr;
      }

      const maxSquads = Number(settingsRow?.max_squads) || 32;

      const { data: existingSquad, error: squadErr } = await supabase
        .from('squads')
        .select(
          'id, squad_code, squad_name, captain_email, captain_phone, captain_auth_user_id, is_test, status'
        )
        .eq('id', paymentRow.squad_id)
        .single();

      if (squadErr || !existingSquad) {
        if (squadErr) logSupabaseError('fetch squad for payment confirmation', squadErr);
        throw squadErr ?? new Error('Squad not found for payment');
      }

      confirmedSquadId = existingSquad.id;
      confirmedCode = existingSquad.squad_code;
      confirmedSquadName = existingSquad.squad_name;
      squadEmail = existingSquad.captain_email ?? '';
      squadPhone = (existingSquad.captain_phone as string | undefined) ?? '';
      squadAuthUserId = existingSquad.captain_auth_user_id ?? null;
      squadIsTest = Boolean(existingSquad.is_test);

      if (existingSquad.status === 'confirmed') {
        justConfirmed = false;
        return null;
      }

      if (existingSquad.status !== 'pending_payment') {
        throw new Error(`Squad cannot be confirmed in status "${existingSquad.status}".`);
      }

      const { count: currentConfirmed, error: cntErr } = await supabase
        .from('squads')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'confirmed');

      if (cntErr) {
        logSupabaseError('confirm count confirmed squads', cntErr);
        throw cntErr;
      }

      const confirmedCount = currentConfirmed ?? 0;
      if (confirmedCount >= maxSquads) {
        await recordOrphanPayment(supabase, {
          orderId: orderId || null,
          paymentId,
          amount: paymentRow.amount,
          source: meta?.source ?? 'checkout',
          reason: NO_SLOT_ORPHAN_REASON,
          squadCode: existingSquad.squad_code,
          squadId: existingSquad.id,
          payerEmail: meta?.payerEmail ?? (squadEmail || null),
          payerPhone: meta?.payerPhone ?? (squadPhone || null),
          rawNotes: meta?.rawNotes,
        });

        return {
          outcome: 'no_slot',
          paymentId,
          confirmedCount,
          maxSquads,
        };
      }

      justConfirmed = true;
      if (confirmedCode.startsWith('RGN-')) {
        const { error: confirmErr } = await supabase
          .from('squads')
          .update({ status: 'confirmed' })
          .eq('id', existingSquad.id);
        if (confirmErr) {
          logSupabaseError('confirm existing RGN squad', confirmErr);
          throw confirmErr;
        }
      } else {
        for (const candidate of candidateCodes) {
          const { data: updated, error: updateErr } = await supabase
            .from('squads')
            .update({
              status: 'confirmed',
              squad_code: candidate,
            })
            .eq('id', existingSquad.id)
            .select('id, squad_code, squad_name, status')
            .single();

          if (!updateErr && updated) {
            confirmedCode = updated.squad_code;
            break;
          }
          if (updateErr?.code === '23505') continue;
          logSupabaseError('update squad to confirmed', updateErr);
          throw updateErr;
        }
      }

      return null;
    });

    if (fallbackResult && fallbackResult.outcome === 'no_slot') {
      return fallbackResult;
    }
  }

  // If this payment previously hit orphan_payments (e.g. capacity was later raised by admin),
  // mark that orphan record resolved automatically now that confirmation succeeded.
  await supabase
    .from('orphan_payments')
    .update({
      resolved: true,
      resolution_note: 'Confirmed after slot became available.',
      resolved_at: new Date().toISOString(),
    })
    .eq('razorpay_payment_id', paymentId)
    .eq('resolved', false);

  // Provision Supabase Auth captain user (app_metadata.squad_id + squad_code).
  // Wrapped in try/catch: failure must NEVER undo a confirmed payment.
  if (!squadIsTest && (justConfirmed || !squadAuthUserId)) {
    try {
      const authProvision = await ensureCaptainAuthUser(supabase, {
        id: confirmedSquadId,
        squad_code: confirmedCode,
        captain_email: squadEmail,
        captain_auth_user_id: squadAuthUserId,
      });
      if (!authProvision.ok) {
        console.warn(
          `[CAPTAIN AUTH DEFERRED] squad=${confirmedSquadId} (${confirmedCode}): ${authProvision.error}`
        );
      }
    } catch (authErr) {
      logSupabaseError(`confirmSquadAndPayment captain auth (${confirmedSquadId})`, authErr);
    }
  }

  const { data: players, error: playersErr } = await supabase
    .from('players')
    .select('player_name, player_phone, role')
    .eq('squad_id', confirmedSquadId)
    .order('role', { ascending: true });

  if (playersErr) {
    logSupabaseError('fetch confirmed squad players', playersErr);
    throw playersErr;
  }

  return {
    outcome: 'confirmed',
    squad: {
      id: confirmedSquadId,
      squadCode: confirmedCode,
      squadName: confirmedSquadName,
      status: 'confirmed',
      players: (players ?? []).map((p) => ({
        name: String((p as { player_name?: string | null }).player_name ?? ''),
        mobile: (p as { player_phone?: string | null }).player_phone
          ? maskMobile(String((p as { player_phone?: string | null }).player_phone))
          : '',
        role: String((p as { role?: string | null }).role ?? 'player'),
      })),
    },
  };
}

export function checkVercelPlaceholder(rootDir = process.cwd()): {
  ok: boolean;
  message?: string;
} {
  const vercelPath = path.resolve(rootDir, 'vercel.json');
  if (!fs.existsSync(vercelPath)) {
    return { ok: true };
  }
  const raw = fs.readFileSync(vercelPath, 'utf8');
  if (raw.includes('RENDER_URL')) {
    return {
      ok: false,
      message:
        '[DEPLOY CONFIG ERROR] vercel.json still contains placeholder RENDER_URL. Replace every RENDER_URL (rewrite destination + CSP connect-src) with your Render domain before deploying.',
    };
  }
  return { ok: true };
}

export interface CreateAppDeps {
  supabaseClient?: SupabaseClient | null;
  razorpayClient?: Razorpay | null;
}

export function createApp(deps?: CreateAppDeps) {
  const app = express();
  if (process.env.NODE_ENV === 'production') {
    const check = checkVercelPlaceholder();
    if (!check.ok && check.message) {
      console.error(check.message);
    }
  }
  const resolveSupabase = (): SupabaseClient | null =>
    deps?.supabaseClient !== undefined ? deps.supabaseClient : getSupabaseServiceClient();
  const resolveRazorpay = (): Razorpay | null =>
    deps?.razorpayClient !== undefined ? deps.razorpayClient : getRazorpayClient();
  app.set('trust proxy', 1);
  app.use(helmet());

  const normalizeOrigin = (value: string) => value.trim().replace(/\/+$/, '');

  const configuredOrigins = (
    process.env.ALLOWED_ORIGINS ||
    process.env.ALLOWED_ORIGIN ||
    ''
  )
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  const allowedOrigins = new Set<string>(
    process.env.NODE_ENV === 'production'
      ? [PRODUCTION_DOMAIN, ...configuredOrigins.filter((o) => !o.includes('localhost'))]
      : [
          'http://localhost:5173',
          'http://127.0.0.1:5173',
          'http://localhost:4173',
          'http://127.0.0.1:4173',
          ...configuredOrigins,
        ]
  );

  console.log(
    `[RAGNAROK CORS] mode=${process.env.NODE_ENV ?? 'development'} allowedOrigins(${allowedOrigins.size}):`,
    Array.from(allowedOrigins)
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawOrigin = req.headers.origin;
    if (typeof rawOrigin === 'string' && rawOrigin.length > 0) {
      const normalized = normalizeOrigin(rawOrigin);
      if (!allowedOrigins.has(normalized) && process.env.NODE_ENV === 'production') {
        res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
        return;
      }
    }
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests with no Origin header
        if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    })
  );

  const verifyPlayersLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error:
        'Too many player checks from your network right now. Please wait a couple of minutes and tap Next again.',
    },
  });

  const registerLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error:
        'Too many squad registration attempts from your network right now. Please wait 10 minutes and try again.',
    },
  });

  const paymentLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error:
        'Too many payment attempts from your network right now. Please wait a few minutes before retrying.',
    },
  });

  const lookupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many verification requests. Please try again shortly.' },
  });

  const captainAuthLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please wait a few minutes and try again.' },
  });

  // Razorpay Webhook MUST be mounted BEFORE express.json() to read raw body
  app.post(
    '/api/payment/webhook',
    express.raw({ type: 'application/json' }),
    async (req: Request, res: Response) => {
      try {
        const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
        if (!webhookSecret) {
          res.status(503).json({ error: 'Razorpay webhook secret not configured.' });
          return;
        }

        const signature = req.headers['x-razorpay-signature'];
        if (typeof signature !== 'string') {
          res.status(400).json({ error: 'Missing x-razorpay-signature header.' });
          return;
        }

        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(JSON.stringify(req.body));

        const expectedSig = crypto
          .createHmac('sha256', webhookSecret)
          .update(rawBody)
          .digest('hex');

        if (!timingSafeHexEqual(expectedSig, signature)) {
          res.status(401).json({ error: 'Invalid webhook signature.' });
          return;
        }

        const rawJson = rawBody.toString('utf8');
        const payload = JSON.parse(rawJson) as {
          event?: string;
          payload?: {
            payment?: {
              entity?: {
                id?: string;
                order_id?: string;
                amount?: number;
                email?: string;
                contact?: string;
                description?: string;
                notes?: unknown;
              };
            };
          };
        };

        console.log('[RAZORPAY WEBHOOK EVENT]', {
          event: payload.event ?? null,
          paymentId: payload.payload?.payment?.entity?.id ?? null,
          orderId: payload.payload?.payment?.entity?.order_id ?? null,
          amount: payload.payload?.payment?.entity?.amount ?? null,
        });

        if (payload.event === 'payment.captured' || payload.event === 'order.paid') {
          const paymentEntity = payload.payload?.payment?.entity;
          const paymentId = paymentEntity?.id;
          const orderId = paymentEntity?.order_id;
          const supabase = resolveSupabase();

          if (supabase && paymentId) {
            let matchedNormalOrder = false;
            let orphanRecorded = false;

            if (orderId) {
              const { data: existingOrderPay } = await supabase
                .from('payments')
                .select('id, squad_id')
                .eq('razorpay_order_id', orderId)
                .maybeSingle();

              if (existingOrderPay) {
                const { data: existingSquadRow } = await supabase
                  .from('squads')
                  .select('id')
                  .eq('id', existingOrderPay.squad_id)
                  .maybeSingle();

                if (existingSquadRow) {
                  matchedNormalOrder = true;
                  const confirmRes = await confirmSquadAndPayment(
                    supabase,
                    orderId,
                    paymentId,
                    undefined,
                    {
                      source: 'webhook',
                      payerEmail: paymentEntity?.email ?? null,
                      payerPhone: paymentEntity?.contact ?? null,
                      rawNotes: paymentEntity?.notes,
                    }
                  );
                  if (confirmRes.outcome === 'no_slot') {
                    orphanRecorded = true;
                  }
                } else {
                  matchedNormalOrder = true;
                  orphanRecorded = true;
                  await recordOrphanPayment(supabase, {
                    orderId,
                    paymentId,
                    amount: paymentEntity?.amount ?? ENTRY_FEE_PAISE,
                    source: 'webhook',
                    reason: 'squad_missing',
                    squadId: existingOrderPay.squad_id,
                    payerEmail: paymentEntity?.email ?? null,
                    payerPhone: paymentEntity?.contact ?? null,
                    rawNotes: paymentEntity?.notes,
                  });
                }
              }
            }

            // Payment Page fallback webhook: match by unique squad code in notes/custom fields
            if (!matchedNormalOrder && payload.event === 'payment.captured') {
              if (paymentEntity?.amount !== ENTRY_FEE_PAISE) {
                console.warn('[RAZORPAY PAYMENT PAGE WEBHOOK] Skipped: unexpected amount', {
                  paymentId,
                  amount: paymentEntity?.amount,
                });
              } else {
                const candidateStrings: string[] = [];
                const collectStrings = (val: unknown) => {
                  if (typeof val === 'string') {
                    candidateStrings.push(val);
                  } else if (Array.isArray(val)) {
                    for (const item of val) collectStrings(item);
                  } else if (val && typeof val === 'object') {
                    for (const v of Object.values(val as Record<string, unknown>)) {
                      collectStrings(v);
                    }
                  }
                };
                collectStrings(paymentEntity?.notes);
                if (typeof paymentEntity?.description === 'string') {
                  candidateStrings.push(paymentEntity.description);
                }

                const codeSet = new Set<string>();
                const codeRegex = /\b(RGN-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5})\b/gi;
                for (const str of candidateStrings) {
                  for (const match of str.matchAll(codeRegex)) {
                    codeSet.add(match[1].toUpperCase());
                  }
                }

                if (codeSet.size !== 1) {
                  if (orderId) {
                    orphanRecorded = true;
                    await recordOrphanPayment(supabase, {
                      orderId,
                      paymentId,
                      amount: paymentEntity?.amount ?? ENTRY_FEE_PAISE,
                      source: 'webhook',
                      reason: 'order_missing',
                      payerEmail: paymentEntity?.email ?? null,
                      payerPhone: paymentEntity?.contact ?? null,
                      rawNotes: paymentEntity?.notes,
                    });
                  } else {
                    console.warn(
                      '[RAZORPAY PAYMENT PAGE WEBHOOK] Unclear squad code match — left for manual review',
                      { paymentId, matchedCodes: Array.from(codeSet) }
                    );
                  }
                } else {
                  const [matchedCode] = Array.from(codeSet);
                  const { data: dupPay } = await supabase
                    .from('payments')
                    .select('id, squad_id')
                    .eq('razorpay_payment_id', paymentId)
                    .maybeSingle();

                  const { data: squad } = await supabase
                    .from('squads')
                    .select('id, status')
                    .eq('squad_code', matchedCode)
                    .maybeSingle();

                  if (dupPay && squad && squad.status === 'pending_payment') {
                    const retryConfirm = await confirmSquadAndPayment(
                      supabase,
                      '',
                      paymentId,
                      dupPay.id as string,
                      {
                        source: 'payment_page',
                        payerEmail: paymentEntity?.email ?? null,
                        payerPhone: paymentEntity?.contact ?? null,
                        rawNotes: paymentEntity?.notes,
                      }
                    );
                    if (retryConfirm.outcome === 'confirmed') {
                      await supabase
                        .from('squads')
                        .update({ manual_payment_status: 'confirmed' })
                        .eq('id', squad.id);
                    } else {
                      orphanRecorded = true;
                    }
                  } else if (!dupPay) {
                    if (squad && squad.status === 'pending_payment') {
                      const { data: insertedPay, error: insertPayErr } = await supabase
                        .from('payments')
                        .insert({
                          squad_id: squad.id,
                          razorpay_order_id: orderId || null,
                          razorpay_payment_id: paymentId,
                          amount: ENTRY_FEE_PAISE,
                          status: 'paid',
                          verified_at: new Date().toISOString(),
                        })
                        .select('id')
                        .single();

                      if (insertPayErr || !insertedPay) {
                        logSupabaseError('webhook insert payment-page payment', insertPayErr);
                      } else {
                        const ppConfirm = await confirmSquadAndPayment(
                          supabase,
                          '',
                          paymentId,
                          insertedPay.id,
                          {
                            source: 'payment_page',
                            payerEmail: paymentEntity?.email ?? null,
                            payerPhone: paymentEntity?.contact ?? null,
                            rawNotes: paymentEntity?.notes,
                          }
                        );
                        if (ppConfirm.outcome === 'confirmed') {
                          await supabase
                            .from('squads')
                            .update({ manual_payment_status: 'confirmed' })
                            .eq('id', squad.id);
                        } else {
                          orphanRecorded = true;
                        }
                      }
                    } else if (!squad) {
                      orphanRecorded = true;
                      await recordOrphanPayment(supabase, {
                        orderId: orderId ?? null,
                        paymentId,
                        amount: paymentEntity?.amount ?? ENTRY_FEE_PAISE,
                        source: 'payment_page',
                        reason: 'squad_missing',
                        squadCode: matchedCode,
                        payerEmail: paymentEntity?.email ?? null,
                        payerPhone: paymentEntity?.contact ?? null,
                        rawNotes: paymentEntity?.notes,
                      });
                    } else if (squad.status !== 'confirmed') {
                      orphanRecorded = true;
                      await recordOrphanPayment(supabase, {
                        orderId: orderId ?? null,
                        paymentId,
                        amount: paymentEntity?.amount ?? ENTRY_FEE_PAISE,
                        source: 'payment_page',
                        reason: `squad_${squad.status}`,
                        squadCode: matchedCode,
                        squadId: squad.id,
                        payerEmail: paymentEntity?.email ?? null,
                        payerPhone: paymentEntity?.contact ?? null,
                        rawNotes: paymentEntity?.notes,
                      });
                    } else {
                      console.warn(
                        '[RAZORPAY PAYMENT PAGE WEBHOOK] Squad already confirmed',
                        { paymentId, matchedCode, status: squad.status }
                      );
                    }
                  }
                }
              }
            }

            if (orphanRecorded) {
              res.json({ received: true, orphanRecorded: true });
              return;
            }
          }
        }

        res.json({ received: true });
      } catch (err) {
        console.error('POST /api/payment/webhook failed:', err);
        res.status(500).json({ error: 'Webhook processing failed.' });
      }
    }
  );

  app.use(express.json({ limit: '512kb' }));

  // Intentionally excluded from all rate limiters so uptime monitors & keep-alive pings never get 429
  app.get('/api/health', async (req: Request, res: Response) => {
    try {
      if (req.query.ping === '1') {
        res.json({ ok: true });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        res.status(503).json({
          ok: false,
          supabase: 'not_configured',
          error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in server/.env.',
        });
        return;
      }

      // Ultra-light primary-key HEAD check (0 response bytes) on singleton settings row
      const { error } = await supabase
        .from('settings')
        .select('id', { head: true })
        .eq('id', 1);

      if (error) {
        logSupabaseError('GET /api/health', error);
        res.status(500).json({
          ok: false,
          supabase: 'error',
          error: 'Database connection check failed.',
        });
        return;
      }

      res.json({
        ok: true,
        supabase: 'connected',
        allowedOriginsCount: allowedOrigins.size,
      });
    } catch (err) {
      logSupabaseError('GET /api/health unexpected', err);
      res.status(500).json({
        ok: false,
        supabase: 'error',
        error: 'Database connection check failed.',
      });
    }
  });

  app.get('/api/registration/availability', async (_req: Request, res: Response) => {
    try {
      if (isDeadlinePassed()) {
        res.json({
          isOpen: false,
          reason: 'deadline_passed',
          confirmedCount: 0,
          maxSquads: 32,
          remainingSlots: 0,
          deadline: REGISTRATION_DEADLINE_ISO,
        });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        res.json({
          isOpen: true,
          reason: 'open',
          confirmedCount: 0,
          maxSquads: 32,
          remainingSlots: 32,
          deadline: REGISTRATION_DEADLINE_ISO,
        });
        return;
      }

      let settings: {
        registration_open?: boolean;
        max_squads?: number;
        use_manual_payment?: boolean;
      } | null = null;

      const settingsRes = await supabase
        .from('settings')
        .select('registration_open, max_squads, use_manual_payment')
        .eq('id', 1)
        .maybeSingle();

      if (settingsRes.error && settingsRes.error.code === '42703') {
        const legacyRes = await supabase
          .from('settings')
          .select('registration_open, max_squads')
          .eq('id', 1)
          .maybeSingle();
        settings = legacyRes.data;
      } else {
        settings = settingsRes.data;
      }

      const maxSquads = settings?.max_squads ?? 32;
      const registrationOpen = settings?.registration_open ?? true;
      const useManualPayment = Boolean(settings?.use_manual_payment);

      const { count } = await supabase
        .from('squads')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'confirmed');

      const confirmedCount = count ?? 0;
      const remainingSlots = Math.max(0, maxSquads - confirmedCount);
      const isOpen = registrationOpen && remainingSlots > 0;

      res.json({
        isOpen,
        reason: !registrationOpen
          ? 'paused'
          : remainingSlots <= 0
            ? 'capacity_full'
            : 'open',
        confirmedCount,
        maxSquads,
        remainingSlots,
        useManualPayment,
        deadline: REGISTRATION_DEADLINE_ISO,
      });
    } catch (err) {
      console.error('GET /api/registration/availability failed:', err);
      res.status(500).json({ error: 'Unable to check registration availability.' });
    }
  });

  app.post('/api/register', registerLimiter, async (req: Request, res: Response) => {
    try {
      const validation = validateRegisterInput((req.body ?? {}) as RegisterBody);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      if (isDeadlinePassed()) {
        res.status(403).json({ error: 'Registration closed on 18 December 2026, 23:59 IST.' });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        console.error('[SUPABASE ERROR] step="initialize client" — SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing');
        res.status(503).json({
          error: 'Registration failed, please try again',
        });
        return;
      }

      const input = validation.data;

      let useManualPayment = false;
      const modeRes = await supabase
        .from('settings')
        .select('use_manual_payment')
        .eq('id', 1)
        .maybeSingle();
      if (!modeRes.error && modeRes.data) {
        useManualPayment = Boolean(modeRes.data.use_manual_payment);
      }

      const manualExpiryIso = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

      // Primary path: single atomic Postgres transaction via register_squad RPC
      for (let attempt = 0; attempt < 3; attempt++) {
        const initialCode = generateCode(useManualPayment ? 'RGN' : 'TMP');
        const baseParams = {
          p_squad_code: initialCode,
          p_squad_name: input.squad_name,
          p_captain_name: input.captain_name,
          p_captain_phone: input.captain_phone,
          p_captain_email: input.captain_email,
          p_captain_whatsapp: input.captain_whatsapp,
          p_players: input.players,
        };

        let { data: rpcRows, error: rpcErr } = await supabase.rpc(
          'register_squad',
          useManualPayment ? { ...baseParams, p_expiry_minutes: 2880 } : baseParams
        );

        // Compatibility fallback if 8-parameter register_squad hasn't been applied yet
        if (
          useManualPayment &&
          rpcErr &&
          (rpcErr.code === 'PGRST202' || rpcErr.code === '42883')
        ) {
          const legacyRpc = await supabase.rpc('register_squad', baseParams);
          rpcRows = legacyRpc.data;
          rpcErr = legacyRpc.error;
          if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]) {
            const row = rpcRows[0] as { squad_id: string };
            await supabase
              .from('squads')
              .update({ expires_at: manualExpiryIso })
              .eq('id', row.squad_id);
          }
        }

        if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]) {
          const row = rpcRows[0] as { squad_id: string; squad_code: string; status: string };
          const registrationToken = issueRegistrationToken(row.squad_id);
          if (!registrationToken) {
            res.status(503).json({
              error: 'Registration token signing secret is not configured on the server.',
            });
            return;
          }
          res.status(201).json({
            squadId: row.squad_id,
            squadCode: row.squad_code,
            status: row.status,
            paymentMode: useManualPayment ? 'manual' : 'checkout',
            registrationToken,
          });
          return;
        }

        if (rpcErr) {
          // If squad_code collided on TMP-XXXXX, retry
          if (
            rpcErr.code === '23505' &&
            `${rpcErr.message} ${rpcErr.details ?? ''}`.toLowerCase().includes('squad_code')
          ) {
            continue;
          }

          // If register_squad RPC hasn't been created in Supabase yet (PGRST202), log and run atomic manual fallback
          if (rpcErr.code === 'PGRST202' || rpcErr.code === '42883') {
            logSupabaseError('rpc register_squad missing (re-run supabase/setup.sql)', rpcErr);
            break;
          }

          logSupabaseError('rpc register_squad', rpcErr);
          const mapped = mapRegistrationError(rpcErr);
          res.status(mapped.status).json({ error: mapped.error });
          return;
        }
      }

      // Fallback path when register_squad RPC is not yet installed in DB
      await cleanupExpiredPendingSquads(supabase);

      const { data: settings, error: settingsErr } = await supabase
        .from('settings')
        .select('registration_open, max_squads')
        .eq('id', 1)
        .maybeSingle();

      if (settingsErr) {
        logSupabaseError('fetch settings', settingsErr);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }

      if (settings && !settings.registration_open) {
        res.status(403).json({ error: 'Registrations are currently closed by organizers.' });
        return;
      }

      const maxSquads = settings?.max_squads ?? 32;
      const { count: confirmedCount, error: countErr } = await supabase
        .from('squads')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'confirmed');

      if (countErr) {
        logSupabaseError('count confirmed squads', countErr);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }

      if ((confirmedCount ?? 0) >= maxSquads) {
        res.status(409).json({ error: 'Tournament squad capacity has been reached.' });
        return;
      }

      const mobiles = input.players.map((p) => p.mobile);
      const nextExpiryIso = useManualPayment
        ? manualExpiryIso
        : new Date(Date.now() + 30 * 60 * 1000).toISOString();

      // Resume check in fallback mode: same captain_phone + case-insensitive squad_name
      const { data: resumableCandidates, error: resumeErr } = await supabase
        .from('squads')
        .select('id, squad_code, expires_at')
        .eq('status', 'pending_payment')
        .eq('captain_phone', input.captain_phone)
        .ilike('squad_name', input.squad_name)
        .gte('expires_at', new Date().toISOString())
        .limit(1);

      if (resumeErr) {
        logSupabaseError('fallback resume check', resumeErr);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }

      const resumableSquad = (resumableCandidates ?? [])[0] as
        | { id: string; squad_code: string; expires_at?: string | null }
        | undefined;

      if (resumableSquad) {
        const { data: otherEmails, error: otherEmailErr } = await supabase
          .from('squads')
          .select('id, status, expires_at')
          .neq('id', resumableSquad.id)
          .ilike('captain_email', input.captain_email)
          .in('status', ['pending_payment', 'confirmed']);

        if (otherEmailErr) {
          logSupabaseError('fallback resume email check', otherEmailErr);
          res.status(500).json({ error: 'Registration failed, please try again' });
          return;
        }
        const nowMs = Date.now();
        const emailConflict = (otherEmails ?? []).some(
          (s) =>
            s.status === 'confirmed' ||
            (s.status === 'pending_payment' && new Date(s.expires_at).getTime() >= nowMs)
        );
        if (emailConflict) {
          res.status(409).json({
            error: 'This email is already the captain of another squad. Use a different email.',
          });
          return;
        }

        const mobileCheck = await findActiveConflictingPlayerMobiles(
          supabase,
          mobiles,
          resumableSquad.id
        );
        if (!mobileCheck.ok) {
          logSupabaseError('fallback resume player mobile check', mobileCheck.error);
          res.status(500).json({ error: 'Registration failed, please try again' });
          return;
        }
        if (mobileCheck.takenMobiles.size > 0) {
          const [taken] = Array.from(mobileCheck.takenMobiles);
          res.status(409).json({
            error: `Mobile ${maskMobile(taken)} is already registered in another squad`,
          });
          return;
        }

        const existingExpMs = resumableSquad.expires_at
          ? new Date(resumableSquad.expires_at).getTime()
          : 0;
        const preservedExpiry =
          existingExpMs > new Date(nextExpiryIso).getTime()
            ? resumableSquad.expires_at!
            : nextExpiryIso;

        await supabase
          .from('squads')
          .update({
            captain_name: input.captain_name,
            captain_email: input.captain_email,
            captain_whatsapp: input.captain_whatsapp,
            expires_at: preservedExpiry,
          })
          .eq('id', resumableSquad.id);

        await supabase.from('players').delete().eq('squad_id', resumableSquad.id);

        const { error: resumePlayersErr } = await supabase.from('players').insert(
          input.players.map((p) => ({
            squad_id: resumableSquad.id,
            player_name: p.name,
            player_phone: p.mobile,
            player_email: p.email,
            role: p.role,
          }))
        );
        if (resumePlayersErr) {
          logSupabaseError('fallback resume insert players', resumePlayersErr);
          const mapped = mapRegistrationError(resumePlayersErr);
          res.status(mapped.status).json({ error: mapped.error });
          return;
        }

        const registrationToken = issueRegistrationToken(resumableSquad.id);
        if (!registrationToken) {
          res.status(503).json({
            error: 'Registration token signing secret is not configured on the server.',
          });
          return;
        }

        res.status(201).json({
          squadId: resumableSquad.id,
          squadCode: resumableSquad.squad_code,
          status: 'pending_payment',
          paymentMode: useManualPayment ? 'manual' : 'checkout',
          registrationToken,
        });
        return;
      }

      const { data: dupName, error: dupNameErr } = await supabase
        .from('squads')
        .select('id')
        .ilike('squad_name', input.squad_name)
        .limit(1);

      if (dupNameErr) {
        logSupabaseError('check duplicate squad_name', dupNameErr);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }
      if (dupName && dupName.length > 0) {
        res.status(409).json({ error: 'This squad name is already taken' });
        return;
      }

      const { data: dupPhone, error: dupPhoneErr } = await supabase
        .from('squads')
        .select('id')
        .eq('captain_phone', input.captain_phone)
        .neq('status', 'cancelled')
        .limit(1);

      if (dupPhoneErr) {
        logSupabaseError('check duplicate captain_phone', dupPhoneErr);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }
      if (dupPhone && dupPhone.length > 0) {
        res.status(409).json({ error: 'This phone number is already registered' });
        return;
      }

      const { data: dupEmails, error: dupEmailErr } = await supabase
        .from('squads')
        .select('id, status, expires_at')
        .ilike('captain_email', input.captain_email)
        .in('status', ['pending_payment', 'confirmed']);

      if (dupEmailErr) {
        logSupabaseError('check duplicate captain_email', dupEmailErr);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }
      const nowMs = Date.now();
      const activeEmailConflict = (dupEmails ?? []).some(
        (s) =>
          s.status === 'confirmed' ||
          (s.status === 'pending_payment' && new Date(s.expires_at).getTime() >= nowMs)
      );
      if (activeEmailConflict) {
        res.status(409).json({
          error: 'This email is already the captain of another squad. Use a different email.',
        });
        return;
      }

      const mobileCheck = await findActiveConflictingPlayerMobiles(supabase, mobiles, null);
      if (!mobileCheck.ok) {
        logSupabaseError('check duplicate player_phone', mobileCheck.error);
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }
      if (mobileCheck.takenMobiles.size > 0) {
        const [taken] = Array.from(mobileCheck.takenMobiles);
        res.status(409).json({
          error: `Mobile ${maskMobile(taken)} is already registered in another squad`,
        });
        return;
      }

      let createdSquad: { id: string; squad_code: string; status: string } | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const initialCode = generateCode(useManualPayment ? 'RGN' : 'TMP');
        const { data, error } = await supabase
          .from('squads')
          .insert({
            squad_code: initialCode,
            squad_name: input.squad_name,
            captain_name: input.captain_name,
            captain_phone: input.captain_phone,
            captain_email: input.captain_email,
            captain_whatsapp: input.captain_whatsapp,
            status: 'pending_payment',
            expires_at: nextExpiryIso,
          })
          .select('id, squad_code, status')
          .single();

        if (!error && data) {
          createdSquad = data;
          break;
        }

        if (error) {
          if (
            error.code === '23505' &&
            `${error.message} ${error.details ?? ''}`.toLowerCase().includes('squad_code')
          ) {
            continue;
          }
          logSupabaseError('insert squad', error);
          const mapped = mapRegistrationError(error);
          res.status(mapped.status).json({ error: mapped.error });
          return;
        }
      }

      if (!createdSquad) {
        console.error('[SUPABASE ERROR] step="insert squad" — exhausted squad_code retries');
        res.status(500).json({ error: 'Registration failed, please try again' });
        return;
      }

      const { error: playersErr } = await supabase.from('players').insert(
        input.players.map((p) => ({
          squad_id: createdSquad!.id,
          player_name: p.name,
          player_phone: p.mobile,
          player_email: p.email,
          role: p.role,
        }))
      );

      if (playersErr) {
        logSupabaseError('insert players (rolling back squad)', playersErr);
        const { error: rollbackErr } = await supabase
          .from('squads')
          .delete()
          .eq('id', createdSquad.id);
        if (rollbackErr) {
          logSupabaseError('rollback delete squad', rollbackErr);
        }

        const mapped = mapRegistrationError(playersErr);
        res.status(mapped.status).json({ error: mapped.error });
        return;
      }

      const registrationToken = issueRegistrationToken(createdSquad.id);
      if (!registrationToken) {
        res.status(503).json({
          error: 'Registration token signing secret is not configured on the server.',
        });
        return;
      }

      res.status(201).json({
        squadId: createdSquad.id,
        squadCode: createdSquad.squad_code,
        status: createdSquad.status,
        paymentMode: useManualPayment ? 'manual' : 'checkout',
        registrationToken,
      });
    } catch (err) {
      logSupabaseError('POST /api/register unexpected error', err);
      res.status(500).json({ error: 'Registration failed, please try again' });
    }
  });

  // Manual Payment Page claim ("I've paid") — marks squad under review and prevents auto-expiry
  app.post('/api/register/manual-claim', paymentLimiter, async (req: Request, res: Response) => {
    try {
      const squadId = String(req.body?.squadId ?? '').trim();
      if (!squadId) {
        res.status(400).json({ error: 'squadId is required.' });
        return;
      }

      const rawToken = String(
        req.headers['x-registration-token'] ?? req.body?.registrationToken ?? ''
      ).trim();
      const tokenCheck = verifyRegistrationToken(rawToken, squadId);
      if (!tokenCheck.ok) {
        res.status(tokenCheck.status).json({ error: tokenCheck.error });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        res.status(503).json({ error: 'Supabase is not configured on the server.' });
        return;
      }

      const { data: squad, error: sqErr } = await supabase
        .from('squads')
        .select('id, squad_code, squad_name, status')
        .eq('id', squadId)
        .maybeSingle();

      if (sqErr) {
        logSupabaseError('manual-claim fetch squad', sqErr);
        res.status(500).json({ error: 'Unable to submit manual payment claim.' });
        return;
      }
      if (!squad) {
        res.status(404).json({ error: 'Squad record not found.' });
        return;
      }
      if (squad.status === 'confirmed') {
        res.json({
          ok: true,
          squadId: squad.id,
          squadCode: squad.squad_code,
          status: 'confirmed',
          manualPaymentStatus: 'confirmed',
        });
        return;
      }
      if (squad.status !== 'pending_payment') {
        res.status(400).json({ error: `Squad cannot be claimed in status "${squad.status}".` });
        return;
      }

      const nowIso = new Date().toISOString();
      const reviewHoldIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      const { error: updErr } = await supabase
        .from('squads')
        .update({
          manual_payment_claimed_at: nowIso,
          manual_payment_status: 'under_review',
          expires_at: reviewHoldIso,
        })
        .eq('id', squad.id);

      if (updErr) {
        logSupabaseError('manual-claim update squad', updErr);
        res.status(500).json({ error: 'Unable to submit payment claim for review.' });
        return;
      }

      res.json({
        ok: true,
        squadId: squad.id,
        squadCode: squad.squad_code,
        squadName: squad.squad_name,
        status: 'pending_payment',
        manualPaymentStatus: 'under_review',
      });
    } catch (err) {
      logSupabaseError('POST /api/register/manual-claim', err);
      res.status(500).json({ error: 'Unable to submit payment claim.' });
    }
  });

  app.post('/api/payment/create-order', paymentLimiter, async (req: Request, res: Response) => {
    try {
      const { squadId } = (req.body ?? {}) as { squadId?: string };
      if (!squadId || typeof squadId !== 'string') {
        res.status(400).json({ error: 'squadId is required.' });
        return;
      }

      if (isDeadlinePassed()) {
        res.status(403).json({ error: 'Registration deadline has passed.' });
        return;
      }

      const supabase = resolveSupabase();
      const razorpay = resolveRazorpay();

      if (!supabase || !razorpay) {
        res.status(503).json({
          error:
            'Razorpay or Supabase credentials are not configured on the server (.env).',
        });
        return;
      }

      await cleanupExpiredPendingSquads(supabase);

      const { data: settings, error: settingsErr } = await supabase
        .from('settings')
        .select('registration_open, max_squads')
        .eq('id', 1)
        .maybeSingle();

      if (settingsErr) {
        logSupabaseError('create-order fetch settings', settingsErr);
        res.status(500).json({ error: 'Unable to create Razorpay order.' });
        return;
      }

      if (settings && !settings.registration_open) {
        res.status(403).json({ error: 'Registrations are currently closed.' });
        return;
      }

      const { count: confirmedCount, error: countErr } = await supabase
        .from('squads')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'confirmed');

      if (countErr) {
        logSupabaseError('create-order count confirmed squads', countErr);
        res.status(500).json({ error: 'Unable to create Razorpay order.' });
        return;
      }

      if ((confirmedCount ?? 0) >= (settings?.max_squads ?? 32)) {
        res.status(409).json({ error: 'Tournament capacity is full.' });
        return;
      }

      const { data: squad, error: squadErr } = await supabase
        .from('squads')
        .select('id, squad_name, status')
        .eq('id', squadId)
        .maybeSingle();

      if (squadErr) {
        logSupabaseError('create-order fetch squad', squadErr);
        res.status(500).json({ error: 'Unable to create Razorpay order.' });
        return;
      }
      if (!squad) {
        res.status(404).json({ error: 'Squad record not found.' });
        return;
      }
      if (squad.status === 'confirmed') {
        res.status(409).json({ error: 'This squad is already confirmed and paid.' });
        return;
      }
      if (squad.status !== 'pending_payment') {
        res.status(400).json({ error: `Squad cannot be paid in status "${squad.status}".` });
        return;
      }

      // Prevent duplicate payments & double-click duplicate Razorpay orders
      const { data: existingPayments, error: existPayErr } = await supabase
        .from('payments')
        .select('id, razorpay_order_id, amount, status')
        .eq('squad_id', squad.id)
        .order('created_at', { ascending: false });

      if (existPayErr) {
        logSupabaseError('create-order check existing payments', existPayErr);
        res.status(500).json({ error: 'Unable to create Razorpay order.' });
        return;
      }

      const alreadyPaid = (existingPayments ?? []).find(
        (p) => p.status === 'paid' || p.status === 'captured'
      );
      if (alreadyPaid) {
        res.status(409).json({ error: 'Payment has already been completed for this squad.' });
        return;
      }

      const reusableOrder = (existingPayments ?? []).find(
        (p) => p.status === 'created' && p.razorpay_order_id && p.amount === ENTRY_FEE_PAISE
      );
      if (reusableOrder?.razorpay_order_id) {
        await supabase
          .from('squads')
          .update({ expires_at: new Date(Date.now() + ORDER_GRACE_MS).toISOString() })
          .eq('id', squad.id);

        res.json({
          orderId: reusableOrder.razorpay_order_id,
          amount: ENTRY_FEE_PAISE,
          currency: 'INR',
          keyId: process.env.RAZORPAY_KEY_ID,
          squadId: squad.id,
        });
        return;
      }

      await supabase
        .from('squads')
        .update({ expires_at: new Date(Date.now() + ORDER_GRACE_MS).toISOString() })
        .eq('id', squad.id);

      const order = await razorpay.orders.create({
        amount: ENTRY_FEE_PAISE,
        currency: 'INR',
        receipt: squad.id.slice(0, 36),
        notes: {
          squadId: squad.id,
          squadName: squad.squad_name,
          supportEmail: process.env.SUPPORT_EMAIL || 'hello@velomvisuals.com',
        },
      });

      const { error: payErr } = await supabase.from('payments').insert({
        squad_id: squad.id,
        razorpay_order_id: order.id,
        amount: ENTRY_FEE_PAISE,
        status: 'created',
      });

      if (payErr) {
        logSupabaseError('create-order insert payments', payErr);
        res.status(500).json({ error: 'Unable to create Razorpay order.' });
        return;
      }

      res.json({
        orderId: order.id,
        amount: ENTRY_FEE_PAISE,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        squadId: squad.id,
      });
    } catch (err) {
      logSupabaseError('POST /api/payment/create-order unexpected error', err);
      res.status(500).json({ error: 'Unable to create Razorpay order.' });
    }
  });

  app.post('/api/payment/verify', paymentLimiter, async (req: Request, res: Response) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = (req.body ?? {}) as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      };

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        res.status(400).json({ error: 'Missing Razorpay payment verification parameters.' });
        return;
      }

      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      const supabase = resolveSupabase();

      if (!keySecret || !supabase) {
        res.status(503).json({ error: 'Payment verification is not configured on the server.' });
        return;
      }

      const expectedSignature = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      if (!timingSafeHexEqual(expectedSignature, razorpay_signature)) {
        const { error: failErr } = await supabase
          .from('payments')
          .update({ status: 'failed' })
          .eq('razorpay_order_id', razorpay_order_id);
        if (failErr) logSupabaseError('verify mark payment failed', failErr);

        res.status(400).json({ error: 'Invalid payment signature. Payment rejected.' });
        return;
      }

      const { data: orderPaymentRow, error: orderFetchErr } = await supabase
        .from('payments')
        .select('id, squad_id, amount')
        .eq('razorpay_order_id', razorpay_order_id)
        .maybeSingle();

      if (orderFetchErr) {
        logSupabaseError('verify fetch payment order', orderFetchErr);
        res.status(500).json({ error: 'Payment verification failed on the server.' });
        return;
      }

      let squadStillExists = false;
      if (orderPaymentRow) {
        const { data: squadRow, error: sqCheckErr } = await supabase
          .from('squads')
          .select('id')
          .eq('id', orderPaymentRow.squad_id)
          .maybeSingle();
        if (sqCheckErr) {
          logSupabaseError('verify check squad exists', sqCheckErr);
          res.status(500).json({ error: 'Payment verification failed on the server.' });
          return;
        }
        squadStillExists = Boolean(squadRow);
      }

      if (!orderPaymentRow || !squadStillExists) {
        await recordOrphanPayment(supabase, {
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          amount: orderPaymentRow?.amount ?? ENTRY_FEE_PAISE,
          source: 'checkout',
          reason: !orderPaymentRow ? 'order_missing' : 'squad_missing',
          squadId: orderPaymentRow?.squad_id ?? null,
        });

        res.status(202).json({
          verified: true,
          orphanRecorded: true,
          paymentId: razorpay_payment_id,
          message:
            'Your payment was verified, but your temporary squad record was missing. Your payment has been logged for manual recovery or refund — contact hello@velomvisuals.com with your Payment ID.',
        });
        return;
      }

      const confirmResult = await confirmSquadAndPayment(
        supabase,
        razorpay_order_id,
        razorpay_payment_id,
        undefined,
        { source: 'checkout' }
      );

      if (confirmResult.outcome === 'no_slot') {
        res.status(409).json({
          error: NO_SLOT_PLAYER_MESSAGE,
          verified: true,
          capacityFull: true,
          orphanRecorded: true,
          paymentId: razorpay_payment_id,
          message: NO_SLOT_PLAYER_MESSAGE,
        });
        return;
      }

      res.json({
        verified: true,
        squad: confirmResult.squad,
      });
    } catch (err) {
      logSupabaseError('POST /api/payment/verify failed', err);
      res.status(500).json({ error: 'Payment verification failed on the server.' });
    }
  });

  app.get('/api/status/:squadCode', async (req: Request, res: Response) => {
    try {
      const rawCode = String(req.params.squadCode ?? '').trim().toUpperCase();
      if (!/^(RGN|TMP)-[A-Z0-9]{4,10}$/.test(rawCode)) {
        res.status(400).json({ error: 'Invalid squad code format (expected e.g. RGN-4F7K2).' });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        res.status(503).json({
          error: 'Supabase is not configured on the server.',
        });
        return;
      }

      const { data, error } = await supabase
        .from('squads')
        .select('status')
        .eq('squad_code', rawCode)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        res.status(404).json({ error: `No squad found for code ${rawCode}.` });
        return;
      }

      res.json({
        status: data.status,
      });
    } catch (err) {
      console.error('GET /api/status/:squadCode failed:', err);
      res.status(500).json({ error: 'Failed to check squad status.' });
    }
  });

  app.post('/api/status/lookup', lookupLimiter, async (req: Request, res: Response) => {
    try {
      const { squadCode, phone } = (req.body ?? {}) as {
        squadCode?: string;
        phone?: string;
      };

      const normalizedCode = (squadCode ?? '').trim().toUpperCase();
      const normalizedPhone = normalizePhone(phone ?? '');

      if (!/^(RGN|TMP)-[A-Z0-9]{4,10}$/.test(normalizedCode)) {
        res.status(400).json({ error: 'Enter a valid Squad Code (e.g. RGN-4F7K2).' });
        return;
      }
      if (!/^\d{10,15}$/.test(normalizedPhone)) {
        res.status(400).json({ error: 'Enter a valid captain phone number (10–15 digits).' });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        res.status(503).json({ error: 'Supabase is not configured on the server.' });
        return;
      }

      const { data: squad, error } = await supabase
        .from('squads')
        .select('id, squad_code, squad_name, captain_name, status, manual_payment_status, created_at')
        .eq('squad_code', normalizedCode)
        .eq('captain_phone', normalizedPhone)
        .maybeSingle();

      if (error) throw error;
      if (!squad) {
        res.status(404).json({
          error: 'No squad matched that Squad Code and Captain Phone combination.',
        });
        return;
      }

      const { data: players } = await supabase
        .from('players')
        .select('player_name, player_phone, role')
        .eq('squad_id', squad.id)
        .order('role', { ascending: true });

      res.json({
        squadCode: squad.squad_code,
        squadName: squad.squad_name,
        captainName: squad.captain_name,
        status: squad.status,
        manualPaymentStatus: squad.manual_payment_status ?? 'none',
        createdAt: squad.created_at,
        players: (players ?? []).map((p) => ({
          name: String((p as { player_name?: string | null }).player_name ?? ''),
          mobile: (p as { player_phone?: string | null }).player_phone
            ? maskMobile(String((p as { player_phone?: string | null }).player_phone))
            : '',
          role: String((p as { role?: string | null }).role ?? 'player'),
        })),
      });
    } catch (err) {
      logSupabaseError('POST /api/status/lookup', err);
      res.status(500).json({ error: 'Unable to look up squad status.' });
    }
  });

  // Validates Squad Code + Captain Email (Magic Link only) before Supabase Auth signInWithOtp
  app.post('/api/live/captain-auth', captainAuthLimiter, async (req: Request, res: Response) => {
    const captainMismatchError =
      "This email isn't linked to a confirmed squad. Use the captain email you registered with, or contact us on WhatsApp.";
    try {
      const { squadCode, email, identifier } = (req.body ?? {}) as {
        squadCode?: string;
        email?: string;
        identifier?: string;
      };

      const normalizedCode = (squadCode ?? '').trim().toUpperCase();
      const inputEmail = (email ?? identifier ?? '').trim().toLowerCase();
      if (!/^RGN-[A-Z0-9]{4,10}$/.test(normalizedCode) || !inputEmail) {
        res.status(403).json({ error: captainMismatchError });
        return;
      }

      const supabase = resolveSupabase();
      if (!supabase) {
        res.status(503).json({ error: 'Supabase is not configured on the server.' });
        return;
      }

      const { data: squad, error } = await supabase
        .from('squads')
        .select('id, squad_code, squad_name, captain_email, status')
        .eq('squad_code', normalizedCode)
        .eq('status', 'confirmed')
        .maybeSingle();

      if (error) throw error;
      if (!squad || inputEmail !== squad.captain_email.toLowerCase()) {
        res.status(403).json({ error: captainMismatchError });
        return;
      }

      res.json({ ok: true, method: 'magic_link', target: inputEmail, squadName: squad.squad_name });
    } catch (err) {
      logSupabaseError('POST /api/live/captain-auth', err);
      res.status(500).json({ error: 'Unable to verify captain credentials.' });
    }
  });

  // ---------------------------------------------------------------------------
  // VERIFY PLAYERS (Step 2 contact validation + duplicate check + expiry cleanup)
  // ---------------------------------------------------------------------------
  app.post('/api/verify-players', verifyPlayersLimiter, async (req: Request, res: Response) => {
    try {
      const rawPlayers = Array.isArray(req.body)
        ? (req.body as PlayerPayload[])
        : Array.isArray(req.body?.players)
          ? (req.body.players as PlayerPayload[])
          : null;
      const squadNameInput =
        !Array.isArray(req.body) && typeof req.body?.squadName === 'string'
          ? sanitizeText(req.body.squadName)
          : '';
      const captainPhoneInput =
        !Array.isArray(req.body) && typeof req.body?.captainPhone === 'string'
          ? normalizePhone(req.body.captainPhone)
          : '';

      if (!rawPlayers || rawPlayers.length < 4 || rawPlayers.length > 5) {
        res.status(400).json({ error: 'Provide 4 main players and up to 1 optional substitute.' });
        return;
      }

      const mobileCounts = new Map<string, number>();
      const emailCounts = new Map<string, number>();

      const cleaned = rawPlayers.map((p, index) => {
        const role: 'player' | 'substitute' =
          p?.role === 'substitute' || index === 4 ? 'substitute' : 'player';
        const name = sanitizeText(p?.name ?? '');
        const rawMobile = String(p?.mobile ?? '').trim();
        const normalizedMobile = normalizeIndianMobile(rawMobile);
        const email = sanitizeText(p?.email ?? '').toLowerCase();
        const isEmptySub = role === 'substitute' && !name && !rawMobile && !email;

        if (!isEmptySub) {
          if (normalizedMobile) {
            mobileCounts.set(normalizedMobile, (mobileCounts.get(normalizedMobile) ?? 0) + 1);
          }
          if (EMAIL_RE.test(email) && email.length <= 254) {
            emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1);
          }
        }

        return { role, name, rawMobile, normalizedMobile, email, isEmptySub };
      });

      const results: Array<{
        index: number;
        mobile: string;
        status: 'ok' | 'duplicate_in_tournament' | 'invalid';
        message?: string;
        nameError?: string;
        mobileError?: string;
        emailError?: string;
        skipped?: boolean;
      }> = cleaned.map((p, index) => {
        if (p.isEmptySub) {
          return { index, mobile: '', status: 'ok', skipped: true };
        }

        const label = p.role === 'substitute' ? 'Substitute' : `Player ${index + 1}`;
        let nameError: string | undefined;
        let mobileError: string | undefined;
        let emailError: string | undefined;

        if (p.name.length < 2 || p.name.length > 60) {
          nameError = `${label}: Enter full name (2–60 characters).`;
        }

        if (!p.normalizedMobile) {
          mobileError = `${label}: Enter a valid 10-digit Indian mobile starting with 6–9.`;
        } else if ((mobileCounts.get(p.normalizedMobile) ?? 0) > 1) {
          mobileError = 'Duplicate mobile number within this squad.';
        }

        if (!EMAIL_RE.test(p.email) || p.email.length > 254) {
          emailError = `${label}: Enter a valid email address.`;
        } else if ((emailCounts.get(p.email) ?? 0) > 1) {
          emailError = 'Duplicate email address within this squad.';
        }

        const firstErr = mobileError || emailError || nameError;
        if (firstErr) {
          return {
            index,
            mobile: p.normalizedMobile ?? '',
            status: 'invalid',
            message: firstErr,
            nameError,
            mobileError,
            emailError,
          };
        }

        return { index, mobile: p.normalizedMobile!, status: 'ok' };
      });

      const validMobiles = Array.from(
        new Set(results.filter((r) => r.status === 'ok' && !r.skipped && r.mobile).map((r) => r.mobile))
      );

      if (validMobiles.length > 0) {
        const supabase = resolveSupabase();
        if (!supabase) {
          res.status(503).json({ error: 'Supabase is not configured on the server.' });
          return;
        }

        await cleanupExpiredPendingSquads(supabase);

        // If same captain phone + squad name is resuming an active pending squad, allow its own players
        let resumableSquadId: string | null = null;
        if (squadNameInput && captainPhoneInput) {
          const { data: resumable } = await supabase
            .from('squads')
            .select('id')
            .eq('status', 'pending_payment')
            .eq('captain_phone', captainPhoneInput)
            .ilike('squad_name', squadNameInput)
            .gte('expires_at', new Date().toISOString())
            .maybeSingle();
          resumableSquadId = resumable?.id ?? null;
        }

        const mobileCheck = await findActiveConflictingPlayerMobiles(
          supabase,
          validMobiles,
          resumableSquadId
        );

        if (!mobileCheck.ok) {
          logSupabaseError('verify-players duplicate check', mobileCheck.error);
          res.status(500).json({ error: 'Unable to verify players right now. Please try again.' });
          return;
        }

        for (const r of results) {
          if (r.status === 'ok' && !r.skipped && mobileCheck.takenMobiles.has(r.mobile)) {
            const msg = `Mobile ${maskMobile(r.mobile)} is already registered in another squad`;
            r.status = 'duplicate_in_tournament';
            r.mobileError = msg;
            r.message = msg;
          }
        }
      }

      const allValid = results.every((r) => r.status === 'ok');
      res.json({ allValid, results });
    } catch (err) {
      logSupabaseError('POST /api/verify-players', err);
      res.status(500).json({ error: 'Failed to verify players.' });
    }
  });

  // ---------------------------------------------------------------------------
  // PROTECTED ADMIN ROUTES (Supabase Auth Bearer JWT + app_metadata.role=admin)
  // All admin reads/writes execute server-side using SUPABASE_SERVICE_ROLE_KEY.
  // ---------------------------------------------------------------------------
  async function requireAdmin(
    req: Request,
    res: Response
  ): Promise<SupabaseClient | null> {
    const supabase = resolveSupabase();
    if (!supabase) {
      res.status(503).json({ error: 'Supabase secret key is not configured on the server.' });
      return null;
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing admin authorization token.' });
      return null;
    }

    const token = authHeader.slice(7).trim();
    const { data, error } = await supabase.auth.getUser(token);
    const user = data?.user;

    if (error || !user) {
      res.status(401).json({ error: 'Invalid or expired admin session.' });
      return null;
    }

    const isAdmin = user.app_metadata?.role === 'admin';
    if (!isAdmin) {
      res.status(403).json({ error: 'Forbidden: admin role required.' });
      return null;
    }

    return supabase;
  }

  app.get('/api/admin/overview', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const [sqRes, plRes, payRes, matRes, annRes, setRes, orphanRes] = await Promise.all([
        supabase.from('squads').select('*').order('created_at', { ascending: false }),
        supabase.from('players').select('*').order('role', { ascending: true }),
        supabase.from('payments').select('*').order('created_at', { ascending: false }),
        supabase
          .from('matches')
          .select('*')
          .order('scheduled_at', { ascending: true })
          .order('match_order', { ascending: true }),
        supabase
          .from('announcements')
          .select('*')
          .order('pinned', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
        supabase
          .from('orphan_payments')
          .select('*')
          .order('resolved', { ascending: true })
          .order('created_at', { ascending: false }),
      ]);

      const orphanErr =
        orphanRes.error && orphanRes.error.code !== '42P01' ? orphanRes.error : null;

      const firstErr =
        sqRes.error ||
        plRes.error ||
        payRes.error ||
        matRes.error ||
        annRes.error ||
        setRes.error ||
        orphanErr;

      if (firstErr) {
        logSupabaseError('admin overview fetch', firstErr);
        res.status(500).json({ error: 'Failed to load admin overview.' });
        return;
      }

      res.json({
        squads: sqRes.data ?? [],
        players: plRes.data ?? [],
        payments: payRes.data ?? [],
        orphanPayments: orphanRes.error ? [] : orphanRes.data ?? [],
        matches: matRes.data ?? [],
        announcements: annRes.data ?? [],
        settings: setRes.data ?? null,
      });
    } catch (err) {
      logSupabaseError('GET /api/admin/overview', err);
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  app.patch('/api/admin/squads/:id', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const squadId = requireUuidParam(req.params.id, res, 'squad ID');
      if (!squadId) return;

      const patch: Record<string, unknown> = {};
      if (req.body?.status !== undefined) {
        if (typeof req.body.status !== 'string' || !SQUAD_STATUS_SET.has(req.body.status)) {
          res.status(400).json({ error: 'Invalid squad status.' });
          return;
        }
        patch.status = req.body.status;
      }
      if (req.body?.admin_notes !== undefined) {
        patch.admin_notes =
          typeof req.body.admin_notes === 'string' ? sanitizeText(req.body.admin_notes) : null;
      }
      if (Object.keys(patch).length === 0) {
        res.status(400).json({ error: 'Provide at least one valid field to update.' });
        return;
      }

      const { data, error } = await supabase
        .from('squads')
        .update(patch)
        .eq('id', squadId)
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin update squad', error);
        res.status(400).json({ error: 'Failed to update squad.' });
        return;
      }

      let finalSquad = data;
      if (data && data.status === 'confirmed' && !data.is_test && !data.captain_auth_user_id) {
        try {
          const authRes = await ensureCaptainAuthUser(supabase, data);
          if (authRes.ok) {
            finalSquad = { ...data, captain_auth_user_id: authRes.userId };
          }
        } catch (authErr) {
          logSupabaseError(`admin confirm squad captain auth (${data.id})`, authErr);
        }
      }

      res.json({ squad: finalSquad });
    } catch (err) {
      logSupabaseError('PATCH /api/admin/squads/:id', err);
      res.status(500).json({ error: 'Failed to update squad.' });
    }
  });

  // Retry provisioning Supabase Auth login for a single confirmed squad
  app.post('/api/admin/squads/:id/captain-login', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const squadId = requireUuidParam(req.params.id, res, 'squad ID');
      if (!squadId) return;

      const { data: squad, error: sqErr } = await supabase
        .from('squads')
        .select('id, squad_code, squad_name, captain_email, captain_auth_user_id, is_test, status')
        .eq('id', squadId)
        .maybeSingle();

      if (sqErr) {
        logSupabaseError('admin fetch squad for captain-login', sqErr);
        res.status(500).json({ error: 'Failed to look up squad for captain login.' });
        return;
      }
      if (!squad) {
        res.status(404).json({ error: 'Squad not found.' });
        return;
      }
      if (squad.status !== 'confirmed') {
        res.status(400).json({ error: 'Captain login can only be created for confirmed squads.' });
        return;
      }

      const result = await ensureCaptainAuthUser(supabase, squad);
      if (!result.ok) {
        res.status(500).json({ error: result.error });
        return;
      }

      const { data: updatedSquad } = await supabase
        .from('squads')
        .select('*')
        .eq('id', squad.id)
        .single();

      res.json({ ok: true, userId: result.userId, squad: updatedSquad });
    } catch (err) {
      logSupabaseError('POST /api/admin/squads/:id/captain-login', err);
      res.status(500).json({ error: 'Failed to create captain login.' });
    }
  });

  // Backfill captain Auth accounts for all confirmed, non-test squads missing captain_auth_user_id
  app.post('/api/admin/squads/backfill-captain-logins', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const { data: candidates, error: fetchErr } = await supabase
        .from('squads')
        .select('id, squad_code, squad_name, captain_email, captain_auth_user_id, is_test, status')
        .eq('status', 'confirmed')
        .eq('is_test', false)
        .is('captain_auth_user_id', null);

      if (fetchErr) {
        logSupabaseError('admin fetch squads for captain backfill', fetchErr);
        res.status(500).json({ error: 'Captain login backfill failed.' });
        return;
      }

      const rows = candidates ?? [];
      let succeeded = 0;
      const errors: Array<{ squadId: string; squadCode: string; error: string }> = [];

      for (const sq of rows) {
        const result = await ensureCaptainAuthUser(supabase, sq);
        if (result.ok) {
          succeeded += 1;
        } else {
          errors.push({ squadId: sq.id, squadCode: sq.squad_code, error: result.error });
        }
      }

      const { data: allSquads } = await supabase
        .from('squads')
        .select('*')
        .order('created_at', { ascending: false });

      res.json({
        processed: rows.length,
        succeeded,
        failed: errors.length,
        errors,
        squads: allSquads ?? undefined,
      });
    } catch (err) {
      logSupabaseError('POST /api/admin/squads/backfill-captain-logins', err);
      res.status(500).json({ error: 'Captain login backfill failed.' });
    }
  });

  app.patch('/api/admin/players/:id', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const playerId = requireUuidParam(req.params.id, res, 'player ID');
      if (!playerId) return;

      const verified = Boolean(req.body?.verified);
      const { data, error } = await supabase
        .from('players')
        .update({ verified })
        .eq('id', playerId)
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin verify player', error);
        res.status(400).json({ error: 'Failed to update player verification.' });
        return;
      }

      res.json({ player: data });
    } catch (err) {
      logSupabaseError('PATCH /api/admin/players/:id', err);
      res.status(500).json({ error: 'Failed to update player verification.' });
    }
  });

  function pickMatchPayload(
    body: Record<string, unknown>,
    isCreate: boolean
  ): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
    const out: Record<string, unknown> = {};
    if (typeof body.round === 'string') out.round = sanitizeText(body.round);
    if (body.match_order !== undefined) out.match_order = Number(body.match_order) || 1;
    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !MATCH_STATUS_SET.has(body.status)) {
        return { ok: false, error: 'Invalid match status.' };
      }
      out.status = body.status;
    } else if (isCreate) {
      out.status = 'scheduled';
    }
    for (const fk of ['squad_a', 'squad_b', 'winner'] as const) {
      if (body[fk] !== undefined) {
        const val = body[fk] ? String(body[fk]).trim() : null;
        if (val && !UUID_RE.test(val)) {
          return { ok: false, error: `Invalid ${fk} UUID.` };
        }
        out[fk] = val;
      }
    }
    if (body.squad_a_kills !== undefined) out.squad_a_kills = Math.max(0, Number(body.squad_a_kills) || 0);
    if (body.squad_b_kills !== undefined) out.squad_b_kills = Math.max(0, Number(body.squad_b_kills) || 0);
    if (body.scheduled_at !== undefined) out.scheduled_at = body.scheduled_at || null;
    if (body.room_id !== undefined) out.room_id = body.room_id ? sanitizeText(String(body.room_id)) : null;
    if (body.room_password !== undefined) {
      out.room_password = body.room_password ? sanitizeText(String(body.room_password)) : null;
    }
    if (body.stream_url !== undefined) {
      const checked = validateStreamUrl(body.stream_url);
      if (!checked.ok) return checked;
      out.stream_url = checked.value;
    }
    return { ok: true, data: out };
  }

  app.post('/api/admin/matches', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const parsed = pickMatchPayload((req.body ?? {}) as Record<string, unknown>, true);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const payload = parsed.data;
      if (!payload.round) {
        res.status(400).json({ error: 'Match round is required.' });
        return;
      }

      const { data, error } = await supabase
        .from('matches')
        .insert(payload)
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin create match', error);
        res.status(400).json({ error: 'Failed to create match.' });
        return;
      }

      res.status(201).json({ match: data });
    } catch (err) {
      logSupabaseError('POST /api/admin/matches', err);
      res.status(500).json({ error: 'Failed to create match.' });
    }
  });

  app.patch('/api/admin/matches/:id', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const matchId = requireUuidParam(req.params.id, res, 'match ID');
      if (!matchId) return;

      const parsed = pickMatchPayload((req.body ?? {}) as Record<string, unknown>, false);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const { data, error } = await supabase
        .from('matches')
        .update(parsed.data)
        .eq('id', matchId)
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin update match', error);
        res.status(400).json({ error: 'Failed to update match.' });
        return;
      }

      res.json({ match: data });
    } catch (err) {
      logSupabaseError('PATCH /api/admin/matches/:id', err);
      res.status(500).json({ error: 'Failed to update match.' });
    }
  });

  app.delete('/api/admin/matches/:id', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const matchId = requireUuidParam(req.params.id, res, 'match ID');
      if (!matchId) return;

      const { error } = await supabase.from('matches').delete().eq('id', matchId);
      if (error) {
        logSupabaseError('admin delete match', error);
        res.status(400).json({ error: 'Failed to delete match.' });
        return;
      }

      res.json({ deleted: true });
    } catch (err) {
      logSupabaseError('DELETE /api/admin/matches/:id', err);
      res.status(500).json({ error: 'Failed to delete match.' });
    }
  });

  app.post('/api/admin/announcements', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const title = sanitizeText(String(req.body?.title ?? ''));
      const body = sanitizeText(String(req.body?.body ?? ''));
      const tag = req.body?.tag !== undefined ? String(req.body.tag) : 'INFO';
      if (!title || !body) {
        res.status(400).json({ error: 'Announcement title and body are required.' });
        return;
      }
      if (!ANNOUNCEMENT_TAG_SET.has(tag)) {
        res.status(400).json({ error: 'Invalid announcement tag.' });
        return;
      }

      const { data, error } = await supabase
        .from('announcements')
        .insert({
          title,
          body,
          tag,
          pinned: Boolean(req.body?.pinned),
        })
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin create announcement', error);
        res.status(400).json({ error: 'Failed to publish announcement.' });
        return;
      }

      res.status(201).json({ announcement: data });
    } catch (err) {
      logSupabaseError('POST /api/admin/announcements', err);
      res.status(500).json({ error: 'Failed to publish announcement.' });
    }
  });

  app.patch('/api/admin/announcements/:id', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const annId = requireUuidParam(req.params.id, res, 'announcement ID');
      if (!annId) return;

      const patch: Record<string, unknown> = {};
      if (req.body?.title !== undefined) patch.title = sanitizeText(String(req.body.title));
      if (req.body?.body !== undefined) patch.body = sanitizeText(String(req.body.body));
      if (req.body?.tag !== undefined) {
        if (typeof req.body.tag !== 'string' || !ANNOUNCEMENT_TAG_SET.has(req.body.tag)) {
          res.status(400).json({ error: 'Invalid announcement tag.' });
          return;
        }
        patch.tag = req.body.tag;
      }
      if (req.body?.pinned !== undefined) patch.pinned = Boolean(req.body.pinned);

      const { data, error } = await supabase
        .from('announcements')
        .update(patch)
        .eq('id', annId)
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin update announcement', error);
        res.status(400).json({ error: 'Failed to update announcement.' });
        return;
      }

      res.json({ announcement: data });
    } catch (err) {
      logSupabaseError('PATCH /api/admin/announcements/:id', err);
      res.status(500).json({ error: 'Failed to update announcement.' });
    }
  });

  app.delete('/api/admin/announcements/:id', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const annId = requireUuidParam(req.params.id, res, 'announcement ID');
      if (!annId) return;

      const { error } = await supabase.from('announcements').delete().eq('id', annId);
      if (error) {
        logSupabaseError('admin delete announcement', error);
        res.status(400).json({ error: 'Failed to delete announcement.' });
        return;
      }

      res.json({ deleted: true });
    } catch (err) {
      logSupabaseError('DELETE /api/admin/announcements/:id', err);
      res.status(500).json({ error: 'Failed to delete announcement.' });
    }
  });

  app.patch('/api/admin/settings', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const streamCheck = validateStreamUrl(req.body?.stream_url);
      if (!streamCheck.ok) {
        res.status(400).json({ error: streamCheck.error });
        return;
      }

      const rawMax = req.body?.max_squads !== undefined ? Number(req.body.max_squads) : 32;
      if (!Number.isInteger(rawMax) || rawMax < 2 || rawMax > 256) {
        res.status(400).json({ error: 'Max squads must be an integer between 2 and 256.' });
        return;
      }

      const updatePayload: Record<string, unknown> = {
        registration_open: Boolean(req.body?.registration_open),
        max_squads: rawMax,
        stream_url: streamCheck.value,
        updated_at: new Date().toISOString(),
      };
      if (req.body?.use_manual_payment !== undefined) {
        updatePayload.use_manual_payment = Boolean(req.body.use_manual_payment);
      }

      const { data, error } = await supabase
        .from('settings')
        .update(updatePayload)
        .eq('id', 1)
        .select('*')
        .single();

      if (error) {
        logSupabaseError('admin update settings', error);
        res.status(400).json({ error: 'Failed to update settings.' });
        return;
      }

      res.json({ settings: data });
    } catch (err) {
      logSupabaseError('PATCH /api/admin/settings', err);
      res.status(500).json({ error: 'Failed to update settings.' });
    }
  });

  // Admin: Mark a pending manual payment as paid (requires unique Razorpay pay_... ID)
  app.post('/api/admin/manual-payments/:squadId/confirm', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const squadId = requireUuidParam(req.params.squadId, res, 'squad ID');
      if (!squadId) return;
      const paymentId = sanitizeText(String(req.body?.paymentId ?? ''));

      if (!/^pay_[A-Za-z0-9]{8,40}$/.test(paymentId)) {
        res.status(400).json({
          error: 'Enter a valid Razorpay Payment ID starting with "pay_" (e.g. pay_Q1abcXYZ123).',
        });
        return;
      }

      const { data: existingPay, error: dupPayErr } = await supabase
        .from('payments')
        .select('id, squad_id')
        .eq('razorpay_payment_id', paymentId)
        .maybeSingle();

      if (dupPayErr) {
        logSupabaseError('manual confirm duplicate paymentId check', dupPayErr);
        res.status(500).json({ error: 'Unable to validate payment ID.' });
        return;
      }
      if (existingPay) {
        res.status(409).json({
          error: `Payment ID ${paymentId} is already recorded on another payment.`,
        });
        return;
      }

      const { data: squad, error: sqErr } = await supabase
        .from('squads')
        .select('id, squad_code, squad_name, status')
        .eq('id', squadId)
        .maybeSingle();

      if (sqErr) {
        logSupabaseError('manual confirm fetch squad', sqErr);
        res.status(500).json({ error: 'Unable to load squad.' });
        return;
      }
      if (!squad) {
        res.status(404).json({ error: 'Squad not found.' });
        return;
      }
      if (squad.status !== 'pending_payment') {
        res.status(409).json({ error: `Squad is already in status "${squad.status}".` });
        return;
      }

      const { data: insertedPay, error: insErr } = await supabase
        .from('payments')
        .insert({
          squad_id: squad.id,
          razorpay_order_id: null,
          razorpay_payment_id: paymentId,
          amount: ENTRY_FEE_PAISE,
          status: 'paid',
          verified_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (insErr || !insertedPay) {
        if (insErr?.code === '23505') {
          res.status(409).json({
            error: `Payment ID ${paymentId} is already recorded.`,
          });
          return;
        }
        logSupabaseError('manual confirm insert payment', insErr);
        res.status(500).json({ error: 'Failed to create payment record.' });
        return;
      }

      const confirmRes = await confirmSquadAndPayment(supabase, '', paymentId, insertedPay.id, {
        source: 'payment_page',
      });

      if (confirmRes.outcome === 'no_slot') {
        res.status(409).json({
          error:
            'Tournament capacity is full (payment recorded as Needs refund). Increase max squads in Settings before confirming, or process a refund.',
          capacityFull: true,
          orphanRecorded: true,
          payment: insertedPay,
        });
        return;
      }

      await supabase
        .from('squads')
        .update({ manual_payment_status: 'confirmed' })
        .eq('id', squad.id);

      const { data: updatedSquad } = await supabase
        .from('squads')
        .select('*')
        .eq('id', squad.id)
        .single();

      res.json({
        ok: true,
        confirmed: confirmRes.squad,
        squad: updatedSquad,
        payment: insertedPay,
      });
    } catch (err) {
      logSupabaseError('POST /api/admin/manual-payments/:squadId/confirm', err);
      res.status(500).json({ error: 'Failed to confirm manual payment.' });
    }
  });

  // Admin: Reject manual payment claim and ask captain to re-pay
  app.post('/api/admin/manual-payments/:squadId/reject', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const squadId = requireUuidParam(req.params.squadId, res, 'squad ID');
      if (!squadId) return;
      const rawNote =
        typeof req.body?.reason === 'string' ? sanitizeText(req.body.reason) : '';
      const adminNotes =
        rawNote || 'Manual payment could not be verified — please re-pay ₹149 and resubmit.';

      const { data: squad, error: sqErr } = await supabase
        .from('squads')
        .select('id, status')
        .eq('id', squadId)
        .maybeSingle();

      if (sqErr) {
        logSupabaseError('manual reject fetch squad', sqErr);
        res.status(500).json({ error: 'Unable to load squad.' });
        return;
      }
      if (!squad) {
        res.status(404).json({ error: 'Squad not found.' });
        return;
      }
      if (squad.status !== 'pending_payment') {
        res.status(400).json({ error: `Cannot reject squad in status "${squad.status}".` });
        return;
      }

      const { data: updatedSquad, error: updErr } = await supabase
        .from('squads')
        .update({
          manual_payment_claimed_at: null,
          manual_payment_status: 'rejected',
          expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          admin_notes: adminNotes,
        })
        .eq('id', squad.id)
        .select('*')
        .single();

      if (updErr) {
        logSupabaseError('manual reject update squad', updErr);
        res.status(400).json({ error: 'Failed to reject manual payment.' });
        return;
      }

      res.json({ ok: true, squad: updatedSquad });
    } catch (err) {
      logSupabaseError('POST /api/admin/manual-payments/:squadId/reject', err);
      res.status(500).json({ error: 'Failed to reject manual payment.' });
    }
  });

  app.post('/api/admin/orphan-payments/:id/resolve', async (req: Request, res: Response) => {
    try {
      const supabase = await requireAdmin(req, res);
      if (!supabase) return;

      const id = requireUuidParam(req.params.id, res, 'orphan payment ID');
      if (!id) return;
      const note =
        typeof req.body?.resolution_note === 'string'
          ? sanitizeText(req.body.resolution_note)
          : null;

      const { data, error } = await supabase
        .from('orphan_payments')
        .update({
          resolved: true,
          resolution_note: note || 'Resolved manually by organizer.',
          resolved_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .maybeSingle();

      if (error) {
        logSupabaseError('resolve orphan payment', error);
        res.status(400).json({ error: 'Unable to resolve orphan payment record.' });
        return;
      }
      if (!data) {
        res.status(404).json({ error: 'Orphan payment record not found.' });
        return;
      }

      res.json({ ok: true, orphanPayment: data });
    } catch (err) {
      logSupabaseError('POST /api/admin/orphan-payments/:id/resolve', err);
      res.status(500).json({ error: 'Failed to resolve orphan payment.' });
    }
  });

  // Always return JSON (never Express default HTML) for unknown /api routes or middleware errors
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
  });

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const status =
      err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    logSupabaseError('express global error handler', err);
    if (res.headersSent) {
      next(err);
      return;
    }
    const safeStatus = status >= 400 && status < 600 ? status : 500;
    const message =
      safeStatus >= 500 ? 'Unexpected server error.' : 'Invalid request payload.';
    res.status(safeStatus).json({ error: message });
  });

  return app;
}
