// Attendance policy engine — pure, deterministic rules layered on top of the
// schedule and punch calculations.
//
// Covers the policy gaps tracked in PROGRESS.md:
//  - company holiday calendars (Gregorian or Hijri, optional branch scope)
//  - Ramadan reduced working hours for employees with an explicit applicability
//    flag (religion is never inferred from a name or nationality)
//  - selectable lateness treatment (all-or-nothing grace vs. beyond-grace only)
//  - statutory daily working-time limits and approved-overtime caps
//
// All durations are integer minutes. Dates are calendar dates (YYYY-MM-DD).
// Nothing in this module writes to the database or posts financial amounts.

import { gregorianToHijri, hijriToGregorian, applyLateTreatment, normalizeLateTreatment, LATE_FULL_AFTER_GRACE, LATE_BEYOND_GRACE, LATE_TREATMENTS } from './calculations.mjs';

export { applyLateTreatment, normalizeLateTreatment, LATE_FULL_AFTER_GRACE, LATE_BEYOND_GRACE, LATE_TREATMENTS };

/** Saudi statutory maximum ordinary working time: 8 hours per day. */
export const STATUTORY_DAILY_MAX_MINUTES = 480;
/** Saudi statutory maximum during Ramadan: 6 hours per day. */
export const RAMADAN_DAILY_MAX_MINUTES = 360;
/** Umm al-Qura month number for Ramadan. */
export const RAMADAN_HIJRI_MONTH = '09';
/** Default approved-overtime cap: 2 hours per employee per day. */
export const OVERTIME_DAILY_CAP_MINUTES = 120;

const DAY = 86400000;
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const epoch = value => Date.parse(`${value}T00:00:00Z`);
const iso = n => new Date(n).toISOString().slice(0, 10);

export class PolicyError extends Error {
  constructor(message, code = 'POLICY_RULE') {
    super(message);
    this.status = 400;
    this.code = code;
  }
}

/**
 * Find the active company holiday covering `date`, optionally scoped to a branch.
 * A holiday with no branchId applies to every branch. Hijri holidays are stored
 * with their Gregorian range already resolved at entry time.
 * @param {Array<object>} holidays holiday records ({id,startDate,endDate,branchId?,status?})
 * @param {string} date YYYY-MM-DD
 * @param {string|null} [branchId] employee branch, when branch scoping is used
 * @returns {object|null} the matching holiday, or null
 */
export function holidayForDate(holidays, date, branchId = null) {
  if (!isDate(date)) throw new PolicyError('A work date in YYYY-MM-DD is required');
  for (const holiday of holidays || []) {
    if (holiday.status && holiday.status !== 'active') continue;
    const start = holiday.startDate;
    const end = holiday.endDate || holiday.startDate;
    if (!isDate(start) || !isDate(end) || end < start) continue;
    if (date < start || date > end) continue;
    if (holiday.branchId && branchId && holiday.branchId !== branchId) continue;
    if (holiday.branchId && !branchId) continue; // branch-scoped holiday needs a branch context
    return holiday;
  }
  return null;
}

/** True when the Gregorian date falls in Ramadan per the Umm al-Qura calendar. */
export function isRamadanDate(date) {
  if (!isDate(date)) throw new PolicyError('A work date in YYYY-MM-DD is required');
  try {
    return gregorianToHijri(date).split('-')[1] === RAMADAN_HIJRI_MONTH;
  } catch {
    return false; // outside the supported Umm al-Qura range: no Ramadan rule applied
  }
}

/**
 * Resolve a holiday entered in the Hijri calendar to its Gregorian range while
 * preserving the original entry for the audit trail.
 * @returns {{startDate:string,endDate:string,calendar:string,originalStartDate?:string,originalEndDate?:string}}
 */
export function resolveHolidayDates({ startDate, endDate, calendar = 'gregorian' }) {
  if (calendar === 'gregorian') {
    if (!isDate(startDate)) throw new PolicyError('Holiday start date must be YYYY-MM-DD');
    const end = endDate || startDate;
    if (!isDate(end)) throw new PolicyError('Holiday end date must be YYYY-MM-DD');
    if (end < startDate) throw new PolicyError('Holiday end date precedes its start date / تاريخ نهاية العطلة قبل بدايتها');
    return { startDate, endDate: end, calendar: 'gregorian' };
  }
  if (calendar === 'hijri') {
    try {
      const start = hijriToGregorian(startDate);
      const end = endDate ? hijriToGregorian(endDate) : start;
      if (end < start) throw new PolicyError('Holiday end date precedes its start date / تاريخ نهاية العطلة قبل بدايتها');
      return { startDate: start, endDate: end, calendar: 'hijri', originalStartDate: startDate, originalEndDate: endDate || startDate };
    } catch (error) {
      if (error instanceof PolicyError) throw error;
      throw new PolicyError(`Invalid Hijri holiday date / تاريخ هجري غير صالح: ${error.message}`);
    }
  }
  throw new PolicyError('Holiday calendar must be gregorian or hijri / تقويم العطلة يجب أن يكون ميلادياً أو هجرياً');
}

const minutesToTime = total => {
  const normalized = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
};

/**
 * Cap the total scheduled minutes of shift windows (Ramadan reduced hours).
 * Windows are trimmed from the end of the last segment so the designated work
 * date, segment order and start times stay intact. Overnight windows
 * (endMinute > 1440) keep their relative shape.
 * @param {Array<{start:string,end:string,startMinute:number,endMinute:number}>} windows
 * @param {number} maxMinutes maximum total scheduled minutes
 * @returns {{windows:Array<object>,totalMinutes:number,capped:boolean}}
 */
