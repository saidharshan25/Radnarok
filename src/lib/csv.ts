import { buildCsv } from './csvFormat';

export { buildCsv, formatCsvPhoneCell, formatCsvTextCell, sanitizeCsvCell } from './csvFormat';

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const csv = buildCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  // Firefox only fires the download when the anchor is attached to the DOM.
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking synchronously can cancel the download before the browser reads it.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
