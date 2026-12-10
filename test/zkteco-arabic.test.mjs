import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEVICE_ARABIC_CODE_PAGE, decodeDeviceName } from '../server/zkteco-arabic.mjs';

// Pairs copied from the terminal itself and matched against the employees that
// are already linked to it; they are the acceptance fixture for the decoder.
const KNOWN_PAIRS = [
  ['cMcO SZO', 'محمد سعد'],
  ['GaMSd MHJfQ', 'الحسن حبتور'],
  ['mGSQ Gua TmHGd', 'ياسر آل شيبان'],
  ['cMcO ceOm', 'محمد مهدي'],
  ['GaMSd MHJfQ', 'الحسن حبتور'],
  ['cMcO Ga^MXGdm', 'محمد القحطاني'],
  ['cQGc GaTeQm', 'مرام الشهري'],
  ['QLH cMcO', 'رجب محمد'],
  ['Ga^GSc cMcO', 'القاسم محمد'],
  ['MG]Y TmN', 'حافظ شيخ'],
  [']fGR ZSmQm', 'فواز عسيري'],
  ['SZmO cTHH', 'سعيد مشبب'],
  ['cdUfQ SZO', 'منصور سعد'],
  ['MGJc HGH_Q', 'حاتم بابكر'],
  ['MSGc ScmQ', 'حسام سمير'],
];

test('decodes every employee name already linked on the device', () => {
  for (const [encoded, expected] of KNOWN_PAIRS) {
    assert.equal(decodeDeviceName(encoded), expected, `failed to decode ${encoded}`);
  }
});

test('keeps Arabic names untouched', () => {
  assert.equal(decodeDeviceName('محمد سعد'), 'محمد سعد');
});

test('declines values that are not device code page text', () => {
  assert.equal(decodeDeviceName('MITHU MANNAN'), null, 'a Latin name must not be guessed');
  assert.equal(decodeDeviceName('20'), null);
  assert.equal(decodeDeviceName(''), null);
  assert.equal(decodeDeviceName(null), null);
  assert.equal(decodeDeviceName('moe z'), null, 'unknown glyphs must fail closed');
});

test('every mapped glyph is a single Arabic letter', () => {
  for (const [glyph, letter] of Object.entries(DEVICE_ARABIC_CODE_PAGE)) {
    assert.match(letter, /^[\u0621-\u064a]$/, `glyph ${glyph} is not mapped to one letter`);
  }
});
