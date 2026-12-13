export const PLACEHOLDER_UPI_ID = 'YOUR-UPI-ID@bank';
export const UPI_ID_RE = /^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/i;

export function isValidUpiId(raw: string | null | undefined): boolean {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return false;
  if (trimmed.toUpperCase() === PLACEHOLDER_UPI_ID.toUpperCase()) return false;
  return UPI_ID_RE.test(trimmed);
}

export interface BuildUpiLinkOptions {
  pa: string;
  pn: string;
  am?: number;
}

export function sanitizeUpiRemark(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'RAGNAROK';
}

export function buildUpiLink(squadCode: string, options: BuildUpiLinkOptions): string {
  const pa = String(options.pa ?? '').trim();
  const pn = String(options.pn ?? '').trim();
  const numericAmount =
    typeof options.am === 'number' && Number.isFinite(options.am) && options.am > 0
      ? options.am
      : 149;
  const am = numericAmount.toFixed(2);
  const tn = sanitizeUpiRemark(squadCode);

  return `upi://pay?pa=${pa}&pn=${encodeURIComponent(pn)}&am=${am}&cu=INR&tn=${tn}`;
}
