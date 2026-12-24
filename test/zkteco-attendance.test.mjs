// Unit tests for the pure ZKTeco attendance engine (Phase Z2).
// Every rule in ZKTeco-Attendance-Feature.md §5 is pinned here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDailyReport,
  dedupePunches,
  minutesOfTime,
  localDateOf,
  minutesOfDay,
  weekdayOf,
  summarise,
  dayCounts,
  addDays,
  shiftForDate,
  assignmentActiveOn,
  STATUS,
} from '../server/zkteco-attendance.mjs';

const SETTINGS = { startTime: '10:00', endTime: '18:00', graceMinutes: 15, earlyToleranceMinutes: 0, weekendDays: [5], duplicateMinutes: 2 };
const EMPLOYEE = { id: 'e1', acNo: '1001', name: 'أحمد العتيبي', department: 'IT', shiftId: null, active: true };
const THURSDAY = '2026-12-10'; // workday
const FRIDAY = '2026-12-11'; // weekend

const at = (date, hhmm) => `${date}T${hhmm.length === 5 ? `${hhmm}:00` : hhmm}+03:00`;

function report(punches = [], options = {}) {
  return computeDailyReport({
    punches,
    employees: options.employees || [EMPLOYEE],
    shifts: options.shifts || [],
    assignments: options.assignments || [],
    overrides: options.overrides || [],
    settings: options.settings || SETTINGS,
    from: options.from || THURSDAY,
    to: options.to || options.from || THURSDAY,
  });
}

const one = (punches, options) => {
  const rows = report(punches, options);
  assert.equal(rows.length, 1, 'expected exactly one row');
  return rows[0];
};

