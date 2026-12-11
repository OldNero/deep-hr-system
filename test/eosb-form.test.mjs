import assert from 'node:assert/strict';
import test from 'node:test';

import { calculateEosb } from '../server/eosb.calculator.ts';
import { settlementFormValues } from '../server/eosb-form.mjs';

const record = {
  employeeNameAr: 'سالم الحربي',
  employeeIqamaNumber: '2451234567',
  hireDate: '2019-03-01',
  lastWorkingDay: '2026-12-31',
  exitReasonAr: 'استقالة',
  exitReasonEn: 'Resignation',
  unusedLeaveAmount: 123456,
  unpaidSalaryAmount: 50000,
  netEosb: 100000,
  deductionsAmount: 10000,
  finalNetPayout: 263456,
};

test('the salary split falls back to the monthly total when the components are empty', () => {
  const values = settlementFormValues(record, {
    employee: { totalSalaryHalala: 200000 },
  });
  assert.equal(values.basic_salary, '2,000.00');
  assert.equal(values.housing_allowance, '0.00');
  assert.equal(values.transport_allowance, '0.00');
  assert.equal(values.total_salary, '2,000.00');
});

test('a recorded split is printed unchanged', () => {
  const values = settlementFormValues(record, {
    employee: { basicSalaryHalala: 400000, housingAllowanceHalala: 50000, transportAllowanceHalala: 50000, totalSalaryHalala: 500000 },
  });
  assert.equal(values.basic_salary, '4,000.00');
  assert.equal(values.housing_allowance, '500.00');
  assert.equal(values.transport_allowance, '500.00');
  assert.equal(values.total_salary, '5,000.00');
});

test('the calculator reports the wage it ran with', () => {
  const result = calculateEosb({
    hireDate: '2019-03-01',
    lastWorkingDay: '2026-12-31',
    exitReason: 'resignation',
    lastMonthlyWage: 500000,
    unpaidSalaryDays: 0,
    unusedLeaveDays: 0,
    deductionsAmount: 0,
  });
  assert.equal(result.lastMonthlyWage, 500000);
});
