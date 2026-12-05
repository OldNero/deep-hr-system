import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, handleBusiness, createRecord } from '../server/business.mjs';

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  setSetting(db, 'company', {
    nameAr: 'شركة تجريبية',
    nameEn: 'Fictional Company',
    addressAr: 'الرياض',
    phone: '0500000000',
  });
  const user = { id: 'payslip-admin', role: 'administrator', permissions: { salary: true, employees: true, identity: true }, branches: [], modules: [] };
  const branch = createRecord(db, 'branches', { nameAr: 'الفرع الرئيسي', nameEn: 'Main branch' });
  const employee = createRecord(db, 'employees', {
    iqamaNumber: '1234567890',
    nameAr: 'اسم تجريبي',
    nameEn: 'Fictional Person',
    branchId: branch.id,
    joinDate: '2020-01-01',
    basicSalaryHalala: 500000,
    allowancesHalala: 50000,
    housingAllowanceHalala: 30000,
    transportAllowanceHalala: 20000,
    bankName: 'Al Rajhi Bank',
    iban: 'SA1234567890123456789012',
  });
  const call = async (path, body = {}, method = 'POST', actor = user) =>
    (await handleBusiness({ db, user: actor, method, path, body, query: new URLSearchParams(), audit: () => {} }))?.data;
  return { db, user, branch, employee, call };
}

async function lockPayroll(call, id) {
  await call(`/api/payroll/${id}/calculate`);
  await call(`/api/payroll/${id}/validate`);
  await call(`/api/payroll/${id}/approve`, { reviewConfirmed: true });
  return call(`/api/payroll/${id}/lock`, { reason: 'Lock for payslip test' });
}

test('payslips are issued only from a locked payroll and are idempotent', async () => {
  const { db, employee, call } = fixture();
  const payroll = createRecord(db, 'payroll', { period: '2026-11' });
  await assert.rejects(() => call(`/api/payroll/${payroll.id}/payslips/issue`), (error) => error.status === 409);

  const locked = await lockPayroll(call, payroll.id);
  assert.equal(locked.status, 'locked');
  const line = locked.lines.find((item) => item.employeeId === employee.id);

  const issued = await call(`/api/payroll/${payroll.id}/payslips/issue`);
  assert.equal(issued.created, 1);
  assert.equal(issued.skipped, 0);

  const again = await call(`/api/payroll/${payroll.id}/payslips/issue`);
  assert.equal(again.created, 0);
  assert.equal(again.skipped, 1);

  const payslips = await call('/api/payslips', {}, 'GET');
  assert.equal(payslips.length, 1);
  assert.equal(payslips[0].employee.nameAr, 'اسم تجريبي');
  assert.equal(payslips[0].employee.ibanMasked, 'SA12••••••9012');
  assert.equal(payslips[0].amounts.netHalala, line.netHalala);
  assert.equal(payslips[0].status, 'issued');
  assert.ok(payslips[0].earnings.some((item) => item.key === 'basic'));
});

test('payslips enforce salary permission, branch scope and administrator voiding', async () => {
  const { db, branch, employee, call } = fixture();
  const other = createRecord(db, 'branches', { nameAr: 'فرع آخر', nameEn: 'Other branch' });
  createRecord(db, 'employees', {
    iqamaNumber: '2234567890',
    nameAr: 'موظف آخر',
    nameEn: 'Other employee',
    branchId: other.id,
    joinDate: '2021-01-01',
    basicSalaryHalala: 300000,
  });
  const payroll = createRecord(db, 'payroll', { period: '2026-10' });
  await lockPayroll(call, payroll.id);
  const issued = await call(`/api/payroll/${payroll.id}/payslips/issue`);
  assert.equal(issued.created, 2);

  const viewer = { id: 'viewer', role: 'viewer', permissions: { salary: false }, branches: [], modules: [] };
  await assert.rejects(() => call('/api/payslips', {}, 'GET', viewer), (error) => error.status === 403);

  const scoped = { id: 'scoped', role: 'viewer', permissions: { salary: true }, branches: [branch.id], modules: [] };
  const visible = await call('/api/payslips', {}, 'GET', scoped);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].employee.id, employee.id);

  const payslip = visible[0];
  await assert.rejects(() => call(`/api/payslips/${payslip.id}/void`, { reason: 'duplicate' }, 'POST', scoped), (error) => error.status === 403);
  const voided = await call(`/api/payslips/${payslip.id}/void`, { reason: 'Issued in error' });
  assert.equal(voided.status, 'voided');
  assert.equal(voided.voidReason, 'Issued in error');
});

test('payslip PDF is generated from the frozen payroll snapshot', async (t) => {
  const { db, call } = fixture();
  const payroll = createRecord(db, 'payroll', { period: '2026-09' });
  await lockPayroll(call, payroll.id);
  await call(`/api/payroll/${payroll.id}/payslips/issue`);
  const [payslip] = await call('/api/payslips', {}, 'GET');
  let pdf;
  try {
    pdf = await call(`/api/payslips/${payslip.id}/pdf`, {}, 'GET');
  } catch (error) {
    if (error.status === 503 && /PDF_BROWSER_PATH|Chromium|browser/i.test(String(error.message))) {
      t.skip('PDF browser is not installed in this environment');
      return;
    }
    throw error;
  }
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 5000);
});
