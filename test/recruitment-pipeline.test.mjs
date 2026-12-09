import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords, getRecord } from '../server/business.mjs';

const administrator = { id: 'pipeline-admin', role: 'administrator', branches: [], modules: [] };

function seed() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const candidate = createRecord(db, 'candidates', { nameAr: 'مرشح المرحلة' });
  const vacancy = createRecord(db, 'vacancies', { titleAr: 'محاسب' });
  const application = createRecord(db, 'applications', { candidateId: candidate.id, vacancyId: vacancy.id });
  return { db, candidate, vacancy, application };
}

async function move(db, id, body, user = administrator) {
  const audit = [];
  const result = await handleBusiness({
    db,
    user,
    method: 'POST',
    path: `/api/applications/${id}/stage`,
    body,
    audit: entry => audit.push(entry),
  });
  return { result, audit };
}

test('moving a pipeline card changes the stage and appends a stage_changed event', async () => {
  const { db, candidate, vacancy, application } = seed();
  const { result, audit } = await move(db, application.id, { stage: 'shortlisted', version: 1 });
  assert.equal(result.data.application.stage, 'shortlisted');
  assert.equal(result.data.application.version, 2);
  assert.equal(result.data.event.kind, 'stage_changed');
  assert.equal(result.data.event.applicationId, application.id);
  assert.equal(result.data.event.fromStage, 'applied');
  assert.equal(result.data.event.toStage, 'shortlisted');
  assert.equal(result.data.event.actorId, administrator.id);
  assert.ok(result.data.application.stageChangedAt);
  const stored = getRecord(db, 'applications', application.id);
  assert.equal(stored.stage, 'shortlisted');
  assert.equal(stored.candidateId, candidate.id);
  assert.equal(stored.vacancyId, vacancy.id);
  const events = listRecords(db, 'applicationEvents');
  assert.equal(events.length, 1);
  assert.ok(audit.some(entry => entry.action === 'application.stage-changed'));
  assert.ok(audit.some(entry => entry.action === 'create' && entry.entity === 'applicationEvents'));
  db.close();
});

test('an unknown stage is rejected and leaves no event behind', async () => {
  const { db, application } = seed();
  await assert.rejects(move(db, application.id, { stage: 'archived', version: 1 }), /Invalid pipeline stage|مرحلة غير صالحة/);
  assert.equal(getRecord(db, 'applications', application.id).stage, 'applied');
  assert.equal(listRecords(db, 'applicationEvents').length, 0);
  db.close();
});

test('dropping a card on its current column appends no event', async () => {
  const { db, application } = seed();
  const { result } = await move(db, application.id, { stage: 'applied', version: 1 });
  assert.equal(result.data.application.stage, 'applied');
  assert.equal(result.data.event, null);
  assert.equal(listRecords(db, 'applicationEvents').length, 0);
  db.close();
});

test('a stale version is rejected so two people cannot silently overwrite a move', async () => {
  const { db, application } = seed();
  await assert.rejects(move(db, application.id, { stage: 'interview', version: 0 }), /refresh|changed|VERSION_CONFLICT/i);
  assert.equal(getRecord(db, 'applications', application.id).stage, 'applied');
  db.close();
});

test('recruiters cannot move cards; the board is an administrator surface', async () => {
  const { db, application } = seed();
  await assert.rejects(
    move(db, application.id, { stage: 'screening', version: 1 }, { id: 'recruiter-1', role: 'recruiter', branches: [], modules: [] }),
    /Read-only|administrator/i,
  );
  assert.equal(getRecord(db, 'applications', application.id).stage, 'applied');
  db.close();
});

test('successive moves keep an append-only trail in order', async () => {
  const { db, application } = seed();
  await move(db, application.id, { stage: 'screening', version: 1 });
  await move(db, application.id, { stage: 'interview', version: 2 });
  const events = db.prepare('SELECT data FROM application_events ORDER BY rowid').all().map(row => JSON.parse(row.data));
  assert.equal(events.length, 2);
  assert.deepEqual(events.map(event => [event.fromStage, event.toStage]), [
    ['applied', 'screening'],
    ['screening', 'interview'],
  ]);
  assert.equal(getRecord(db, 'applications', application.id).stage, 'interview');
  db.close();
});
