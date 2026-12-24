import { catalogFor, type Lang } from './i18n';

// Country names live in the shared language catalogs under `country.*` keys.
const countryKeys = Object.keys(catalogFor('en')).filter(key => key.startsWith('country.'));
export const nationalities = countryKeys.map(key => {
  const en = catalogFor('en')[key];
  return { key, value: en, en, ar: catalogFor('ar')[key] ?? en };
});

/**
 * Stored nationality values arrive in whichever language the source sheet or
 * the person typing used: "بنغلاديش" from the payroll import, "Bangladesh" from
 * the picker, "سوداني" from an older sheet. Resolve any of those to one record
 * so the interface can show the language it is actually running in.
 */
const ALIASES:Record<string,string> = {
  'السعودية':'Saudi Arabia','السعودي':'Saudi Arabia','سعودي':'Saudi Arabia','سعودية':'Saudi Arabia','ksa':'Saudi Arabia',
  'الإمارات':'United Arab Emirates','الامارات':'United Arab Emirates','إماراتي':'United Arab Emirates','اماراتي':'United Arab Emirates',
  'أمريكا':'United States','امريكا':'United States','الولايات المتحدة الأمريكية':'United States',
  'بريطانيا':'United Kingdom','إنجلترا':'United Kingdom','انجلترا':'United Kingdom',
  'سوري':'Syria','سورية':'Syria','فلسطيني':'Palestine','كوري':'South Korea'
};

const normalizeName=(value:string)=>value.trim().replace(/\s+/g,' ').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').toLowerCase();

const byName=new Map<string,(typeof nationalities)[number]>();
for(const record of nationalities){
  byName.set(normalizeName(record.ar),record);
  byName.set(normalizeName(record.ar.replace(/^ال/,'')),record);
  byName.set(normalizeName(record.en),record);
}
for(const [alias,en] of Object.entries(ALIASES)){
  const record=nationalities.find(n=>n.en===en);
  if(record)byName.set(normalizeName(alias),record);
}

function nationalityRecord(value:unknown){
  const raw=String(value??'').trim();
  if(!raw)return null;
  const name=normalizeName(raw);
  const direct=byName.get(name)||byName.get(name.replace(/^ال/,''));
  if(direct)return direct;
  // "مصري" / "سوداني" / "باكستاني": a nationality adjective rather than a country name.
  if(name.endsWith('ي')){
    const stem=name.slice(0,-1);
    const adjective=byName.get(stem)||byName.get(stem+'ا')||byName.get('ال'+stem);
    if(adjective)return adjective;
  }
  return null;
}

/** The nationality name in the interface language; unknown text is left as-is. */
export function nationalityLabel(value: unknown, lang: Lang): string {
  const record = nationalityRecord(value);
  if (!record) return String(value ?? '').trim();
  return catalogFor(lang)[record.key] ?? (lang === 'ar' ? record.ar : record.en);
}

/** The canonical stored value (English name) for a nationality, or the input. */
export function nationalityValue(value: unknown): string {
  return nationalityRecord(value)?.value ?? String(value ?? '').trim();
}
