// Deterministic, explainable scoring. No model calls and no hidden weights:
// every point in the total is written down in the breakdown, so a recruiter can
// read the number back criterion by criterion. The score ranks applications; it
// never rejects anyone.

import {
  normaliseResumeText,
  extractResumeFacts,
  matchTokens,
  canonicalise,
  significantTokens,
} from './resume-parse.mjs';

export const MATCH_WEIGHTS = Object.freeze({ mustHave: 45, years: 20, education: 15, title: 10, niceToHave: 10 });

const EDUCATION_RANK = { high_school: 0, other: 0, diploma: 1, bachelor: 2, master: 3, phd: 4 };
const OCR_SCORE_CAP = 90;

function canonicalSet(parts) {
  const tokens = new Set();
  for (const part of parts) {
    if (!part) continue;
    for (const token of canonicalise(matchTokens(String(part)))) tokens.add(token);
  }
  return tokens;
}

function hasToken(tokenSet, token) {
  if (tokenSet.has(token)) return true;
  if (token.length >= 4) {
    for (const candidate of tokenSet) {
      if (candidate.length >= 4 && (candidate.startsWith(token) || token.startsWith(candidate))) return true;
    }
  }
  return false;
}

function matchRequirement(requirement, tokenSet) {
  const tokens = significantTokens(requirement);
  if (!tokens.length) return false;
  const hits = tokens.filter(token => hasToken(tokenSet, token)).length;
  const needed = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.6);
  return hits >= needed;
}

function resumeTokenSet(facts, text, candidate) {
  return canonicalSet([
    text,
    facts?.currentTitle?.value,
    facts?.headline,
    candidate?.currentJobTitle,
    ...(facts?.employers || []),
    ...(facts?.degrees || []),
    ...(facts?.skillEvidence || []).flatMap(item => [item.labelAr, item.labelEn]),
    ...(facts?.languages || []),
  ]);
}

function titleMatches(vacancy, job, facts, candidate, tokenSet) {
  const wanted = [vacancy?.titleAr, vacancy?.titleEn, job?.nameAr, job?.nameEn].filter(Boolean);
  return wanted.some((title) => {
    const tokens = significantTokens(title);
    if (!tokens.length) return false;
    return tokens.some(token => hasToken(tokenSet, token));
  });
}

