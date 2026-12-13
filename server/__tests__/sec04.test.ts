import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsv, sanitizeCsvCell } from '../../src/lib/csvFormat.js';

test('SEC-04: sanitizeCsvCell prefixes formula triggers with single quote and escapes quotes', () => {
  assert.equal(sanitizeCsvCell('=CMD|" /C calc"!A0'), `"'=CMD|"" /C calc""!A0"`);
  assert.equal(sanitizeCsvCell('+1+1'), `"'+1+1"`);
  assert.equal(sanitizeCsvCell('-2+3'), `"'-2+3"`);
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`);
  assert.equal(sanitizeCsvCell('\t=1'), `"'\t=1"`);
  assert.equal(sanitizeCsvCell('\r=1'), `"'\r=1"`);
  assert.equal(sanitizeCsvCell('  =HYPERLINK("https://evil.example")'), `"'  =HYPERLINK(""https://evil.example"")"`);
  assert.equal(sanitizeCsvCell('Frostbite "Alpha"'), '"Frostbite ""Alpha"""');
  assert.equal(sanitizeCsvCell(149), '"149"');
  assert.equal(sanitizeCsvCell(null), '""');
});

test('SEC-04: buildCsv neutralizes injected formulas across squads, players, and payments rows', () => {
  const csv = buildCsv(
    ['Squad Code', 'Squad Name', 'Captain Name', 'Admin Notes', 'Amount INR'],
    [['RGN-4F7K2', '=IMPORTXML("https://evil.example")', '+Captain', '@admin', 149]]
  );
  assert.equal(
    csv,
    `"Squad Code","Squad Name","Captain Name","Admin Notes","Amount INR"\n"RGN-4F7K2","'=IMPORTXML(""https://evil.example"")","'+Captain","'@admin","149"`
  );
});
