import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord } from '../server/business.mjs';
import { initInspections, inspectionDefinition, createInspectionVisit } from '../server/inspections.mjs';
import { createApplication } from '../server/index.mjs';
import { createSession } from '../server/security.mjs';
import { mapGoogleResponse, importGoogleFormResponses } from '../server/google-form-ingest.mjs';

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  initInspections(db);
  const branch = createRecord(db, 'branches', { nameAr: 'فرع تجريبي', nameEn: 'Demo Branch' });
  db.prepare(`INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('inspector-1', 'inspector@example.invalid', 'المفتش التجريبي', 'not-used', 'manager', '{}', '[]', '[]', new Date().toISOString());
  const admin = { id: 'admin-1', name: 'المدير', email: 'admin@example.invalid', role: 'administrator', permissions: {}, branches: [], modules: [] };
  t.after(() => db.close());
  return { db, branch, admin };
}

function googleResponse(branch, overrides = {}) {
  const headers = ['Timestamp', 'Email Address', 'اسم الفرع', 'اسم المفتش / المشرف', 'تاريخ التفتيش', 'وقت التفتيش', 'اسم مدير / مسؤول الفرع'];
  const values = ['2026-01-01T07:00:00.000Z', 'inspector@example.invalid', branch.nameAr || 'فرع تجريبي', 'المفتش التجريبي', '01/01/2026', '10:00', 'مدير الفرع'];
  for (const section of inspectionDefinition.sections) {
    for (const item of section.items) {
      headers.push(item.type === 'notes' ? item.text : item.form_title);
      if (item.type === 'yes_no') values.push(overrides.answers?.[item.id] === undefined ? 'نعم' : overrides.answers[item.id]);
      else if (item.type === 'notes') values.push(overrides.notes?.[item.id] || `ملاحظات ${item.id}`);
      else values.push(overrides.text?.[item.id] || '');
    }
  }
  return {
    submissionId: overrides.submissionId || 'spreadsheet:1420677334:2',
    spreadsheetId: 'spreadsheet', sheetId: 1420677334, rowNumber: 2,
    timestamp: '2026-01-01T07:00:00.000Z', email: 'inspector@example.invalid', headers, values,
  };
}

function feedResponse(payload) {
  return { ok: true, status: 200, json: async () => payload };
}

test('Apps Script bridge uses script properties without placeholder credentials', () => {
  const source = readFileSync(new URL('../scripts/google-form-bridge.gs', import.meta.url), 'utf8');
  assert.ok(!/REPLACE[_]WITH[_]A[_]LONG[_]RANDOM[_]TOKEN/.test(source));
  assert.match(source, /PropertiesService\.getScriptProperties/);
});

test('Google response mapping resolves metadata, branch names, inspector accounts, and repeated notes', t => {
  const { db, branch } = fixture(t);
  const response = googleResponse(branch, {
    answers: { Q001: 'لا' },
    notes: { N01: 'ملاحظة القسم الأول', N02: 'ملاحظة القسم الثاني' },
  });
  const mapped = mapGoogleResponse(response, db);
  assert.equal(mapped.branchId, branch.id);
  assert.equal(mapped.inspectorUserId, 'inspector-1');
  assert.equal(mapped.inspectorEmail, 'inspector@example.invalid');
  assert.equal(mapped.inspectionDate, '2026-01-01');
  assert.equal(mapped.inspectionTime, '10:00');
  assert.equal(mapped.inspectedAt, '2026-01-01T07:00:00.000Z');
  assert.equal(mapped.answers.Q001, 'لا');
  assert.equal(mapped.answers.N01, 'ملاحظة القسم الأول');
  assert.equal(mapped.answers.N02, 'ملاحظة القسم الثاني');
});

test('live Google header and answer variants map without losing fields', t => {
  const { db, admin } = fixture(t);
  const riyadh = createRecord(db, 'branches', { nameAr: 'طريق الرياض', nameEn: 'Riyadh Road' });
  const response = googleResponse({ nameAr: 'فرع الرياض' });
  response.timestamp = '';
  response.headers[0] = 'طابع زمني';
  response.values[0] = '2026-01-01T07:00:00.000Z';
  response.values[2] = 'فرع الرياض';
  response.headers[7] = '1. هل الباب المؤدي للمطبخ من الامام والخلف نظيف وخالٍ من الدهون والأوساخ؟';
  let itemIndex = 7;
  for (const section of inspectionDefinition.sections) {
    for (const item of section.items) {
      if (item.type === 'yes_no') response.values[itemIndex] = 'مطبق';
      itemIndex += 1;
    }
  }
  const workforceHeader = response.headers.find(header => String(header).includes('حصر عدد العمالة على الكفالة'));
  response.headers.push(workforceHeader, workforceHeader, 'توقيع المفتش / المشرف (اكتب الاسم)');
  response.values.push('مكتمل', '5', 'المفتش');
  const mapped = mapGoogleResponse(response, db);
  assert.equal(mapped.branchId, riyadh.id);
  assert.equal(mapped.inspectedAt, '2026-01-01T07:00:00.000Z');
  const created = createInspectionVisit(db, admin, mapped, new Date('2026-01-02T00:00:00Z'), () => {}, { ingestion: true, sourceKey: 'live-variants' });
  assert.equal(created.data.answers.Q001, 'yes');
  assert.equal(created.data.answers.F003, 'مكتمل | 5');
  assert.equal(created.data.summary.nonCompliant, 0);
  assert.equal(created.data.actions.length, 0);
});

test('Google response mapping rejects unknown columns instead of silently losing answers', t => {
  const { db, branch } = fixture(t);
  const response = googleResponse(branch);
  response.headers.push('سؤال غير موجود');
  response.values.push('إجابة');
  assert.throws(() => mapGoogleResponse(response, db), /Unmapped Google Form columns/);
});

test('Google ingestion preserves blank answers as unanswered instead of dropping the visit', t => {
  const { db, branch, admin } = fixture(t);
  const response = googleResponse(branch, { answers: { Q001: '', Q193: '' } });
  const mapped = mapGoogleResponse(response, db);
  const created = createInspectionVisit(db, admin, mapped, new Date('2026-01-02T00:00:00Z'), () => {}, { ingestion: true, sourceKey: 'blank-answers' });
  assert.equal(created.status, 201);
  assert.equal(created.data.answers.Q001, '');
  assert.equal(created.data.answers.Q193, '');
  assert.equal(created.data.summary.unanswered, 2);
  assert.equal(created.data.actions.length, 0);
});

test('Google ingestion creates visits and corrective actions and skips duplicate submissions', async t => {
  const { db, branch, admin } = fixture(t);
  const response = googleResponse(branch, { answers: { Q001: 'لا', Q002: 'لا' } });
  const previousUrl = process.env.GOOGLE_FORM_FEED_URL, previousToken = process.env.GOOGLE_FORM_INGEST_TOKEN;
  process.env.GOOGLE_FORM_FEED_URL = 'https://example.invalid/feed';
  process.env.GOOGLE_FORM_INGEST_TOKEN = 'test-only-token';
  t.after(() => {
    if (previousUrl === undefined) delete process.env.GOOGLE_FORM_FEED_URL; else process.env.GOOGLE_FORM_FEED_URL = previousUrl;
    if (previousToken === undefined) delete process.env.GOOGLE_FORM_INGEST_TOKEN; else process.env.GOOGLE_FORM_INGEST_TOKEN = previousToken;
  });
  let requests = 0;
  const fetchImpl = async (url, options) => {
    requests += 1;
    assert.equal(url, process.env.GOOGLE_FORM_FEED_URL);
    assert.equal(options.headers['x-ingest-token'], 'test-only-token');
    return feedResponse({ responses: [response] });
  };
  const first = await importGoogleFormResponses({ db, user: admin, fetchImpl, now: new Date('2026-01-02T00:00:00Z') });
  assert.deepEqual({ received: first.data.received, created: first.data.created, skipped: first.data.skipped, errors: first.data.errors.length }, { received: 1, created: 1, skipped: 0, errors: 0 });
  const stored = db.prepare('SELECT * FROM inspection_visits WHERE source_key=?').get(response.submissionId);
  assert.ok(stored);
  assert.equal(stored.inspector_user_id, 'inspector-1');
  assert.equal(db.prepare('SELECT count(*) AS count FROM inspection_actions WHERE visit_id=?').get(stored.id).count, 2);
  const second = await importGoogleFormResponses({ db, user: admin, fetchImpl, now: new Date('2026-01-02T00:00:00Z') });
  assert.deepEqual({ created: second.data.created, skipped: second.data.skipped, errors: second.data.errors.length }, { created: 0, skipped: 1, errors: 0 });
  assert.equal(db.prepare('SELECT count(*) AS count FROM inspection_visits').get().count, 1);
  assert.equal(requests, 2);
});

test('Google ingestion reports configuration and feed failures', async t => {
  const { db, admin } = fixture(t);
  const previousUrl = process.env.GOOGLE_FORM_FEED_URL, previousToken = process.env.GOOGLE_FORM_INGEST_TOKEN;
  delete process.env.GOOGLE_FORM_FEED_URL;
  delete process.env.GOOGLE_FORM_INGEST_TOKEN;
  t.after(() => {
    if (previousUrl !== undefined) process.env.GOOGLE_FORM_FEED_URL = previousUrl;
    if (previousToken !== undefined) process.env.GOOGLE_FORM_INGEST_TOKEN = previousToken;
  });
  await assert.rejects(importGoogleFormResponses({ db, user: admin, fetchImpl: async () => feedResponse({ responses: [] }) }), error => error.status === 503);
  process.env.GOOGLE_FORM_FEED_URL = 'https://example.invalid/feed';
  process.env.GOOGLE_FORM_INGEST_TOKEN = 'test-only-token';
  await assert.rejects(importGoogleFormResponses({ db, user: admin, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) }), error => error.status === 502);
  await assert.rejects(importGoogleFormResponses({ db, user: admin, fetchImpl: async () => feedResponse({ error: 'Unauthorized / غير مصرح' }) }), error => error.status === 502);
});

test('Google ingestion retries an unauthorized header with the query token', async t => {
  const { db, admin } = fixture(t);
  const previousUrl = process.env.GOOGLE_FORM_FEED_URL, previousToken = process.env.GOOGLE_FORM_INGEST_TOKEN;
  process.env.GOOGLE_FORM_FEED_URL = 'https://example.invalid/feed';
  process.env.GOOGLE_FORM_INGEST_TOKEN = 'test-only-token';
  t.after(() => {
    if (previousUrl === undefined) delete process.env.GOOGLE_FORM_FEED_URL; else process.env.GOOGLE_FORM_FEED_URL = previousUrl;
    if (previousToken === undefined) delete process.env.GOOGLE_FORM_INGEST_TOKEN; else process.env.GOOGLE_FORM_INGEST_TOKEN = previousToken;
  });
  let calls = 0;
  const result = await importGoogleFormResponses({
    db,
    user: admin,
    fetchImpl: async (url, options) => {
      calls += 1;
      if (calls === 1) return feedResponse({ error: 'Unauthorized / غير مصرح' });
      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get('token'), 'test-only-token');
      assert.equal(options.headers['x-ingest-token'], 'test-only-token');
      return feedResponse({ responses: [] });
    },
  });
  assert.equal(result.data.received, 0);
  assert.equal(calls, 2);
});

test('HTTP import route requires a session and reports missing feed configuration', async t => {
  const db = openDatabase(':memory:');
  const { server } = createApplication({ db, disableJobs: true });
  db.prepare(`INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('http-admin', 'http-admin@example.invalid', 'HTTP Admin', 'not-used', 'administrator', '{}', '[]', '[]', new Date().toISOString());
  const session = createSession(db, 'http-admin');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const previousUrl = process.env.GOOGLE_FORM_FEED_URL, previousToken = process.env.GOOGLE_FORM_INGEST_TOKEN;
  delete process.env.GOOGLE_FORM_FEED_URL;
  delete process.env.GOOGLE_FORM_INGEST_TOKEN;
  t.after(() => {
    if (previousUrl !== undefined) process.env.GOOGLE_FORM_FEED_URL = previousUrl;
    if (previousToken !== undefined) process.env.GOOGLE_FORM_INGEST_TOKEN = previousToken;
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = cookie => fetch(`${base}/api/inspections/google-form/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: '{}',
  });
  const anonymous = await post('');
  assert.equal(anonymous.status, 401);
  const authenticated = await post(`amhr_session=${session}`);
  assert.equal(authenticated.status, 503);
  assert.match((await authenticated.json()).error, /Unable to complete this request/);
});