export function scoreApplication({ candidate, document, vacancy, job } = {}) {
  const text = normaliseResumeText(document?.text || '');
  const status = document?.parseStatus || (text ? 'parsed' : 'failed');
  const facts = document?.parsed?.facts || (text ? extractResumeFacts(text) : null);

  if (!text || !facts || status === 'failed' || status === 'unsupported') {
    return {
      score: null,
      breakdown: [],
      missing: [],
      matches: [],
      notes: ['لا يوجد نص لتحليله'],
      status,
      source: document?.parseEngine || null,
    };
  }

  const tokenSet = resumeTokenSet(facts, text, candidate);
  const notes = [];
  const breakdown = [];

  const mustHave = (vacancy?.mustHave || []).map(item => String(item).trim()).filter(Boolean);
  const niceToHave = (vacancy?.niceToHave || []).map(item => String(item).trim()).filter(Boolean);
  const matchedMust = mustHave.filter(item => matchRequirement(item, tokenSet));
  const matchedNice = niceToHave.filter(item => matchRequirement(item, tokenSet));
  const missing = mustHave.filter(item => !matchedMust.includes(item));

  const mustGot = mustHave.length
    ? Math.round(MATCH_WEIGHTS.mustHave * matchedMust.length / mustHave.length)
    : MATCH_WEIGHTS.mustHave;
  breakdown.push({
    key: 'mustHave',
    labelAr: 'الشروط الإلزامية',
    labelEn: 'Must-have requirements',
    got: mustGot,
    max: MATCH_WEIGHTS.mustHave,
    detail: mustHave.length ? `${matchedMust.length} of ${mustHave.length} matched` : 'no must-have requirements listed',
    detailAr: mustHave.length ? `${matchedMust.length} من ${mustHave.length} متوافقة` : 'لا توجد شروط إلزامية',
    items: mustHave.map(item => ({ item, matched: matchedMust.includes(item) })),
  });

  const minYears = Number(vacancy?.minYears || 0);
  const resumeYears = Number(facts.years?.value ?? candidate?.totalYears);
  const haveYears = Number.isFinite(resumeYears) ? resumeYears : 0;
  const yearsGot = minYears > 0 ? Math.round(MATCH_WEIGHTS.years * Math.min(1, haveYears / minYears)) : 0;
  breakdown.push({
    key: 'years',
    labelAr: 'سنوات الخبرة',
    labelEn: 'Years of experience',
    got: yearsGot,
    max: MATCH_WEIGHTS.years,
    detail: minYears > 0 ? (haveYears >= minYears ? `${haveYears} ≥ ${minYears}` : `${haveYears} of ${minYears}`) : 'no minimum years set',
    detailAr: minYears > 0 ? (haveYears >= minYears ? `${haveYears} ≥ ${minYears}` : `${haveYears} من ${minYears}`) : 'لا يوجد حد أدنى للخبرة',
  });

  const requiredEducation = EDUCATION_RANK[vacancy?.educationLevel];
  const candidateEducation = EDUCATION_RANK[facts.education?.value ?? candidate?.educationLevel];
  const educationMet = requiredEducation === undefined || (Number.isFinite(candidateEducation) && candidateEducation >= requiredEducation);
  breakdown.push({
    key: 'education',
    labelAr: 'المؤهل العلمي',
    labelEn: 'Education',
    got: educationMet ? MATCH_WEIGHTS.education : 0,
    max: MATCH_WEIGHTS.education,
    detail: requiredEducation === undefined
      ? 'no education requirement (full credit)'
      : educationMet
        ? `meets ${vacancy?.educationLevel}`
        : `below the required ${vacancy?.educationLevel}`,
    detailAr: requiredEducation === undefined
      ? 'لا يوجد مؤهل مطلوب (درجة كاملة)'
      : educationMet
        ? `مطابق للمؤهل المطلوب ${vacancy?.educationLevel}`
        : `أقل من المؤهل المطلوب ${vacancy?.educationLevel}`,
  });

  const titleGot = titleMatches(vacancy, job, facts, candidate, tokenSet) ? MATCH_WEIGHTS.title : 0;
  breakdown.push({
    key: 'title',
    labelAr: 'ملاءمة المسمى',
    labelEn: 'Title relevance',
    got: titleGot,
    max: MATCH_WEIGHTS.title,
    detail: titleGot ? 'vacancy title appears in the resume header' : 'vacancy title not found in the resume header',
    detailAr: titleGot ? 'المسمى الوظيفي موجود في مقدمة السيرة' : 'لم يُعثر على المسمى الوظيفي في مقدمة السيرة',
  });

  const niceGot = niceToHave.length
    ? Math.round(MATCH_WEIGHTS.niceToHave * matchedNice.length / niceToHave.length)
    : MATCH_WEIGHTS.niceToHave;
  breakdown.push({
    key: 'niceToHave',
    labelAr: 'الشروط المفضّلة',
    labelEn: 'Nice-to-have requirements',
    got: niceGot,
    max: MATCH_WEIGHTS.niceToHave,
    detail: niceToHave.length ? `${matchedNice.length} of ${niceToHave.length} matched` : 'no nice-to-have requirements listed',
    detailAr: niceToHave.length ? `${matchedNice.length} من ${niceToHave.length} متوافقة` : 'لا توجد شروط مفضّلة',
    items: niceToHave.map(item => ({ item, matched: matchedNice.includes(item) })),
  });

  let score = breakdown.reduce((total, criterion) => total + criterion.got, 0);
  score = Math.max(0, Math.min(100, Math.round(score)));
  if (status === 'ocr' && score > OCR_SCORE_CAP) {
    // The breakdown still has to add up to the stored number, so the cap is an
    // explicit negative line rather than an unexplained adjustment.
    breakdown.push({
      key: 'ocrCap',
      labelAr: 'سقف التحليل الضوئي',
      labelEn: 'OCR cap',
      got: OCR_SCORE_CAP - score,
      max: 0,
      detail: `read by OCR; the total is capped at ${OCR_SCORE_CAP}`,
      detailAr: `قُرئت بالتعرف الضوئي؛ الدرجة محدودة بـ ${OCR_SCORE_CAP}`,
    });
    score = OCR_SCORE_CAP;
    notes.push('السيرة مقروءة بالتعرف الضوئي؛ الدرجة محدودة بـ90 (text read by OCR; score capped at 90)');
  }

  return {
    score,
    breakdown,
    missing,
    matches: matchedMust,
    notes,
    status,
    source: document?.parseEngine || null,
  };
}
