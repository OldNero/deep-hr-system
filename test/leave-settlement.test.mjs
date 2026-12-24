import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, leaveBalance, listRecords } from '../server/business.mjs';

const audit = () => {};
const admin = { id: 'admin-1', role: 'administrator', branches: [], modules: [], permissions: {} };

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const employee = createRecord(db, 'employees', { nameAr: 'موظف إجازات', nameEn: 'Leave Employee', joinDate: '2024-01-01', basicSalaryHalala: 300000, status: 'active' }, { audit });
  // A known opening balance of exactly 10 days as of 2026-01-01 keeps every
  // assertion independent of the accrual calendar.
  db.prepare('INSERT INTO leave_ledger(id,employee_id,kind,days_milli,reference,data,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(randomUUID(), employee.id, 'opening', 10000, 'opening:fixture', JSON.stringify({ asOf: '2026-01-01' }), new Date().toISOString());
  return { db, employee };
}

const call = (db, path, body) => handleBusiness({ db, user: admin, method: 'POST', path, body, audit });

test('carryover cap moves the excess out of the running balance exactly once', async () => {
  const { db, employee } = fixture();
  const before = leaveBalance(db, employee, '2026-01-01');
  assert.equal(before.availableDays, 10);
  const result = await call(db, `/api/employees/${employee.id}/leave-carryover`, { asOf: '2026-01-01', maxCarryoverDays: 6, reason: 'نهاية سنة الإجازة' });
  assert.equal(result.data.settledDays, 4);
  assert.equal(result.data.carriedDays, 6);
  assert.equal(result.data.unchanged, false);
  const after = leaveBalance(db, employee, '2026-01-01');
  assert.equal(after.availableDays, 6);
  const capEntries = db.prepare("SELECT * FROM leave_ledger WHERE employee_id=? AND kind='carryover_cap'").all(employee.id);
  assert.equal(capEntries.length, 1);
  assert.equal(capEntries[0].days_milli, -4000);
  // Retrying the same carryover is a no-op, not a second adjustment.
  const retry = await call(db, `/api/employees/${employee.id}/leave-carryover`, { asOf: '2026-01-01', maxCarryoverDays: 6, reason: 'retry' });
  assert.equal(retry.data.unchanged, true);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM leave_ledger WHERE employee_id=? AND kind='carryover_cap'").get(employee.id).n, 1);
  db.close();
});

test('carryover within the cap leaves the balance untouched', async () => {
  const { db, employee } = fixture();
  const result = await call(db, `/api/employees/${employee.id}/leave-carryover`, { asOf: '2026-01-01', maxCarryoverDays: 15, reason: 'الحد أعلى من الرصيد' });
  assert.equal(result.data.unchanged, true);
  assert.equal(result.data.settledDays, 0);
  assert.equal(leaveBalance(db, employee, '2026-01-01').availableDays, 10);
  db.close();
});

test('carryover requires a reason, an as-of date and a valid cap', async () => {
  const { db, employee } = fixture();
  await assert.rejects(() => call(db, `/api/employees/${employee.id}/leave-carryover`, { asOf: '2026-01-01', maxCarryoverDays: 6 }), /reason|السبب/);
  await assert.rejects(() => call(db, `/api/employees/${employee.id}/leave-carryover`, { asOf: 'not-a-date', maxCarryoverDays: 6, reason: 'x' }), /as-of|تاريخ/);
  await assert.rejects(() => call(db, `/api/employees/${employee.id}/leave-carryover`, { asOf: '2026-01-01', maxCarryoverDays: -1, reason: 'x' }), /carryover|الترحيل/);
  db.close();
});

test('a settlement reduces the balance and computes the payout from the daily wage', async () => {
  const { db, employee } = fixture();
  const result = await call(db, `/api/employees/${employee.id}/leave-settlement`, { asOf: '2026-01-01', days: 3, reason: 'صرف رصيد الإجازة' });
  assert.equal(result.status, 201);
  const settlement = result.data;
  assert.equal(settlement.status, 'pending_review');
  assert.equal(settlement.days, 3);
  assert.equal(settlement.dailyWageHalala, 10000);
  assert.equal(settlement.amountHalala, 30000);
  assert.equal(leaveBalance(db, employee, '2026-01-01').availableDays, 7);
  // A second settlement for the same employee and date is refused.
  await assert.rejects(() => call(db, `/api/employees/${employee.id}/leave-settlement`, { asOf: '2026-01-01', days: 1, reason: 'duplicate' }), /already exists|توجد تسوية/);
  // More days than the balance are refused.
  await assert.rejects(() => call(db, `/api/employees/${employee.id}/leave-settlement`, { asOf: '2026-02-01', days: 100, reason: 'too many' }), /exceed|تتجاوز/);
  db.close();
});

test('rejecting a settlement restores the leave balance', async () => {
  const { db, employee } = fixture();
  const settlement = (await call(db, `/api/employees/${employee.id}/leave-settlement`, { asOf: '2026-01-01', days: 3, reason: 'x' })).data;
  assert.equal(leaveBalance(db, employee, '2026-01-01').availableDays, 7);
  const rejected = await call(db, `/api/leaveSettlements/${settlement.id}/reject`, { reason: 'لم يعتمد الصرف' });
  assert.equal(rejected.data.status, 'rejected');
  assert.equal(leaveBalance(db, employee, '2026-01-01').availableDays, 10);
  db.close();
});

test('payment requires approval, reviewed financial rules and a payment reference', async t => {
  const { db, employee } = fixture();
  t.after(() => { delete process.env.HR_FINANCIAL_RULES_REVIEWED; });
  const settlement = (await call(db, `/api/employees/${employee.id}/leave-settlement`, { asOf: '2026-01-01', days: 3, reason: 'x' })).data;
  await assert.rejects(() => call(db, `/api/leaveSettlements/${settlement.id}/pay`, { paymentReference: 'PAY-1', reason: 'x' }), /approved|اعتماد/);
  await call(db, `/api/leaveSettlements/${settlement.id}/approve`, {});
  await assert.rejects(() => call(db, `/api/leaveSettlements/${settlement.id}/pay`, { reason: 'x' }), /payment|الدفع/);
  await assert.rejects(() => call(db, `/api/leaveSettlements/${settlement.id}/pay`, { paymentReference: 'PAY-1', reason: 'x' }), /RULE_REVIEW_REQUIRED|financial-rule/);
  process.env.HR_FINANCIAL_RULES_REVIEWED = 'true';
  const paid = await call(db, `/api/leaveSettlements/${settlement.id}/pay`, { paymentReference: 'PAY-1', reason: 'خارج النظام' });
  assert.equal(paid.data.status, 'paid');
  assert.equal(paid.data.paymentReference, 'PAY-1');
  const payout = db.prepare("SELECT * FROM finance_ledger WHERE reference=?").get(`settlement:${settlement.id}:paid`);
  assert.ok(payout);
  assert.equal(payout.amount_halala, 30000);
  assert.equal(payout.kind, 'leave_settlement_payout');
  // The balance stays reduced after payment; the payout is a finance movement.
  assert.equal(leaveBalance(db, employee, '2026-01-01').availableDays, 7);
  db.close();
});
