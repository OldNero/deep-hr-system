import test from 'node:test';
import assert from 'node:assert/strict';
import { bankFileForPayroll, bankFileText, SIF_BANK_CODES } from '../server/bank-file.mjs';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, handleBusiness } from '../server/business.mjs';
import { allPermissions } from '../server/security.mjs';

const mod97 = value => {
  let remainder = 0;
  for (const char of value) {
    const chunk = /[0-9]/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of chunk) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder;
};
const makeId = prefix => {
  let sum = 0;
  for (let i = 0; i < 9; i++) { let digit = Number(prefix[i]); if (i % 2 === 0) { digit *= 2; if (digit > 9) digit -= 9; } sum += digit; }
  return prefix + String((10 - (sum % 10)) % 10);
};
const makeIban = (bank = '80', account = '000000000000000001') => {
  const bban = bank + account;
  const check = String(98 - mod97(bban + 'SA00')).padStart(2, '0');
  return `SA${check}${bban}`;
};
const makeEmployee = (over = {}) => ({
  id: 'e1', nameEn: 'Fictional Worker', nameAr: 'عامل افتراضي', iqamaNumber: makeId('123456789'),
  nationality: 'السعودية', servicesTransfer: 'تحت الكفالة', iban: makeIban('80'), housingAllowanceHalala: 100000, status: 'active', ...over,
});
const makeLine = (over = {}) => ({
  employeeId: 'e1', basicSalaryHalala: 400000, allowancesHalala: 100000, grossHalala: 500000,
  additionsHalala: 0, unpaidTimeHalala: 0, sickPayAdjustmentHalala: 0, deductionHalala: 20000,
  wagesDueHalala: 480000, netHalala: 480000, basis: { periodDays: 30, employedDays: 30, attendance: { absentDays: 0, unpaidLeaveDays: 0 } }, ...over,
});
const build = (lines, employees = [makeEmployee()], options = {}) => bankFileForPayroll({
  payroll: { period: '2026-11', lines }, employees,
  options: { employerId: '7001234567', debitIban: makeIban('80'), reference: 'SAL-2026-11', date: '2026-11-23', time: '1030', ...options },
  now: new Date('2026-11-23T10:00:00+03:00'),
});
const reconciles = row => row.basicHalala + row.housingHalala + row.otherHalala - row.deductionsHalala === row.netHalala;

test('full month reconciles and serialises the WPS records', () => {
  const file = build([makeLine()]);
  assert.equal(file.ok, true);
  const row = file.rows[0];
  assert.equal(reconciles(row), true);
  assert.equal(row.deductionsHalala, 20000);
  const text = bankFileText(file);
  const lines = text.trimEnd().split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('SCR,7001234567,RJHI,'));
  assert.equal(lines[1].split(',').length, 12);
  assert.equal(text.includes('basic'), false);
});

test('absence and unpaid time are folded into deductions', () => {
  const file = build([makeLine({ unpaidTimeHalala: 50000, netHalala: 430000 })]);
  const row = file.rows[0];
  assert.equal(row.deductionsHalala, 70000);
  assert.equal(row.netHalala, 430000);
  assert.equal(reconciles(row), true);
});

test('overtime is paid through other and still reconciles', () => {
  const file = build([makeLine({ additionsHalala: 50000, netHalala: 530000 })]);
  const row = file.rows[0];
  assert.equal(row.otherHalala, 50000);
  assert.equal(row.deductionsHalala, 20000);
  assert.equal(reconciles(row), true);
});

test('invalid identity and IBAN block the file', () => {
  const file = build([makeLine()], [makeEmployee({ iqamaNumber: '1234567890', iban: makeIban('80').slice(0, 23) + '0' })]);
  assert.equal(file.ok, false);
  assert.ok(file.issues.some(issue => issue.message.includes('رقم الهوية')));
  assert.ok(file.issues.some(issue => issue.message.includes('الآيبان')));
});

