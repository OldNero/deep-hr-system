import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord } from '../server/business.mjs';

function setup(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  return db;
}

const base = { joinDate: '2024-01-01', status: 'active', workerStatus: 'active' };

test('org chart: employee can report to an existing manager', (t) => {
  const db = setup(t);
  const manager = createRecord(db, 'employees', { ...base, nameAr: 'المدير', nameEn: 'Manager' });
  const employee = createRecord(db, 'employees', { ...base, nameAr: 'الموظف', nameEn: 'Employee', managerId: manager.id });
  const saved = JSON.parse(db.prepare('SELECT data FROM employees WHERE id=?').get(employee.id).data);
  assert.equal(saved.managerId, manager.id);
});

test('org chart: invalid manager is rejected', (t) => {
  const db = setup(t);
  assert.throws(() => createRecord(db, 'employees', { ...base, nameAr: 'x', nameEn: 'X', managerId: 'does-not-exist' }));
});

test('org chart: self-report is rejected', (t) => {
  const db = setup(t);
  const employee = createRecord(db, 'employees', { ...base, nameAr: 'A', nameEn: 'A' });
  assert.throws(() => updateRecord(db, 'employees', employee.id, { ...base, nameAr: 'A', nameEn: 'A', managerId: employee.id, version: employee.version }), /own manager/);
});

test('org chart: circular reporting line is rejected', (t) => {
  const db = setup(t);
  const a = createRecord(db, 'employees', { ...base, nameAr: 'A', nameEn: 'A' });
  const b = createRecord(db, 'employees', { ...base, nameAr: 'B', nameEn: 'B', managerId: a.id });
  assert.throws(() => updateRecord(db, 'employees', a.id, { ...base, nameAr: 'A', nameEn: 'A', managerId: b.id, version: a.version }), /Circular/);
});

test('org chart: reporting chain works across three levels', (t) => {
  const db = setup(t);
  const ceo = createRecord(db, 'employees', { ...base, nameAr: 'CEO', nameEn: 'CEO' });
  const director = createRecord(db, 'employees', { ...base, nameAr: 'D', nameEn: 'D', managerId: ceo.id });
  const manager = createRecord(db, 'employees', { ...base, nameAr: 'M', nameEn: 'M', managerId: director.id });
  const employee = createRecord(db, 'employees', { ...base, nameAr: 'E', nameEn: 'E', managerId: manager.id });
  const saved = JSON.parse(db.prepare('SELECT data FROM employees WHERE id=?').get(employee.id).data);
  assert.equal(saved.managerId, manager.id);
});
