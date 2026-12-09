// Arabic resumes taken out of PDFs come back in presentation forms with a space
// between most glyphs (LibreOffice exports in visual order). Nothing can be
// matched until the text is normalised, so the cleanup here runs before every
// pattern and every score. The functions are pure: the same text always yields
// the same facts, with no clock or randomness involved.

export const PARSER_VERSION = '2026-12-08.1';

const HARAKAT = /[\u064B-\u0655\u0670]/g;
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// A word like "سكر" that the extractor handed back as "س ك ر" arrives with a
// single letter in every space-separated run. Only such lines are joined;
// ordinary prose keeps its spaces.
function joinGlyphSpacing(line) {
  const runs = line.split(' ');
  if (runs.length < 6) return line;
  const singles = runs.filter(run => run.length === 1).length;
  if (singles / runs.length < 0.6) return line;
  return line.replace(/ /g, '');
}

export function normaliseResumeText(value) {
  let text = String(value ?? '');
  text = text.normalize('NFKC');
  text = text.replace(/\u0640/g, '').replace(HARAKAT, '').replace(BIDI_CONTROLS, '');
  text = text
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647');
  text = text
    .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, digit => String(digit.charCodeAt(0) - 0x06F0))
    .replace(/\u066B/g, '.');
  text = text.split(/\r?\n/).map(joinGlyphSpacing).join('\n');
  text = text
    .replace(/[ \t\f\v\u00A0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

export function matchTokens(value) {
  return normaliseResumeText(value)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// A small seed vocabulary covers the terms recruitment ads use most; at scoring
// time the vacancy's own must-have strings are matched with the same helpers, so
// the ontology grows with the job ad instead of the code.
const SKILL_VOCABULARY = [
  { ar: 'إكسل', en: 'Excel', terms: ['excel', 'إكسل', 'اكسل', 'microsoft excel'] },
  { ar: 'وورد', en: 'Word', terms: ['word', 'وورد', 'microsoft word'] },
  { ar: 'بوربوينت', en: 'PowerPoint', terms: ['powerpoint', 'بوربوينت', 'بور بوينت', 'ppt'] },
  { ar: 'كويك بوكس', en: 'QuickBooks', terms: ['quickbooks', 'كويك بوكس', 'كويكبوكس'] },
  { ar: 'ساب', en: 'SAP', terms: ['sap', 'ساب'] },
  { ar: 'أوراكل', en: 'Oracle ERP', terms: ['oracle', 'أوراكل', 'اوراكل', 'oracle erp'] },
  { ar: 'SQL', en: 'SQL', terms: ['sql', 'إس كيو إل'] },
  { ar: 'بايثون', en: 'Python', terms: ['python', 'بايثون'] },
  { ar: 'فوتوشوب', en: 'Photoshop', terms: ['photoshop', 'فوتوشوب'] },
  { ar: 'أوتوكاد', en: 'AutoCAD', terms: ['autocad', 'أوتوكاد', 'اوتوكاد'] },
  { ar: 'خدمة العملاء', en: 'Customer service', terms: ['customer service', 'خدمة العملاء', 'خدمه العملاء'] },
  { ar: 'المبيعات', en: 'Sales', terms: ['sales', 'المبيعات', 'مبيعات'] },
  { ar: 'المحاسبة', en: 'Accounting', terms: ['accounting', 'المحاسبة', 'محاسبة', 'accountant'] },
  { ar: 'الرواتب', en: 'Payroll', terms: ['payroll', 'الرواتب', 'رواتب'] },
  { ar: 'الموارد البشرية', en: 'HR', terms: ['human resources', 'hr', 'الموارد البشرية'] },
  { ar: 'التوظيف', en: 'Recruitment', terms: ['recruitment', 'التوظيف', 'توظيف'] },
  { ar: 'تحليل البيانات', en: 'Data analysis', terms: ['data analysis', 'تحليل البيانات'] },
  { ar: 'إدارة المشاريع', en: 'Project management', terms: ['project management', 'إدارة المشاريع'] },
  { ar: 'التسويق', en: 'Marketing', terms: ['marketing', 'التسويق', 'تسويق'] },
  { ar: 'القيادة', en: 'Leadership', terms: ['leadership', 'القيادة', 'قيادة'] },
  { ar: 'التفاوض', en: 'Negotiation', terms: ['negotiation', 'التفاوض'] },
];

const LANGUAGE_VOCABULARY = [
  { ar: 'العربية', en: 'Arabic', terms: ['العربية', 'عربي', 'arabic'] },
  { ar: 'الإنجليزية', en: 'English', terms: ['الإنجليزية', 'الانجليزية', 'انجليزي', 'english'] },
  { ar: 'الفرنسية', en: 'French', terms: ['الفرنسية', 'فرنسي', 'french'] },
  { ar: 'الأردية', en: 'Urdu', terms: ['الأردية', 'الاردية', 'اردو', 'urdu'] },
  { ar: 'الهندية', en: 'Hindi', terms: ['الهندية', 'هندي', 'hindi'] },
  { ar: 'الفلبينية', en: 'Tagalog', terms: ['الفلبينية', 'فلبيني', 'tagalog', 'filipino'] },
];

const EDUCATION_LEVELS = [
  { value: 'phd', terms: ['دكتوراه', 'دكتوراة', 'doctorate', 'phd', 'ph.d', 'ph.d.'] },
  { value: 'master', terms: ['ماجستير', 'master', 'masters', "master's", 'msc', 'mba'] },
  { value: 'bachelor', terms: ['بكالوريوس', 'بكلوريوس', 'بكالريوس', 'bachelor', 'bachelors', "bachelor's", 'bsc'] },
  { value: 'diploma', terms: ['دبلوم', 'diploma', 'associate degree', 'associate'] },
  { value: 'high_school', terms: ['ثانويه عامه', 'ثانويه', 'ثانوي', 'high school', 'secondary school'] },
];

const STOPWORDS = new Set([
  'في', 'من', 'علي', 'الى', 'الي', 'و', 'او', 'مع', 'عن', 'هذا', 'هذه', 'ذلك',
  'التي', 'الذي', 'ذو', 'خبره', 'خبرات', 'سنوات', 'سنه', 'عام', 'اعوام',
  'years', 'year', 'experience', 'and', 'or', 'of', 'the', 'a', 'an', 'with',
  'for', 'in', 'at', 'to', 'plus', 'minimum', 'at least',
]);

const ALIAS_TO_CANONICAL = new Map();
for (const item of SKILL_VOCABULARY) {
  for (const term of item.terms) {
    for (const token of matchTokens(term)) {
      if (!ALIAS_TO_CANONICAL.has(token)) ALIAS_TO_CANONICAL.set(token, item.en.toLowerCase());
    }
  }
}

export function canonicalise(tokens) {
  return tokens.map(token => ALIAS_TO_CANONICAL.get(token) || token);
}

export function significantTokens(value) {
  return canonicalise(matchTokens(value)).filter(
    token => token.length > 1 && !STOPWORDS.has(token) && !/^\d+$/.test(token)
  );
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termPattern(term) {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'iu');
}

function findTerm(text, term) {
  const match = termPattern(term).exec(text);
  return match ? match.index : -1;
}

function snippet(text, index, term) {
  if (index < 0) return null;
  const value = text.slice(Math.max(0, index - 30), index + term.length + 30).replace(/\n/g, ' ');
  return value.trim().slice(0, 160);
}

function cleanValue(value) {
  return String(value ?? '')
    .replace(/[|•·]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:：\-–—]+|[\s:：\-–—]+$/g, '')
    .slice(0, 120);
}

function detectVocabulary(normalised, vocabulary, tokens) {
  const found = [];
  for (const item of vocabulary) {
    if (item.terms.some(term => {
      const termTokens = canonicalise(matchTokens(term));
      return termTokens.length > 0 && termTokens.every(token => tokens.has(token));
    })) {
      found.push(item);
    }
  }
  return found;
}

function extractYears(text) {
  const patterns = [
    { re: /(\d{1,2})\s*\+?\s*(?:سنه|سنوات|عام|اعوام)(?![\p{L}])/gu, confidence: 'high' },
    { re: /(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?![\p{L}])/gi, confidence: 'high' },
    { re: /(?:خبره|خبرات|experience)[^\d\n]{0,20}(\d{1,2})/gi, confidence: 'high' },
    { re: /(?:اكثر من|over|more than)\s*(\d{1,2})\s*(?:سنه|سنوات|years?|yrs?)/gi, confidence: 'medium' },
  ];
  const matches = [];
  for (const { re, confidence } of patterns) {
    for (const match of text.matchAll(re)) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= 0 && value <= 60) {
        matches.push({ value, evidence: match[0].trim(), confidence });
      }
    }
  }
  return matches;
}