test('time helpers understand the Riyadh calendar', () => {
  assert.equal(minutesOfTime('10:15'), 615);
  assert.equal(minutesOfTime('18:00'), 1080);
  assert.equal(minutesOfTime('nope'), null);
  assert.equal(localDateOf('2026-12-10T23:59:00+03:00'), THURSDAY);
  assert.equal(localDateOf('2026-12-11T00:05:00+03:00'), FRIDAY);
  assert.equal(minutesOfDay('2026-12-10T10:15:59+03:00'), 615 + 59 / 60);
  assert.equal(minutesOfDay('2026-12-11T00:00:30+03:00'), 0.5);
  assert.equal(weekdayOf(THURSDAY), 4); // Thursday
  assert.equal(weekdayOf(FRIDAY), 5); // Friday
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('Friday is always a Weekend row, never Absent, with zero late/early', () => {
  const row = one([], { from: FRIDAY });
  assert.equal(row.status, STATUS.weekend);
  assert.equal(row.weekend, true);
  assert.equal(row.absent, false);
  assert.equal(row.lateMinutes, 0);
  assert.equal(row.earlyMinutes, 0);
  assert.equal(row.clockIn, null);
});

test('weekend row still shows punches but keeps the Weekend status', () => {
  const row = one([{ acNo: '1001', at: at(FRIDAY, '09:00') }, { acNo: '1001', at: at(FRIDAY, '12:00') }], { from: FRIDAY });
  assert.equal(row.status, STATUS.weekend);
  assert.equal(row.clockIn, at(FRIDAY, '09:00'));
  assert.equal(row.clockOut, at(FRIDAY, '12:00'));
  assert.equal(row.workedMinutes, 180);
  assert.equal(row.lateMinutes, 0);
  assert.equal(row.earlyMinutes, 0);
});

test('consecutive taps within two minutes are dropped', () => {
  const kept = dedupePunches([
    { acNo: '1001', at: at(THURSDAY, '09:50') },
    { acNo: '1001', at: at(THURSDAY, '09:51') },
    { acNo: '1001', at: at(THURSDAY, '09:52') },
  ], 2);
  assert.deepEqual(kept.map(punch => punch.at), [at(THURSDAY, '09:50'), at(THURSDAY, '09:52')]);

  const row = one([
    { acNo: '1001', at: at(THURSDAY, '09:50') },
    { acNo: '1001', at: at(THURSDAY, '09:51') },
    { acNo: '1001', at: at(THURSDAY, '18:01') },
  ]);
  assert.equal(row.clockIn, at(THURSDAY, '09:50'));
  assert.equal(row.clockOut, at(THURSDAY, '18:01'));
});

test('first punch is clock-in and last punch is clock-out, regardless of order', () => {
  const row = one([
    { acNo: '1001', at: at(THURSDAY, '18:05') },
    { acNo: '1001', at: at(THURSDAY, '09:55') },
    { acNo: '1001', at: at(THURSDAY, '13:00') },
  ]);
  assert.equal(row.clockIn, at(THURSDAY, '09:55'));
  assert.equal(row.clockOut, at(THURSDAY, '18:05'));
  assert.equal(row.lateMinutes, 0);
  assert.equal(row.earlyMinutes, 0);
  assert.equal(row.workedMinutes, 490);
  assert.equal(row.status, STATUS.present);
});

test('late grace: 10:15:59 is 0 minutes; 10:16:00 is 16 minutes', () => {
  const inGrace = one([{ acNo: '1001', at: at(THURSDAY, '10:15:59') }, { acNo: '1001', at: at(THURSDAY, '18:00') }]);
  assert.equal(inGrace.lateMinutes, 0);
  assert.equal(inGrace.status, STATUS.present);

  const firstLate = one([{ acNo: '1001', at: at(THURSDAY, '10:16:00') }, { acNo: '1001', at: at(THURSDAY, '18:00') }]);
  assert.equal(firstLate.lateMinutes, 16);
  assert.equal(firstLate.status, STATUS.late);

  const twenty = one([{ acNo: '1001', at: at(THURSDAY, '10:20') }, { acNo: '1001', at: at(THURSDAY, '18:00') }]);
  assert.equal(twenty.lateMinutes, 20);
});

test('early leave is exact: 17:59 on an 18:00 shift is 1 minute', () => {
  const row = one([{ acNo: '1001', at: at(THURSDAY, '10:00') }, { acNo: '1001', at: at(THURSDAY, '17:59') }]);
  assert.equal(row.earlyMinutes, 1);
  assert.equal(row.status, STATUS.earlyLeave);
  assert.equal(row.workedMinutes, 479);
});

test('a configured early tolerance can zero a small early leave', () => {
  const settings = { ...SETTINGS, earlyToleranceMinutes: 5 };
  const tolerated = one([{ acNo: '1001', at: at(THURSDAY, '10:00') }, { acNo: '1001', at: at(THURSDAY, '17:56') }], { settings });
  assert.equal(tolerated.earlyMinutes, 0);
  const beyond = one([{ acNo: '1001', at: at(THURSDAY, '10:00') }, { acNo: '1001', at: at(THURSDAY, '17:54') }], { settings });
  assert.equal(beyond.earlyMinutes, 6);
});

test('missing check-out keeps the real late math and never adds 60 minutes', () => {
  const row = one([{ acNo: '1001', at: at(THURSDAY, '10:16') }]);
  assert.equal(row.status, STATUS.missingCheckOut);
  assert.equal(row.lateMinutes, 16);
  assert.equal(row.clockIn, at(THURSDAY, '10:16'));
  assert.equal(row.clockOut, null);
  assert.equal(row.workedMinutes, null);
  assert.equal(row.earlyMinutes, null);
  assert.equal(row.missingPunch, true);
});

test('a lone manual check-out is Missing Check-In with real early minutes', () => {
  const row = one([{ acNo: '1001', at: at(THURSDAY, '17:59'), kind: 'out' }]);
  assert.equal(row.status, STATUS.missingCheckIn);
  assert.equal(row.clockIn, null);
  assert.equal(row.clockOut, at(THURSDAY, '17:59'));
  assert.equal(row.lateMinutes, null);
  assert.equal(row.earlyMinutes, 1);
  assert.equal(row.workedMinutes, null);
});

test('a workday without punches is Absent', () => {
  const row = one([]);
  assert.equal(row.status, STATUS.absent);
  assert.equal(row.absent, true);
  assert.equal(row.lateMinutes, 0);
  assert.equal(row.earlyMinutes, 0);
  assert.equal(row.workedMinutes, null);
});

test('an override wins over punches and weekend and keeps the punches visible', () => {
  const leave = one([{ acNo: '1001', at: at(FRIDAY, '09:00') }], {
    from: FRIDAY,
    overrides: [{ acNo: '1001', date: FRIDAY, status: 'leave', note: 'إجازة سنوية' }],
  });
  assert.equal(leave.status, STATUS.leave);
  assert.equal(leave.override.status, 'leave');
  assert.equal(leave.lateMinutes, 0);
  assert.equal(leave.earlyMinutes, 0);
  assert.equal(leave.absent, false);
  assert.deepEqual(leave.punches, [at(FRIDAY, '09:00')]);
});

test('a shift can move the weekend day away from the default Friday', () => {
  const shifts = [{ id: 's2', data: { startTime: '10:00', endTime: '18:00', weekendDays: [6] } }];
  const saturday = '2026-12-12';
  const row = one([], { employees: [{ ...EMPLOYEE, shiftId: 's2' }], shifts, from: saturday });
  assert.equal(row.status, STATUS.weekend);
});

test('an effective-dated assignment overrides the default shift and reports its name', () => {
  const shifts = [
    { id: 'day', data: { nameAr: 'نهاري', startTime: '10:00', endTime: '18:00', weekendDays: [5] } },
    { id: 'night', data: { nameAr: 'ليلي', startTime: '02:00', endTime: '14:00', weekendDays: [5] } },
  ];
  const assignments = [{ employeeId: 'e1', shiftId: 'night', startDate: '2026-12-10', status: 'active', weekdays: [0, 1, 2, 3, 4, 5, 6] }];
  assert.equal(shiftForDate({ ...EMPLOYEE, shiftId: 'day' }, shifts, [], THURSDAY)?.id, 'day');
  assert.equal(shiftForDate({ ...EMPLOYEE, shiftId: 'day' }, shifts, assignments, THURSDAY)?.id, 'night');
  assert.equal(assignmentActiveOn(assignments[0], '2026-12-09'), false);
  assert.equal(assignmentActiveOn(assignments[0], THURSDAY), true);

  const onTime = one([{ acNo: '1001', at: at(THURSDAY, '02:00') }, { acNo: '1001', at: at(THURSDAY, '14:00') }], { shifts, assignments });
  assert.equal(onTime.shiftId, 'night');
  assert.equal(onTime.shiftName, 'ليلي');
  assert.equal(onTime.status, STATUS.present);
  assert.equal(onTime.lateMinutes, 0);
  assert.equal(onTime.workedMinutes, 720);
});

test('assignment weekdays restrict the shift to selected days only', () => {
  const shifts = [{ id: 'friday', data: { startTime: '09:00', endTime: '17:00' } }];
  const assignments = [{ employeeId: 'e1', shiftId: 'friday', startDate: '2026-12-01', weekdays: [5], status: 'active' }];
  assert.equal(shiftForDate(EMPLOYEE, shifts, assignments, FRIDAY)?.id, 'friday');
  assert.equal(shiftForDate(EMPLOYEE, shifts, assignments, THURSDAY), null);
});

test('shift effective dates stop assignments from overriding outside their validity', () => {
  const shifts = [
    { id: 'day', data: { startTime: '09:00', endTime: '17:00', effectiveFrom: '2026-12-01', effectiveTo: '2026-12-10' } },
    { id: 'night', data: { startTime: '13:00', endTime: '21:00', effectiveFrom: '2026-12-11' } },
  ];
  const assignments = [{ employeeId: 'e1', shiftId: 'night', startDate: '2026-12-10', status: 'active', weekdays: [0, 1, 2, 3, 4, 5, 6] }];
  assert.equal(shiftForDate({ ...EMPLOYEE, shiftId: 'day' }, shifts, assignments, '2026-12-10')?.id, 'day');
  assert.equal(shiftForDate({ ...EMPLOYEE, shiftId: 'day' }, shifts, assignments, '2026-12-11')?.id, 'night');
  assert.equal(shiftForDate(EMPLOYEE, [shifts[0]], [], '2026-12-11'), null);
});

test('every day of the range appears for a linked employee, even with no punches', () => {
  const rows = report([], { from: '2026-12-10', to: '2026-12-13' });
  assert.deepEqual(rows.map(row => row.date), ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
  assert.deepEqual(rows.map(row => row.status), [STATUS.absent, STATUS.weekend, STATUS.absent, STATUS.absent]);
});

test('summarise totals each employee across the range', () => {
  const rows = report(
    [{ acNo: '1001', at: at('2026-12-10', '09:55') }, { acNo: '1001', at: at('2026-12-10', '18:05') }],
    { from: '2026-12-09', to: FRIDAY },
  );
  const [summary] = summarise(rows);
  assert.equal(summary.workdays, 2); // Wednesday + Thursday (Friday excluded)
  assert.equal(summary.presentDays, 1);
  assert.equal(summary.absentDays, 1);
  assert.equal(summary.weekendDays, 1);
  assert.equal(summary.lateMinutes, 0);
  assert.equal(summary.earlyMinutes, 0);
  assert.equal(summary.workedHours, 8.17);
});

test('dayCounts powers the dashboard KPIs', () => {
  const rows = report([
    { acNo: '1001', at: at(THURSDAY, '10:16') },
    { acNo: '2002', at: at(THURSDAY, '09:00') },
  ], {
    employees: [EMPLOYEE, { id: 'e2', acNo: '2002', name: 'Sara', department: 'HR', active: true }],
  });
  // Sara's lone device punch is a missing check-out; Ahmed is late by 16.
  assert.equal(rows.length, 2);
  assert.deepEqual(dayCounts(rows), { present: 0, late: 1, missingPunch: 2, absent: 0, weekend: 0, holiday: 0, workdays: 2, employees: 2 });
});

test('inactive employees are omitted from reports', () => {
  const rows = report([], { employees: [{ ...EMPLOYEE, active: false }] });
  assert.deepEqual(rows, []);
});
