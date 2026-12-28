/**
 * Non-blocking data-quality checks for identity numbers and IBANs.
 *
 * Nothing here rejects or rewrites a value: each function returns a short
 * bilingual note when the stored value looks wrong, and `null` otherwise. The
 * UI shows a caution marker next to the value; records stay exactly as entered.
 */

export type IssueLevel = 'error' | 'warning';

export interface FieldIssue {
  level: IssueLevel;
  en: string;
  ar: string;
}

/** Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) digits become ASCII. */
export function asciiDigits(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x06F0));
}

/** Strip grouping characters people type into these fields. */
function compact(value: unknown): string {
  return asciiDigits(value).replace(/[\s\u200B-\u200D\uFEFF-]/g, '');
}

/**
 * Saudi identity numbers: 10 digits, first digit 1 for a citizen and 2 for a
 * resident (iqama). The tenth digit is a check digit, so a value can have the
 * right shape and still be a typo — that case is reported as a warning, never
 * as a rejection.
 */
export function checkNationalId(value: unknown): FieldIssue | null {
  const id = compact(value);
  if (!id) return null;

  if (!/^\d+$/.test(id)) {
    return {
      level: 'error',
      en: 'Identity number must contain digits only.',
      ar: 'رقم الهوية يجب أن يتكوّن من أرقام فقط.',
    };
  }
  if (id.length !== 10) {
    return {
      level: 'error',
      en: `Identity number must be exactly 10 digits (this has ${id.length}).`,
      ar: `رقم الهوية يجب أن يكون 10 أرقام بالضبط (هذا ${id.length}).`,
    };
  }
  if (id[0] !== '1' && id[0] !== '2') {
    return {
      level: 'error',
      en: 'Identity number must start with 1 (Saudi citizen) or 2 (resident iqama).',
      ar: 'رقم الهوية يجب أن يبدأ بـ 1 للمواطن أو 2 للمقيم (إقامة).',
    };
  }
  if (!passesSaudiIdCheckDigit(id)) {
    return {
      level: 'warning',
      en: 'Shape is right but the check digit does not match — likely a typing error.',
      ar: 'الصيغة صحيحة لكن رقم التحقق لا يطابق — قد يكون خطأ إدخال.',
    };
  }
  return null;
}

/** The 10th digit is a check digit over the first nine (Luhn-style, alternating ×2). */
export function passesSaudiIdCheckDigit(id: string): boolean {
  if (!/^[12]\d{9}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let digit = Number(id[i]);
    if (i % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return (10 - (sum % 10)) % 10 === Number(id[9]);
}

/** True for a citizen (starts with 1) versus a resident iqama (starts with 2). */
export function identityKind(value: unknown): 'citizen' | 'resident' | null {
  const id = compact(value);
  if (!/^[12]\d{9}$/.test(id)) return null;
  return id[0] === '1' ? 'citizen' : 'resident';
}

/** Citizens use their national ID; residents use iqama-specific fields. */
export function isSaudiCitizenEmployee(employee: { iqamaNumber?: unknown; nationality?: unknown }): boolean {
  const kind = identityKind(employee.iqamaNumber);
  return kind ? kind === 'citizen' : isSaudiNational(employee);
}

/** Saudi nationality in any common stored form: السعودية، سعودي، KSA, SA. */
export function isSaudiNational(employee: { nationality?: unknown }): boolean {
  return /سعود|saudi|ksa|\bSA\b/i.test(String(employee.nationality ?? ''));
}

/** Transfer means the sponsor is this company. Emoji and punctuation are stripped so
 * "✅ مكتمل" and "مكتمل" agree, while "لم يكتمل" stays a separate value. */
export function transferText(employee: { servicesTransfer?: unknown }): string {
  return String(employee.servicesTransfer ?? '').replace(/[\u2700-\u27BF\uFE0F\u2600-\u26FF]/g, '').replace(/\s+/g, ' ').trim();
}

/** A Saudi national is never sponsored; the field cannot put them under kafala. */
export function isUnderSponsorship(employee: { nationality?: unknown; servicesTransfer?: unknown }): boolean {
  if (isSaudiNational(employee)) return false;
  const value = transferText(employee);
  return value === 'تحت الكفالة' || value === 'مكتمل';
}

/** ISO 13616 mod-97 over the rearranged IBAN. */
export function ibanMod97(iban: string): number {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const chunk = char >= '0' && char <= '9' ? char : String(char.charCodeAt(0) - 55);
    for (const digit of chunk) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder;
}

/**
 * Saudi IBAN: 24 characters, SA + 2 check digits, then 20 alphanumerics.
 * Spaces and dashes are ignored, so a value copied from a bank statement or a
 * a message with grouping still validates.
 */
export function checkIban(value: unknown): FieldIssue | null {
  const iban = compact(value).toUpperCase();
  if (!iban) return null;

  if (!iban.startsWith('SA')) {
    return {
      level: 'error',
      en: 'A Saudi IBAN starts with SA.',
      ar: 'الآيبان السعودي يبدأ بـ SA.',
    };
  }
  if (iban.length !== 24) {
    return {
      level: 'error',
      en: `A Saudi IBAN is 24 characters (this has ${iban.length}).`,
      ar: `الآيبان السعودي 24 خانة (هذا ${iban.length}).`,
    };
  }
  if (!/^SA\d{2}[A-Z0-9]{20}$/.test(iban)) {
    return {
      level: 'error',
      en: 'IBAN format is wrong: SA, two check digits, then 20 letters or digits.',
      ar: 'صيغة الآيبان غير صحيحة: SA ثم رقمان للتحقق ثم 20 حرفاً أو رقماً.',
    };
  }
  if (ibanMod97(iban) !== 1) {
    return {
      level: 'error',
      en: 'IBAN check digits do not match — the number is likely mistyped.',
      ar: 'أرقام التحقق في الآيبان لا تطابق — الرقم قد يكون مكتوباً خطأً.',
    };
  }
  return null;
}

/** Convenience for rendering: the issue for a known field key, if any. */
export function issueForField(key: string, value: unknown): FieldIssue | null {
  if (key === 'iqamaNumber') return checkNationalId(value);
  if (key === 'iban') return checkIban(value);
  return null;
}
