import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord, getRecord, listRecords, handleBusiness } from '../server/business.mjs';
import { issuedSheet } from '../server/issued-sheet.mjs';

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  setSetting(db, 'company', { nameAr: 'شركة خيالية', nameEn: 'Fictional Company', demo: true });
  const user = { id: 'fictional-owner', role: 'administrator', branches: [], modules: [], permissions: { salary: true, identity: true, medical: true, bank: true, attachments: true } };
  const branch = createRecord(db, 'branches', { nameAr: 'فرع خيالي', nameEn: 'Fictional Branch' });
  const employee = createRecord(db, 'employees', { number: 'FORM-0002', nameEn: 'Fictional Employee', nameAr: 'موظف خيالي', branchId: branch.id, joinDate: '2020-01-01', basicSalaryHalala: 500000 });
  const call = async (path, body = {}, method = 'POST') => (await handleBusiness({ db, user, method, path, body, audit: () => {} }))?.data;
  const builtin = (key) => listRecords(db, 'templates').find(record => record.builtinKey === key);
  return { db, user, employee, call, builtin };
}

const leaveInputs = {
  employee_name: 'موظف خيالي',
  identity_number: '1000000001',
  request_date: '2026-11-20',
  leave_type: 'annual',
  leave_duration: '5',
  leave_start_date: '2026-12-01',
};

test('company Word forms keep printing their official file until the edited content is chosen', async t => {
  const { db, call, builtin } = fixture(t);
  const vacation = builtin('abu_mahal.leave_request');
  assert.ok(vacation?.wordTemplate, 'the vacation form ships with a company Word file');
  assert.equal(vacation.printSource, 'word', 'the official Word layout stays the default');

  const plain = createRecord(db, 'templates', { nameEn: 'Fictional text form', language: 'en', content: 'Hello {{employee.display_name}}' });
  assert.equal(plain.printSource, 'content', 'a form without a Word file has nothing else to print from');

  await assert.rejects(call(`/api/templates/${vacation.id}`, { version: vacation.version, printSource: 'html' }, 'PUT'), error => error.status === 400);

  const switched = await call(`/api/templates/${vacation.id}`, { version: vacation.version, printSource: 'content', content: `${vacation.content}\n\n## ملاحظة إضافية` }, 'PUT');
  assert.equal(switched.printSource, 'content');
  assert.equal(switched.status, 'draft');
  assert.equal(switched.requiresReview, true, 'edited wording still goes through review');
  assert.match(getRecord(db, 'templates', vacation.id).content, /ملاحظة إضافية/);

  const backToWord = await call(`/api/templates/${vacation.id}`, { version: switched.version, printSource: 'word' }, 'PUT');
  assert.equal(backToWord.printSource, 'word');
});

test('a form printed from its content issues the edited wording and freezes no Word copy', async t => {
  const { db, employee, call, builtin } = fixture(t);
  const vacation = builtin('abu_mahal.leave_request');
  const marker = `ملاحظة العميل ${Date.now()}`;
  const edited = await call(`/api/templates/${vacation.id}`, {
    version: vacation.version,
    printSource: 'content',
    content: `${vacation.content}\n\n| ملاحظة | ${marker} |`,
  }, 'PUT');
  const approved = await call(`/api/templates/${vacation.id}/approve`, { version: edited.version, reason: 'Fictional wording review' });
  assert.equal(approved.status, 'approved');

  const issued = await call(`/api/templates/${vacation.id}/issue`, { employeeId: employee.id, version: approved.version, inputs: leaveInputs });
  assert.equal(issued.status, 'issued');
  assert.equal(issued.snapshot.template.printSource, 'content');
  assert.match(issued.content, /ملاحظة العميل/);
  assert.equal(issuedSheet(db, issued.id), null, 'no Word sheet is frozen for a content-printed form');
});
