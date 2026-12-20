import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, listRecords, createRecord, updateRecord, recalculateAttendance } from '../server/business.mjs';
import { aggregateDevicePunches, syncZkteco } from '../server/zkteco-sync.mjs';
import { moveToTrash } from '../server/trash.mjs';

const WINDOWS = [{ start: '10:00', end: '18:00', startMinute: 600, endMinute: 1080 }];
const employee = { id: 'e1', status: 'active', zktecoId: '9', nameAr: 'عامل افتراضي', joinDate: '2026-01-01' };
const assignment = { id: 'a1', version: 1, employeeId: 'e1', status: 'active', startDate: '2026-09-01', weekdays: [0, 1, 2, 3, 4, 6], shiftId: 's1', shiftSnapshot: { windows: WINDOWS } };
const punch = (at, deviceUserId = '9') => ({ deviceUserId, at });

test('aggregate groups punches into a daily first-in/last-out row', () => {
  const { rows, ignored } = aggregateDevicePunches({
    punches: [punch('2026-10-01 09:55:00'), punch('2026-10-01 12:30:00'), punch('2026-10-01 18:05:00'), punch('2026-10-01 18:06:00', '7')],
    employees: [employee], assignments: [assignment], sinceDate: '2026-09-01',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].workDate, '2026-10-01');
  assert.equal(rows[0].checkIn, '09:55');
  assert.equal(rows[0].checkOut, '18:05');
  assert.equal(rows[0].punchCount, 3);
  assert.equal(ignored.unknownDevice, 1);
});

test('aggregate respects since date, existing attendance and locked payroll', () => {
  const base = { employees: [employee], assignments: [assignment] };
  assert.equal(aggregateDevicePunches({ ...base, punches: [punch('2026-08-31 10:00:00')], sinceDate: '2026-09-01' }).ignored.beforeSince, 1);
  assert.equal(aggregateDevicePunches({ ...base, punches: [punch('2026-10-01 10:00:00')], sinceDate: '2026-09-01', existing: new Set(['e1|2026-10-01']) }).ignored.existing, 1);
  assert.equal(aggregateDevicePunches({ ...base, punches: [punch('2026-10-01 10:00:00')], sinceDate: '2026-09-01', lockedPeriods: new Set(['2026-10']) }).ignored.locked, 1);
});

test('aggregate keeps a single punch as in or out and drops stray after-midnight punches', () => {
  const morning = aggregateDevicePunches({ punches: [punch('2026-10-01 09:50:00')], employees: [employee], assignments: [assignment], sinceDate: '2026-09-01' });
  assert.equal(morning.rows[0].checkIn, '09:50');
  assert.equal(morning.rows[0].checkOut, null);
  const evening = aggregateDevicePunches({ punches: [punch('2026-10-01 17:50:00')], employees: [employee], assignments: [assignment], sinceDate: '2026-09-01' });
  assert.equal(evening.rows[0].checkIn, null);
  assert.equal(evening.rows[0].checkOut, '17:50');
  const stray = aggregateDevicePunches({ punches: [punch('2026-10-02 00:52:00')], employees: [employee], assignments: [assignment], sinceDate: '2026-09-01' });
  assert.equal(stray.rows.length, 0);
  assert.equal(stray.ignored.outsideWindow, 1);
});

test('aggregate attributes an after-midnight punch to the previous work date on an overnight shift', () => {
  const overnight = { ...assignment, shiftSnapshot: { windows: [{ start: '16:00', end: '04:00', startMinute: 960, endMinute: 1680 }] } };
  const { rows } = aggregateDevicePunches({
    punches: [punch('2026-10-01 15:55:00'), punch('2026-10-02 00:30:00'), punch('2026-10-02 04:05:00')],
    employees: [employee], assignments: [overnight], sinceDate: '2026-09-01',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].workDate, '2026-10-01');
  assert.equal(rows[0].checkIn, '15:55');
  assert.equal(rows[0].checkOut, '04:05');
});

test('aggregate ignores assignments whose shift is outside its effective dates', () => {
  const shifts = [{ id: 's1', data: { effectiveFrom: '2026-09-01', effectiveTo: '2026-09-30' } }];
  const result = aggregateDevicePunches({
    punches: [punch('2026-10-01 10:00:00')],
    employees: [employee], assignments: [assignment], shifts, sinceDate: '2026-09-01',
  });
  assert.equal(result.rows.length, 0);
  assert.equal(result.ignored.unassigned, 1);
});

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const worker = createRecord(db, 'employees', { nameEn: 'Fictional device worker', joinDate: '2026-01-01', status: 'active', zktecoId: '9' });
  createRecord(db, 'shiftAssignments', { employeeId: worker.id, shiftId: shift.id, startDate: '2026-09-01', weekdays: [0, 1, 2, 3, 4, 6] });
  return { db, worker };
}

