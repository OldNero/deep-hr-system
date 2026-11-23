import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, listRecords } from '../server/business.mjs';

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  const employee = createRecord(db, 'employees', { nameEn: 'Fictional badge worker', joinDate: '2026-01-01', status: 'active', workerBadge: 'new_branch_supervisor' });
  return { db, employee };
}

test('an employee can carry the new and branch-supervisor badge', t => {
  const { db, employee } = fixture(t);
  const saved = listRecords(db, 'employees').find(e => e.id === employee.id);
  assert.equal(saved.workerBadge, 'new_branch_supervisor');
});

test('the employee badge can change to branch supervisor', t => {
  const { db, employee } = fixture(t);
  const updated = updateRecord(db, 'employees', employee.id, { version: employee.version, workerBadge: 'branch_supervisor', reason: 'Fictional badge change' });
  assert.equal(updated.workerBadge, 'branch_supervisor');
});

test('an unknown employee badge is rejected', t => {
  const { db } = fixture(t);
  assert.throws(() => createRecord(db, 'employees', { nameEn: 'Fictional other worker', joinDate: '2026-01-01', status: 'active', workerBadge: 'gold_star' }), /شارة الموظف|badge/);
});
