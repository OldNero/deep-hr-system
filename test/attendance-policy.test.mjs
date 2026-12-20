import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLateTreatment, normalizeLateTreatment, LATE_FULL_AFTER_GRACE, LATE_BEYOND_GRACE,
  holidayForDate, isRamadanDate, resolveHolidayDates, capWindowsToMinutes,
  workingTimePolicy, overtimePolicy, RAMADAN_DAILY_MAX_MINUTES, OVERTIME_DAILY_CAP_MINUTES,
} from '../server/attendance-policy.mjs';
import { attendanceSummary, hijriToGregorian } from '../server/calculations.mjs';

test('lateness treatments: full-after-grace is the default and beyond-grace only counts the excess', () => {
  assert.equal(normalizeLateTreatment(undefined), LATE_FULL_AFTER_GRACE);
  assert.equal(normalizeLateTreatment(''), LATE_FULL_AFTER_GRACE);
  assert.throws(() => normalizeLateTreatment('something-else'));
  assert.equal(applyLateTreatment(10, 15), 0);
  assert.equal(applyLateTreatment(20, 15), 20);
  assert.equal(applyLateTreatment(20, 15, LATE_BEYOND_GRACE), 5);
  assert.equal(applyLateTreatment(10, 15, LATE_BEYOND_GRACE), 0);
  assert.equal(applyLateTreatment(0, 0, LATE_BEYOND_GRACE), 0);
});

test('attendanceSummary honours the selected lateness treatment', () => {
  const base = { workDate: '2026-11-07', scheduledStart: '10:00', scheduledEnd: '18:00', checkIn: '10:20', checkOut: '18:00', graceMinutes: 15 };
  const full = attendanceSummary(base);
  assert.equal(full.rawLateMinutes, 20);
  assert.equal(full.lateMinutes, 20);
  assert.equal(full.status, 'late');
  assert.equal(full.lateTreatment, LATE_FULL_AFTER_GRACE);
  const beyond = attendanceSummary({ ...base, lateTreatment: LATE_BEYOND_GRACE });
  assert.equal(beyond.rawLateMinutes, 20);
  assert.equal(beyond.lateMinutes, 5);
  assert.equal(beyond.status, 'late');
  const withinGrace = attendanceSummary({ ...base, checkIn: '10:10', lateTreatment: LATE_BEYOND_GRACE });
  assert.equal(withinGrace.lateMinutes, 0);
  assert.equal(withinGrace.status, 'present');
});

test('holidayForDate matches ranges and honours branch scoping and status', () => {
  const holidays = [
    { id: 'h1', nameAr: 'اليوم الوطني', startDate: '2026-09-23', endDate: '2026-09-23', status: 'active' },
    { id: 'h2', nameAr: 'عطلة فرع', startDate: '2026-09-24', endDate: '2026-09-25', branchId: 'b1', status: 'active' },
    { id: 'h3', nameAr: 'ملغاة', startDate: '2026-09-26', endDate: '2026-09-26', status: 'archived' },
  ];
  assert.equal(holidayForDate(holidays, '2026-09-23')?.id, 'h1');
  assert.equal(holidayForDate(holidays, '2026-09-22'), null);
  assert.equal(holidayForDate(holidays, '2026-09-24', 'b1')?.id, 'h2');
  assert.equal(holidayForDate(holidays, '2026-09-24', 'b2'), null);
  assert.equal(holidayForDate(holidays, '2026-09-24'), null, 'branch-scoped holiday needs a branch context');
  assert.equal(holidayForDate(holidays, '2026-09-26'), null, 'archived holidays never match');
  assert.throws(() => holidayForDate(holidays, 'not-a-date'));
});

test('isRamadanDate follows the Umm al-Qura calendar', () => {
  const ramadanStart = hijriToGregorian('1447-09-01');
  const ramadanEnd = hijriToGregorian('1447-09-30');
  const shawwalStart = hijriToGregorian('1447-10-01');
  assert.equal(isRamadanDate(ramadanStart), true);
  assert.equal(isRamadanDate(ramadanEnd), true);
  assert.equal(isRamadanDate(shawwalStart), false);
  assert.throws(() => isRamadanDate('bad'));
});

