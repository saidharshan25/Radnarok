import crypto from 'node:crypto';

export const REGISTRATION_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

let devEphemeralKey: Buffer | null = null;

function getSigningKey(): Buffer | null {
  const dedicated = process.env.REGISTRATION_TOKEN_SECRET?.trim();
  if (dedicated) {
    return crypto.createHash('sha256').update(dedicated).digest();
  }

  const serverSecret =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.RAZORPAY_KEY_SECRET?.trim();
  if (serverSecret) {
    return crypto
      .createHmac('sha256', 'ragnarok-registration-token-v1')
      .update(serverSecret)
      .digest();
  }

  if (process.env.NODE_ENV === 'production') {
    return null;
  }

  if (!devEphemeralKey) {
    devEphemeralKey = crypto.randomBytes(32);
  }
  return devEphemeralKey;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function issueRegistrationToken(
  squadId: string,
  ttlMs = REGISTRATION_TOKEN_TTL_MS
): string | null {
  const key = getSigningKey();
  if (!key) return null;

  const payload = Buffer.from(
    JSON.stringify({ squadId, exp: Date.now() + ttlMs }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyRegistrationToken(
  token: string,
  expectedSquadId: string,
  nowMs = Date.now()
): { ok: true } | { ok: false; status: number; error: string } {
  const key = getSigningKey();
  if (!key) {
    return {
      ok: false,
      status: 503,
      error: 'Registration token signing secret is not configured on the server.',
    };
  }

  const trimmed = (token ?? '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return {
      ok: false,
      status: 401,
      error: 'Missing or invalid registration token. Reload or re-submit step details.',
    };
  }

  const payload = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', key).update(payload).digest('hex');

  if (!timingSafeHexEqual(expectedSig, sig)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid registration token signature.',
    };
  }

  let parsed: { squadId?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      squadId?: unknown;
      exp?: unknown;
    };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Malformed registration token.',
    };
  }

  if (typeof parsed.squadId !== 'string' || typeof parsed.exp !== 'number') {
    return {
      ok: false,
      status: 401,
      error: 'Malformed registration token payload.',
    };
  }

  if (parsed.squadId !== expectedSquadId) {
    return {
      ok: false,
      status: 403,
      error: 'Registration token does not match this squad.',
    };
  }

  if (nowMs > parsed.exp) {
    return {
      ok: false,
      status: 401,
      error: 'Registration session expired. Tap Pay again to refresh your session.',
    };
  }

  return { ok: true };
}
