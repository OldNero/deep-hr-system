import test from 'node:test';
import assert from 'node:assert/strict';
import { asciiDigits, checkIban, checkNationalId, ibanMod97, identityKind, isSaudiCitizenEmployee, issueForField } from '../src/validation.ts';

// The tenth digit is derived, so a test can build genuinely valid identities.
function withCheckDigit(first9) {
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let digit = Number(first9[i]);
    if (i % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return first9 + String((10 - (sum % 10)) % 10);
}

// Saudi IBAN = SA + 2 check digits + 2-digit bank code + 18-character account.
function makeIban(prefix = 'SA0300') {
  const bban = '10' + 'A'.repeat(17) + '1';
  for (let check = 0; check < 100; check++) {
    const candidate = 'SA' + String(check).padStart(2, '0') + bban;
    if (ibanMod97(candidate) === 1) return candidate;
  }
  throw new Error('could not construct a valid IBAN');
}

test('identity numbers: shape, prefix and check digit', () => {
  const citizen = withCheckDigit('123456789');
  const resident = withCheckDigit('234567890');

  assert.equal(checkNationalId(citizen), null, citizen);
  assert.equal(checkNationalId(resident), null, resident);
  assert.equal(checkNationalId(''), null);
  assert.equal(checkNationalId(null), null);
  assert.equal(checkNationalId('   '), null);

  assert.equal(identityKind(citizen), 'citizen');
  assert.equal(identityKind(resident), 'resident');
  assert.equal(identityKind('9' + citizen.slice(1)), null);
});

test('identity numbers: the reported problems are specific', () => {
  const short = checkNationalId('123456789');
  assert.equal(short.level, 'error');
  assert.match(short.en, /exactly 10 digits/);

  const long = checkNationalId('12345678901');
  assert.equal(long.level, 'error');
  assert.match(long.en, /exactly 10 digits/);

  const badPrefix = checkNationalId('3234567890');
  assert.equal(badPrefix.level, 'error');
  assert.match(badPrefix.en, /start with 1 \(Saudi citizen\) or 2/);

  const letters = checkNationalId('123456789a');
  assert.equal(letters.level, 'error');
  assert.match(letters.en, /digits only/);

  // right shape, wrong check digit: a warning, never a rejection
  const typo = withCheckDigit('123456789');
  const wrongCheck = typo.slice(0, 9) + String((Number(typo[9]) + 1) % 10);
  const warned = checkNationalId(wrongCheck);
  assert.equal(warned.level, 'warning');
  assert.match(warned.en, /check digit/);
  assert.ok(warned.ar.length > 0, 'Arabic message present');
});

test('identity numbers: Arabic digits and typed separators are normalised', () => {
  const citizen = withCheckDigit('123456789');
  const arabic = citizen.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  assert.equal(asciiDigits(arabic), citizen);
  assert.equal(checkNationalId(arabic), null);
  assert.equal(checkNationalId(citizen.slice(0, 3) + ' ' + citizen.slice(3)), null);
  assert.equal(checkNationalId(citizen.slice(0, 4) + '-' + citizen.slice(4, 8) + '-' + citizen.slice(8)), null);
});

test('IBAN: valid, grouped and lower-case forms pass', () => {
  const iban = makeIban();
  assert.equal(iban.length, 24);
  assert.equal(checkIban(iban), null);
  assert.equal(checkIban(iban.toLowerCase()), null);
  assert.equal(checkIban(''), null);
  assert.equal(checkIban(null), null);
  assert.equal(checkIban(iban.slice(0, 4) + ' ' + iban.slice(4, 8) + ' ' + iban.slice(8)), null);
});

test('IBAN: the reported problems are specific', () => {
  const iban = makeIban();

  const short = checkIban(iban.slice(0, 20));
  assert.equal(short.level, 'error');
  assert.match(short.en, /24 characters/);

  const notSaudi = checkIban('AE070331234567890123456');
  assert.equal(notSaudi.level, 'error');
  assert.match(notSaudi.en, /starts with SA/);

  // change one digit (index 4 is in the numeric bank-code part) so the mod-97
  // check fails while the 24-character shape stays valid
  const idx = 4;
  const digit = Number(iban[idx]);
  const broken = iban.slice(0, idx) + String(digit === 9 ? 8 : digit + 1) + iban.slice(idx + 1);
  const bad = checkIban(broken);
  assert.equal(bad.level, 'error');
  assert.match(bad.en, /check digits do not match/);
});

test('only the two tracked fields produce issues', () => {
  assert.equal(issueForField('number', 'anything'), null);
  assert.ok(issueForField('iqamaNumber', '123456789'));
  assert.ok(issueForField('iban', 'SA00'));
});

test('Saudi citizen detection prefers a valid identity number before nationality fallback', () => {
  assert.equal(isSaudiCitizenEmployee({ iqamaNumber: '1234567890', nationality: 'Egypt' }), true);
  assert.equal(isSaudiCitizenEmployee({ iqamaNumber: '2234567890', nationality: 'Saudi Arabia' }), false);
  assert.equal(isSaudiCitizenEmployee({ iqamaNumber: '', nationality: 'السعودية' }), true);
  assert.equal(isSaudiCitizenEmployee({ iqamaNumber: '', nationality: 'Egypt' }), false);
});