test('sponsorship excludes non-sponsored expats but keeps Saudis', () => {
  const employees = [
    makeEmployee({ id: 'e1', nameEn: 'Saudi Worker', servicesTransfer: 'ليس على الكفالة' }),
    makeEmployee({ id: 'e2', nameEn: 'Under Worker', nationality: 'بنغلاديش', servicesTransfer: 'تحت الكفالة', iban: makeIban('80', '000000000000000002') }),
    makeEmployee({ id: 'e3', nameEn: 'Not Worker', nationality: 'بنغلاديش', servicesTransfer: 'ليس على الكفالة', iban: makeIban('80', '000000000000000003') }),
    makeEmployee({ id: 'e4', nameEn: 'Unknown Worker', nationality: 'مصر', servicesTransfer: 'لم يكتمل', iban: makeIban('80', '000000000000000004') }),
  ];
  const lines = employees.map(employee => makeLine({ employeeId: employee.id }));
  const file = build(lines, employees);
  assert.deepEqual(file.rows.map(row => row.name), ['Saudi Worker', 'Under Worker']);
  assert.equal(file.excluded.length, 2);
  assert.equal(file.totals.employeeCount, 2);
});

test('bank codes follow SAMA prefixes', () => {
  assert.equal(SIF_BANK_CODES['80'], 'RJHI');
  assert.equal(SIF_BANK_CODES['90'], 'GULB');
  assert.equal(SIF_BANK_CODES['95'], 'ENBD');
  assert.notEqual(SIF_BANK_CODES['95'], 'GULB');
});

test('header totals, reference sanitising and CSV shape', () => {
  const file = build([makeLine()], [makeEmployee()], { reference: 'SAL,2026-11' });
  assert.equal(file.header.reference, 'SAL 2026-11');
  assert.equal(file.header.employeeCount, 1);
  assert.equal(file.header.totalNetHalala, 480000);
  const text = bankFileText(file);
  assert.ok(text.startsWith('SCR,'));
  assert.ok(text.includes('SAL 2026-11'));
  assert.ok(text.endsWith('\r\n'));
  assert.equal(text.split('\r\n')[0].split(',').length, 10);
});

test('bad date and time are rejected', () => {
  const file = build([makeLine()], [makeEmployee()], { date: '2026-02-31', time: '2499' });
  assert.equal(file.ok, false);
  assert.ok(file.issues.some(issue => issue.message.includes('تاريخ')));
  assert.ok(file.issues.some(issue => issue.message.includes('وقت')));
});

test('excludeInvalid leaves blocking rows out only when asked', () => {
  const lines = [makeLine(), makeLine({ employeeId: 'e2' })];
  const employees = [makeEmployee(), makeEmployee({ id: 'e2', iban: 'SA0000000000000000000000' })];
  const strict = build(lines, employees, { excludeInvalid: true });
  assert.equal(strict.rows.length, 1);
  assert.equal(strict.blocked.length, 1);
  assert.equal(strict.ok, true);
  const loose = build(lines, employees);
  assert.equal(loose.rows.length, 2);
  assert.equal(loose.ok, false);
});

test('working days use employed days and exclude unpaid absence', () => {
  const file = build([makeLine({ basis: { periodDays: 30, employedDays: 15, attendance: { absentDays: 2, unpaidLeaveDays: 0 } } })]);
  assert.equal(file.rows[0].workingDays, 13);
});

test('bank file text is only released for a locked payroll', async t => {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  const employee = createRecord(db, 'employees', {
    nameEn: 'Fictional Worker', iqamaNumber: makeId('123456789'), nationality: 'السعودية',
    servicesTransfer: 'تحت الكفالة', iban: makeIban('80'), housingAllowanceHalala: 100000, joinDate: '2026-01-01',
  });
  const payroll = createRecord(db, 'payroll', { period: '2026-11' });
  updateRecord(db, 'payroll', payroll.id, { lines: [makeLine({ employeeId: employee.id })] }, { internal: true });
  const user = { id: 'admin', role: 'administrator', permissions: allPermissions, branches: [], modules: [] };
  const call = () => handleBusiness({
    db, user, method: 'POST', path: `/api/payroll/${payroll.id}/bank-file`,
    body: { employerId: '7001234567', debitIban: makeIban('80'), reference: 'SAL-2026-11' },
    query: new URLSearchParams(), audit: () => {},
  });
  const draft = await call();
  assert.equal(draft.data.locked, false);
  assert.equal(draft.data.text, '');
  updateRecord(db, 'payroll', payroll.id, { status: 'locked' }, { internal: true });
  const locked = await call();
  assert.equal(locked.data.locked, true);
  assert.ok(locked.data.text.startsWith('SCR,'));
});
