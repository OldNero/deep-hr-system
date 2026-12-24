import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, listRecords, updateRecord } from '../server/business.mjs';
import {
  absenceRowForRun,
  absenceRuns,
  attendanceRowFor,
  catalogFor,
  detectAttendanceViolations,
  monthlyFineDays,
  occurrenceFor,
  previewViolation,
  recordViolation,
  transitionViolation,
  violationDeadline,
  violationSummary,
} from '../server/violations.mjs';
import { dailyWageHalala } from '../server/penalty-schedule.mjs';

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const employee = createRecord(db, 'employees', {
    number: 'VIO-0001',
    nameAr: 'موظف مخالفات',
    nameEn: 'Violation Employee',
    joinDate: '2024-01-01',
    totalSalaryHalala: 600000,
    basicSalaryHalala: 300000,
    housingAllowanceHalala: 150000,
    transportAllowanceHalala: 0,
  });
  return { db, employee: { id: employee.id, ...employee } };
}

function record(db, employee, input) {
  return recordViolation(db, { employeeId: employee.id, employee, ...input }, { createRecord });
}

// The ledger refuses violations older than 30 days, so fixtures are dated
// relative to today instead of using fixed calendar days.
const dayAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const monthOf = value => value.slice(0, 7);

test('daily wage is a thirtieth of the basic salary', () => {
  assert.equal(dailyWageHalala({ basicSalaryHalala: 300000 }), 10000);
});

test('occurrence escalates while each repeat stays inside 180 days', () => {
  const { db, employee } = fixture();
  record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(28) });
  assert.equal(occurrenceFor(db, employee.id, 'attendance', 1, dayAgo(21)), 2);
  record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(21) });
  assert.equal(occurrenceFor(db, employee.id, 'attendance', 1, dayAgo(14)), 3);
  record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(14) });
  assert.equal(occurrenceFor(db, employee.id, 'attendance', 1, dayAgo(7)), 4);
  // A fifth violation stays at the fourth step: the schedule has no fifth row.
  record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(7) });
  assert.equal(occurrenceFor(db, employee.id, 'attendance', 1, dayAgo(1)), 4);
});

test('a clean 180 days restarts the escalation', () => {
  const { db, employee } = fixture();
  record(db, employee, { sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(400), allowExpired: true });
  assert.equal(occurrenceFor(db, employee.id, 'attendance', 3, dayAgo(200)), 1);
});

test('preview reports the amount of the occurrence and the caps', () => {
  const { db, employee } = fixture();
  record(db, employee, { sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(12) });
  const preview = previewViolation(db, { employee, sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(2) });
  assert.equal(preview.occurrence, 2);
  assert.equal(preview.penalty, '15%');
  assert.equal(preview.penaltyHalala, 1500);
  assert.equal(preview.requiresInvestigation, false);
});

test('one violation may not exceed five days of wage', () => {
  const { db, employee } = fixture();
  // Section two, row 8 escalates two days → three days → five days.
  record(db, employee, { sectionKey: 'organisation', rowNo: 8, occurredAt: dayAgo(12) });
  const preview = previewViolation(db, { employee, sectionKey: 'organisation', rowNo: 8, occurredAt: dayAgo(2) });
  assert.equal(preview.penalty, 'ثلاثة أيام');
  assert.equal(preview.fineDays, 3);
  assert.ok(preview.fineDays <= 5);
});

test('monthly fines stop at five days', () => {
  const { db, employee } = fixture();
  record(db, employee, { sectionKey: 'organisation', rowNo: 8, occurredAt: dayAgo(10) }); // 2 days
  record(db, employee, { sectionKey: 'organisation', rowNo: 8, occurredAt: dayAgo(3) }); // 3 days
  assert.equal(monthlyFineDays(db, employee.id, dayAgo(3)), 5);
  const preview = previewViolation(db, { employee, sectionKey: 'organisation', rowNo: 17, occurredAt: dayAgo(2) });
  assert.equal(preview.monthlyRemainingDays, 0);
  assert.equal(preview.overMonthlyCap, true);
  assert.throws(() => record(db, employee, { sectionKey: 'organisation', rowNo: 17, occurredAt: dayAgo(2) }), /monthly fine cap|الحد الشهري/);
});

test('a violation older than 30 days cannot be recorded', () => {
  const { db, employee } = fixture();
  const old = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10);
  assert.throws(() => record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: old }), /30-day|مدة المساءلة/);
});

