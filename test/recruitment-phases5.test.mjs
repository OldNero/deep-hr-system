import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords, getRecord, runReminders } from '../server/business.mjs';

const administrator = { id: 'phase5-admin', role: 'administrator', branches: [], modules: [] };
const recruiter = { id: 'phase5-recruiter', role: 'recruiter', branches: [], modules: [] };

function seed() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const branch = createRecord(db, 'branches', { nameAr: 'الفرع الرئيسي' });
  const candidate = createRecord(db, 'candidates', { nameAr: 'سارة العتيبي', email: 'sara@example.com', phone: '+966500000001' });
  const vacancy = createRecord(db, 'vacancies', { titleAr: 'محاسبة', branchId: branch.id });
  const application = createRecord(db, 'applications', { candidateId: candidate.id, vacancyId: vacancy.id });
  return { db, branch, candidate, vacancy, application };
}

async function call(db, method, path, body = {}, user = administrator) {
  const audit = [];
  const result = await handleBusiness({ db, user, method, path, body, audit: entry => audit.push(entry) });
  return { result, audit };
}

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

test('recording an interview result completes the interview and audits the change', async () => {
  const { db, application } = seed();
  const interview = createRecord(db, 'interviews', { applicationId: application.id, scheduledAt: `${tomorrow()}T10:00`, interviewerName: 'م. خالد' });
  const { result, audit } = await call(db, 'POST', `/api/interviews/${interview.id}/result`, { result: 'passed', score: 82, version: 1 });
  assert.equal(result.data.interview.status, 'completed');
  assert.equal(result.data.interview.result, 'passed');
  assert.equal(result.data.interview.score, 82);
  assert.ok(result.data.interview.completedAt);
  assert.ok(audit.some(entry => entry.action === 'interview.result'));
  db.close();
});

test('an invalid interview outcome is rejected', async () => {
  const { db, application } = seed();
  const interview = createRecord(db, 'interviews', { applicationId: application.id, scheduledAt: `${tomorrow()}T10:00` });
  await assert.rejects(
    call(db, 'POST', `/api/interviews/${interview.id}/result`, { result: 'maybe', version: 1 }),
    /Invalid interview result|نتيجة مقابلة غير صالحة/,
  );
  assert.equal(getRecord(db, 'interviews', interview.id).status, 'scheduled');
  db.close();
});

test('scheduled interviews produce reminders that resolve when the interview is cancelled', async () => {
  const { db, application } = seed();
  const interview = createRecord(db, 'interviews', { applicationId: application.id, scheduledAt: `${tomorrow()}T10:00` });
  const run = runReminders(db);
  assert.ok(run.generated >= 1);
  const notification = listRecords(db, 'notifications').find(entry => entry.sourceId === interview.id);
  assert.ok(notification, 'interview reminder notification created');
  assert.equal(notification.dueDate, tomorrow());
  assert.equal(notification.status, 'unread');
  await call(db, 'POST', `/api/interviews/${interview.id}/result`, { result: 'cancelled', version: 1 });
  runReminders(db);
  assert.equal(getRecord(db, 'notifications', notification.id).status, 'resolved');
  db.close();
});

test('an offer walks draft → sent → accepted → hired and creates the employee record', async () => {
  const { db, candidate, branch, application } = seed();
  const offer = createRecord(db, 'offers', { applicationId: application.id, salaryHalala: 1_000_000, startDate: tomorrow() });
  assert.equal(offer.status, 'draft');
  assert.equal(offer.candidateId, candidate.id);
  await call(db, 'POST', `/api/offers/${offer.id}/send`, { version: 1 });
  await call(db, 'POST', `/api/offers/${offer.id}/accept`, { version: 2 });
  const { result, audit } = await call(db, 'POST', `/api/offers/${offer.id}/hire`, { version: 3 });
  assert.equal(result.data.offer.status, 'hired');
  assert.equal(result.data.application.stage, 'hired');
  const employee = result.data.employee;
  assert.equal(employee.sourceCandidateId, candidate.id);
  assert.equal(employee.branchId, branch.id);
  assert.equal(employee.totalSalaryHalala, 1_000_000);
  assert.equal(employee.basicSalaryHalala + employee.housingAllowanceHalala + employee.transportAllowanceHalala, 1_000_000);
  const history = db.prepare('SELECT id, effective_date, data FROM employment_history WHERE employee_id = ?').all(employee.id);
  assert.ok(history.length >= 1);
  assert.ok(audit.some(entry => entry.action === 'offer.hired'));
  const events = listRecords(db, 'applicationEvents');
  assert.ok(events.some(entry => entry.applicationId === application.id && entry.toStage === 'hired'));
  await assert.rejects(call(db, 'POST', `/api/offers/${offer.id}/hire`, { version: 4 }), /before hiring|قبل التوظيف|already/i);
  db.close();
});

test('offers enforce workflow order and decline requires a reason', async () => {
  const { db, application } = seed();
  const offer = createRecord(db, 'offers', { applicationId: application.id, salaryHalala: 500_000 });
  await call(db, 'POST', `/api/offers/${offer.id}/send`, { version: 1 });
  await assert.rejects(call(db, 'POST', `/api/offers/${offer.id}/decline`, { version: 2 }), /Reason|سبب/i);
  await call(db, 'POST', `/api/offers/${offer.id}/decline`, { version: 2, reason: 'الراتب أقل من التوقع' });
  assert.equal(getRecord(db, 'offers', offer.id).status, 'declined');
  await assert.rejects(call(db, 'POST', `/api/offers/${offer.id}/accept`, { version: 3 }), /Cannot|لا يمكن|status/i);
  await assert.rejects(call(db, 'POST', `/api/offers/${offer.id}/send`, { version: 3 }), /Cannot|لا يمكن|status/i);
  const fresh = createRecord(db, 'offers', { applicationId: application.id, salaryHalala: 500_000 });
  await assert.rejects(call(db, 'POST', `/api/offers/${fresh.id}/send`, { version: 0 }), /refresh|changed|VERSION_CONFLICT/i);
  db.close();
});

test('recruiters can read offers but cannot run offer actions', async () => {
  const { db, application } = seed();
  const offer = createRecord(db, 'offers', { applicationId: application.id, salaryHalala: 500_000 });
  await assert.rejects(call(db, 'POST', `/api/offers/${offer.id}/send`, { version: 1 }, recruiter), /Read-only|administrator/i);
  db.close();
});
