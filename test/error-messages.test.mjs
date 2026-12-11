// Every message the server can return must reach an Arabic client in Arabic.
// The response serializer runs messages through `localizeError`; this suite
// pins the behaviour and fails when a new English-only message is added without
// Arabic copy, so the gap cannot quietly reopen.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { createApplication } from '../server/index.mjs';
import { openDatabase } from '../server/db.mjs';
import { localizeError, isLocalized, zodIssueText } from '../server/error-messages.mjs';

const arabic = /[\u0600-\u06FF]/;

test('an already bilingual message keeps its Arabic side', () => {
  assert.equal(localizeError('اسم مطلوب / name required', 'ar'), 'اسم مطلوب');
  assert.equal(localizeError('name required / اسم مطلوب', 'ar'), 'اسم مطلوب');
  assert.equal(localizeError('Record not found / الصفحة غير موجودة', 'ar'), 'الصفحة غير موجودة');
});

test('fixed English messages resolve through the Arabic catalog', () => {
  const english = 'This advance still has an outstanding balance. Settle or reverse it before moving it to trash';
  assert.equal(localizeError(english, 'ar'), 'ما زال لهذه السلفة رصيد قائم. سوِّه أو اعكسه قبل نقلها إلى سلة المحذوفات');
  assert.equal(localizeError('Record not found', 'ar'), 'السجل غير موجود');
  assert.equal(localizeError('This advance still has an outstanding balance. Settle or reverse it before moving it to trash', 'en'), english);
});

test('messages with runtime values keep the values in the Arabic text', () => {
  assert.equal(localizeError('Cannot permanently delete «Advance» (advances): still referenced by payroll. Resolve those first.', 'ar'), 'لا يمكن الحذف النهائي «Advance» (advances): ما زالت تشير إليه سجلات: payroll. احسمها أولاً.');
  assert.equal(localizeError('Request exceeds 12 MB', 'ar'), 'يتجاوز الطلب 12 م.ب');
  assert.equal(localizeError('Deduction limit exceeded: over the monthly cap', 'ar'), 'تم تجاوز حد الخصم: over the monthly cap');
  assert.equal(localizeError('salary: Boolean required', 'ar'), 'salary: يلزم نعم أو لا');
});

test('Arabic zod issues are translated while English callers are unchanged', () => {
  assert.equal(zodIssueText({ code: 'invalid_type', path: ['name'], message: 'Invalid input: expected string' }, 'ar'), 'name: قيمة غير صالحة');
  assert.equal(zodIssueText({ code: 'too_small', path: [], message: 'Too small' }, 'ar'), 'القيمة أقل من الحد المسموح');
  assert.equal(zodIssueText({ code: 'invalid_type', path: ['name'], message: 'Invalid input: expected string' }, 'en'), 'name: Invalid input: expected string');
});

test('an unknown message falls back to its original text instead of an empty error', () => {
  assert.equal(localizeError('A message nobody translated yet', 'ar'), 'A message nobody translated yet');
});

test('every server message has Arabic copy', () => {
  const dir = path.resolve('server');
  const files = readdirSync(dir).filter((file) => file.endsWith('.mjs'));
  const missing = [];
  for (const file of files) {
    const source = readFileSync(path.join(dir, file), 'utf8');
    const literal = /\b(?:fail|new Error)\(\s*(`|'|")((?:\\.|(?!\1)[^\\])*)\1/g;
    let match;
    while ((match = literal.exec(source))) {
      const raw = match[2];
      const line = source.slice(0, match.index).split('\n').length;
      // Template literals hold `${…}` expressions; substitute a value so the
      // rendered shape can be checked against the interpolation rules.
      let sample = raw.replace(/\$\{[^}]*\}/g, '1');
      // Messages built by concatenation are written as a trailing prefix.
      if (/[:]\s$/.test(sample)) sample += '1';
      if (!isLocalized(sample)) missing.push(`${file}:${line}: ${raw.slice(0, 120)}`);
    }
  }
  assert.deepEqual(missing, [], `English-only server messages:\n${missing.join('\n')}`);
});

test('the HTTP error response follows the language the client asks for', async (t) => {
  mkdirSync('test-output', { recursive: true });
  process.env.STORAGE_PATH = path.resolve('test-output', 'error-messages-uploads');
  process.env.KEY_PATH = path.resolve('test-output', 'test-storage.key');
  const db = openDatabase(':memory:');
  const { server } = createApplication({ db, disableJobs: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const call = (route, { lang, cookie, ...init } = {}) =>
    fetch(base + route, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...(lang ? { 'x-lang': lang } : {}),
      },
    });

  const setup = await call('/api/setup', {
    method: 'POST',
    body: JSON.stringify({
      companyNameAr: 'شركة اختبار خيالية',
      companyNameEn: 'Fictional Test Co.',
      adminName: 'Test Owner',
      email: 'owner@example.invalid',
      password: 'Fictional-Owner-Password-2026!',
      branchNameAr: 'الفرع الرئيسي',
      branchNameEn: 'Head office',
    }),
  });
  assert.equal(setup.status, 201);
  const cookie = setup.headers.get('set-cookie').split(';')[0];

  // The sign-in gate answers before routing, so an anonymous unknown route
  // reports the Arabic sign-in message rather than a bare English 401.
  const anonymous = await call('/api/not-a-page', { lang: 'ar' });
  assert.equal(anonymous.status, 401);
  assert.match((await anonymous.json()).error, arabic_test_text('يرجى تسجيل الدخول'));

  const arabic = await call('/api/not-a-page', { lang: 'ar', cookie });
  assert.equal(arabic.status, 404);
  assert.match((await arabic.json()).error, arabic_test_text('الصفحة غير موجودة'));
  const english = await call('/api/not-a-page', { lang: 'en', cookie });
  assert.match((await english.json()).error, /Endpoint not found/);
  const neither = await call('/api/not-a-page', { cookie });
  assert.match((await neither.json()).error, /Endpoint not found/);
  const saved = await call('/api/views', {
    method: 'POST',
    lang: 'ar',
    cookie,
    body: JSON.stringify({ collection: 'employees', name: 'عرض', data: {} }),
  });
  assert.equal(saved.status, 201);
  const duplicate = await call('/api/views', {
    method: 'POST',
    lang: 'ar',
    cookie,
    body: JSON.stringify({ collection: 'employees', name: 'عرض', data: {} }),
  });
  assert.equal(duplicate.status, 409);
  assert.match((await duplicate.json()).error, arabic_test_text('توجد طريقة عرض بهذا الاسم'));
});

function arabic_test_text(text) {
  return new RegExp(text);
}
