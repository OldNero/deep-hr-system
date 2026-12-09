import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, getRecord, listRecords } from '../server/business.mjs';
import {
  PARSER_VERSION,
  normaliseResumeText,
  extractResumeFacts,
  matchTokens,
  canonicalise,
} from '../server/resume-parse.mjs';
import { scoreApplication, MATCH_WEIGHTS } from '../server/match-score.mjs';

const sampleResume = 'محاسب\nخبره 7 سنوات\nبكالوريوس محاسبه\nمهارات: اكسل';

function factsOf(text) {
  return extractResumeFacts(normaliseResumeText(text));
}

test('the name is read next to the contact block, in either script', () => {
  const english = factsOf('CURRICULUM VITAE\nAhmed Ali Saleh\nAccountant\nahmed.ali@example.com\n7 years of experience');
  assert.equal(english.name.value, 'Ahmed Ali Saleh');
  assert.equal(english.name.script, 'en');
  assert.equal(english.name.confidence, 'high');
  const arabic = factsOf('محمد عبدالله الحربي\nمحاسب\nجوال 0551234567\nخبره 5 سنوات');
  assert.equal(arabic.name.value, 'محمد عبدالله الحربي');
  assert.equal(arabic.name.script, 'ar');
});

test('a section heading or a degree is never mistaken for the name', () => {
  assert.equal(factsOf('Professional Summary\nExperienced accountant with 9 years of accounting work.\nEducation\nBachelor of Accounting').name, null);
});

test('the detected name is not reused as the current title', () => {
  const facts = factsOf('Sara Khalid Al Otaibi\nsara@example.com\nCivil Engineer');
  assert.equal(facts.name.value, 'Sara Khalid Al Otaibi');
  assert.notEqual(facts.currentTitle?.value, 'Sara Khalid Al Otaibi');
});

test('normalisation joins glyph-spaced words, unifies alef and converts Arabic-Indic digits', () => {
  assert.equal(normaliseResumeText('ا ل م و ظ ف'), 'الموظف');
  assert.equal(normaliseResumeText('أحمد'), 'احمد');
  assert.equal(normaliseResumeText('٧ سنوات'), '7 سنوات');
  assert.equal(normaliseResumeText('١٢٣'), '123');
});

test('years of experience are read from explicit counts and fall back to a date span only at low confidence', () => {
  assert.deepEqual({ value: factsOf('خبره 7 سنوات').years.value, confidence: factsOf('خبره 7 سنوات').years.confidence }, { value: 7, confidence: 'high' });
  assert.equal(factsOf('More than 4 years of experience').years.value, 4);
  const span = factsOf('Accountant 2019 - 2025');
  assert.equal(span.years.value, 6);
  assert.equal(span.years.confidence, 'low');
  assert.equal(factsOf('خبره طويله في المجال').years, null);
});

test('education level is recognised in both languages', () => {
  assert.equal(factsOf('حاصل على بكالوريوس في المحاسبه').education.value, 'bachelor');
  assert.equal(factsOf('Master of Business Administration').education.value, 'master');
  assert.equal(factsOf('ثانويه عامه').education.value, 'high_school');
  assert.equal(factsOf('شهاده دبلوم محاسبه').education.value, 'diploma');
});

test('Arabic skill aliases match English must-have requirements through one canonical token', () => {
  assert.equal(factsOf('مهارات: اكسل').skills.includes('excel'), true);
  const scored = scoreApplication({
    candidate: { nameAr: 'مرشح' },
    document: { parseStatus: 'parsed', text: sampleResume },
    vacancy: { mustHave: ['Excel'], educationLevel: 'bachelor', minYears: 5, titleAr: 'محاسب', niceToHave: ['Reporting'] },
  });
  assert.equal(scored.score, MATCH_WEIGHTS.mustHave + MATCH_WEIGHTS.years + MATCH_WEIGHTS.education + MATCH_WEIGHTS.title);
  assert.deepEqual(scored.matches, ['Excel']);
  assert.deepEqual(scored.breakdown.map(row => row.key), ['mustHave', 'years', 'education', 'title', 'niceToHave']);
  assert.equal(scored.breakdown[0].got, MATCH_WEIGHTS.mustHave);
});

test('every point of the score is written down in the breakdown', () => {
  for (const document of [
    { parseStatus: 'parsed', text: sampleResume },
    { parseStatus: 'ocr', text: sampleResume },
  ]) {
    const scored = scoreApplication({ document, vacancy: { mustHave: ['Excel'], educationLevel: 'bachelor', minYears: 5, titleAr: 'محاسب' } });
    assert.equal(scored.breakdown.reduce((total, row) => total + row.got, 0), scored.score);
  }
});

test('OCR-read resumes are capped at 90 with an explicit negative line', () => {
  const empty = { mustHave: ['Excel'], educationLevel: 'bachelor', minYears: 5, titleAr: 'محاسب' };
  const plain = scoreApplication({ document: { parseStatus: 'parsed', text: sampleResume }, vacancy: { educationLevel: 'bachelor', minYears: 5, titleAr: 'محاسب' } });
  assert.equal(plain.score, 100);
  const ocr = scoreApplication({ document: { parseStatus: 'ocr', text: sampleResume }, vacancy: empty });
  assert.equal(ocr.score, 90);
  assert.equal(ocr.breakdown.at(-1).key, 'ocrCap');
  assert.equal(ocr.breakdown.at(-1).got, -10);
  assert.match(ocr.notes.join(' '), /OCR|capped/i);
});

test('a document with no analysable text yields no score instead of a misleading zero', () => {
  const failed = scoreApplication({ document: { parseStatus: 'failed', text: '' }, vacancy: { mustHave: ['Excel'] } });
  assert.equal(failed.score, null);
  assert.deepEqual(failed.breakdown, []);
  assert.equal(failed.notes[0], 'لا يوجد نص لتحليله');
  const unsupported = scoreApplication({ document: { parseStatus: 'unsupported' } });
  assert.equal(unsupported.score, null);
});

test('scoring is deterministic for identical input', () => {
  const input = { document: { parseStatus: 'parsed', text: sampleResume }, vacancy: { mustHave: ['Excel', 'SQL'], educationLevel: 'bachelor', minYears: 5, titleAr: 'محاسب' } };
  assert.equal(JSON.stringify(scoreApplication(input)), JSON.stringify(scoreApplication(input)));
});

test('canonicalisation maps aliases to one token', () => {
  assert.deepEqual([...new Set(canonicalise(matchTokens('Excel إكسل اكسل')))], ['excel']);
});

test('parsed facts survive the database round trip without schema changes', () => {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const candidate = createRecord(db, 'candidates', { nameAr: 'مرشح تجريبي' });
  const document = createRecord(db, 'candidateDocuments', { candidateId: candidate.id, kind: 'resume' });
  const facts = factsOf(sampleResume);
  updateRecord(db, 'candidateDocuments', document.id, {
    parseStatus: 'parsed',
    parserVersion: PARSER_VERSION,
    text: sampleResume,
    parsed: { version: PARSER_VERSION, facts },
  }, { internal: true });
  const stored = getRecord(db, 'candidateDocuments', document.id);
  assert.equal(stored.parseStatus, 'parsed');
  assert.equal(stored.parserVersion, PARSER_VERSION);
  assert.equal(stored.parsed.facts.years.value, 7);
  assert.equal(stored.parsed.facts.education.value, 'bachelor');
  assert.equal(stored.parsed.facts.skills[0], 'excel');
  assert.equal(listRecords(db, 'candidateDocuments').length, 1);
  db.close();
});