function extractDateSpan(text) {
  const years = [...new Set([...text.matchAll(/(?<!\d)((?:19|20)\d{2})(?!\d)/g)].map(match => Number(match[1])))].sort((a, b) => a - b);
  if (years.length < 2) return null;
  const start = years[0];
  const end = years[years.length - 1];
  const span = end - start;
  if (span < 1 || span > 60) return null;
  return { value: span, evidence: `${start}–${end}`, confidence: 'low' };
}

// A resume never labels the name, so it is found by position rather than by
// pattern: the line next to the email or phone, and failing that the top of the
// page. Anything that reads like a heading, a job title or a list is refused,
// because a wrong name is worse than no name at all.
const NAME_BLOCKLIST = /(?:resume|curriculum|vitae|\bcv\b|profile|personal|contact|summary|address|phone|email|education|qualification|experience|skills|languages|degree|bachelor|master|diploma|university|college|company|سيره|ذاتيه|معلومات|بيانات|الشخصيه|التواصل|ملخص|العنوان|الجوال|البريد|مؤهل|تعليم|خبرات|مهارات|لغات|شهادات|جامعه|كليه|شركه)/i;
const NAME_CONNECTORS = new Set(['of', 'and', 'in', 'for', 'the', 'at', 'with', '&', 'or']);
const NAME_TITLE_WORDS = /(?:engineer|manager|accountant|developer|designer|specialist|supervisor|officer|coordinator|teacher|nurse|technician|analyst|consultant|director|secretary|driver|worker|intern|leader|head|chief|president|chairman|assistant|محاسب|مهندس|مدير|مطور|مسؤول|منسق|معلم|ممرض|فني|محلل|مستشار|سكرتير|سائق|عامل|اداري|إداري|متدرب)/i;
const NAME_SENIORITY = new Set(['senior', 'junior', 'lead', 'principal', 'chief', 'head', 'deputy', 'acting', 'assistant', 'sr', 'jr', 'i', 'ii', 'iii']);