test('recording is idempotent by dedupe key', () => {
  const { db, employee } = fixture();
  const first = record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(3), dedupeKey: 'same' });
  const second = record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(3), dedupeKey: 'same' });
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM violation_events').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM violation_events').get().n, 1);
});

test('recording a violation does not raise a notification', () => {
  const { db, employee } = fixture();
  record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(2) });
  assert.equal(listRecords(db, 'notifications').filter(item => item.kind === 'violation').length, 0);
});

test('startup removes legacy violation notifications', () => {
  const { db, employee } = fixture();
  const stamp = new Date().toISOString();
  db.prepare('INSERT INTO notifications(id,data,version,employee_id,created_at,updated_at) VALUES (?,?,1,?,?,?)')
    .run('legacy-violation', JSON.stringify({ kind: 'violation', status: 'unread', titleAr: 'مخالفة قديمة' }), employee.id, stamp, stamp);
  initBusiness(db);
  assert.equal(listRecords(db, 'notifications').filter(item => item.kind === 'violation').length, 0);
});

test('attendance rows map onto the schedule', () => {
  assert.equal(attendanceRowFor({ lateMinutes: 10 }).rowNo, 1);
  assert.equal(attendanceRowFor({ lateMinutes: 10, impacted: true }).rowNo, 2);
  assert.equal(attendanceRowFor({ lateMinutes: 20 }).rowNo, 3);
  assert.equal(attendanceRowFor({ lateMinutes: 20, impacted: true }).rowNo, 4);
  assert.equal(attendanceRowFor({ lateMinutes: 45 }).rowNo, 5);
  assert.equal(attendanceRowFor({ lateMinutes: 90 }).rowNo, 7);
  assert.equal(attendanceRowFor({ earlyMinutes: 10 }).rowNo, 8);
  assert.equal(attendanceRowFor({ earlyMinutes: 30 }).rowNo, 9);
  assert.equal(attendanceRowFor({ absent: true }).rowNo, 11);
  assert.equal(attendanceRowFor({}), null);
});

test('consecutive absences become one run, not one row per day', () => {
  assert.deepEqual(absenceRuns(['2026-03-02', '2026-03-01', '2026-03-03', '2026-03-09']), [['2026-03-01', '2026-03-02', '2026-03-03'], ['2026-03-09']]);
  assert.equal(absenceRowForRun(1).rowNo, 11);
  assert.equal(absenceRowForRun(3).rowNo, 12);
  assert.equal(absenceRowForRun(8).rowNo, 13);
  assert.equal(absenceRowForRun(12).rowNo, 14);
  assert.equal(absenceRowForRun(16).rowNo, 15);
});

test('detection records lateness and absence runs from attendance', () => {
  const { db, employee } = fixture();
  const punchDay = (workDate, data) => {
    const at = new Date().toISOString();
    db.prepare('INSERT INTO attendance(id, data, version, employee_id, created_at, updated_at) VALUES (?,?,1,?,?,?)')
      .run(`att-${workDate}`, JSON.stringify({ workDate, ...data }), employee.id, at, at);
  };
  punchDay(dayAgo(4), { status: 'late', lateMinutes: 20 });
  punchDay(dayAgo(3), { status: 'absent' });
  punchDay(dayAgo(2), { status: 'absent' });
  const dry = detectAttendanceViolations(db, { from: dayAgo(10), to: dayAgo(0), employees: [employee], createRecord, dryRun: true });
  assert.equal(dry.detected.length, 2);
  assert.deepEqual(dry.detected.map(item => item.rowNo).sort((a, b) => a - b), [3, 12]);
  const live = detectAttendanceViolations(db, { from: dayAgo(10), to: dayAgo(0), employees: [employee], createRecord });
  assert.equal(live.created.length, 2);
  // Running detection again on the same range never double-records.
  const again = detectAttendanceViolations(db, { from: dayAgo(10), to: dayAgo(0), employees: [employee], createRecord });
  assert.equal(again.created.length, 0);
});

test('the catalog marks the next occurrence and its amount per row', () => {
  const { db, employee } = fixture();
  record(db, employee, { sectionKey: 'attendance', rowNo: 1, occurredAt: dayAgo(4) });
  const catalog = catalogFor(employee, dayAgo(1), key => {
    const [sectionKey, rowNo] = key.split(':');
    return occurrenceFor(db, employee.id, sectionKey, Number(rowNo), dayAgo(1));
  });
  const attendance = catalog.find(section => section.key === 'attendance');
  assert.equal(attendance.rows[0].occurrence, 2);
  assert.equal(attendance.rows[0].penalty, '5%');
  assert.equal(catalog.find(section => section.key === 'organisation').rows[0].occurrence, 1);
});

