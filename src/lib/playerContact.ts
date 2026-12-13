export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalizes an Indian mobile number (accepts optional +91 / 91 prefix and
 * spaces/dashes) and validates that it is 10 digits starting with 6–9.
 */
export function normalizeIndianMobile(raw: string): string | null {
  const stripped = raw.trim().replace(/[\s\-().]/g, '');
  let digits = stripped;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (/^91[6-9]\d{9}$/.test(digits)) {
    digits = digits.slice(2);
  } else if (/^0[6-9]\d{9}$/.test(digits)) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/**
 * Masks a 10-digit mobile number for non-admin displays (e.g. 9876543210 -> 98XXXXXX10).
 * Preserves already-masked values returned by the API.
 */
export function maskMobile(mobile: string): string {
  const trimmed = mobile.trim();
  if (/^\d{2}X+\d{2}$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 4) return 'XXXXXX';
  return `${digits.slice(0, 2)}${'X'.repeat(Math.max(2, digits.length - 4))}${digits.slice(-2)}`;
}
