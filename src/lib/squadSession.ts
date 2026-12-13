import { normalizeIndianMobile } from './playerContact';

const STORAGE_KEY = 'ragnarok.squadSession.v1';
const SQUAD_CODE_RE = /^(RGN|TMP)-[A-Z0-9]{4,10}$/;

export interface SquadSession {
  squadCode: string;
  phone: string;
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Reads the locally remembered captain login (Squad Code + captain mobile).
 * Only valid-looking sessions are returned, so a corrupted value can never
 * trigger an automatic lookup with garbage input.
 */
export function loadSquadSession(): SquadSession | null {
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<SquadSession>;
    const squadCode =
      typeof parsed.squadCode === 'string' ? parsed.squadCode.trim().toUpperCase() : '';
    const phone =
      typeof parsed.phone === 'string' ? normalizeIndianMobile(parsed.phone) : null;

    if (!SQUAD_CODE_RE.test(squadCode) || !phone) return null;
    return { squadCode, phone };
  } catch {
    return null;
  }
}

export function saveSquadSession(session: SquadSession): void {
  const storage = getStorage();
  const phone = normalizeIndianMobile(session.phone);
  const squadCode = session.squadCode.trim().toUpperCase();
  if (!storage || !phone || !SQUAD_CODE_RE.test(squadCode)) return;

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ squadCode, phone }));
  } catch {
    // Private mode / quota exceeded: the login simply won't be remembered.
  }
}

export function clearSquadSession(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}
