// ZKTeco attendance calculation engine — pure, deterministic, timezone-aware.
// Input: raw punches (ISO timestamps), employees, shifts, settings and overrides.
// Output: per-(employee, day) rows and a per-employee monthly summary.
//
// Business rules (see ZKTeco-Attendance-Feature.md §5):
//  - weekend days always produce a "Weekend" row, never Absent;
//  - consecutive punches within `duplicateMinutes` are ignored;
//  - clock-in = earliest punch, clock-out = latest punch (device state ignored);
//  - late grace: <= grace minutes after start -> 0, otherwise every minute counts;
//  - early leave: exact minutes before end (zero tolerance by default);
//  - a single punch flags Missing Check-In/Out and never invents a 60-minute penalty;
//  - a workday with no punches and no override is Absent;
//  - manual overrides win over weekend and punches.

const DEFAULT_TZ = 'Asia/Riyadh';

import { applyLateTreatment, normalizeLateTreatment, LATE_FULL_AFTER_GRACE } from './calculations.mjs';
import { holidayForDate } from './attendance-policy.mjs';

export const DEFAULT_SETTINGS = {
  startTime: '10:00',
  endTime: '18:00',
  graceMinutes: 15,
  earlyToleranceMinutes: 0,
  weekendDays: [5],
  duplicateMinutes: 2,
  lateTreatment: LATE_FULL_AFTER_GRACE,
};

const STATUS = {
  weekend: 'weekend',
  present: 'present',
  late: 'late',
  earlyLeave: 'early_leave',
  missingCheckIn: 'missing_check_in',
  missingCheckOut: 'missing_check_out',
  absent: 'absent',
  leave: 'leave',
  excused: 'excused',
  holiday: 'holiday',
};

const pad = value => String(value).padStart(2, '0');

/** 'HH:MM' or 'HH:MM:SS' -> minutes after midnight (null when malformed). */
export function minutesOfTime(value) {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** The calendar date (YYYY-MM-DD) that an instant falls on in the given zone. */
export function localDateOf(iso, timeZone = DEFAULT_TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/** Minutes after local midnight for an instant in the given zone. */
export function minutesOfDay(iso, timeZone = DEFAULT_TZ) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(iso));
  const pick = type => Number(parts.find(part => part.type === type)?.value ?? 0);
  const hours = pick('hour') % 24; // Intl reports midnight as 24 in some engines
  return hours * 60 + pick('minute') + pick('second') / 60;
}

/** Weekday index (0 = Sunday … 5 = Friday) of a YYYY-MM-DD label. */
export function weekdayOf(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function normaliseSettings(settings = {}) {
  return {
    startTime: minutesOfTime(settings.startTime) === null ? DEFAULT_SETTINGS.startTime : settings.startTime,
    endTime: minutesOfTime(settings.endTime) === null ? DEFAULT_SETTINGS.endTime : settings.endTime,
    graceMinutes: Number.isFinite(Number(settings.graceMinutes)) ? Math.max(0, Math.trunc(Number(settings.graceMinutes))) : DEFAULT_SETTINGS.graceMinutes,
    earlyToleranceMinutes: Number.isFinite(Number(settings.earlyToleranceMinutes)) ? Math.max(0, Math.trunc(Number(settings.earlyToleranceMinutes))) : DEFAULT_SETTINGS.earlyToleranceMinutes,
    weekendDays: Array.isArray(settings.weekendDays) && settings.weekendDays.length
      ? [...new Set(settings.weekendDays.map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))].sort()
      : [...DEFAULT_SETTINGS.weekendDays],
    duplicateMinutes: Number.isFinite(Number(settings.duplicateMinutes)) ? Math.max(0, Number(settings.duplicateMinutes)) : DEFAULT_SETTINGS.duplicateMinutes,
    lateTreatment: normalizeLateTreatment(settings.lateTreatment),
  };
}

function shiftFields(shift) {
  return shift?.data || shift || {};
}

