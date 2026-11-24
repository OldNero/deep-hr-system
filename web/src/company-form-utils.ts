export type CompanyInputField = {
  key: string; labelAr: string; labelEn?: string;
  type: 'text' | 'textarea' | 'date' | 'time' | 'number' | 'money' | 'boolean' | 'dropdown';
  required?: boolean; classification?: string; maxLength?: number; min?: number; max?: number;
  defaultVariable?: 'employee.department' | 'employee.job_title' | 'employee.salary';
  /** Filled in by the app from live data; the owner cannot type into it. */
  readOnly?: boolean; derived?: string;
  /** The list of choices comes from a live record collection instead of the template. */
  source?: 'branches';
  options?: Array<string | { value: string; labelAr?: string; labelEn?: string }>;
};

/** Convert only declared one-off answers; money drafts are decimal SAR. */
/** Fields the application fills from live records; templates may also mark them with `derived`. */
const COMPUTED_KEYS: Record<string, string> = {
  annual_balance_current: 'leave_balance_current',
  annual_balance_after: 'leave_balance_after',
};

/** Returns the derivation rule for a computed field, if it has one. */
export function computedFieldKind(field: CompanyInputField): string | undefined {
  return field.derived || COMPUTED_KEYS[field.key];
}

export function companyInputPayload(fields: CompanyInputField[] = [], drafts: Record<string, unknown> = {}): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const field of fields) {
    const draft = drafts[field.key];
    if (draft === '' || draft === undefined || draft === null) {
      if (field.defaultVariable && Object.hasOwn(drafts, field.key)) result[field.key] = '';
      continue;
    }
    if (field.type === 'money') {
      const value = String(draft).trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace('٫', '.');
      if (!/^-?\d+(?:\.\d{1,2})?$/.test(value)) throw new Error(field.key);
      const negative = value.startsWith('-');
      const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
      const halalas = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (negative ? -1 : 1);
      if (!Number.isSafeInteger(halalas)) throw new Error(field.key);
      result[field.key] = halalas;
    } else if (field.type === 'number') {
      const value = Number(draft);
      if (!Number.isFinite(value)) throw new Error(field.key);
      result[field.key] = value;
    } else if (field.type === 'boolean') {
      if (![true, false, 'true', 'false'].includes(draft as boolean | string)) throw new Error(field.key);
      result[field.key] = draft === true || draft === 'true';
    } else result[field.key] = draft;
  }
  return result;
}

export function companyMissingLabels(missing: string[], fields: CompanyInputField[], language: 'ar' | 'en'): string[] {
  return missing.map(key => {
    const field = key.startsWith('input.') ? fields.find(field => field.key === key.slice(6)) : undefined;
    return field ? (language === 'ar' ? field.labelAr : field.labelEn || field.labelAr) : key;
  });
}