test('syncZkteco creates attendance once and is retry safe', async t => {
  const { db, worker } = fixture(t);
  const fetchPunches = async () => [punch('2026-10-01 09:55:00'), punch('2026-10-01 18:05:00')];
  const first = await syncZkteco({ db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T12:00:00'), fetchPunches });
  assert.equal(first.created, 1);
  const saved = listRecords(db, 'attendance').find(a => a.employeeId === worker.id);
  assert.equal(saved.source, 'zkteco_device');
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
  assert.equal(saved.devicePunches.length, 2);
  const second = await syncZkteco({ db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T12:00:00'), fetchPunches });
  assert.equal(second.created, 0);
  assert.equal(second.ignored.existing, 1);
  assert.equal(listRecords(db, 'attendance').length, 1);
});

test('syncZkteco refreshes an open device record when the checkout arrives', async t => {
  const { db, worker } = fixture(t);
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const existing = createRecord(db, 'attendance', {
    employeeId: worker.id, workDate: '2026-11-22', shiftId: shift.id,
    checkIn: '09:55', source: 'zkteco_device', sourceReference: 'zkteco:device-test:1:2026-11-22',
  });
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T19:00:00'),
    fetchPunches: async () => [punch('2026-11-22 09:55:00'), punch('2026-11-22 18:05:00')],
  });
  assert.equal(result.created, 0);
  assert.equal(result.refreshed, 1);
  const saved = listRecords(db, 'attendance').find(a => a.id === existing.id);
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
  assert.equal(saved.corrections.length, 0);
  assert.equal(saved.version, existing.version + 1);
});

test('syncZkteco merges a delta with existing device punches', async t => {
  const { db, worker } = fixture(t);
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const existing = createRecord(db, 'attendance', {
    employeeId: worker.id, workDate: '2026-11-22', shiftId: shift.id,
    checkIn: '09:55', devicePunches: ['2026-11-22 09:55:00'],
    source: 'zkteco_device', sourceReference: 'zkteco:device-test:1:2026-11-22',
  });
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T19:00:00'),
    fetchPunches: async () => [punch('2026-11-22 18:05:00')],
  });
  assert.equal(result.refreshed, 1);
  const saved = listRecords(db, 'attendance').find(a => a.id === existing.id);
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
  assert.equal(saved.devicePunches.length, 2);
});

test('syncZkteco adopts an empty scheduled row instead of skipping the day', async t => {
  const { db, worker } = fixture(t);
  const calculated = recalculateAttendance(db, { fromDate: '2026-10-01', toDate: '2026-10-01', now: new Date('2026-10-01T00:05:00') });
  assert.equal(calculated.created, 1);
  const placeholder = listRecords(db, 'attendance').find(a => a.employeeId === worker.id);
  assert.equal(placeholder.source, 'schedule');
  assert.equal(placeholder.checkIn, null);
  assert.equal(placeholder.checkOut, null);
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-10-01T19:00:00'),
    fetchPunches: async () => [punch('2026-10-01 09:55:00'), punch('2026-10-01 18:05:00')],
  });
  assert.equal(result.created, 0);
  assert.equal(result.refreshed, 1);
  assert.equal(listRecords(db, 'attendance').length, 1);
  const saved = listRecords(db, 'attendance').find(a => a.id === placeholder.id);
  assert.equal(saved.source, 'zkteco_device');
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
});

test('syncZkteco adopts an empty scheduled row older than the open refresh window', async t => {
  const { db, worker } = fixture(t);
  const calculated = recalculateAttendance(db, { fromDate: '2026-10-01', toDate: '2026-10-01', now: new Date('2026-10-01T00:05:00') });
  assert.equal(calculated.created, 1);
  const placeholder = listRecords(db, 'attendance').find(a => a.employeeId === worker.id);
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T12:00:00'),
    fetchPunches: async () => [punch('2026-10-01 09:55:00'), punch('2026-10-01 18:05:00')],
  });
  assert.equal(result.created, 0);
  assert.equal(result.refreshed, 1);
  const saved = listRecords(db, 'attendance').find(a => a.id === placeholder.id);
  assert.equal(saved.source, 'zkteco_device');
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
});

test('syncZkteco leaves the departure empty while only the arrival is punched', async t => {
  const { db, worker } = fixture(t);
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const existing = createRecord(db, 'attendance', {
    employeeId: worker.id, workDate: '2026-11-22', shiftId: shift.id,
    checkIn: null, checkOut: null, source: 'zkteco_device', sourceReference: 'zkteco:device-test:1:2026-11-22',
  });
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T12:00:00'),
    fetchPunches: async () => [punch('2026-11-22 09:55:00')],
  });
  assert.equal(result.refreshed, 1);
  const saved = listRecords(db, 'attendance').find(a => a.id === existing.id);
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, null);
});

test('syncZkteco skips a locked payroll period', async t => {
  const { db } = fixture(t);
  const payroll = createRecord(db, 'payroll', { period: '2026-10' });
  updateRecord(db, 'payroll', payroll.id, { status: 'locked' }, { internal: true });
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-11-22T12:00:00'),
    fetchPunches: async () => [punch('2026-10-01 09:55:00'), punch('2026-10-01 18:05:00')],
  });
  assert.equal(result.created, 0);
  assert.equal(result.ignored.locked, 1);
  assert.equal(listRecords(db, 'attendance').length, 0);
});

test('syncZkteco skips a day whose attendance row is in the recycle bin', async t => {
  const { db, worker } = fixture(t);
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const trashed = createRecord(db, 'attendance', {
    employeeId: worker.id, workDate: '2026-10-01', shiftId: shift.id,
    source: 'schedule', sourceReference: `schedule:test:2026-10-01`,
  });
  moveToTrash(db, { collection: 'attendance', recordId: trashed.id, userId: 'test', reason: 'test trash', audit: () => {} });
  const result = await syncZkteco({
    db, ip: 'device-test', sinceDays: 60, now: new Date('2026-10-01T19:00:00'),
    fetchPunches: async () => [punch('2026-10-01 09:55:00'), punch('2026-10-01 18:05:00')],
  });
  assert.equal(result.created, 0);
  assert.equal(result.ignored.trashed, 1);
  assert.equal(listRecords(db, 'attendance').length, 0);
});