/** True when the employee works this assignment on `date` (YYYY-MM-DD). */
export function assignmentActiveOn(assignment, date) {
  if ((assignment.status ?? 'active') !== 'active') return false;
  if (assignment.startDate && assignment.startDate > date) return false;
  if (assignment.endDate && assignment.endDate < date) return false;
  const weekdays = Array.isArray(assignment.weekdays) ? assignment.weekdays.map(Number) : null;
  if (weekdays && weekdays.length && !weekdays.includes(weekdayOf(date))) return false;
  return true;
}

/**
 * The shift an employee works on a given day. An effective-dated shift
 * assignment (latest start wins) overrides the employee's default shift.
 */
function shiftEffectiveOn(shift, date) {
  const data = shiftFields(shift);
  if (data.effectiveFrom && date < data.effectiveFrom) return false;
  if (data.effectiveTo && date > data.effectiveTo) return false;
  return true;
}

export function shiftForDate(employee, shifts = [], assignments = [], date) {
  const byId = new Map((shifts || []).map(shift => [shift.id, shift]));
  const active = (assignments || [])
    .filter(assignment => employee?.id && assignment.employeeId === employee.id && assignmentActiveOn(assignment, date) && shiftEffectiveOn(byId.get(assignment.shiftId), date))
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
  const chosen = active.find(assignment => byId.has(assignment.shiftId));
  if (chosen) return byId.get(chosen.shiftId);
  const fallback = byId.get(employee?.shiftId) || null;
  return fallback && shiftEffectiveOn(fallback, date) ? fallback : null;
}

function rulesOf(shift, settings) {
  const base = normaliseSettings(settings);
  if (!shift) return base;
  const data = shiftFields(shift);
  return normaliseSettings({
    startTime: data.startTime ?? base.startTime,
    endTime: data.endTime ?? base.endTime,
    graceMinutes: data.graceMinutes ?? base.graceMinutes,
    earlyToleranceMinutes: data.earlyToleranceMinutes ?? base.earlyToleranceMinutes,
    weekendDays: data.weekendDays ?? base.weekendDays,
    duplicateMinutes: base.duplicateMinutes,
    lateTreatment: data.lateTreatment ?? base.lateTreatment,
  });
}

/** Drop punches that repeat within `duplicateMinutes` of the previous kept punch. */
export function dedupePunches(punches, duplicateMinutes = DEFAULT_SETTINGS.duplicateMinutes) {
  const sorted = [...punches].sort((a, b) => a.at.localeCompare(b.at) || a.acNo.localeCompare(b.acNo));
  const kept = [];
  const lastByEmployee = new Map();
  for (const punch of sorted) {
    const previous = lastByEmployee.get(punch.acNo);
    if (previous && Math.abs(new Date(punch.at) - new Date(previous.at)) / 60000 < Number(duplicateMinutes)) continue;
    kept.push(punch);
    lastByEmployee.set(punch.acNo, punch);
  }
  return kept;
}

function dayStatus({ override, holiday, weekend, clockIn, clockOut, lateMinutes, earlyMinutes }) {
  if (override) return override.status;
  if (holiday) return STATUS.holiday;
  if (weekend) return STATUS.weekend;
  if (!clockIn && !clockOut) return STATUS.absent;
  if (!clockOut) return STATUS.missingCheckOut;
  if (!clockIn) return STATUS.missingCheckIn;
  if (lateMinutes > 0) return STATUS.late;
  if (earlyMinutes > 0) return STATUS.earlyLeave;
  return STATUS.present;
}

/**
 * Build one row per employee per calendar day in [from, to].
 * @param {object} input
 * @param {Array<{acNo:string, at:string}>} input.punches
 * @param {Array<{id:string, acNo:string, name:string, department?:string, shiftId?:string, active?:boolean}>} input.employees
 * @param {Array<{id:string, data?:object}>} [input.shifts]
 * @param {Array<{employeeId:string, shiftId:string, startDate:string, endDate?:string, weekdays?:number[], status?:string}>} [input.assignments] effective-dated shift assignments from `shift_assignments`
 * @param {Array<{acNo:string, date:string, status:'leave'|'excused'|'holiday', note?:string}>} [input.overrides]
 * @param {Array<{id:string,nameAr?:string,nameEn?:string,startDate:string,endDate?:string,branchId?:string,status?:string}>} [input.holidays] company holiday calendar
 * @param {object} [input.settings]
 * @param {string} input.from YYYY-MM-DD
 * @param {string} input.to YYYY-MM-DD
 * @param {string} [input.timeZone]
 */
