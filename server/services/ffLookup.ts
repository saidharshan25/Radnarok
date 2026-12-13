export interface LookupResult {
  found: boolean;
  nickname?: string;
}

const LOOKUP_TIMEOUT_MS = 3000;

/**
 * Optional Free Fire player nickname lookup.
 * Disabled by default unless FF_LOOKUP_URL is configured in server/.env.
 * Never throws or blocks registration on timeout/failure.
 */
export async function lookupPlayer(uid: string): Promise<LookupResult | null> {
  const baseUrl = process.env.FF_LOOKUP_URL?.trim();
  if (!baseUrl) {
    return null;
  }

  const targetUrl = baseUrl.includes('{uid}')
    ? baseUrl.replaceAll('{uid}', encodeURIComponent(uid))
    : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}uid=${encodeURIComponent(uid)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      found?: boolean;
      nickname?: string;
      name?: string;
      ign?: string;
    };

    const nickname = (data.nickname || data.ign || data.name || '').trim();
    if (data.found === false || !nickname) {
      return { found: false };
    }

    return { found: true, nickname };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
