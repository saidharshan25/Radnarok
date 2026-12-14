const RAW_API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
export const API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '');
/**
 * Single-origin deployments (e.g. Vercel hosting the SPA and the API together)
 * intentionally call relative `/api/...` endpoints, so an empty API_BASE is valid.
 */
export const API_SAME_ORIGIN =
  ((import.meta.env.VITE_API_SAME_ORIGIN as string | undefined) ?? '').trim() === '1';
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) ?? '')
  .trim()
  .replace(/\/+$/, '');

export const API_CONFIG_ERROR_MESSAGE = 'Server address is not configured (VITE_API_URL)';

export const API_ERROR_MESSAGES = {
  UNREACHABLE:
    "We can't reach the tournament server right now. Please check your connection and try again.",
  UNAUTHORIZED: "You don't have access to this. Please sign in again.",
  RATE_LIMITED: 'Too many attempts. Please wait a few minutes.',
  SERVER_ERROR: 'Something went wrong on our side. Please try again.',
} as const;

export function getApiUrlMisconfiguration(): string | null {
  if (!import.meta.env.PROD || typeof window === 'undefined') {
    return null;
  }

  if (API_SAME_ORIGIN) {
    return null;
  }

  let pointsToSite = false;
  if (API_BASE) {
    try {
      pointsToSite = new URL(API_BASE, window.location.origin).origin === window.location.origin;
    } catch {
      pointsToSite = true;
    }
  }

  if (!API_BASE || pointsToSite) {
    return API_CONFIG_ERROR_MESSAGE;
  }

  return null;
}

if (typeof window !== 'undefined' && getApiUrlMisconfiguration()) {
  console.error(
    `${API_CONFIG_ERROR_MESSAGE}. API requests are going to the website instead of the server.`
  );
}

/**
 * Builds an API URL using VITE_API_URL in production (e.g. Render backend),
 * falling back to relative `/api/...` in local Vite dev or single-origin Vercel.
 */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export class ApiError extends Error {
  readonly status: number | null;
  readonly path: string;
  readonly detail: string;

  constructor(message: string, status: number | null, path: string, detail?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
    this.detail = detail ?? `${status !== null ? `Status ${status}` : 'Network error'} · ${path}`;
  }
}

function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  return /\bapplication\/(?:[\w.+-]+\+)?json\b/i.test(contentType);
}

function mapStatusToMessage(status: number, serverError?: string): string {
  if (status === 401 || status === 403) {
    return API_ERROR_MESSAGES.UNAUTHORIZED;
  }
  if (status === 429) {
    return API_ERROR_MESSAGES.RATE_LIMITED;
  }
  if (status >= 500) {
    return API_ERROR_MESSAGES.SERVER_ERROR;
  }
  if (serverError && serverError.trim()) {
    return serverError.trim();
  }
  return API_ERROR_MESSAGES.SERVER_ERROR;
}

/**
 * Shared fetch wrapper used across every page.
 * Verifies HTTP status and JSON Content-Type before parsing so HTML error pages
 * or unreachable servers never surface raw JSON parse errors.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = apiUrl(normalizedPath);

  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      API_ERROR_MESSAGES.UNREACHABLE,
      null,
      normalizedPath,
      `Network error · ${normalizedPath}`
    );
  }

  const contentType = res.headers.get('content-type');
  if (!isJsonContentType(contentType)) {
    throw new ApiError(
      API_ERROR_MESSAGES.UNREACHABLE,
      res.status,
      normalizedPath,
      `Status ${res.status} (non-JSON response) · ${normalizedPath}`
    );
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(
      API_ERROR_MESSAGES.UNREACHABLE,
      res.status,
      normalizedPath,
      `Status ${res.status} (invalid JSON) · ${normalizedPath}`
    );
  }

  if (!res.ok) {
    const serverError =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : undefined;
    throw new ApiError(
      mapStatusToMessage(res.status, serverError),
      res.status,
      normalizedPath,
      `Status ${res.status} · ${normalizedPath}`
    );
  }

  return data as T;
}

/**
 * Validates and parses an XHR response using the same rules as apiFetch.
 */
export function parseXhrJsonResponse<T>(
  path: string,
  status: number,
  contentType: string | null,
  responseText: string
): T {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (!isJsonContentType(contentType)) {
    throw new ApiError(
      API_ERROR_MESSAGES.UNREACHABLE,
      status,
      normalizedPath,
      `Status ${status} (non-JSON response) · ${normalizedPath}`
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(responseText);
  } catch {
    throw new ApiError(
      API_ERROR_MESSAGES.UNREACHABLE,
      status,
      normalizedPath,
      `Status ${status} (invalid JSON) · ${normalizedPath}`
    );
  }

  if (status < 200 || status >= 300) {
    const serverError =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : undefined;
    throw new ApiError(
      mapStatusToMessage(status, serverError),
      status,
      normalizedPath,
      `Status ${status} · ${normalizedPath}`
    );
  }

  return data as T;
}
