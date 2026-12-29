import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord } from '../server/business.mjs';
import { handleInspections, initInspections, inspectionDefinition } from '../server/inspections.mjs';
import { createApplication } from '../server/index.mjs';

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  initInspections(db);
  setSetting(db, 'company', { nameAr: 'شركة تجريبية', nameEn: 'Fictional Company' });
  const branch = createRecord(db, 'branches', { nameAr: 'فرع تجريبي', nameEn: 'Demo Branch' });
  const user = { id: 'admin-1', name: 'مدير النظام', email: 'admin@example.invalid', role: 'administrator', permissions: {}, branches: [], modules: [] };
  const call = (path, method = 'GET', body = {}, actor = user) => {
    const url = new URL(path, 'http://localhost');
    return handleInspections({
      db, user: actor, method, path: url.pathname, body, url, audit: () => {}, now: new Date('2026-01-01T10:00:00Z'),
    });
  };
  t.after(() => db.close());
  return { db, branch, user, call };
}

function answers(overrides = {}) {
  const result = {};
  for (const section of inspectionDefinition.sections) for (const item of section.items) {
    result[item.id] = item.type === 'yes_no' ? 'yes' : '';
  }
  return { ...result, ...overrides };
}

const visitBody = (branchId, overrides = {}) => ({
  branchId,
  inspectorName: 'المفتش التجريبي',
  branchManagerName: 'مدير الفرع',
  inspectionDate: '2026-01-01',
  inspectionTime: '10:00',
  answers: answers(),
  ...overrides,
});

test('inspection visits create scored corrective actions, handovers, and DOCX reports', async t => {
  const { branch, call } = fixture(t);
  const created = await call('/api/inspections', 'POST', visitBody(branch.id, { answers: answers({ Q001: 'no' }) }));
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const visit = created.data;
  const totalYesNo = inspectionDefinition.sections.flatMap(section => section.items).filter(item => item.type === 'yes_no').length;
  assert.equal(visit.summary.compliant, totalYesNo - 1);
  assert.equal(visit.summary.nonCompliant, 1);
  assert.equal(visit.summary.complianceRate, Math.round((totalYesNo - 1) / totalYesNo * 10000) / 100);
  assert.equal(visit.inspectorUserId, 'admin-1');
  assert.equal(visit.actions.length, 1);
  assert.equal(visit.actions[0].ownerName, 'المفتش التجريبي');
  assert.equal(visit.actions[0].dueDate, '2026-01-08');

  const list = await call('/api/inspections');
  assert.equal(list.data.visits.length, 1);
  assert.equal(list.data.actions.length, 1);
  const handover = await call(`/api/inspections/handover?branchId=${branch.id}`);
  assert.equal(handover.data.lastVisit.id, visit.id);
  assert.equal(handover.data.actions.length, 1);

  await assert.rejects(
    call(`/api/inspections/${visit.id}/actions/${visit.actions[0].id}`, 'PATCH', { version: 99, status: 'resolved' }),
    error => error.status === 409,
  );
  await assert.rejects(
    call(`/api/inspections/${visit.id}/actions/${visit.actions[0].id}`, 'PATCH', { version: visit.actions[0].version, status: 'verified_closed' }),
    error => error.status === 400,
  );
  const closed = await call(`/api/inspections/${visit.id}/actions/${visit.actions[0].id}`, 'PATCH', {
    version: visit.actions[0].version,
    status: 'verified_closed',
    resolutionNotes: 'تم الإصلاح والتحقق',
  });
  assert.equal(closed.data.status, 'verified_closed');
  assert.ok(closed.data.closedAt);
  assert.equal((await call(`/api/inspections/handover?branchId=${branch.id}`)).data.actions.length, 0);

  const html = await call(`/api/inspections/${visit.id}/report?format=html`);
  assert.equal(html.raw, true);
  assert.match(html.data, /المفتش التجريبي/);
  assert.match(html.data, /إجراءات تصحيحية/);
  const docx = await call(`/api/inspections/${visit.id}/report?format=docx`);
  assert.equal(docx.raw, true);
  assert.ok(Buffer.isBuffer(docx.data));
  assert.equal(docx.data.subarray(0, 2).toString(), 'PK');
  const zip = await JSZip.loadAsync(docx.data);
  const documentXml = await zip.file('word/document.xml').async('string');
  assert.match(documentXml, /الباب المؤدي للمطبخ/);
  assert.match(documentXml, /إجراءات تصحيحية/);
});

