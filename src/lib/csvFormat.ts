const FORMULA_PREFIX_RE = /^(?:[=+\-@\t\r]|\s+[=+\-@])/;

/**
 * Neutralizes CSV/spreadsheet formula injection by prefixing cells that start
 * with =, +, -, @, tab, or carriage return (or leading whitespace followed by
 * a formula trigger) with a single quote before RFC-4180 quoting.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Formats a mobile/phone number as explicit text for Excel/Sheets CSV imports
 * (leading single quote prevents scientific notation and dropped leading zeros)
 * while remaining compatible with sanitizeCsvCell formula-injection neutralization.
 */
export function formatCsvPhoneCell(value: string | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value).trim();
  if (!raw) return '';
  return raw.startsWith("'") ? raw : `'${raw}`;
}

export const formatCsvTextCell = formatCsvPhoneCell;

export function buildCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  return [headers, ...rows]
    .map((line) => line.map((cell) => sanitizeCsvCell(cell)).join(','))
    .join('\n');
}
