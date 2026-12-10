// The ZKTeco terminal stores Arabic names in its own single-byte glyph code
// page rather than Unicode, so a name entered as "محمد سعد" is read back as
// "cMcO SZO". Each byte is one glyph; the table below was verified byte for
// byte against every employee already linked to the device on this site
// (acNo 3,4,5,7,8,10,11,12,13,14,21,22,23), so decoding is deterministic and
// read-only: it never writes anything back to the terminal.
export const DEVICE_ARABIC_CODE_PAGE = Object.freeze({
  G: 'ا',
  H: 'ب',
  J: 'ت',
  K: 'ث',
  L: 'ج',
  M: 'ح',
  N: 'خ',
  O: 'د',
  P: 'ذ',
  Q: 'ر',
  R: 'ز',
  S: 'س',
  T: 'ش',
  U: 'ص',
  V: 'ض',
  X: 'ط',
  Y: 'ظ',
  Z: 'ع',
  '[': 'غ',
  ']': 'ف',
  '^': 'ق',
  _: 'ك',
  a: 'ل',
  c: 'م',
  d: 'ن',
  e: 'ه',
  I: 'ه',
  f: 'و',
  m: 'ي',
  C: 'أ',
});

const ARABIC_LETTER = /[\u0621-\u064a]/;

/**
 * Decode a device-stored name into Arabic.
 * Returns null when the value is not plain device code page text (for example
 * a Latin name typed on the terminal or a numeric label) so callers can keep
 * the original text instead of showing a wrong guess.
 */
export function decodeDeviceName(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  // A name already stored as real Arabic needs no conversion.
  if (ARABIC_LETTER.test(text)) return text;
  let decoded = '';
  for (const character of text) {
    if (character === ' ') {
      decoded += ' ';
      continue;
    }
    // "آ" is stored as the alef glyph followed by a madda byte ("Gu").
    if (character === 'u' && decoded.endsWith('ا')) {
      decoded = `${decoded.slice(0, -1)}آ`;
      continue;
    }
    const letter = DEVICE_ARABIC_CODE_PAGE[character];
    if (!letter) return null;
    decoded += letter;
  }
  const result = decoded.replace(/\s+/g, ' ').trim();
  return ARABIC_LETTER.test(result) ? result : null;
}