test('inspection validation and branch permissions are enforced', async t => {
  const { db, branch, user, call } = fixture(t);
  await assert.rejects(call('/api/inspections', 'POST', visitBody(branch.id, { answers: answers({ Q001: '' }) })), error => error.status === 400);
  await assert.rejects(call('/api/inspections', 'POST', visitBody(branch.id, { answers: answers({ UNKNOWN: 'yes' }) })), error => error.status === 400);

  const viewer = { ...user, id: 'viewer-1', role: 'viewer' };
  assert.deepEqual((await call('/api/inspections', 'GET', {}, viewer)).data.visits, []);
  await assert.rejects(call('/api/inspections', 'POST', visitBody(branch.id), viewer), error => error.status === 403);

  const otherBranch = createRecord(db, 'branches', { nameAr: 'فرع آخر', nameEn: 'Other Branch' });
  const restricted = { ...user, id: 'manager-1', role: 'manager', branches: [otherBranch.id] };
  await assert.rejects(call('/api/inspections', 'POST', visitBody(branch.id), restricted), error => error.status === 403);
  const created = await call('/api/inspections', 'POST', visitBody(otherBranch.id), restricted);
  assert.equal(created.status, 201);
  const restrictedList = await call('/api/inspections', 'GET', {}, restricted);
  assert.deepEqual(restrictedList.data.visits.map(visit => visit.branchId), [otherBranch.id]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM inspection_visits').get().n, 1);
});

test('visits retain their definition snapshot and actual Riyadh inspection timestamp', async t => {
  const { db, branch, call } = fixture(t);
  const created = await call('/api/inspections', 'POST', visitBody(branch.id, { answers: answers({ Q001: 'no', Q002: 'no' }) }));
  const visit = created.data;
  assert.equal(visit.inspectedAt, '2026-01-01T07:00:00.000Z');
  assert.match(visit.definitionVersion, /^1-[a-f0-9]{12}$/);
  const stored = db.prepare('SELECT definition_snapshot FROM inspection_visits WHERE id=?').get(visit.id);
  assert.equal(JSON.parse(stored.definition_snapshot).sections[0].title, inspectionDefinition.sections[0].title);

  const originalTitle = inspectionDefinition.sections[0].title;
  try {
    inspectionDefinition.sections[0].title = 'عنوان تم تغييره بعد الزيارة';
    const report = await call(`/api/inspections/${visit.id}/report?format=html`);
    assert.ok(report.data.includes(originalTitle));
    assert.ok(!report.data.includes('عنوان تم تغييره بعد الزيارة'));
  } finally {
    inspectionDefinition.sections[0].title = originalTitle;
  }
});

test('legacy inspection tables are migrated without losing visit history', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE branches(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE inspection_visits(
      id TEXT PRIMARY KEY,branch_id TEXT NOT NULL,inspector_name TEXT NOT NULL,inspector_user_id TEXT,
      inspector_email TEXT NOT NULL DEFAULT '',branch_manager_name TEXT NOT NULL,inspection_date TEXT NOT NULL,
      inspection_time TEXT NOT NULL DEFAULT '',inspected_at TEXT NOT NULL,answers TEXT NOT NULL,
      summary TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL
    );
    INSERT INTO branches VALUES('branch-1','{"nameAr":"فرع قديم"}');
    INSERT INTO inspection_visits VALUES('visit-1','branch-1','مفتش','user-1','','مدير','2026-01-01','10:00','2026-01-01T07:00:00.000Z','{}','{}','user-1','2026-01-01T07:00:00.000Z');
  `);
  initInspections(db);
  const columns = db.prepare('PRAGMA table_info(inspection_visits)').all().map(column => column.name);
  assert.ok(columns.includes('definition_version'));
  assert.ok(columns.includes('definition_snapshot'));
  const visit = db.prepare('SELECT definition_version,definition_snapshot FROM inspection_visits WHERE id=?').get('visit-1');
  assert.match(visit.definition_version, /^1-[a-f0-9]{12}$/);
  assert.equal(JSON.parse(visit.definition_snapshot).sections.length, 12);
});

test('visit retrieval uses a bounded number of queries as actions grow', async t => {
  const { db, branch, call } = fixture(t);
  const created = await call('/api/inspections', 'POST', visitBody(branch.id, { answers: answers({ Q001: 'no', Q002: 'no', Q003: 'no' }) }));
  const originalPrepare = db.prepare.bind(db);
  let queries = 0;
  db.prepare = sql => { queries += 1; return originalPrepare(sql); };
  try {
    const result = await call(`/api/inspections/${created.data.id}`);
    assert.equal(result.data.actions.length, 3);
    assert.ok(queries <= 3, `Expected at most 3 queries, received ${queries}`);
  } finally {
    db.prepare = originalPrepare;
  }
});

test('HTTP server exposes authenticated inspection creation and DOCX download', async t => {
  const db = openDatabase(':memory:');
  const { server } = createApplication({ db, disableJobs: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const request = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
  };
  const setup = await request('/api/setup', 'POST', {
    companyNameAr: 'شركة اختبار التفتيش', companyNameEn: 'Inspection Test Company', adminName: 'Test owner',
    email: 'inspection-owner@example.invalid', password: 'Fictional-Inspection-Password!', branchNameAr: 'فرع الاختبار', branchNameEn: 'Test branch',
  });
  assert.equal(setup.status, 201, JSON.stringify(setup.data));
  cookie = setup.cookie;
  const boot = await request('/api/bootstrap');
  const branch = boot.data.branches[0];
  const created = await request('/api/inspections', 'POST', visitBody(branch.id, { answers: answers({ Q001: 'no' }) }));
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.actions.length, 1);
  const definition = await request('/api/inspections/definition');
  assert.equal(definition.status, 200);
  assert.equal(definition.data.sections.length, 12);
  const report = await fetch(`${base}/api/inspections/${created.data.id}/report?format=docx`, { headers: { Cookie: cookie } });
  assert.equal(report.status, 200);
  assert.match(report.headers.get('content-type') || '', /wordprocessingml/);
  const buffer = Buffer.from(await report.arrayBuffer());
  assert.equal(buffer.subarray(0, 2).toString(), 'PK');
});