export function computeDailyReport({ punches = [], employees = [], shifts = [], assignments = [], overrides = [], holidays = [], settings = {}, from, to, timeZone = DEFAULT_TZ }) {
  const start = from || localDateOf(new Date().toISOString(), timeZone);
  const end = to || start;
  const overrideIndex = new Map(overrides.map(entry => [`${entry.acNo}|${entry.date}`, entry]));
  const kept = dedupePunches(punches.map(punch => ({
    acNo: String(punch.acNo),
    at: punch.at,
    kind: punch.kind === 'in' || punch.kind === 'out' ? punch.kind : null,
  })), normaliseSettings(settings).duplicateMinutes);
  const byEmployeeDay = new Map();
  for (const punch of kept) {
    const key = `${punch.acNo}|${localDateOf(punch.at, timeZone)}`;
    if (!byEmployeeDay.has(key)) byEmployeeDay.set(key, []);
    byEmployeeDay.get(key).push(punch);
  }

  const rows = [];
  const dates = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) dates.push(cursor);

  for (const employee of employees.filter(person => person.active !== false)) {
    for (const date of dates) {
      const shift = shiftForDate(employee, shifts, assignments, date);
      const rules = rulesOf(shift, settings);
      const weekend = rules.weekendDays.includes(weekdayOf(date));
      const override = overrideIndex.get(`${employee.acNo}|${date}`) || null;
      const holiday = override ? null : holidayForDate(holidays, date, employee.branchId ?? null);
      const times = (byEmployeeDay.get(`${employee.acNo}|${date}`) || []).sort((a, b) => a.at.localeCompare(b.at));
      let clockInAt = null;
      let clockOutAt = null;
      if (times.length === 1) {
        // A lone manual punch carries its own kind; a lone device punch is a check-in.
        if (times[0].kind === 'out') clockOutAt = times[0].at;
        else clockInAt = times[0].at;
      } else if (times.length > 1) {
        clockInAt = times[0].at;
        clockOutAt = times[times.length - 1].at;
      }

      const startMinutes = minutesOfTime(rules.startTime) ?? 600;
      const endMinutes = minutesOfTime(rules.endTime) ?? 1080;
      const clockIn = clockInAt ? minutesOfDay(clockInAt, timeZone) : null;
      const clockOut = clockOutAt ? minutesOfDay(clockOutAt, timeZone) : null;

      let lateMinutes = 0;
      if (clockIn !== null) {
        const rawLate = Math.floor(clockIn - startMinutes);
        lateMinutes = applyLateTreatment(rawLate, rules.graceMinutes, rules.lateTreatment);
      }
      let earlyMinutes = 0;
      if (clockOut !== null) {
        const rawEarly = Math.max(0, Math.floor(endMinutes - clockOut));
        earlyMinutes = rawEarly > rules.earlyToleranceMinutes ? rawEarly : 0;
      }
      const missingCheckOut = !override && !weekend && !holiday && clockIn !== null && clockOut === null;
      const missingCheckIn = !override && !weekend && !holiday && clockIn === null && clockOut !== null;
      if (override) {
        // An approved override always reads as zero late / zero early, with any
        // punches kept visible for the audit trail.
        lateMinutes = 0;
        earlyMinutes = 0;
      } else if (weekend || holiday) {
        // Weekend and company-holiday rows never carry late/early minutes, even
        // when someone tapped in; holiday punches remain visible as worked time.
        lateMinutes = 0;
        earlyMinutes = 0;
      } else {
        if (missingCheckIn) lateMinutes = null;
        if (missingCheckOut) earlyMinutes = null;
      }

      const status = dayStatus({ override, holiday, weekend, clockIn, clockOut, lateMinutes: lateMinutes ?? 0, earlyMinutes: earlyMinutes ?? 0 });
      const workedMinutes = clockIn !== null && clockOut !== null && clockOut > clockIn ? Math.floor(clockOut - clockIn) : null;

      rows.push({
        date,
        weekday: weekdayOf(date),
        acNo: employee.acNo,
        employeeId: employee.id ?? null,
        name: employee.name ?? '',
        department: employee.department ?? '',
        shiftId: shift?.id ?? employee.shiftId ?? null,
        shiftName: shiftFields(shift).nameAr || shiftFields(shift).nameEn || '',
        clockIn: clockInAt,
        clockOut: clockOutAt,
        clockInMinutes: clockIn === null ? null : Math.floor(clockIn),
        clockOutMinutes: clockOut === null ? null : Math.floor(clockOut),
        lateMinutes,
        earlyMinutes,
        workedMinutes,
        status,
        weekend,
        late: (lateMinutes ?? 0) > 0,
        earlyLeave: (earlyMinutes ?? 0) > 0,
        missingPunch: missingCheckIn || missingCheckOut,
        absent: status === STATUS.absent,
        override: override ? { status: override.status, note: override.note ?? '' } : null,
        holiday: holiday ? { id: holiday.id, nameAr: holiday.nameAr ?? '', nameEn: holiday.nameEn ?? '' } : null,
        punches: times.map(punch => punch.at),
      });
    }
  }

  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.acNo.localeCompare(b.acNo) || a.name.localeCompare(b.name));
}

