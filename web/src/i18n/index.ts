import ar from './ar.json';
import en from './en.json';

export type Lang = 'ar' | 'en';
export type Vars = Record<string, string | number> | Array<string | number>;

/**
 * UI copy translator.
 *
 * New style: `t('key')` or `t('key', [v0, v1])` — the text lives in
 * `en.json` / `ar.json` and the key is the stable handle.
 *
 * Legacy style: `t(arabic, english)` — still supported for values that are
 * runtime data (field definitions, catalogs coming from the API, arrays,
 * concatenations). Prefer the key form for fixed copy.
 */
export interface Translator {
  (key: string, vars?: Vars): string;
  (arabic: string, english: string): string;
}

const catalogs: Record<Lang, Record<string, string>> = {
  ar: ar as Record<string, string>,
  en: en as Record<string, string>,
};

/** Return the active catalog, falling back to English for a missing language. */
export function catalogFor(lang: Lang): Record<string, string> {
  return catalogs[lang] ?? catalogs.en;
}

function format(text: string, vars?: Vars): string {
  if (!vars) return text;
  if (Array.isArray(vars)) {
    return text.replace(/\{(\d+)\}/g, (match, index: string) => {
      const value = vars[Number(index)];
      return value === undefined ? match : String(value);
    });
  }
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

export function createT(lang: Lang): Translator {
  const catalog = catalogFor(lang);
  const translate = (keyOrArabic: string, varsOrEnglish?: Vars | string): string => {
    // Legacy two-string form: the caller already supplies both languages.
    if (typeof varsOrEnglish === 'string') {
      return lang === 'ar' ? keyOrArabic : varsOrEnglish;
    }
    const text = catalog[keyOrArabic] ?? catalogs.en[keyOrArabic];
    if (text === undefined) return keyOrArabic;
    return format(text, varsOrEnglish);
  };
  return translate as Translator;
}

/** Sorted key list, useful for tests and tooling. */
export const keys: string[] = Object.keys(catalogs.en).sort();
