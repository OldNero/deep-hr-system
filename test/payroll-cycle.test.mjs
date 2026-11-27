import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords, updateRecord } from '../server/business.mjs';

function fixture(startDay = 21) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  setSetting(db, 'company', { nameAr: 'شركة دورة الرواتب', nameEn: 'Cycle Co', demo: true });
  setSetting(db, 'payrollRules', { periodStartDay: startDay });
  const user = { id: 'test-admin', role: 'administrator', permissions: { salary: true, identity: true, medical: true }, branches: [], modules: [] };
  const branch = createRecord(db, 'branches', { nameAr: 'فرع', nameEn: 'Branch' });
  const call = async (path, body = {}, method = 'POST', actor = user) => (await handleBusiness({ db, user: actor, method, path, body, audit: () => {} }))?.data;
  const run = async period => {
    const created = await call('/api/payroll', { period });
    return call('/api/payroll/' + created.id + '/calculate');
  };
  return { db, branch, call, run };
}

test('a 21→20 pay cycle is named after its closing month and spans 31 days', async () => {
  const { db, branch, run } = fixture();
  const employee = createRecord(db, 'employees', { number: '0000300', nameEn: 'Cycle Person', branchId: branch.id, joinDate: '2020-01-01', basicSalaryHalala: 310000, allowancesHalala: 0 });
  const payroll = await run('2026-11');
  assert.equal(payroll.periodStart, '2026-10-21', 'the November payroll opens on 21 October');
  assert.equal(payroll.periodEnd, '2026-11-20', 'and closes on 20 November');
  const line = payroll.lines.find(entry => entry.employeeId === employee.id);
  assert.equal(line.basis.periodDays, 31);
  assert.equal(line.basis.employedDays, 31);
  assert.equal(line.basis.dailyRateHalala, 10000, '3100.00 over 31 cycle days');
  assert.equal(line.basis.amounts.earningsHalala, 310000);
  db.close();
});

test('attendance on either side of the cut-off lands in the right payroll', async () => {
  const { db, branch, call, run } = fixture();
  const employee = createRecord(db, 'employees', { number: '0000301', nameEn: 'Shift Worker', branchId: branch.id, joinDate: '2020-01-01', basicSalaryHalala: 310000, allowancesHalala: 0 });
  const shift = listRecords(db, 'shifts').find(entry => entry.builtinKey === 'attendance.hq');
  createRecord(db, 'shiftAssignments', { employeeId: employee.id, shiftId: shift.id, branchId: branch.id, startDate: '2026-10-01', endDate: '2026-11-30', weekdays: [0, 1, 2, 3, 4, 5, 6] });
  // 25 October sits before the calendar month but inside the November cycle;
  // 21 November sits inside the calendar month but belongs to December.
  await call('/api/attendance', { employeeId: employee.id, shiftId: shift.id, workDate: '2026-10-25', checkIn: '08:00', checkOut: '16:00' });
  await call('/api/attendance', { employeeId: employee.id, shiftId: shift.id, workDate: '2026-11-21', checkIn: '08:00', checkOut: '16:00' });
  const november = await run('2026-11');
  const line = november.lines.find(entry => entry.employeeId === employee.id);
  assert.equal(line.basis.attendance.scheduledDays, 31, 'only cycle days are scheduled');
  assert.equal(line.basis.attendance.presentDays, 1, 'only the 25 October punch counts');
  assert.equal(line.basis.attendance.absentDays, 30);
  const december = await run('2026-12');
  const decemberLine = december.lines.find(entry => entry.employeeId === employee.id);
  assert.equal(decemberLine.basis.attendance.presentDays, 1, 'the 21 November punch belongs to December');
  db.close();
});

test('a joiner mid-cycle is prorated over the cycle, not the calendar month', async () => {
  const { db, branch, run } = fixture();
  const joiner = createRecord(db, 'employees', { number: '0000302', nameEn: 'Cycle Joiner', branchId: branch.id, joinDate: '2026-11-01', basicSalaryHalala: 310000, allowancesHalala: 0 });
  const payroll = await run('2026-11');
  const line = payroll.lines.find(entry => entry.employeeId === joiner.id);
  assert.equal(line.basis.employedDays, 20, 'from 1 to 20 November');
  assert.equal(line.basis.amounts.earningsHalala, 200000);
  db.close();
});

test('a locked cycle blocks attendance inside it and leaves the next cycle open', async () => {
  const { db, branch, call } = fixture();
  const employee = createRecord(db, 'employees', { number: '0000303', nameEn: 'Locked Cycle', branchId: branch.id, joinDate: '2020-01-01', basicSalaryHalala: 310000, allowancesHalala: 0 });
  const shift = listRecords(db, 'shifts').find(entry => entry.builtinKey === 'attendance.hq');
  const payroll = await call('/api/payroll', { period: '2026-11' });
  updateRecord(db, 'payroll', payroll.id, { status: 'locked' }, { internal: true });
  const record = (workDate) => ({ employeeId: employee.id, shiftId: shift.id, workDate, checkIn: '08:00', checkOut: '16:00' });
  await assert.rejects(call('/api/attendance', record('2026-10-25')), error => error.status === 409 && /locked/i.test(error.message));
  await assert.rejects(call('/api/attendance', record('2026-11-20')), error => error.status === 409 && /locked/i.test(error.message));
  const nextCycle = await call('/api/attendance', record('2026-11-21'));
  assert.ok(nextCycle.id, 'the next cycle is still open for entry');
  db.close();
});

test('the calendar month stays the default when no cycle start day is configured', async () => {
  const { db, branch, run } = fixture(1);
  const employee = createRecord(db, 'employees', { number: '0000304', nameEn: 'Calendar Month', branchId: branch.id, joinDate: '2020-01-01', basicSalaryHalala: 300000, allowancesHalala: 0 });
  const payroll = await run('2026-11');
  assert.equal(payroll.periodStart, '2026-11-01');
  assert.equal(payroll.periodEnd, '2026-11-30');
  const line = payroll.lines.find(entry => entry.employeeId === employee.id);
  assert.equal(line.basis.periodDays, 30);
  db.close();
});