export function summarise(rows) {
  const byEmployee = new Map();
  for (const row of rows) {
    if (!byEmployee.has(row.acNo)) {
      byEmployee.set(row.acNo, {
        acNo: row.acNo,
        employeeId: row.employeeId,
        name: row.name,
        department: row.department,
        workdays: 0,
        presentDays: 0,
        lateMinutes: 0,
        earlyMinutes: 0,
        missingPunches: 0,
        absentDays: 0,
        weekendDays: 0,
        holidayDays: 0,
        workedMinutes: 0,
      });
    }
    const summary = byEmployee.get(row.acNo);
    if (row.status === STATUS.weekend) summary.weekendDays += 1;
    else if (row.status === STATUS.holiday) summary.holidayDays += 1;
    else summary.workdays += 1;
    if ([STATUS.present, STATUS.late, STATUS.earlyLeave, STATUS.missingCheckIn, STATUS.missingCheckOut].includes(row.status)) summary.presentDays += 1;
    if (row.status === STATUS.absent) summary.absentDays += 1;
    if (row.missingPunch) summary.missingPunches += 1;
    summary.lateMinutes += row.lateMinutes ?? 0;
    summary.earlyMinutes += row.earlyMinutes ?? 0;
    summary.workedMinutes += row.workedMinutes ?? 0;
  }
  return [...byEmployee.values()]
    .map(summary => ({ ...summary, workedHours: Math.round((summary.workedMinutes / 60) * 100) / 100 }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.acNo.localeCompare(b.acNo));
}

/** Dashboard KPIs for a single day's rows. */
export function dayCounts(rows) {
  return {
    present: rows.filter(row => [STATUS.present, STATUS.late, STATUS.earlyLeave].includes(row.status)).length,
    late: rows.filter(row => (row.lateMinutes ?? 0) > 0).length,
    missingPunch: rows.filter(row => row.missingPunch).length,
    absent: rows.filter(row => row.status === STATUS.absent).length,
    weekend: rows.filter(row => row.status === STATUS.weekend).length,
    holiday: rows.filter(row => row.status === STATUS.holiday).length,
    workdays: rows.filter(row => ![STATUS.weekend, STATUS.holiday].includes(row.status)).length,
    employees: rows.length,
  };
}

/** 'YYYY-MM-DD' plus `days` (UTC arithmetic keeps it DST-free). */
export function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function enumerateDates(from, to) {
  const dates = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) dates.push(cursor);
  return dates;
}

export { STATUS };

export default {
  computeDailyReport,
  dedupePunches,
  normaliseSettings,
  minutesOfTime,
  minutesOfDay,
  localDateOf,
  weekdayOf,
  shiftForDate,
  assignmentActiveOn,
  summarise,
  dayCounts,
  addDays,
  enumerateDates,
  STATUS,
};