test('the lifecycle keeps an audit trail and a monthly summary', () => {
  const { db, employee } = fixture();
  const result = record(db, employee, { sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(3) });
  const investigated = transitionViolation(db, result.event.id, 'investigate', { note: 'سماع أقوال العامل' });
  assert.equal(investigated.status, 'investigating');
  const decided = transitionViolation(db, result.event.id, 'decide', { deductionId: 'ded-1' });
  assert.equal(decided.status, 'decided');
  assert.equal(decided.deductionId, 'ded-1');
  const summary = violationSummary(db, { employeeId: employee.id, month: monthOf(dayAgo(3)) });
  assert.equal(summary.count, 1);
  assert.equal(summary.amountHalala, 1000);
  assert.equal(summary.remainingDays, 5);
});

// The payroll fills its "violations and penalties" line from the approved
// deductions of the period, so a recorded fine has to land there by itself.
test('a monetary violation posts an approved deduction in its own month', () => {
  const { db, employee } = fixture();
  const day = dayAgo(2);
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: day }, { createRecord, updateRecord });
  assert.ok(result.event.deductionId);
  assert.equal(result.event.deductionStatus, 'approved');
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.category, 'disciplinary');
  assert.equal(deduction.amountHalala, 1000);
  assert.equal(deduction.period, monthOf(day));
  assert.equal(deduction.status, 'approved');
  assert.equal(deduction.sourceViolationId, result.event.id);
  // Exactly the rows the payroll run reads for the period.
  const payable = listRecords(db, 'deductions').filter(row => row.employeeId === employee.id && row.period === monthOf(day) && ['approved', 'posted'].includes(row.status));
  assert.equal(payable.length, 1);
});

test('a fine above one day of wage waits in draft for the investigation', () => {
  const { db, employee } = fixture();
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'organisation', rowNo: 8, occurredAt: dayAgo(2) }, { createRecord, updateRecord });
  assert.equal(result.event.requiresInvestigation, true);
  assert.equal(result.event.deductionStatus, 'draft');
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.status, 'draft');
  const summary = violationSummary(db, { employeeId: employee.id, month: monthOf(dayAgo(2)) });
  assert.equal(summary.pendingDeductionHalala, result.event.amountHalala);
  assert.equal(summary.deductedHalala, 0);
});

test('cancelling a violation reverses its deduction unless payroll already ran', () => {
  const { db, employee } = fixture();
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(2) }, { createRecord, updateRecord });
  const cancelled = transitionViolation(db, result.event.id, 'cancel', { reason: 'تسوية ودية' }, { updateRecord });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.deductionReleased, true);
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.status, 'reversed');
});

test('deciding the case approves the deduction that waited for the investigation', () => {
  const { db, employee } = fixture();
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'organisation', rowNo: 8, occurredAt: dayAgo(2) }, { createRecord, updateRecord });
  assert.equal(result.event.deductionStatus, 'draft');
  transitionViolation(db, result.event.id, 'investigate', { note: 'سماع أقوال العامل' }, { updateRecord });
  const decided = transitionViolation(db, result.event.id, 'decide', {}, { updateRecord });
  assert.equal(decided.status, 'decided');
  assert.equal(decided.deductionStatus, 'approved');
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.status, 'approved');
  const summary = violationSummary(db, { employeeId: employee.id, month: monthOf(dayAgo(2)) });
  assert.equal(summary.deductedHalala, result.event.amountHalala);
  assert.equal(summary.pendingDeductionHalala, 0);
});

test('a fine for a locked payroll month is parked, never silently deducted', () => {
  const { db, employee } = fixture();
  const day = dayAgo(2);
  const payroll = createRecord(db, 'payroll', { period: monthOf(day) });
  updateRecord(db, 'payroll', payroll.id, { status: 'locked' }, { audit: () => {}, internal: true });
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: day }, { createRecord, updateRecord });
  assert.equal(result.event.deductionLockedPeriod, true);
  assert.equal(result.event.deductionStatus, 'draft');
  // Deciding the case cannot force it into a month whose payslips are frozen.
  const decided = transitionViolation(db, result.event.id, 'decide', {}, { updateRecord });
  assert.equal(decided.deductionStatus, 'draft');
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.status, 'draft');
});

