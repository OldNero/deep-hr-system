// Nationality list for the employee form: Arabic and English names.
const RAW = `
أفغانستان|Afghanistan
ألبانيا|Albania
الجزائر|Algeria
أندورا|Andorra
أنغولا|Angola
أنتيغوا وبربودا|Antigua and Barbuda
الأرجنتين|Argentina
أرمينيا|Armenia
أستراليا|Australia
النمسا|Austria
أذربيجان|Azerbaijan
البهاما|Bahamas
البحرين|Bahrain
بنغلاديش|Bangladesh
بربادوس|Barbados
بيلاروسيا|Belarus
بلجيكا|Belgium
بليز|Belize
بنين|Benin
بوتان|Bhutan
بوليفيا|Bolivia
البوسنة والهرسك|Bosnia and Herzegovina
بوتسوانا|Botswana
البرازيل|Brazil
بروناي|Brunei
بلغاريا|Bulgaria
بوركينا فاسو|Burkina Faso
بوروندي|Burundi
كمبوديا|Cambodia
الكاميرون|Cameroon
كندا|Canada
الرأس الأخضر|Cape Verde
جمهورية أفريقيا الوسطى|Central African Republic
تشاد|Chad
تشيلي|Chile
الصين|China
كولومبيا|Colombia
جزر القمر|Comoros
الكونغو|Congo
كوستاريكا|Costa Rica
كوت ديفوار|Cote d'Ivoire
كرواتيا|Croatia
كوبا|Cuba
قبرص|Cyprus
التشيك|Czechia
الدنمارك|Denmark
جيبوتي|Djibouti
دومينيكا|Dominica
جمهورية الدومينيكان|Dominican Republic
الإكوادور|Ecuador
مصر|Egypt
السلفادور|El Salvador
غينيا الاستوائية|Equatorial Guinea
إريتريا|Eritrea
إستونيا|Estonia
إسواتيني|Eswatini
إثيوبيا|Ethiopia
فيجي|Fiji
فنلندا|Finland
فرنسا|France
الغابون|Gabon
غامبيا|Gambia
جورجيا|Georgia
ألمانيا|Germany
غانا|Ghana
اليونان|Greece
غرينادا|Grenada
غواتيمالا|Guatemala
غينيا|Guinea
غينيا بيساو|Guinea-Bissau
غيانا|Guyana
هايتي|Haiti
هندوراس|Honduras
المجر|Hungary
آيسلندا|Iceland
الهند|India
إندونيسيا|Indonesia
إيران|Iran
العراق|Iraq
أيرلندا|Ireland
إيطاليا|Italy
جامايكا|Jamaica
اليابان|Japan
الأردن|Jordan
كازاخستان|Kazakhstan
كينيا|Kenya
كيريباتي|Kiribati
الكويت|Kuwait
قيرغيزستان|Kyrgyzstan
لاوس|Laos
لاتفيا|Latvia
لبنان|Lebanon
ليسوتو|Lesotho
ليبيريا|Liberia
ليبيا|Libya
ليختنشتاين|Liechtenstein
ليتوانيا|Lithuania
لوكسمبورغ|Luxembourg
مدغشقر|Madagascar
مالاوي|Malawi
ماليزيا|Malaysia
المالديف|Maldives
مالي|Mali
مالطا|Malta
جزر مارشال|Marshall Islands
موريتانيا|Mauritania
موريشيوس|Mauritius
المكسيك|Mexico
ميكرونيزيا|Micronesia
مولدوفا|Moldova
موناكو|Monaco
منغوليا|Mongolia
الجبل الأسود|Montenegro
المغرب|Morocco
موزمبيق|Mozambique
ميانمار|Myanmar
ناميبيا|Namibia
ناورو|Nauru
نيبال|Nepal
هولندا|Netherlands
نيوزيلندا|New Zealand
نيكاراغوا|Nicaragua
النيجر|Niger
نيجيريا|Nigeria
كوريا الشمالية|North Korea
مقدونيا الشمالية|North Macedonia
النرويج|Norway
عمان|Oman
باكستان|Pakistan
بالاو|Palau
فلسطين|Palestine
بنما|Panama
بابوا غينيا الجديدة|Papua New Guinea
باراغواي|Paraguay
بيرو|Peru
الفلبين|Philippines
بولندا|Poland
البرتغال|Portugal
قطر|Qatar
رومانيا|Romania
روسيا|Russia
رواندا|Rwanda
سانت كيتس ونيفيس|Saint Kitts and Nevis
سانت لوسيا|Saint Lucia
سانت فينسنت والغرينادين|Saint Vincent and the Grenadines
ساموا|Samoa
سان مارينو|San Marino
ساو تومي وبرينسيبي|Sao Tome and Principe
السعودية|Saudi Arabia
السنغال|Senegal
صربيا|Serbia
سيشل|Seychelles
سيراليون|Sierra Leone
سنغافورة|Singapore
سلوفاكيا|Slovakia
سلوفينيا|Slovenia
جزر سليمان|Solomon Islands
الصومال|Somalia
جنوب أفريقيا|South Africa
كوريا الجنوبية|South Korea
جنوب السودان|South Sudan
إسبانيا|Spain
سريلانكا|Sri Lanka
السودان|Sudan
سورينام|Suriname
السويد|Sweden
سويسرا|Switzerland
سوريا|Syria
تايوان|Taiwan
طاجيكستان|Tajikistan
تنزانيا|Tanzania
تايلاند|Thailand
تيمور الشرقية|Timor-Leste
توغو|Togo
تونغا|Tonga
ترينيداد وتوباغو|Trinidad and Tobago
تونس|Tunisia
تركيا|Turkey
تركمانستان|Turkmenistan
توفالو|Tuvalu
أوغندا|Uganda
أوكرانيا|Ukraine
الإمارات العربية المتحدة|United Arab Emirates
المملكة المتحدة|United Kingdom
الولايات المتحدة|United States
أوروغواي|Uruguay
أوزبكستان|Uzbekistan
فانواتو|Vanuatu
الفاتيكان|Vatican City
فنزويلا|Venezuela
فيتنام|Vietnam
اليمن|Yemen
زامبيا|Zambia
زيمبابوي|Zimbabwe
`;

export const nationalities = RAW.trim().split('\n').map(line => {
  const [ar, en] = line.split('|');
  return { ar: ar.trim(), en: en.trim(), value: en.trim() };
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

const byName=new Map<string,{ar:string;en:string;value:string}>();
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
export function nationalityLabel(value: unknown, lang: 'ar' | 'en'): string {
  const record = nationalityRecord(value);
  if (!record) return String(value ?? '').trim();
  return lang === 'ar' ? record.ar : record.en;
}

/** The canonical stored value (English name) for a nationality, or the input. */
export function nationalityValue(value: unknown): string {
  return nationalityRecord(value)?.value ?? String(value ?? '').trim();
}
