/**
 * Pure End-of-Service benefit calculator.
 *
 * No database, HTTP, locale or clock access: every value is derived from the
 * arguments so the same inputs always produce the same settlement. Money is
 * held in integer halalas and rounded once at each published amount.
 */

export const EXIT_REASONS = [
  'employer_termination',
  'contract_expiration',
  'resignation',
  'article_81_valid_cause',
  'force_majeure',
  'marriage_or_maternity_exit',
  'paid_vacation',
] as const;

export type ExitReason = (typeof EXIT_REASONS)[number];

export interface EosbInput {
  hireDate: string;
  lastWorkingDay: string;
  exitReason: ExitReason;
  /** Last monthly wage in halalas. */
  lastMonthlyWage: number;
  unpaidSalaryDays?: number;
  unusedLeaveDays?: number;
  deductionsAmount?: number;
}

export interface EosbCalculation {
  tenureYears: number;
  tenureMonths: number;
  tenureDays: number;
  totalTenureDecimal: number;
  first5YearsEosb: number;
  beyond5YearsEosb: number;
  grossEosb: number;
  eosbMultiplier: number;
  eosbPercent: number;
  netEosb: number;
  /** The wage the calculation was run with; the printed sheet repeats it. */
  lastMonthlyWage: number;
  unpaidSalaryAmount: number;
  unusedLeaveAmount: number;
  totalGrossSettlement: number;
  finalNetPayout: number;
  payoutDeadlineDate: string;
  deadlineDays: number;
}

const DAY_MS = 86_400_000;

function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function assertIsoDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(+utcDate(value)) || utcDate(value).toISOString().slice(0, 10) !== value) {
    throw new Error(`Invalid ISO date: ${value}`);
  }
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(value: string, days: number): string {
  assertIsoDate(value);
  return new Date(+utcDate(value) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Calendar-exact difference: 2020-01-31 → 2020-02-29 is one month, and
 * 2020-02-29 → 2021-02-28 is one year (the missing day is borrowed from the
 * month before the last working day).
 */
export function exactTenure(hireDate: string, lastWorkingDay: string): {years: number; months: number; days: number} {
  assertIsoDate(hireDate);
  assertIsoDate(lastWorkingDay);
  if (lastWorkingDay < hireDate) throw new Error('lastWorkingDay must not be before hireDate');
  const [hireYear, hireMonth, hireDay] = hireDate.split('-').map(Number);
  const [lastYear, lastMonth, lastDay] = lastWorkingDay.split('-').map(Number);
  let years = lastYear - hireYear;
  let months = lastMonth - hireMonth;
  let days = lastDay - hireDay;
  if (days < 0) {
    months -= 1;
    const previousMonth = lastMonth === 1 ? 12 : lastMonth - 1;
    const previousYear = lastMonth === 1 ? lastYear - 1 : lastYear;
    days += daysInMonth(previousYear, previousMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return {years, months, days};
}

export function tenureDecimal(years: number, months: number, days: number): number {
  return Math.round((years + months / 12 + days / 365) * 1_000_000) / 1_000_000;
}

export function exitMultiplier(exitReason: ExitReason, tenure: number): number {
  if (exitReason !== 'resignation') return 1;
  if (tenure < 2) return 0;
  if (tenure < 5) return 1 / 3;
  if (tenure < 10) return 2 / 3;
  return 1;
}

export function deadlineFor(exitReason: ExitReason): number {
  return exitReason === 'employer_termination' || exitReason === 'contract_expiration' ? 7 : 14;
}

function halalas(value: number): number {
  return Math.round(value);
}

export function calculateEosb(input: EosbInput): EosbCalculation {
  const unpaidDays = Math.max(0, Number(input.unpaidSalaryDays) || 0);
  const leaveDays = Math.max(0, Number(input.unusedLeaveDays) || 0);
  const deductions = Math.max(0, halalas(Number(input.deductionsAmount) || 0));
  const wage = halalas(Number(input.lastMonthlyWage) || 0);
  if (!Number.isFinite(wage) || wage <= 0) throw new Error('lastMonthlyWage must be a positive amount in halalas');

  const tenure = exactTenure(input.hireDate, input.lastWorkingDay);
  const decimal = tenureDecimal(tenure.years, tenure.months, tenure.days);

  // Article 84: half a month's wage for each of the first five years, then a
  // full month's wage for every additional year (fractions pro-rata).
  const first5 = halalas((wage / 2) * Math.min(decimal, 5));
  const beyond5 = halalas(wage * Math.max(decimal - 5, 0));
  const gross = first5 + beyond5;

  // Articles 85 and 87: resignation reduces the Article 84 benefit by tenure.
  const multiplier = exitMultiplier(input.exitReason, decimal);
  const netEosb = halalas(gross * multiplier);

  // Article 88: unpaid wage and unused leave are paid at the daily wage rate.
  const dailyWage = wage / 30;
  const unpaidSalaryAmount = halalas(dailyWage * unpaidDays);
  const unusedLeaveAmount = halalas(dailyWage * leaveDays);
  const totalGrossSettlement = netEosb + unpaidSalaryAmount + unusedLeaveAmount;
  const finalNetPayout = Math.max(totalGrossSettlement - deductions, 0);

  const deadlineDays = deadlineFor(input.exitReason);

  return {
    tenureYears: tenure.years,
    tenureMonths: tenure.months,
    tenureDays: tenure.days,
    totalTenureDecimal: decimal,
    first5YearsEosb: first5,
    beyond5YearsEosb: beyond5,
    grossEosb: gross,
    eosbMultiplier: multiplier,
    eosbPercent: Math.round(multiplier * 1000) / 10,
    netEosb,
    lastMonthlyWage: wage,
    unpaidSalaryAmount,
    unusedLeaveAmount,
    totalGrossSettlement,
    finalNetPayout,
    payoutDeadlineDate: addDays(input.lastWorkingDay, deadlineDays),
    deadlineDays,
  };
}
