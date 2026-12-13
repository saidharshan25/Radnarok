export const PLACEHOLDER_UPI_ID = 'YOUR-UPI-ID@bank';
export const UPI_ID_RE = /^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/i;

export function isValidUpiId(raw: string | null | undefined): boolean {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return false;
  if (trimmed.toUpperCase() === PLACEHOLDER_UPI_ID.toUpperCase()) return false;
  return UPI_ID_RE.test(trimmed);
}
