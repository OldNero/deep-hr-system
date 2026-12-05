import assert from 'node:assert/strict';
import test from 'node:test';
import { violationAmountHalala, violationFill } from '../server/penalty-schedule.mjs';

const employee = { basicSalaryHalala: 600_000 };

test('an unauthorized absence costs the unpaid day plus the schedule penalty', () => {
  const first = violationAmountHalala('50%', 20_000, 1);
  assert.deepEqual(first, { penaltyHalala: 10_000, absenceHalala: 20_000, amountHalala: 30_000 });
  const fill = violationFill({ employee, violationRow: 'attendance:11', violationRepeat: '1' });
  assert.equal(fill.absenceDays, 1);
  assert.equal(fill.penaltyHalala, 10_000);
  assert.equal(fill.absenceHalala, 20_000);
  assert.equal(fill.amountHalala, 30_000);
  assert.equal(fill.amountText, '300.00');
});

test('absence penalties without an unpaid-day component stay penalty-only', () => {
  const warning = violationAmountHalala('إنذار كتابي', 20_000, 0);
  assert.equal(warning.penaltyHalala, 0);
  assert.equal(warning.absenceHalala, 0);
  assert.equal(warning.amountHalala, 0);
});