test('resolveHolidayDates resolves Gregorian and Hijri entries and preserves originals', () => {
  assert.deepEqual(resolveHolidayDates({ startDate: '2026-09-23' }), { startDate: '2026-09-23', endDate: '2026-09-23', calendar: 'gregorian' });
  const hijri = resolveHolidayDates({ startDate: '1447-09-01', endDate: '1447-09-03', calendar: 'hijri' });
  assert.equal(hijri.calendar, 'hijri');
  assert.equal(hijri.startDate, hijriToGregorian('1447-09-01'));
  assert.equal(hijri.endDate, hijriToGregorian('1447-09-03'));
  assert.equal(hijri.originalStartDate, '1447-09-01');
  assert.throws(() => resolveHolidayDates({ startDate: '2026-09-25', endDate: '2026-09-23' }));
  assert.throws(() => resolveHolidayDates({ startDate: '2026-09-23', calendar: 'julian' }));
  assert.throws(() => resolveHolidayDates({ startDate: '1447-13-01', calendar: 'hijri' }));
});

test('capWindowsToMinutes trims from the end and preserves overnight shape', () => {
  const single = [{ start: '10:00', end: '18:00', startMinute: 600, endMinute: 1080 }];
  const capped = capWindowsToMinutes(single, RAMADAN_DAILY_MAX_MINUTES);
  assert.equal(capped.capped, true);
  assert.equal(capped.totalMinutes, 360);
  assert.equal(capped.windows[0].end, '16:00');
  assert.equal(capped.windows[0].endMinute, 960);
  const untouched = capWindowsToMinutes([{ start: '10:00', end: '14:00', startMinute: 600, endMinute: 840 }], 360);
  assert.equal(untouched.capped, false);
  assert.equal(untouched.totalMinutes, 240);
  const split = capWindowsToMinutes([
    { start: '10:00', end: '14:00', startMinute: 600, endMinute: 840 },
    { start: '16:00', end: '20:00', startMinute: 960, endMinute: 1200 },
  ], 360);
  assert.equal(split.totalMinutes, 360);
  assert.equal(split.windows.length, 2);
  assert.equal(split.windows[0].end, '14:00');
  assert.equal(split.windows[1].end, '18:00');
  const overnight = capWindowsToMinutes([{ start: '22:00', end: '06:00', startMinute: 1320, endMinute: 1800 }], 360);
  assert.equal(overnight.windows[0].end, '04:00');
  assert.equal(overnight.windows[0].endMinute, 1680);
});

test('workingTimePolicy applies Ramadan caps only to explicitly applicable employees', () => {
  const ramadanDate = hijriToGregorian('1447-09-10');
  const windows = [{ start: '10:00', end: '18:00', startMinute: 600, endMinute: 1080 }];
  const notApplicable = workingTimePolicy({ windows, workDate: ramadanDate, ramadanApplicable: false });
  assert.equal(notApplicable.scheduledMinutes, 480);
  assert.equal(notApplicable.ramadanCapped, false);
  const applicable = workingTimePolicy({ windows, workDate: ramadanDate, ramadanApplicable: true });
  assert.equal(applicable.ramadan, true);
  assert.equal(applicable.scheduledMinutes, 360);
  assert.equal(applicable.ramadanCapped, true);
  assert.ok(applicable.warnings.some(w => w.code === 'RAMADAN_HOURS_CAPPED'));
  const ordinaryDay = workingTimePolicy({ windows, workDate: '2026-11-07', ramadanApplicable: true });
  assert.equal(ordinaryDay.ramadan, false);
  assert.equal(ordinaryDay.scheduledMinutes, 480);
  const longShift = workingTimePolicy({ windows: [{ start: '08:00', end: '20:00', startMinute: 480, endMinute: 1200 }], workDate: '2026-11-07' });
  assert.equal(longShift.exceedsStatutoryDailyMax, true);
  assert.ok(longShift.warnings.some(w => w.code === 'EXCEEDS_STATUTORY_DAILY_MAX'));
});

test('overtimePolicy separates approved and unapproved overtime and flags cap breaches', () => {
  const result = overtimePolicy({ workedMinutes: 600, scheduledMinutes: 480, approvedMinutes: 60 });
  assert.equal(result.overtimeMinutes, 120);
  assert.equal(result.approvedOvertimeMinutes, 60);
  assert.equal(result.unapprovedOvertimeMinutes, 60);
  assert.equal(result.exceedsDailyCap, false);
  const capped = overtimePolicy({ workedMinutes: 600, scheduledMinutes: 480, approvedMinutes: OVERTIME_DAILY_CAP_MINUTES + 30 });
  assert.equal(capped.exceedsDailyCap, true);
  const noOvertime = overtimePolicy({ workedMinutes: 450, scheduledMinutes: 480 });
  assert.equal(noOvertime.overtimeMinutes, 0);
  assert.equal(noOvertime.approvedOvertimeMinutes, 0);
});
