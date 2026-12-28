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

const base = { name: 'Dell Laptop', assetType: 'laptop', purchaseDate: '2024-01-15', purchasePriceHalala: 500000 };

test('assets: create with defaults and money in halalas', (t) => {
  const db = setup(t);
  const asset = createRecord(db, 'assets', base);
  assert.equal(asset.status, 'available');
  const saved = JSON.parse(db.prepare('SELECT data FROM assets WHERE id=?').get(asset.id).data);
  assert.equal(saved.purchasePriceHalala, 500000);
  assert.equal(saved.assetType, 'laptop');
});

test('assets: name is required', (t) => {
  const db = setup(t);
  assert.throws(() => createRecord(db, 'assets', { assetType: 'laptop' }));
});

test('assets: invalid type and status are rejected', (t) => {
  const db = setup(t);
  assert.throws(() => createRecord(db, 'assets', { ...base, assetType: 'spaceship' }));
  assert.throws(() => createRecord(db, 'assets', { ...base, status: 'lost' }));
});

test('assets: invalid purchase date is rejected', (t) => {
  const db = setup(t);
  assert.throws(() => createRecord(db, 'assets', { ...base, purchaseDate: '15/01/2024' }));
});

test('assets: assignment requires an existing employee', (t) => {
  const db = setup(t);
  assert.throws(() => createRecord(db, 'assets', { ...base, employeeId: 'no-such-employee' }));
  const employee = createRecord(db, 'employees', { nameAr: 'مستخدم', nameEn: 'User', joinDate: '2024-01-01', status: 'active', workerStatus: 'active' });
  const asset = createRecord(db, 'assets', { ...base, employeeId: employee.id, status: 'assigned' });
  const row = db.prepare('SELECT employee_id FROM assets WHERE id=?').get(asset.id);
  assert.equal(row.employee_id, employee.id);
});

test('assets: return clears the assignment', (t) => {
  const db = setup(t);
  const employee = createRecord(db, 'employees', { nameAr: 'مستخدم', nameEn: 'User', joinDate: '2024-01-01', status: 'active', workerStatus: 'active' });
  const asset = createRecord(db, 'assets', { ...base, employeeId: employee.id, status: 'assigned' });
  const returned = updateRecord(db, 'assets', asset.id, { employeeId: null, status: 'available', version: asset.version });
  assert.equal(returned.employeeId, null);
  assert.equal(returned.status, 'available');
});