export function capWindowsToMinutes(windows, maxMinutes = RAMADAN_DAILY_MAX_MINUTES) {
  if (!Array.isArray(windows) || !windows.length) throw new PolicyError('Shift windows are required');
  const cap = Math.max(1, Math.round(Number(maxMinutes) || RAMADAN_DAILY_MAX_MINUTES));
  const total = windows.reduce((sum, w) => sum + (w.endMinute - w.startMinute), 0);
  if (total <= cap) return { windows: windows.map(w => ({ ...w })), totalMinutes: total, capped: false };
  // Keep early segments whole and trim the final segment(s) so the designated
  // work date, segment order and start times stay intact.
  let remaining = cap;
  const kept = [];
  for (const w of windows) {
    const length = w.endMinute - w.startMinute;
    const keep = Math.max(0, Math.min(length, remaining));
    if (keep > 0) kept.push({ ...w, endMinute: w.startMinute + keep, end: minutesToTime(w.startMinute + keep) });
    remaining -= keep;
    if (remaining <= 0) break;
  }
  const finalWindows = kept.length ? kept : [{ ...windows[0], endMinute: windows[0].startMinute + cap, end: minutesToTime(windows[0].startMinute + cap) }];
  return { windows: finalWindows, totalMinutes: cap, capped: true };
}

/**
 * Evaluate the working-time policy for one employee on one work date.
 * @param {object} input
 * @param {Array<object>} input.windows scheduled shift windows
 * @param {boolean} [input.ramadanApplicable] explicit employee applicability flag
 * @param {string} input.workDate YYYY-MM-DD
 * @param {number} [input.ramadanMaxMinutes]
 * @param {number} [input.statutoryDailyMaxMinutes]
 */
export function workingTimePolicy({ windows, workDate, ramadanApplicable = false, ramadanMaxMinutes = RAMADAN_DAILY_MAX_MINUTES, statutoryDailyMaxMinutes = STATUTORY_DAILY_MAX_MINUTES }) {
  const ramadan = ramadanApplicable === true && isRamadanDate(workDate);
  const baseTotal = windows.reduce((sum, w) => sum + (w.endMinute - w.startMinute), 0);
  const capped = ramadan ? capWindowsToMinutes(windows, ramadanMaxMinutes) : { windows: windows.map(w => ({ ...w })), totalMinutes: baseTotal, capped: false };
  const warnings = [];
  if (capped.capped) warnings.push({ code: 'RAMADAN_HOURS_CAPPED', messageAr: 'ساعات العمل مختصرة وفق ساعات رمضان', messageEn: 'Scheduled hours capped at Ramadan reduced hours' });
  if (capped.totalMinutes > statutoryDailyMaxMinutes) warnings.push({ code: 'EXCEEDS_STATUTORY_DAILY_MAX', messageAr: 'جدول الوردية يتجاوز الحد النظامي اليومي', messageEn: 'Shift exceeds the statutory daily working-time maximum' });
  return {
    workDate,
    ramadan,
    ramadanApplicable: ramadanApplicable === true,
    windows: capped.windows,
    scheduledMinutes: capped.totalMinutes,
    ramadanCapped: capped.capped,
    exceedsStatutoryDailyMax: capped.totalMinutes > statutoryDailyMaxMinutes,
    warnings,
  };
}

/**
 * Split worked time into scheduled, approved-overtime and unapproved-overtime
 * minutes. Approved overtime never creates an attendance exception and no
 * financial amount is computed here.
 * @param {object} input
 * @param {number} input.workedMinutes actual minutes worked
 * @param {number} input.scheduledMinutes scheduled minutes for the day
 * @param {number} [input.approvedMinutes] approved overtime minutes for the day
 * @param {number} [input.dailyCapMinutes] statutory review cap for approved overtime
 */
export function overtimePolicy({ workedMinutes, scheduledMinutes, approvedMinutes = 0, dailyCapMinutes = OVERTIME_DAILY_CAP_MINUTES }) {
  const worked = Math.max(0, Math.round(Number(workedMinutes) || 0));
  const scheduled = Math.max(0, Math.round(Number(scheduledMinutes) || 0));
  const approved = Math.max(0, Math.round(Number(approvedMinutes) || 0));
  const overtimeMinutes = Math.max(0, worked - scheduled);
  const approvedOvertimeMinutes = Math.min(overtimeMinutes, approved);
  const unapprovedOvertimeMinutes = overtimeMinutes - approvedOvertimeMinutes;
  return {
    workedMinutes: worked,
    scheduledMinutes: scheduled,
    overtimeMinutes,
    approvedMinutes: approved,
    approvedOvertimeMinutes,
    unapprovedOvertimeMinutes,
    exceedsDailyCap: approved > dailyCapMinutes,
    dailyCapMinutes,
  };
}

export default {
  LATE_FULL_AFTER_GRACE,
  LATE_BEYOND_GRACE,
  LATE_TREATMENTS,
  STATUTORY_DAILY_MAX_MINUTES,
  RAMADAN_DAILY_MAX_MINUTES,
  OVERTIME_DAILY_CAP_MINUTES,
  normalizeLateTreatment,
  applyLateTreatment,
  holidayForDate,
  isRamadanDate,
  resolveHolidayDates,
  capWindowsToMinutes,
  workingTimePolicy,
  overtimePolicy,
};
