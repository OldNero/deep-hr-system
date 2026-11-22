/**
 * Saudi bank identification from an IBAN.
 *
 * A Saudi IBAN is SA + two check digits + a two-digit SAMA bank code + an
 * 18-character account number, so the issuing bank can be read straight from
 * the number without asking the employee. Only codes published by SAMA are
 * listed here; an unknown code resolves to null and nothing is rendered, so a
 * typo never invents a bank.
 */
export type Bank = {
  /** SAMA bank code: characters five and six of the IBAN. */
  code: string;
  ar: string;
  en: string;
  /** File name under web/public/banks, when a logo is bundled. */
  logo?: string;
};

const BANKS: Record<string, Bank> = {
  '01': { code: '01', ar: 'البنك المركزي السعودي', en: 'Saudi Central Bank' },
  '05': { code: '05', ar: 'بنك الإنماء', en: 'Alinma Bank', logo: 'alinma.svg' },
  '10': { code: '10', ar: 'البنك الأهلي السعودي', en: 'Saudi National Bank', logo: 'snb.svg' },
  '15': { code: '15', ar: 'بنك البلاد', en: 'Bank Albilad', logo: 'albilad.svg' },
  '20': { code: '20', ar: 'بنك الرياض', en: 'Riyad Bank', logo: 'riyad.svg' },
  '30': { code: '30', ar: 'البنك العربي الوطني', en: 'Arab National Bank', logo: 'anb.png' },
  // 40 Samba was folded into Saudi National Bank in 2021; 50 Alawwal into SAB
  // in 2019. Both codes still appear on older records, so they stay mapped.
  '40': { code: '40', ar: 'سامبا (الآن البنك الأهلي السعودي)', en: 'Samba (now Saudi National Bank)' },
  '45': { code: '45', ar: 'البنك السعودي الأول', en: 'Saudi Awwal Bank' },
  '50': { code: '50', ar: 'البنك السعودي الهولندي (سابقاً)', en: 'Alawwal Bank (former)' },
  '55': { code: '55', ar: 'البنك السعودي الفرنسي', en: 'Banque Saudi Fransi', logo: 'fransi.svg' },
  '60': { code: '60', ar: 'بنك الجزيرة', en: 'Bank AlJazira', logo: 'aljazira.svg' },
  '65': { code: '65', ar: 'البنك السعودي للاستثمار', en: 'Saudi Investment Bank' },
  '71': { code: '71', ar: 'بنك البحرين الوطني', en: 'National Bank of Bahrain' },
  '75': { code: '75', ar: 'بنك الكويت الوطني', en: 'National Bank of Kuwait' },
  '76': { code: '76', ar: 'بنك مسقط', en: 'Bank Muscat' },
  // Al Rajhi's own SIF guide lists 78 as STC Bank (STC Pay), 92 as Vision Bank and 91 as D360.
  '78': { code: '78', ar: 'بنك STC', en: 'STC Bank' },
  '91': { code: '91', ar: 'بنك D360', en: 'D360 Bank' },
  '92': { code: '92', ar: 'بنك فيجن', en: 'Vision Bank' },
  '80': { code: '80', ar: 'مصرف الراجحي', en: 'Al Rajhi Bank', logo: 'al-rajhi.svg' },
  '81': { code: '81', ar: 'دويتشه بنك', en: 'Deutsche Bank' },
  '82': { code: '82', ar: 'بنك باكستان الوطني', en: 'National Bank of Pakistan' },
  '83': { code: '83', ar: 'بنك الدولة الهندي', en: 'State Bank of India' },
  '84': { code: '84', ar: 'بنك زراعات', en: 'Ziraat Bank' },
  '86': { code: '86', ar: 'جي بي مورغان', en: 'JPMorgan Chase' },
  '87': { code: '87', ar: 'البنك الصناعي والتجاري الصيني', en: 'ICBC' },
  '90': { code: '90', ar: 'بنك الخليج الدولي', en: 'Gulf International Bank' },
  '95': { code: '95', ar: 'بنك الإمارات دبي الوطني', en: 'Emirates NBD' },
  '98': { code: '98', ar: 'بي إن بي باريبا', en: 'BNP Paribas', logo: 'bnp.svg' }
};

/** Reads the SAMA bank code from an IBAN written with or without separators. */
export function bankFromIban(value: unknown): Bank | null {
  const compact = String(value ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!compact.startsWith('SA') || compact.length < 6) return null;
  return BANKS[compact.slice(4, 6)] ?? null;
}
