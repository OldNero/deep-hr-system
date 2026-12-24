// Violations and penalties under the Saudi labour law schedule.
//
// The schedule itself lives in `penalty-schedule.mjs` (50 rows, four escalation
// steps each). This module turns it into a ledger: it counts how often an
// employee has already committed the same violation, resolves the penalty for
// that occurrence, enforces the statutory limits, and keeps a notification trail
// so the attendance page can raise a flag the moment a violation is detected.
import { randomUUID } from 'node:crypto';
import {
  dailyWageHalala,
  penaltyFor,
  penaltyInBothLanguages,
  penaltySchedules,
  repetitionLabels,
  violationAmountHalala,
} from './penalty-schedule.mjs';

/** The escalation resets when 180 days pass after the employee was notified. */
export const REPEAT_WINDOW_DAYS = 180;
/** A single fine may not exceed five days' wage. */
export const MAX_FINE_DAYS = 5;
/** Fines in one calendar month may not exceed five days' wage in total. */
export const MAX_MONTHLY_FINE_DAYS = 5;
/** No penalty may be imposed 30 days after the violation was proven. */
export const PRESCRIPTION_DAYS = 30;
/** Penalties above one day's wage require an investigation first. */
export const INVESTIGATION_DAYS = 1;

const DAY = 86400000;
const dateOnly = value => String(value || '').slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const nowStamp = () => new Date().toISOString();
// The schedule is applied in the office's local day, not in UTC: a violation at
// 01:00 in Riyadh belongs to that day even though UTC still reads yesterday.
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/**
 * The statutory accountability deadline of a case, measured from the violation
 * date: no penalty may be imposed once the 30-day window has passed. Open cases
 * carry their remaining days so the interface can warn before time runs out.
 */
export function violationDeadline(event, today = localToday()) {
  const occurredAt = dateOnly(event?.occurredAt);
  if (!isDate(occurredAt) || !isDate(today)) return null;
  const prescriptionDate = new Date(Date.parse(`${occurredAt}T00:00:00Z`) + PRESCRIPTION_DAYS * DAY).toISOString().slice(0, 10);
  const daysRemaining = daysBetween(today, prescriptionDate);
  return { prescriptionDate, daysRemaining, expired: daysRemaining < 0, ageDays: daysBetween(occurredAt, today) };
}

