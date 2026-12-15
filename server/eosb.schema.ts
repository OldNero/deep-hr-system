import { z } from 'zod';
import { EXIT_REASONS } from './eosb.calculator.ts';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date (YYYY-MM-DD)')
  .refine(value => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
  }, 'Use a real calendar date');

const days = z.number().finite().nonnegative().max(10_000).default(0);
const amount = z.number().int().nonnegative().max(100_000_000_000);

/** The printed form has a free-text details line beside each settlement row. */
const detailText = z.string().trim().max(300).default('');
const settlementDetails = z
  .object({
    annual_leave: detailText,
    salary: detailText,
    other_deductions: detailText,
    service_benefit: detailText,
    custody: detailText,
    advance: detailText,
  })
  .partial()
  .default({});

const base = z.object({
  hireDate: isoDate,
  lastWorkingDay: isoDate,
  exitReason: z.enum(EXIT_REASONS),
  /** Integer halalas. */
  lastMonthlyWage: z.number().int().positive().max(100_000_000_000),
  unpaidSalaryDays: days,
  unusedLeaveDays: days,
  /** Printed settlement rows; when omitted the legal calculator fills them. */
  includeServiceBenefit: z.boolean().default(true),
  unpaidSalaryAmount: amount.optional(),
  unusedLeaveAmount: amount.optional(),
  serviceBenefitAmount: amount.optional(),
  custodyAmount: amount.default(0),
  advanceAmount: amount.default(0),
  deductionsAmount: z.number().int().nonnegative().max(100_000_000_000).default(0),
  deductionsNotes: z.string().trim().max(2000).optional().default(''),
  settlementDetails,
});

function datesInOrder(value: {hireDate: string; lastWorkingDay: string}, ctx: z.RefinementCtx): void {
  if (value.lastWorkingDay < value.hireDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['lastWorkingDay'],
      message: 'lastWorkingDay must be on or after hireDate',
    });
  }
}

export const eosbCalculationSchema = base.superRefine(datesInOrder);

export const eosbPreviewSchema = base
  .extend({ employeeId: z.string().trim().min(1).optional() })
  .superRefine(datesInOrder);

export const eosbCreateSchema = base
  .extend({ employeeId: z.string().trim().min(1) })
  .superRefine(datesInOrder);

export const eosbUpdateSchema = base
  .extend({
    employeeId: z.string().trim().min(1),
    version: z.number().int().positive(),
  })
  .superRefine(datesInOrder);

export const eosbStatusSchema = z
  .object({
    status: z.enum(['approved', 'paid']),
    version: z.number().int().positive(),
    markEmployeeEnded: z.boolean().default(true),
    reason: z.string().trim().max(1000).optional().default(''),
  })
  .strict();

export type EosbCalculationInput = z.infer<typeof eosbCalculationSchema>;
export type EosbCreateInput = z.infer<typeof eosbCreateSchema>;
export type EosbUpdateInput = z.infer<typeof eosbUpdateSchema>;
export type EosbPreviewInput = z.infer<typeof eosbPreviewSchema>;
export type EosbStatusInput = z.infer<typeof eosbStatusSchema>;