function nameCandidate(line) {
  const value = String(line ?? '').replace(/\s+/g, ' ').trim();
  if (value.length < 4 || value.length > 60) return null;
  if (/[0-9@\\/|:：<>()\[\]]/.test(value)) return null;
  if (/[,،؛]/.test(value)) return null;
  if (!/^[\p{L}\s.'’\-\u0640]+$/u.test(value)) return null;
  const tokens = value.split(' ').filter(Boolean);
  if (tokens.length < 2 || tokens.length > 5) return null;
  if (tokens.some(token => NAME_CONNECTORS.has(token.toLowerCase()))) return null;
  if (NAME_BLOCKLIST.test(value)) return null;
  const arabic = (value.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (value.match(/[A-Za-z]/g) || []).length;
  const titleLike = NAME_TITLE_WORDS.test(value);
  if (arabic >= 3 && arabic >= latin) return { value, script: 'ar', titleLike };
  if (latin >= 3 && latin > arabic) return { value, script: 'en', titleLike };
  return null;
}

// A single line often carries the name and the job title, because a PDF has no
// bold-to-plain cue once the text is flattened. The title words are peeled off
// the end so the line can still contribute a name.
function nameFromLine(line) {
  const candidate = nameCandidate(line);
  if (!candidate) return null;
  if (!candidate.titleLike) return candidate;
  const tokens = candidate.value.split(' ');
  let end = tokens.length;
  while (end > 2 && (NAME_TITLE_WORDS.test(tokens[end - 1]) || NAME_SENIORITY.has(tokens[end - 1].toLowerCase()))) end -= 1;
  if (end === tokens.length) return null;
  const stripped = nameCandidate(tokens.slice(0, end).join(' '));
  return stripped && !stripped.titleLike ? { ...stripped, trimmed: true } : null;
}

function extractName(lines) {
  const contactAt = lines.findIndex(line => line.includes('@') || /(?:\+?966|0)?5[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{3}/.test(line));
  if (contactAt >= 0) {
    for (const distance of [0, 1, 2, 3]) {
      const indexes = distance === 0 ? [contactAt] : [contactAt - distance, contactAt + distance];
      for (const index of indexes) {
        const found = index >= 0 && index < lines.length ? nameFromLine(lines[index]) : null;
        if (found) return { ...found, confidence: found.trimmed ? 'medium' : 'high', evidence: lines[index].slice(0, 120) };
      }
    }
  }
  for (let index = 0; index < Math.min(8, lines.length); index += 1) {
    const found = nameFromLine(lines[index]);
    if (found) return { ...found, confidence: found.trimmed ? 'low' : (index < 4 ? 'medium' : 'low'), evidence: lines[index].slice(0, 120) };
  }
  return null;
}

function extractEducation(text) {
  for (const level of EDUCATION_LEVELS) {
    for (const term of level.terms) {
      const index = findTerm(text, term);
      if (index >= 0) {
        return { value: level.value, evidence: snippet(text, index, term), confidence: 'high' };
      }
    }
  }
  return null;
}

export function extractResumeFacts(normalised) {
  const text = String(normalised ?? '');
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  const canonical = new Set(canonicalise(matchTokens(text)));
  const name = extractName(lines);

  const explicit = extractYears(text).sort((a, b) => b.value - a.value)[0] || null;
  const span = extractDateSpan(text);
  let years = null;
  const best = [explicit, span].filter(Boolean).sort((a, b) => b.value - a.value)[0];
  if (best) years = { value: Math.min(60, best.value), evidence: best.evidence, confidence: best.confidence };

  const education = extractEducation(text);
  const degrees = [];
  for (const level of EDUCATION_LEVELS) {
    for (const term of level.terms) {
      const line = lines.find(item => termPattern(term).test(item));
      if (line && !degrees.includes(line) && line.length <= 160) degrees.push(line);
    }
  }

  const employers = [];
  for (const line of lines) {
    const labelled = line.match(/(?:جهة العمل(?: الحالية)?|الشركة|company|employer)\s*[:：]\s*(.{2,80})/i);
    if (labelled) {
      const value = cleanValue(labelled[1]);
      if (value) employers.push(value);
    }
    const worked = line.match(/(?:عملت|أعمل|اعمل)\s+(?:في|بـ|ب)\s+(.{2,60})/i);
    if (worked) {
      const value = cleanValue(worked[1]);
      if (value) employers.push(value);
    }
  }

  let currentTitle = null;
  for (const line of lines) {
    const match = line.match(/(?:المسمى الوظيفي(?: الحالي)?|المسمى الحالي|الوظيفة الحالية|job title|current (?:job )?title)\s*[:：]\s*(.{2,80})/i);
    if (match) {
      const value = cleanValue(match[1]);
      if (value) currentTitle = { value, evidence: line.slice(0, 160) };
      break;
    }
  }
  if (!currentTitle) {
    const header = lines.slice(0, 15)
      .map(line => name?.value && line.startsWith(name.value + ' ') ? line.slice(name.value.length).trim() : line)
      .find(line => line && line !== name?.value && /[\p{L}]/u.test(line) && line.length <= 80 && !/(?:سيره|resume|curriculum|vitae|cv)/i.test(line));
    if (header) currentTitle = { value: header, evidence: header };
  }

  const certifications = [];
  for (const line of lines) {
    if (/(?:شهاد|دورات|دوره|certif|certificate|course)/i.test(line) && line.length <= 200 && !certifications.includes(line)) {
      certifications.push(line);
    }
  }

  const emails = [...new Set((text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map(item => item.toLowerCase()))].slice(0, 5);
  const phones = [];
  for (const match of text.matchAll(/(?:\+?966|00966|0)?[\s-]?5[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{3}/g)) {
    let digits = match[0].replace(/\D/g, '');
    if (digits.startsWith('00966')) digits = digits.slice(2);
    if (digits.startsWith('966')) digits = '+' + digits;
    else if (digits.startsWith('05')) digits = '+966' + digits.slice(1);
    else if (digits.startsWith('5')) digits = '+966' + digits;
    if (/^\+9665\d{8}$/.test(digits) && !phones.includes(digits)) phones.push(digits);
  }

  const languages = detectVocabulary(text, LANGUAGE_VOCABULARY, canonical).map(item => item.ar);
  const skills = detectVocabulary(text, SKILL_VOCABULARY, canonical).map(item => item.en.toLowerCase());
  const skillEvidence = detectVocabulary(text, SKILL_VOCABULARY, canonical).map(item => ({
    value: item.en.toLowerCase(), labelAr: item.ar, labelEn: item.en,
    evidence: item.terms.find(term => termPattern(term).test(text)) || item.en,
  }));

  return {
    name,
    years,
    currentTitle,
    employers: [...new Set(employers)].slice(0, 5),
    education,
    degrees: [...new Set(degrees)].slice(0, 5),
    skills,
    skillEvidence,
    languages,
    certifications: [...new Set(certifications)].slice(0, 6),
    emails,
    phones,
    headline: lines.slice(0, 15).join(' ').slice(0, 1200),
    textChars: text.length,
  };
}
