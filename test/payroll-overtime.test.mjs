import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords, payrollRules } from '../server/business.mjs';

function fixture(rules = {}) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  setSetting(db, 'company', { nameAr: 'شركة العمل الإضافي', nameEn: 'Overtime Co', demo: true });
  setSetting(db, 'payrollRules', rules);
  const user = { id: 'test-admin', role: 'administrator', permissions: { salary: true, identity: true, medical: true }, branches: [], modules: [] };
  const branch = createRecord(db, 'branches', { nameAr: 'فرع', nameEn: 'Branch' });
  const call = async (path, body = {}, method = 'POST') => (await handleBusiness({ db, user, method, path, body, audit: () => {} }))?.data;
  const shift = listRecords(db, 'shifts').find(entry => entry.builtinKey === 'attendance.hq');
  // 3,000.00 a month over a 30-day period is 100.00 a day and 0.2083 a minute.
  const employee = createRecord(db, 'employees', { number: '0000400', nameEn: 'Extra Hours', branchId: branch.id, joinDate: '2020-01-01', basicSalaryHalala: 300000, allowancesHalala: 0 });
  createRecord(db, 'shiftAssignments', { employeeId: employee.id, shiftId: shift.id, branchId: branch.id, startDate: '2026-11-02', endDate: '2026-11-02', weekdays: [0, 1, 2, 3, 4, 5, 6] });
  const run = async () => {
    const created = await call('/api/payroll', { period: '2026-11' });
    return { created, payroll: await call('/api/payroll/' + created.id + '/calculate') };
  };
  return { db, call, employee, shift, run };
}

async function workedExtraHours(context) {
  const { call, employee, shift } = context;
  const saved = await call('/api/attendance', { employeeId: employee.id, shiftId: shift.id, workDate: '2026-11-02', checkIn: '08:00', checkOut: '18:00' });
  assert.equal(saved.workedMinutes, 600, 'eight scheduled hours plus two hours worked');
  return saved;
}

test('overtime pay is off unless an administrator switches it on', () => {
  const { db } = fixture();
  assert.equal(payrollRules(db).overtime, false);
  db.close();
});

test('extra minutes are recorded but not paid while overtime is off', async () => {
  const context = fixture();
  await workedExtraHours(context);
  const { payroll } = await context.run();
  const line = payroll.lines.find(entry => entry.employeeId === context.employee.id);
  assert.equal(line.basis.attendance.overtimeMinutes, 120, 'the two extra hours stay on the record');
  assert.equal(line.additionsHalala, 0, 'but they add nothing to the pay');
  assert.equal(line.wagesDueHalala, 300000);
  assert.equal(line.basis.amounts.overtimeHalala, 0);
  assert.doesNotMatch(line.explanation, /overtime/);
  context.db.close();
});

test('switching overtime on pays the extra minutes at the configured multiplier', async () => {
  const context = fixture({ overtime: true });
  await workedExtraHours(context);
  const { payroll } = await context.run();
  const line = payroll.lines.find(entry => entry.employeeId === context.employee.id);
  assert.equal(line.basis.attendance.overtimeMinutes, 120);
  assert.equal(line.additionsHalala, 3750, '120 minutes at 0.2083 a minute and 1.5x');
  assert.equal(line.wagesDueHalala, 303750);
  assert.equal(line.basis.amounts.overtimeHalala, 3750);
  assert.match(line.explanation, /overtime 120m/);
  context.db.close();
});

test('the stored overtime flag is honoured both ways', () => {
  const enabled = fixture({ overtime: 'true' });
  assert.equal(payrollRules(enabled.db).overtime, true);
  enabled.db.close();
  const disabled = fixture({ overtime: false });
  assert.equal(payrollRules(disabled.db).overtime, false);
  disabled.db.close();
});
