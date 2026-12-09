import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, handleBusiness, listRecords, getRecord, runRetention } from '../server/business.mjs';

const storage = mkdtempSync(path.join(tmpdir(), 'hr-retention-'));
process.env.STORAGE_PATH = storage;

function seed() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  return { db };
}

function document(db, candidateId, storedName) {
  const doc = createRecord(db, 'candidateDocuments', { candidateId, kind: 'resume', storedName, parseStatus: 'parsed', textChars: 40 });
  writeFileSync(path.join(storage, storedName), 'encrypted-bytes');
  return doc;
}

function due(db, candidateId, date = '2020-01-01') {
  db.prepare('UPDATE candidates SET purge_after = ? WHERE id = ?').run(date, candidateId);
}

function pipeline(db, candidateId) {
  const vacancy = createRecord(db, 'vacancies', { titleAr: 'محاسب' });
  const application = createRecord(db, 'applications', { candidateId, vacancyId: vacancy.id });
  createRecord(db, 'applicationEvents', { applicationId: application.id, kind: 'stage_changed', at: '2026-12-01T10:00:00.000Z' });
  const interview = createRecord(db, 'interviews', { applicationId: application.id, scheduledAt: '2026-12-01T10:00:00.000Z' });
  const offer = createRecord(db, 'offers', { applicationId: application.id, salaryHalala: 500_000 });
  db.prepare('INSERT INTO notifications(id,data,created_at,updated_at) VALUES(?,?,?,?)').run('notification-' + candidateId, JSON.stringify({ kind: 'expiry', sourceId: candidateId, status: 'unread', titleAr: 'تنبيه', dueDate: '2026-12-01' }), '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z');
  return { vacancy, application, interview, offer };
}

test('a candidate past the retention date is removed with documents, blobs, applications and events', () => {
  const { db } = seed();
  const candidate = createRecord(db, 'candidates', { nameAr: 'منتهي الاحتفاظ' });
  updateRecord(db, 'candidates', candidate.id, { nameAr: 'منتهي الاحتفاظ 2' }, { internal: true });
  updateRecord(db, 'candidates', candidate.id, { nameAr: 'منتهي الاحتفاظ 3' }, { internal: true });
  const doc = document(db, candidate.id, `resume-${candidate.id}.enc`);
  const { application, interview, offer, vacancy } = pipeline(db, candidate.id);
  due(db, candidate.id);
  const audit = [];
  const summary = runRetention(db, { audit: entry => audit.push(entry), now: new Date('2026-12-09T12:00:00.000Z') });
  assert.equal(summary.status, 'succeeded');
  assert.equal(summary.candidates, 1);
  assert.equal(summary.documents, 1);
  assert.equal(summary.blobs, 1);
  assert.equal(summary.applications, 1);
  assert.equal(summary.events, 1);
  assert.equal(summary.interviews, 1);
  assert.equal(summary.offers, 1);
  assert.equal(summary.failures.length, 0);
  assert.equal(getRecord(db, 'candidates', candidate.id), null);
  assert.equal(getRecord(db, 'candidateDocuments', doc.id), null);
  assert.equal(getRecord(db, 'applications', application.id), null);
  assert.equal(getRecord(db, 'interviews', interview.id), null);
  assert.equal(getRecord(db, 'offers', offer.id), null);
  assert.equal(listRecords(db, 'applicationEvents').length, 0);
  assert.equal(listRecords(db, 'notifications').length, 0);
  assert.equal(existsSync(path.join(storage, `resume-${candidate.id}.enc`)), false);
  assert.ok(getRecord(db, 'vacancies', vacancy.id), 'the vacancy is not applicant data');
  const versions = db.prepare('SELECT COUNT(*) AS count FROM record_versions WHERE entity = ? AND record_id = ?').get('candidates', candidate.id);
  assert.equal(versions.count, 0);
  const trigger = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'versions_immutable_delete'").get();
  assert.ok(trigger, 'the append-only trigger is restored after the purge');
  const run = listRecords(db, 'candidates').length === 0 ? db.prepare("SELECT * FROM job_runs WHERE kind = 'retention-purge' ORDER BY started_at DESC").get() : null;
  assert.equal(run.status, 'succeeded');
  assert.equal(JSON.parse(run.data).candidates, 1);
  assert.ok(audit.some(entry => entry.action === 'candidate.purged' && entry.recordId === candidate.id));
  db.close();
});

test('candidates before the retention date stay untouched', () => {
  const { db } = seed();
  const candidate = createRecord(db, 'candidates', { nameAr: 'مؤجل' });
  const doc = document(db, candidate.id, `future-${candidate.id}.enc`);
  due(db, candidate.id, '2999-01-01');
  const summary = runRetention(db, { now: new Date('2026-12-09T12:00:00.000Z') });
  assert.equal(summary.candidates, 0);
  assert.ok(getRecord(db, 'candidates', candidate.id));
  assert.ok(getRecord(db, 'candidateDocuments', doc.id));
  assert.ok(existsSync(path.join(storage, `future-${candidate.id}.enc`)));
  db.close();
});

test('a locked blob keeps its candidate due for the next nightly run', () => {
  const { db } = seed();
  const good = createRecord(db, 'candidates', { nameAr: 'قابل للحذف' });
  document(db, good.id, `good-${good.id}.enc`);
  due(db, good.id);
  const locked = createRecord(db, 'candidates', { nameAr: 'ملف مقفول' });
  const folder = `locked-${locked.id}.enc`;
  mkdirSync(path.join(storage, folder));
  createRecord(db, 'candidateDocuments', { candidateId: locked.id, kind: 'resume', storedName: folder, parseStatus: 'parsed' });
  due(db, locked.id);
  const summary = runRetention(db, { now: new Date('2026-12-09T12:00:00.000Z') });
  assert.equal(summary.candidates, 1);
  assert.equal(summary.failures.length, 1);
  assert.equal(summary.failures[0].candidateId, locked.id);
  assert.equal(getRecord(db, 'candidates', good.id), null);
  assert.ok(getRecord(db, 'candidates', locked.id), 'the blocked candidate is retried');
  db.close();
});

test('only administrators may trigger the nightly job', async () => {
  const { db } = seed();
  const recruiter = { id: 'retention-recruiter', role: 'recruiter', branches: [], modules: [] };
  await assert.rejects(
    handleBusiness({ db, user: recruiter, method: 'POST', path: '/api/jobs/run', body: {}, audit: () => {} }),
    /Administrator only/,
  );
  db.close();
});