export class ViolationError extends Error {
  constructor(message, status = 409, code = 'VIOLATION_RULE') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** A payroll month whose payslips are frozen can no longer absorb a new fine. */
export function payrollPeriodLocked(db, period) {
  if (!/^\d{4}-\d{2}$/.test(String(period || ''))) return false;
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM payroll WHERE json_extract(data,'$.period') = ? AND json_extract(data,'$.status') IN ('locked','settled','paid')")
    .get(period);
  return Number(row?.count || 0) > 0;
}

export function violationKey(sectionKey, rowNo) {
  return `${sectionKey}:${Number(rowNo)}`;
}

/** Splits "attendance:3" into the section key and the row number. */
export function parseViolationRef(ref) {
  const [sectionKey, rawNo] = String(ref || '').split(':');
  const rowNo = Number(rawNo);
  if (!sectionKey || !Number.isInteger(rowNo) || rowNo <= 0) return null;
  return { sectionKey, rowNo };
}

function sectionOf(sectionKey) {
  return penaltySchedules.find(section => section.key === sectionKey) || null;
}

export function scheduleRow(sectionKey, rowNo) {
  const result = penaltyFor(sectionKey, rowNo, 1);
  return result ? { section: result.section, row: result.row } : null;
}

/** Every row of the schedule annotated with its penalty for this employee. */
export function catalogFor(employee, occurredAt = localToday(), readOccurrence) {
  const dailyWage = dailyWageHalala(employee);
  return ['attendance', 'organisation', 'conduct'].map(sectionKey => {
    const section = sectionOf(sectionKey);
    return {
      key: section.key,
      titleAr: section.nameAr,
      titleEn: section.nameEn,
      rows: section.rows.map(row => {
        const occurrence = readOccurrence ? readOccurrence(violationKey(sectionKey, row.no)) : 1;
        const penalty = row.penalties[Math.min(occurrence, 4) - 1];
        const { penaltyHalala, amountHalala } = violationAmountHalala(penalty, dailyWage, 0);
        return {
          no: row.no,
          textAr: row.text,
          textEn: '',
          penalties: row.penalties,
          note: row.note || '',
          occurrence,
          penalty,
          penaltyHalala,
          amountHalala,
          requiresInvestigation: penaltyHalala > dailyWage * INVESTIGATION_DAYS,
          termination: /فصل/.test(penalty),
        };
      }),
    };
  });
}

function readEvents(db, filter = {}) {
  const rows = db.prepare('SELECT id, employee_id, data, created_at FROM violation_events ORDER BY json_extract(data,\'$.occurredAt\') DESC, created_at DESC').all();
  return rows
    .map(row => ({ id: row.id, employeeId: row.employee_id, ...JSON.parse(row.data), createdAt: row.created_at }))
    .filter(event => (!filter.employeeId || event.employeeId === filter.employeeId)
      && (!filter.from || event.occurredAt >= filter.from)
      && (!filter.to || event.occurredAt <= filter.to)
      && (!filter.status || event.status === filter.status));
}

/**
 * How many times the employee already committed this row, counting back from
 * `occurredAt`. Each prior event extends the chain only while it sits inside the
 * 180-day window measured from the event after it — so a clean 180 days starts
 * the escalation over.
 */
export function occurrenceFor(db, employeeId, sectionKey, rowNo, occurredAt) {
  const key = violationKey(sectionKey, rowNo);
  const prior = readEvents(db, { employeeId })
    .filter(event => event.rowKey === key && event.occurredAt < occurredAt && event.status !== 'cancelled')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  let count = 1;
  let anchor = occurredAt;
  for (const event of prior) {
    if (daysBetween(event.occurredAt, anchor) > REPEAT_WINDOW_DAYS) break;
    count += 1;
    anchor = event.notifiedAt || event.occurredAt;
    if (count >= 4) break;
  }
  return Math.min(count, 4);
}

/** Fine days already used in the month that contains `occurredAt`. */
export function monthlyFineDays(db, employeeId, occurredAt) {
  const month = dateOnly(occurredAt).slice(0, 7);
  const events = readEvents(db, { employeeId }).filter(event => event.occurredAt.slice(0, 7) === month && event.status !== 'cancelled');
  return events.reduce((total, event) => total + (Number(event.fineDays) || 0), 0);
}

/**
 * Resolves the penalty cell for an employee, its occurrence and the amount due,
 * plus the flags a caller needs to warn before the record is saved.
 */
export function previewViolation(db, { employee, sectionKey, rowNo, occurredAt, absenceDays = 0 }) {
  const found = scheduleRow(sectionKey, rowNo);
  if (!found) throw new ViolationError('بند المخالفة غير موجود في الجدول / Violation row not found', 404, 'ROW_NOT_FOUND');
  if (!isDate(occurredAt)) throw new ViolationError('تاريخ المخالفة مطلوب / Violation date is required', 422, 'DATE_REQUIRED');
  if (occurredAt > localToday()) throw new ViolationError('لا يمكن تسجيل مخالفة بتاريخ مستقبلي / A violation cannot be dated in the future', 422, 'DATE_FUTURE');
  const occurrence = occurrenceFor(db, employee.id, sectionKey, rowNo, occurredAt);
  const dailyWage = dailyWageHalala(employee);
  const penalty = found.row.penalties[occurrence - 1];
  const { penaltyHalala: rawPenalty, absenceHalala, amountHalala } = violationAmountHalala(penalty, dailyWage, absenceDays);
  const cappedPenalty = Math.min(rawPenalty, dailyWage * MAX_FINE_DAYS);
  const usedDays = monthlyFineDays(db, employee.id, occurredAt);
  const fineDays = dailyWage > 0 ? Math.round(cappedPenalty / dailyWage) : 0;
  const remainingDays = Math.max(0, MAX_MONTHLY_FINE_DAYS - usedDays);
  const overMonthlyCap = fineDays > remainingDays;
  const ageDays = daysBetween(occurredAt, localToday());
  return {
    sectionKey,
    rowNo,
    rowKey: violationKey(sectionKey, rowNo),
    titleAr: found.section.nameAr,
    titleEn: found.section.nameEn,
    textAr: found.row.text,
    textEn: '',
    note: found.row.note || '',
    occurrence,
    occurrenceLabelAr: repetitionLabels[occurrence - 1],
    occurrenceLabelEn: ['first time', 'second time', 'third time', 'fourth time'][occurrence - 1],
    penalty,
    penaltyAr: penaltyInBothLanguages(penalty),
    penaltyHalala: cappedPenalty,
    cappedFromHalala: rawPenalty,
    absenceHalala,
    amountHalala: cappedPenalty + absenceHalala,
    dailyWageHalala: dailyWage,
    fineDays,
    fineCapDays: MAX_FINE_DAYS,
    monthlyFineDays: usedDays,
    monthlyRemainingDays: remainingDays,
    overMonthlyCap,
    requiresInvestigation: cappedPenalty > dailyWage * INVESTIGATION_DAYS,
    terminated: /فصل/.test(penalty),
    expired: ageDays > PRESCRIPTION_DAYS,
    ageDays,
  };
}

function insertEvent(db, event) {
  const id = randomUUID();
  const at = nowStamp();
  db.prepare('INSERT INTO violation_events(id, employee_id, data, version, created_at, updated_at) VALUES (?,?,?,1,?,?)')
    .run(id, event.employeeId, JSON.stringify({ ...event, createdAt: at }), at, at);
  return { id, ...event, createdAt: at };
}

function findEvent(db, id) {
  const row = db.prepare('SELECT id, employee_id, data FROM violation_events WHERE id = ?').get(id);
  return row ? { id: row.id, employeeId: row.employee_id, ...JSON.parse(row.data) } : null;
}

function updateEvent(db, id, patch) {
  const current = findEvent(db, id);
  if (!current) throw new ViolationError('المخالفة غير موجودة / Violation not found', 404, 'NOT_FOUND');
  const data = { ...current, ...patch, updatedAt: nowStamp() };
  db.prepare('UPDATE violation_events SET data = ?, version = version + 1, updated_at = ? WHERE id = ?').run(JSON.stringify(data), data.updatedAt, id);
  return data;
}

/**
 * Records a violation once. The record is idempotent by `dedupeKey`, so running
 * detection twice over the same attendance day cannot double-penalise.
 */
/**
 * Posts the monetary part of a violation as a deduction, which is exactly what
 * the payroll run reads to fill its "violations and penalties" line. Fines above
 * one day's wage stay in draft: the law asks for an investigation before they are
 * imposed, so they must be approved by a human afterwards.
 */
export function postViolationDeduction(db, event, { createRecord, updateRecord, audit, user } = {}) {
  if (!createRecord || !updateRecord) return null;
  if (event.deductionId) return null;
  if (!(Number(event.amountHalala) > 0)) return null;
  // The fine belongs to the month of the violation. If that payroll is already
  // locked its payslips are frozen, so the deduction may only be parked: the
  // month has to be reopened (or the fine moved) before it can be deducted.
  const lockedPeriod = payrollPeriodLocked(db, dateOnly(event.occurredAt).slice(0, 7));
  const draft = {
    employeeId: event.employeeId,
    category: 'disciplinary',
    amountHalala: Number(event.amountHalala),
    period: dateOnly(event.occurredAt).slice(0, 7),
    penaltyHalala: Number(event.penaltyHalala) || 0,
    absenceComponentHalala: Number(event.absenceHalala) || 0,
    absenceDays: Number(event.absenceDays) || 0,
    violationCode: event.rowKey,
    violationRepeat: String(event.occurrence || ''),
    legalBasis: `${event.titleAr} — ${event.textAr}`.slice(0, 900),
    sourceViolationId: event.id,
    notes: event.notes || '',
  };
  const created = createRecord(db, 'deductions', draft, { audit });
  const mayApprove = !event.requiresInvestigation && !lockedPeriod;
  const approved = mayApprove ? updateRecord(db, 'deductions', created.id, {
    status: 'approved',
    approvedBy: user?.id || null,
    approvedAt: nowStamp(),
  }, { audit, internal: true }) : created;
  return updateEvent(db, event.id, {
    deductionId: approved.id,
    deductionStatus: approved.status || 'draft',
    deductionPeriod: draft.period,
    deductionAwaitingInvestigation: Boolean(event.requiresInvestigation),
    deductionLockedPeriod: lockedPeriod,
  });
}

/** The payroll locks posted deductions, so only unposted ones can be released. */
function releaseViolationDeduction(db, event, { updateRecord, audit } = {}) {
  if (!event?.deductionId || !updateRecord) return null;
  const row = db.prepare('SELECT id, data FROM deductions WHERE id = ?').get(event.deductionId);
  if (!row) return null;
  const status = JSON.parse(row.data).status;
  if (['posted', 'reversed'].includes(status)) return null;
  return updateRecord(db, 'deductions', event.deductionId, {
    status: 'reversed',
    reversedAt: nowStamp(),
    reversedReason: 'ألغيت المخالفة المرتبطة / Linked violation cancelled',
  }, { audit, internal: true });
}

export function recordViolation(db, input, { createRecord, updateRecord, audit, user } = {}) {
  const employee = db.prepare('SELECT id FROM employees WHERE id = ?').get(input.employeeId);
  if (!employee) throw new ViolationError('الموظف غير موجود / Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
  const employeeRecord = input.employee || {};
  const preview = previewViolation(db, { employee: employeeRecord, sectionKey: input.sectionKey, rowNo: input.rowNo, occurredAt: input.occurredAt, absenceDays: input.absenceDays || 0 });
  const dedupeKey = input.dedupeKey || `manual:${input.employeeId}:${preview.rowKey}:${input.occurredAt}`;
  const existing = db.prepare('SELECT id FROM violation_events WHERE json_extract(data,\'$.dedupeKey\') = ?').get(dedupeKey);
  if (existing) return { event: findEvent(db, existing.id), created: false, preview };
  if (preview.expired && !input.allowExpired) {
    throw new ViolationError(`انقضت مدة المساءلة: مضى ${preview.ageDays} يوماً على المخالفة (الحد 30) / The 30-day accountability window has passed`, 409, 'PRESCRIPTION');
  }
  if (preview.overMonthlyCap && !input.allowOverCap) {
    throw new ViolationError(`الحد الشهري للغرامات 5 أيام؛ المتبقي ${preview.monthlyRemainingDays} يوم / The 5-day monthly fine cap leaves ${preview.monthlyRemainingDays} day(s)`, 409, 'MONTHLY_CAP');
  }
  const event = insertEvent(db, {
    employeeId: input.employeeId,
    sectionKey: input.sectionKey,
    rowKey: preview.rowKey,
    titleAr: preview.titleAr,
    titleEn: preview.titleEn,
    textAr: preview.textAr,
    textEn: preview.textEn,
    occurredAt: input.occurredAt,
    occurrence: preview.occurrence,
    occurrenceLabelAr: preview.occurrenceLabelAr,
    occurrenceLabelEn: preview.occurrenceLabelEn,
    penalty: preview.penalty,
    penaltyAr: preview.penaltyAr,
    penaltyHalala: preview.penaltyHalala,
    absenceDays: Number(input.absenceDays) || 0,
    absenceHalala: preview.absenceHalala,
    amountHalala: preview.amountHalala,
    fineDays: preview.fineDays,
    requiresInvestigation: preview.requiresInvestigation,
    terminated: preview.terminated,
    status: 'recorded',
    source: input.source || 'manual',
    sourceId: input.sourceId || null,
    notes: String(input.notes || '').slice(0, 2000),
    dedupeKey,
  });
  const posted = postViolationDeduction(db, event, { createRecord, updateRecord, audit, user }) || event;
  audit?.({ action: 'violation.recorded', entity: 'violations', recordId: posted.id, details: { employeeId: posted.employeeId, rowKey: posted.rowKey, occurrence: posted.occurrence, amountHalala: posted.amountHalala, deductionId: posted.deductionId || null } });
  return { event: posted, created: true, preview };
}

/** Changes the lifecycle state, keeping the audit trail on every step. */
export function transitionViolation(db, id, action, input, { audit, updateRecord, user } = {}) {
  const event = findEvent(db, id);
  if (!event) throw new ViolationError('المخالفة غير موجودة / Violation not found', 404, 'NOT_FOUND');
  if (action === 'cancel') {
    if (event.status === 'cancelled') return event;
    const released = releaseViolationDeduction(db, event, { updateRecord, audit });
    const next = updateEvent(db, id, {
      status: 'cancelled',
      cancelledAt: nowStamp(),
      cancelReason: String(input.reason || '').slice(0, 500),
      deductionStatus: released ? 'reversed' : event.deductionStatus,
      deductionReleased: Boolean(released),
    });
    audit?.({ action: 'violation.cancelled', entity: 'violations', recordId: id, details: { reason: next.cancelReason } });
    return next;
  }
  if (action === 'investigate') {
    const next = updateEvent(db, id, { status: 'investigating', investigationStartedAt: nowStamp(), investigationNote: String(input.note || '').slice(0, 2000) });
    audit?.({ action: 'violation.investigation', entity: 'violations', recordId: id, details: { note: next.investigationNote } });
    return next;
  }
  if (action === 'decide') {
    // The 30-day accountability window also constrains the decision itself: a
    // case that sat unresolved past the window needs an explicit review override.
    const deadline = violationDeadline(event);
    if (deadline?.expired && input.reviewConfirmed !== true) {
      throw new ViolationError(`انقضت مدة المساءلة (${deadline.ageDays} يوماً); يلزم تأكيد مراجعة صريح / The 30-day accountability window has passed (${deadline.ageDays} days); explicit review confirmation is required`, 409, 'PRESCRIPTION');
    }
    // The investigation is what unlocks a fine that was too large to impose on
    // its own, so deciding the violation also approves its waiting deduction.
    let deductionApproved = false;
    if (event.deductionId && updateRecord) {
      const row = db.prepare('SELECT data FROM deductions WHERE id = ?').get(event.deductionId);
      if (row && JSON.parse(row.data).status === 'draft') {
        const locked = Boolean(event.deductionLockedPeriod) || payrollPeriodLocked(db, JSON.parse(row.data).period);
        if (locked) {
          audit?.({ action: 'violation.deduction_locked', entity: 'violations', recordId: id, details: { deductionId: event.deductionId, period: JSON.parse(row.data).period } });
        } else {
          updateRecord(db, 'deductions', event.deductionId, {
            status: 'approved',
            approvedBy: user?.id || input.decidedBy || null,
            approvedAt: nowStamp(),
          }, { audit, internal: true });
          deductionApproved = true;
        }
      }
    }
    const next = updateEvent(db, id, {
      status: 'decided',
      decidedAt: nowStamp(),
      decidedBy: input.decidedBy || user?.id || null,
      deductionId: event.deductionId || input.deductionId || null,
      deductionStatus: deductionApproved ? 'approved' : event.deductionStatus,
    });
    audit?.({ action: 'violation.decided', entity: 'violations', recordId: id, details: { deductionId: next.deductionId } });
    return next;
  }
  if (action === 'object') {
    // A decided penalty stands while the employee's objection is reviewed; the
    // monetary deduction is only released if the objection is accepted.
    if (event.status !== 'decided') throw new ViolationError('يمكن الاعتراض على المخالفة المعتمدة فقط / Only a decided violation can be objected', 409, 'OBJECT_STATE');
    const reason = String(input.reason || '').trim();
    if (!reason) throw new ViolationError('سبب الاعتراض مطلوب / Objection reason is required', 422, 'REASON');
    const next = updateEvent(db, id, {
      status: 'objected',
      objectedAt: nowStamp(),
      objectedBy: input.objectedBy || user?.id || null,
      objectionReason: reason.slice(0, 2000),
    });
    audit?.({ action: 'violation.objected', entity: 'violations', recordId: id, details: { reason: next.objectionReason } });
    return next;
  }
  if (action === 'uphold-objection' || action === 'reverse-objection') {
    if (event.status !== 'objected') throw new ViolationError('لا توجد اعتراض معلق للمراجعة / There is no pending objection to review', 409, 'OBJECT_STATE');
    const note = String(input.note || input.reason || '').trim().slice(0, 2000);
    if (action === 'uphold-objection') {
      const next = updateEvent(db, id, {
        status: 'decided',
        objectionDecision: 'upheld',
        objectionReviewedAt: nowStamp(),
        objectionReviewedBy: user?.id || null,
        objectionReviewNote: note,
      });
      audit?.({ action: 'violation.objection_upheld', entity: 'violations', recordId: id, details: { note } });
      return next;
    }
    // Accepting the objection cancels the penalty and releases its deduction,
    // exactly like a cancellation, so payroll never keeps a reversed fine.
    const released = releaseViolationDeduction(db, event, { updateRecord, audit });
    const next = updateEvent(db, id, {
      status: 'cancelled',
      cancelledAt: nowStamp(),
      cancelReason: note || 'قبول الاعتراض / Objection accepted',
      objectionDecision: 'reversed',
      objectionReviewedAt: nowStamp(),
      objectionReviewedBy: user?.id || null,
      objectionReviewNote: note,
      deductionStatus: released ? 'reversed' : event.deductionStatus,
      deductionReleased: Boolean(released),
    });
    audit?.({ action: 'violation.objection_reversed', entity: 'violations', recordId: id, details: { note, deductionReleased: Boolean(released) } });
    return next;
  }
  throw new ViolationError('إجراء غير معروف / Unknown action', 422, 'ACTION');
}

/** Remuneration-style summary for one employee and one month. */
export function violationSummary(db, { employeeId, month }) {
  const events = readEvents(db, { employeeId }).filter(event => event.occurredAt.slice(0, 7) === month && event.status !== 'cancelled');
  const fineDays = events.reduce((total, event) => total + (Number(event.fineDays) || 0), 0);
  return {
    month,
    count: events.length,
    fineDays,
    fineCapDays: MAX_MONTHLY_FINE_DAYS,
    remainingDays: Math.max(0, MAX_MONTHLY_FINE_DAYS - fineDays),
    amountHalala: events.reduce((total, event) => total + (Number(event.amountHalala) || 0), 0),
    deductedHalala: events
      .filter(event => event.deductionId && ['approved', 'posted'].includes(event.deductionStatus))
      .reduce((total, event) => total + (Number(event.amountHalala) || 0), 0),
    pendingDeductionHalala: events
      .filter(event => event.deductionId && event.deductionStatus === 'draft')
      .reduce((total, event) => total + (Number(event.amountHalala) || 0), 0),
    requiringInvestigation: events.filter(event => event.requiresInvestigation).length,
    open: events.filter(event => event.status === 'recorded' || event.status === 'investigating').length,
    objected: events.filter(event => event.status === 'objected').length,
    expiredOpen: events.filter(event => ['recorded', 'investigating', 'objected'].includes(event.status) && violationDeadline(event)?.expired).length,
    byEmployee: groupByEmployee(events),
  };
}

function groupByEmployee(events) {
  const map = new Map();
  for (const event of events) {
    const current = map.get(event.employeeId) || { employeeId: event.employeeId, count: 0, fineDays: 0, amountHalala: 0, latest: null };
    current.count += 1;
    current.fineDays += Number(event.fineDays) || 0;
    current.amountHalala += Number(event.amountHalala) || 0;
    if (!current.latest || event.occurredAt > current.latest.occurredAt) current.latest = event;
    map.set(event.employeeId, current);
  }
  return [...map.values()];
}

/**
 * Maps one attendance day onto the attendance rows of the schedule. A late
 * arrival of nine minutes is row 1, half an hour is row 3, an hour and a half is
 * row 7, leaving early is row 8 or 9, and an unexcused absence is row 11.
 */
export function attendanceRowFor({ lateMinutes = 0, earlyMinutes = 0, absent = false, impacted = false }) {
  if (absent) return { sectionKey: 'attendance', rowNo: 11, absenceDays: 1 };
  if (lateMinutes > 0) {
    if (lateMinutes <= 15) return { sectionKey: 'attendance', rowNo: impacted ? 2 : 1 };
    if (lateMinutes <= 30) return { sectionKey: 'attendance', rowNo: impacted ? 4 : 3 };
    if (lateMinutes <= 60) return { sectionKey: 'attendance', rowNo: impacted ? 6 : 5 };
    return { sectionKey: 'attendance', rowNo: 7 };
  }
  if (earlyMinutes > 0) return { sectionKey: 'attendance', rowNo: earlyMinutes <= 15 ? 8 : 9 };
  return null;
}

/** Groups consecutive unexcused absence days into the 12–15 rows. */
export function absenceRuns(days) {
  const sorted = [...new Set(days)].sort();
  const runs = [];
  for (const day of sorted) {
    const last = runs[runs.length - 1];
    if (last && daysBetween(last.at(-1), day) === 1) last.push(day);
    else runs.push([day]);
  }
  return runs;
}

export function absenceRowForRun(length) {
  if (length >= 15) return { sectionKey: 'attendance', rowNo: 15, absenceDays: length };
  if (length >= 11) return { sectionKey: 'attendance', rowNo: 14, absenceDays: length };
  if (length >= 7) return { sectionKey: 'attendance', rowNo: 13, absenceDays: length };
  if (length >= 2) return { sectionKey: 'attendance', rowNo: 12, absenceDays: length };
  return { sectionKey: 'attendance', rowNo: 11, absenceDays: length };
}

/**
 * Scans stored attendance records and records the violations they contain.
 * Absence is computed as runs first so a week off becomes row 13 once, not seven
 * separate row 11 penalties.
 */
export function detectAttendanceViolations(db, { from, to, employeeId, employees, createRecord, audit, dryRun = false }) {
  if (!isDate(from) || !isDate(to)) throw new ViolationError('الفترة مطلوبة / A date range is required', 422, 'RANGE');
  const attendance = db.prepare('SELECT id, employee_id, data FROM attendance ORDER BY json_extract(data,\'$.workDate\')').all()
    .map(row => ({ id: row.id, employeeId: row.employee_id, ...JSON.parse(row.data) }))
    .filter(row => (!employeeId || row.employeeId === employeeId) && row.workDate >= from && row.workDate <= to);
  const people = new Map((employees || db.prepare('SELECT id, data FROM employees').all().map(row => ({ id: row.id, ...JSON.parse(row.data) }))).map(person => [person.id, person]));

  const detected = [];
  const push = (record, spec, extra = {}) => {
    const preview = previewViolation(db, { employee: people.get(record.employeeId) || {}, sectionKey: spec.sectionKey, rowNo: spec.rowNo, occurredAt: record.workDate, absenceDays: spec.absenceDays || 0 });
    detected.push({
      employeeId: record.employeeId,
      workDate: record.workDate,
      attendanceId: record.id,
      ...spec,
      ...extra,
      dedupeKey: `attendance:${record.employeeId}:${preview.rowKey}:${record.workDate}`,
      preview,
    });
  };

  const absentDaysByEmployee = new Map();
  for (const record of attendance) {
    const data = record;
    const late = Number(data.lateMinutes) || 0;
    const early = Number(data.earlyDepartureMinutes ?? data.earlyMinutes) || 0;
    const absent = data.status === 'absent' && !data.manualStatus?.startsWith('excused');
    if (absent) {
      const list = absentDaysByEmployee.get(record.employeeId) || [];
      list.push(record.workDate);
      absentDaysByEmployee.set(record.employeeId, list);
      continue;
    }
    const spec = attendanceRowFor({ lateMinutes: late, earlyMinutes: early });
    if (spec) push(record, spec);
  }
  for (const [personId, days] of absentDaysByEmployee) {
    for (const run of absenceRuns(days)) {
      const spec = absenceRowForRun(run.length);
      const fake = { employeeId: personId, workDate: run[0], id: null };
      push(fake, spec, { runLength: run.length });
    }
  }

  const created = [];
  if (!dryRun) {
    for (const item of detected) {
      const result = recordViolation(db, {
        employeeId: item.employeeId,
        employee: people.get(item.employeeId) || {},
        sectionKey: item.sectionKey,
        rowNo: item.rowNo,
        occurredAt: item.workDate,
        absenceDays: item.absenceDays || 0,
        dedupeKey: item.dedupeKey,
        source: 'attendance',
        sourceId: item.attendanceId,
      }, { createRecord, audit });
      if (result.created) created.push(result.event);
    }
  }
  return { from, to, detected, created };
}

/** Route handler for `/api/violations*`, injected with the shared helpers. */
export function handleViolations({ db, user, method, parts, body, query, audit, now, createRecord, updateRecord, listRecords }) {
  const [, id, action] = parts;
  const role = String(user?.role || '');
  const canManage = ['administrator', 'hr', 'hr_manager', 'manager'].includes(role);
  const selfService = role === 'employee';
  if (method !== 'GET' && !canManage && !(selfService && action === 'object')) throw new ViolationError('الإدارة فقط / Administrator only', 403, 'FORBIDDEN');
  // Managers act only inside their own branches; employees only on their own cases.
  const eventEmployeeId = eventId => db.prepare('SELECT employee_id FROM violation_events WHERE id = ?').get(eventId)?.employee_id || null;
  const branchOfEmployee = employeeId => {
    const row = employeeId && db.prepare('SELECT data FROM employees WHERE id = ?').get(employeeId);
    return row ? JSON.parse(row.data).branchId || null : null;
  };
  const employeeFrom = value => db.prepare('SELECT id, data FROM employees WHERE id = ?').get(value);
  const employeeOf = value => {
    const row = employeeFrom(value);
    return row ? { id: row.id, ...JSON.parse(row.data) } : null;
  };
  const scopedEmployee = value => {
    const employee = employeeOf(value);
    if (!employee) throw new ViolationError('الموظف غير موجود / Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
    return employee;
  };

  if (method === 'GET' && !id) {
    const from = query.get('from') || '0000-01-01';
    const to = query.get('to') || '9999-12-31';
    const status = query.get('status') || null;
    let employeeFilter = query.get('employeeId') || null;
    if (selfService) {
      if (employeeFilter && employeeFilter !== user.employeeId) throw new ViolationError('Access denied / غير مصرح', 403, 'FORBIDDEN');
      employeeFilter = user.employeeId;
    }
    const events = readEvents(db, { employeeId: employeeFilter, from, to, status })
      .map(event => ({ ...event, deadline: violationDeadline(event) }));
    return { data: { from, to, events } };
  }
  if (method === 'GET' && id === 'catalog') {
    let employeeId = query.get('employeeId');
    if (selfService) {
      if (employeeId && employeeId !== user.employeeId) throw new ViolationError('Access denied / غير مصرح', 403, 'FORBIDDEN');
      employeeId = user.employeeId;
    }
    if (!employeeId) throw new ViolationError('معرّف الموظف مطلوب / employeeId is required', 422, 'EMPLOYEE_REQUIRED');
    const employee = scopedEmployee(employeeId);
    const occurredAt = query.get('occurredAt') || dateOnly(now.toISOString());
    return {
      data: catalogFor(employee, occurredAt, key => {
        const [sectionKey, rowNo] = key.split(':');
        return occurrenceFor(db, employeeId, sectionKey, Number(rowNo), occurredAt);
      }),
    };
  }
  if (method === 'GET' && id === 'summary') {
    const month = query.get('month') || dateOnly(now.toISOString()).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) throw new ViolationError('الشهر بصيغة YYYY-MM / Month must be YYYY-MM', 422, 'MONTH');
    let employeeId = query.get('employeeId') || null;
    if (selfService) {
      if (employeeId && employeeId !== user.employeeId) throw new ViolationError('Access denied / غير مصرح', 403, 'FORBIDDEN');
      employeeId = user.employeeId;
    }
    return { data: violationSummary(db, { employeeId, month }) };
  }
  if (method === 'POST' && id === 'preview') {
    const employee = scopedEmployee(body.employeeId);
    return { data: previewViolation(db, { employee, sectionKey: body.sectionKey, rowNo: body.rowNo, occurredAt: body.occurredAt, absenceDays: body.absenceDays || 0 }) };
  }
  if (method === 'POST' && id === 'detect') {
    const employees = listRecords(db, 'employees');
    const result = detectAttendanceViolations(db, {
      from: body.from,
      to: body.to,
      employeeId: body.employeeId || null,
      employees,
      createRecord,
      audit,
      dryRun: body.dryRun === true,
    });
    return { data: result };
  }
  if (method === 'POST' && !id) {
    const employee = scopedEmployee(body.employeeId);
    const result = recordViolation(db, {
      employeeId: body.employeeId,
      employee,
      sectionKey: body.sectionKey,
      rowNo: body.rowNo,
      occurredAt: body.occurredAt,
      absenceDays: body.absenceDays || 0,
      notes: body.notes,
      source: 'manual',
      allowOverCap: false,
    }, { createRecord, updateRecord, audit, user });
    return { data: result, status: result.created ? 201 : 200 };
  }
  if (method === 'POST' && id && ['investigate', 'decide', 'cancel', 'object', 'uphold-objection', 'reverse-objection'].includes(action)) {
    const ownerId = eventEmployeeId(id);
    if (selfService) {
      if (action !== 'object' || ownerId !== user.employeeId) throw new ViolationError('Access denied / غير مصرح', 403, 'FORBIDDEN');
    } else if (role === 'manager' && (user.branches || []).length) {
      const branch = branchOfEmployee(ownerId);
      if (!branch || !user.branches.includes(branch)) throw new ViolationError('Branch access denied / الفرع غير مصرح', 403, 'FORBIDDEN');
    }
    return { data: transitionViolation(db, id, action, body, { audit, updateRecord, user }) };
  }
  throw new ViolationError('إجراء غير معروف / Unknown action', 404, 'ACTION');
}