test('a decided violation can be objected and the objection upheld', () => {
  const { db, employee } = fixture();
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(2) }, { createRecord, updateRecord });
  transitionViolation(db, result.event.id, 'decide', {}, { updateRecord });
  assert.throws(() => transitionViolation(db, result.event.id, 'object', { reason: '' }, { updateRecord }), /reason|سبب/);
  const objected = transitionViolation(db, result.event.id, 'object', { reason: 'الغرامة غير صحيحة' }, { updateRecord });
  assert.equal(objected.status, 'objected');
  assert.equal(objected.objectionReason, 'الغرامة غير صحيحة');
  // A second objection is not allowed while one is pending.
  assert.throws(() => transitionViolation(db, result.event.id, 'object', { reason: ' again' }, { updateRecord }), /decided|معتمدة/);
  const upheld = transitionViolation(db, result.event.id, 'uphold-objection', { note: 'الاعتراض غير مقبول' }, { updateRecord });
  assert.equal(upheld.status, 'decided');
  assert.equal(upheld.objectionDecision, 'upheld');
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.status, 'approved', 'upholding keeps the fine in place');
});

test('only a decided violation can be objected', () => {
  const { db, employee } = fixture();
  const result = record(db, employee, { sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(2) });
  assert.equal(result.event.status, 'recorded');
  assert.throws(() => transitionViolation(db, result.event.id, 'object', { reason: 'early' }, { updateRecord }), /decided|معتمدة/);
});

test('accepting an objection cancels the penalty and reverses its deduction', () => {
  const { db, employee } = fixture();
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(2) }, { createRecord, updateRecord });
  transitionViolation(db, result.event.id, 'decide', {}, { updateRecord });
  transitionViolation(db, result.event.id, 'object', { reason: 'توجد مخالفة سابقة لنفس البند' }, { updateRecord });
  const reversed = transitionViolation(db, result.event.id, 'reverse-objection', { note: 'تم التحقق من تكرار غير صحيح' }, { updateRecord });
  assert.equal(reversed.status, 'cancelled');
  assert.equal(reversed.objectionDecision, 'reversed');
  assert.equal(reversed.deductionReleased, true);
  const deduction = listRecords(db, 'deductions').find(row => row.id === result.event.deductionId);
  assert.equal(deduction.status, 'reversed');
  const summary = violationSummary(db, { employeeId: employee.id, month: monthOf(dayAgo(2)) });
  assert.equal(summary.count, 0, 'a reversed objection leaves no active fine');
});

test('deciding a case past the 30-day window needs explicit review confirmation', () => {
  const { db, employee } = fixture();
  const old = dayAgo(40);
  const result = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: old, allowExpired: true }, { createRecord, updateRecord });
  assert.throws(() => transitionViolation(db, result.event.id, 'decide', {}, { updateRecord }), /30-day|مدة المساءلة/);
  const decided = transitionViolation(db, result.event.id, 'decide', { reviewConfirmed: true }, { updateRecord });
  assert.equal(decided.status, 'decided');
});

test('violationDeadline reports the prescription date and remaining days', () => {
  // Pass an explicit UTC today so the result does not depend on the local clock.
  const today = dayAgo(0);
  const recent = violationDeadline({ occurredAt: dayAgo(10) }, today);
  assert.equal(recent.expired, false);
  assert.equal(recent.daysRemaining, 20);
  assert.equal(recent.ageDays, 10);
  const old = violationDeadline({ occurredAt: dayAgo(40) }, today);
  assert.equal(old.expired, true);
  assert.equal(old.daysRemaining, -10);
  assert.equal(violationDeadline({}), null);
});

test('the monthly summary surfaces objected and expired open cases', () => {
  const { db, employee } = fixture();
  const recent = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 3, occurredAt: dayAgo(2) }, { createRecord, updateRecord });
  transitionViolation(db, recent.event.id, 'decide', {}, { updateRecord });
  transitionViolation(db, recent.event.id, 'object', { reason: 'اعتراض' }, { updateRecord });
  const old = recordViolation(db, { employeeId: employee.id, employee, sectionKey: 'attendance', rowNo: 5, occurredAt: dayAgo(40), allowExpired: true }, { createRecord, updateRecord });
  const summary = violationSummary(db, { employeeId: employee.id, month: monthOf(dayAgo(2)) });
  assert.equal(summary.objected, 1);
  const oldSummary = violationSummary(db, { employeeId: employee.id, month: monthOf(dayAgo(40)) });
  assert.equal(oldSummary.expiredOpen, 1);
});
