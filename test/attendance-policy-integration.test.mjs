import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, listRecords, schedulesForDate, recalculateAttendance, handleBusiness } from '../server/business.mjs';
import { hijriToGregorian } from '../server/calculations.mjs';

const audit = () => {};
const admin = { id: 'admin-1', role: 'administrator', branches: [], modules: [], permissions: {} };
const afterDay = date => new Date(`${date}T23:59:59Z`);

function setup() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const branch = createRecord(db, 'branches', { nameAr: 'فرع اختبار', nameEn: 'Test branch' }, { audit });
  const employee = createRecord(db, 'employees', { nameAr: 'موظف اختبار', nameEn: 'Test employee', branchId: branch.id, joinDate: '2020-01-01', status: 'active' }, { audit });
  const shift = createRecord(db, 'shifts', { nameAr: 'وردية صباحية', nameEn: 'Morning shift', startTime: '10:00', endTime: '18:00', graceMinutes: 15 }, { audit });
  createRecord(db, 'shiftAssignments', { employeeId: employee.id, shiftId: shift.id, startDate: '2020-01-01', weekdays: [0, 1, 2, 3, 4, 5, 6] }, { audit });
  return { db, branch, employee, shift };
}

test('a company holiday turns the scheduled day into a holiday record with no exceptions', () => {
  const { db, employee } = setup();
  const workDate = '2026-11-07';
  createRecord(db, 'holidays', { nameAr: 'عطلة وطنية', nameEn: 'National day', startDate: workDate, endDate: workDate }, { audit });
  const schedules = schedulesForDate(db, workDate);
  assert.equal(schedules.length, 1);
  assert.equal(schedules[0].employeeId, employee.id);
  assert.equal(schedules[0].holiday.nameEn, 'National day');
  const outcome = recalculateAttendance(db, { fromDate: workDate, toDate: workDate, now: afterDay(workDate), audit });
  assert.equal(outcome.created, 1);
  const record = listRecords(db, 'attendance').find(a => a.workDate === workDate);
  assert.equal(record.status, 'holiday');
  assert.equal(record.exception, false);
  assert.equal(record.lateMinutes, 0);
  assert.equal(record.earlyDepartureMinutes, 0);
  assert.equal(record.holiday.nameEn, 'National day');
  db.close();
});

test('a non-holiday work date keeps the ordinary calculated status', () => {
  const { db } = setup();
  const workDate = '2026-11-08';
  recalculateAttendance(db, { fromDate: workDate, toDate: workDate, now: afterDay(workDate), audit });
  const record = listRecords(db, 'attendance').find(a => a.workDate === workDate);
  assert.equal(record.status, 'absent');
  assert.equal(record.holiday, null);
  db.close();
});

test('Ramadan reduced hours apply only to employees with an explicit applicability flag', () => {
  const { db, employee } = setup();
  const ramadanDate = hijriToGregorian('1447-09-10');
  let schedules = schedulesForDate(db, ramadanDate);
  assert.equal(schedules[0].ramadanApplicable, false);
  updateRecord(db, 'employees', employee.id, { ramadanReducedHours: true, version: employee.version }, { audit });
  schedules = schedulesForDate(db, ramadanDate);
  assert.equal(schedules[0].ramadanApplicable, true);
  recalculateAttendance(db, { fromDate: ramadanDate, toDate: ramadanDate, now: afterDay(ramadanDate), audit });
  const record = listRecords(db, 'attendance').find(a => a.workDate === ramadanDate);
  assert.equal(record.scheduledMinutes, 360);
  assert.equal(record.ramadanCapped, true);
  assert.equal(record.scheduledEnd, '16:00');
  db.close();
});

test('overtime requests start pending, approve through the workflow and feed attendance', async () => {
  const { db, employee } = setup();
  const workDate = '2026-11-07';
  assert.throws(() => createRecord(db, 'overtimeRequests', { employeeId: employee.id, workDate, plannedMinutes: 60, status: 'approved' }, { audit }), /approval action/);
  const request = createRecord(db, 'overtimeRequests', { employeeId: employee.id, workDate, plannedMinutes: 60, reason: 'تغطية طارئة' }, { audit });
  assert.equal(request.status, 'pending');
  const approved = await handleBusiness({ db, user: admin, method: 'POST', path: `/api/overtimeRequests/${request.id}/approve`, body: { version: request.version }, audit });
  assert.equal(approved.data.status, 'approved');
  recalculateAttendance(db, { fromDate: workDate, toDate: workDate, now: afterDay(workDate), audit });
  const record = listRecords(db, 'attendance').find(a => a.workDate === workDate);
  assert.equal(record.overtimeRequestedMinutes, 60);
  db.close();
});

test('overtime above the daily cap needs explicit review confirmation', async () => {
  const { db, employee } = setup();
  const request = createRecord(db, 'overtimeRequests', { employeeId: employee.id, workDate: '2026-11-07', plannedMinutes: 180 }, { audit });
  await assert.rejects(() => handleBusiness({ db, user: admin, method: 'POST', path: `/api/overtimeRequests/${request.id}/approve`, body: { version: request.version }, audit }), /review confirmation/);
  const approved = await handleBusiness({ db, user: admin, method: 'POST', path: `/api/overtimeRequests/${request.id}/approve`, body: { version: request.version, reviewConfirmed: true }, audit });
  assert.equal(approved.data.status, 'approved');
  db.close();
});

test('a rejected overtime request never feeds attendance', async () => {
  const { db, employee } = setup();
  const workDate = '2026-11-07';
  const request = createRecord(db, 'overtimeRequests', { employeeId: employee.id, workDate, plannedMinutes: 60 }, { audit });
  const rejected = await handleBusiness({ db, user: admin, method: 'POST', path: `/api/overtimeRequests/${request.id}/reject`, body: { version: request.version, reason: 'غير معتمد' }, audit });
  assert.equal(rejected.data.status, 'rejected');
  recalculateAttendance(db, { fromDate: workDate, toDate: workDate, now: afterDay(workDate), audit });
  const record = listRecords(db, 'attendance').find(a => a.workDate === workDate);
  assert.equal(record.overtimeRequestedMinutes, 0);
  db.close();
});

test('shift lateness treatment is stored in the snapshot and used by recalculation', () => {
  const { db, employee, shift } = setup();
  updateRecord(db, 'shifts', shift.id, { lateTreatment: 'deduct-only-beyond-grace', version: shift.version }, { audit });
  const workDate = '2026-11-07';
  createRecord(db, 'attendance', { employeeId: employee.id, workDate, shiftId: shift.id, scheduledStart: '10:00', scheduledEnd: '18:00', checkIn: '10:20', checkOut: '18:00' }, { audit });
  const record = listRecords(db, 'attendance').find(a => a.workDate === workDate);
  assert.equal(record.rawLateMinutes, 20);
  assert.equal(record.lateMinutes, 5);
  assert.equal(record.lateTreatment, 'deduct-only-beyond-grace');
  db.close();
});
