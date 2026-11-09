import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase, getSetting, setSetting } from '../server/db.mjs';
import { createRecord, listRecords, initBusiness, updateRecord } from '../server/business.mjs';
import { companyEmployeeFields, installCompanyEmployeeProfile } from '../server/company-employee-profile.mjs';
import { companySourceHeaders, prepareCompanyEmployeeSnapshot, proposedCompanyEmployeeNumber } from '../scripts/prepare-company-import.mjs';
import { csv, makePreview } from '../server/imports.mjs';
import { moneyToHalalas, hijriToGregorian } from '../server/calculations.mjs';

function cell(value, extra = {}) {
  if (value === null || value === undefined || value === '') return {};
  const typed = typeof value === 'number' ? { numberValue: value } : { stringValue: value };
  return { userEnteredValue: { ...typed }, effectiveValue: { ...typed }, formattedValue: String(value), ...extra };
}
function formula(value, text = '1+1') {
  return { ...cell(value), userEnteredValue: { formulaValue: text } };
}
function snapshot(overrides = {}, second) {
  const values = {
    'م': formula(9999, 'ROW()-2'), 'الاسم': 'موظف خيالي', 'رقم الهوية': '2000000001',
    'الفرع': 'فرع خيالي', 'المسمى الوظيفي': 'وظيفة خيالية', 'الجنسية': 'غير محدد',
    'تاريخ المباشرة': cell(43831, { effectiveFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' } } }),
    'الراتب الإجمالي': 1000, 'الأساسي 65%': 650, 'السكن 25%': 250, 'النقل 10%': 100,
    'حالة العامل': 'على رأس العمل', 'حالة الإقامة': formula('سارية', 'IF(X3>0,"سارية","")'),
    'رصيد الاجازات': formula(99, '99'), ...overrides,
  };
  const toRow = object => ({ values: companySourceHeaders.map(header => typeof object[header] === 'object' && object[header] !== null ? object[header] : cell(object[header])) });
  return {
    source: { spreadsheetId: 'fictional-source', tab: 'موظفون خياليون', headerRow: 2, readAt: '2026-11-07T09:00:00Z', range: 'A1:AA4' },
    data: { spreadsheetId: 'fictional-source', sheets: [{ properties: { title: 'موظفون خياليون' }, data: [{ rowData: [{ values: [cell('عنوان خيالي')] }, { values: companySourceHeaders.map(header => cell(header)) }, toRow(values), ...(second ? [toRow({ ...values, ...second })] : [])] }] }] },
  };
}
const dependencies = { listRecords, moneyToHalalas, hijriToGregorian };
function fixture(t) { const db = openDatabase(':memory:'); initBusiness(db); t.after(() => db.close()); return db; }
function preview(db, rows, options = {}) { return makePreview(db, { id: 'fictional-owner', role: 'administrator' }, { filename: 'fictional.csv', content: Buffer.from(csv(rows)).toString('base64'), calendar: 'gregorian', ...options }, dependencies); }

test('company profile installs optional classified references once and preserves customized or archived definitions', t => {
  const db = openDatabase(':memory:'); db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8')); t.after(() => db.close());
  const install = () => installCompanyEmployeeProfile(db, { createRecord, getSetting, setSetting });
  const first = install(); assert.equal(first.created.length, companyEmployeeFields.length);
  assert.equal(listRecords(db, 'employees').length, 0); assert.equal(db.prepare('SELECT count(*) n FROM leave_ledger').get().n, 0);
  const setting = getSetting(db, 'companyEmployeeProfile'); assert.equal(install().created.length, 0); assert.deepEqual(getSetting(db, 'companyEmployeeProfile'), setting);
  const salary = listRecords(db, 'customFields').find(field => field.key === 'company_gross_salary_reference');
  updateRecord(db, 'customFields', salary.id, { version: salary.version, labelAr: 'عنوان معدل خيالي', status: 'archived' }, { internal: true });
  const again = install(); assert.ok(again.conflicts.some(item => item.key === salary.key && item.reason === 'archived'));
  const preserved = listRecords(db, 'customFields').find(field => field.key === salary.key); assert.equal(preserved.labelAr, 'عنوان معدل خيالي'); assert.equal(preserved.status, 'archived');
  for (const field of listRecords(db, 'customFields')) { assert.equal(field.required, false); assert.equal(field.sourceReferenceOnly, true); }
  assert.equal(listRecords(db, 'customFields').find(field => field.key === 'company_medical_insurance').classification, 'medical');
  assert.equal(listRecords(db, 'customFields').find(field => field.key === 'company_national_address').classification, 'identity');
});

test('prepared source uses stable identity-derived proposals and literal salary references without computing missing components', () => {
  const result = prepareCompanyEmployeeSnapshot(snapshot()); const record = result.records[0].record;
  assert.equal(result.report.counts.readyForPreview, 1); assert.equal(record.number, proposedCompanyEmployeeNumber('2000000001')); assert.notEqual(record.number, '9999');
  assert.equal(record.joinDate, '2020-01-01'); assert.equal(record.company_gross_salary_reference, '1000.00'); assert.equal(record.company_basic_salary_reference, '650.00');
  assert.equal(record.basicSalaryHalala, undefined); assert.equal(record.allowancesHalala, undefined); assert.equal(record.branchId, undefined); assert.equal(record.jobTitleId, undefined);
  assert.equal(record.company_leave_balance_reference, '99'); assert.equal(result.report.counts.salaryComponentsReconciled, 1);
  const provenance = JSON.parse(record.company_source_provenance); assert.equal(provenance.formulaExecution, false); assert.equal(provenance.cells, undefined); assert.equal(result.report.rows[0].provenance['رصيد الاجازات'].kind, 'cached_formula_reference');
  const partial = prepareCompanyEmployeeSnapshot(snapshot({ 'النقل 10%': '' })); assert.equal(partial.records[0].record.company_transport_reference, undefined); assert.equal(partial.report.counts.salaryComponentsComplete, 0);
  const mismatch = prepareCompanyEmployeeSnapshot(snapshot({ 'النقل 10%': 90 })); assert.equal(mismatch.records[0].record.company_transport_reference, '90.00'); assert.equal(mismatch.report.reasonCounts.salary_reference_mismatch, 1); assert.equal(mismatch.report.counts.readyForPreview, 0);
});

test('unknown worker statuses and missing or ambiguous joining dates are withheld without invented employment facts', () => {
  for (const status of ['', 'متغيب', 'متغيب عن العمل']) {
    const prepared = prepareCompanyEmployeeSnapshot(snapshot({ 'حالة العامل': status, 'تاريخ المباشرة': '' })); const record = prepared.records[0].record;
    assert.equal(record.status, 'pending'); assert.equal(record.joinDate, undefined); assert.equal(prepared.report.counts.readyForPreview, 0); assert.equal(prepared.report.reasonCounts.missing_join_date, 1);
    if (status) assert.equal(record.company_worker_status_reference, status);
  }
  const ambiguous = prepareCompanyEmployeeSnapshot(snapshot({ 'تاريخ المباشرة': '01/02/2020' })); assert.equal(ambiguous.records[0].record.joinDate, undefined); assert.ok(ambiguous.report.reasonCounts.invalid_or_ambiguous_date);
  const badBank = prepareCompanyEmployeeSnapshot(snapshot({ 'رقم الآيبان': 'invalid-fictional-iban' })); assert.ok(badBank.report.reasonCounts.invalid_iban); assert.ok(!badBank.records[0].record.company_source_review.includes('iban'));
});

test('invalid and duplicate identities are quarantined and formulas outside reference fields are never used', () => {
  const invalid = prepareCompanyEmployeeSnapshot(snapshot({ 'رقم الهوية': 'INVALID-FICTIONAL' })); assert.equal(invalid.quarantine.length, 1); assert.equal(invalid.records.length, 0); assert.equal(invalid.quarantine[0].record.number, undefined);
  const duplicate = prepareCompanyEmployeeSnapshot(snapshot({}, { 'الاسم': 'موظف خيالي آخر' })); assert.equal(duplicate.quarantine.length, 2); assert.equal(duplicate.records.length, 0);
  const nameless = prepareCompanyEmployeeSnapshot(snapshot({ 'الاسم': '' })); assert.equal(nameless.quarantine.length, 1); assert.equal(nameless.report.reasonCounts.missing_employee_name, 1);
  const unsafe = prepareCompanyEmployeeSnapshot(snapshot({ 'رقم الجوال': formula('0500000001', 'IMPORTXML("https://example.invalid","//data")') })); assert.equal(unsafe.quarantine.length, 1); assert.equal(unsafe.quarantine[0].record.phone, undefined); assert.equal(unsafe.report.reasonCounts.unsupported_formula, 1);
  assert.throws(() => proposedCompanyEmployeeNumber('123'), /10-digit/);
});

test('prepared literal CSV previews classified references without creating operational salary or leave balances', async t => {
  const db = fixture(t), prepared = prepareCompanyEmployeeSnapshot(snapshot()), record = prepared.records[0].record;
  const keys = Object.keys(record); const result = await preview(db, [keys, keys.map(key => record[key])], { matchBy: 'identity' });
  assert.equal(result.summary.valid, 1, JSON.stringify(result.rows)); assert.equal(result.rows[0].data.iqamaNumber, '2000000001'); assert.equal(result.rows[0].data.joinDate, '2020-01-01');
  assert.equal(result.rows[0].data.customValues.company_gross_salary_reference, 100000); assert.equal(result.rows[0].data.basicSalaryHalala, undefined);
  assert.equal(db.prepare('SELECT count(*) n FROM leave_ledger').get().n, 0); assert.equal(db.prepare('SELECT count(*) n FROM salary_history').get().n, 0);
  const sourceHeaders = await preview(db, [['رقم الموظف', 'الاسم', 'رقم الهوية', 'الراتب الإجمالي', 'الأساسي 65%'], ['SRC-001', 'اسم خيالي', '2000000002', '1000.00', '650.00']]);
  assert.equal(sourceHeaders.summary.valid, 1); assert.equal(sourceHeaders.mapping[2], 'iqamaNumber'); assert.equal(sourceHeaders.mapping[3], 'custom.company_gross_salary_reference'); assert.equal(sourceHeaders.mapping[4], 'custom.company_basic_salary_reference');
});

test('identity matching preserves existing employee numbers and blocks conflicting codes or missing identities', async t => {
  const db = fixture(t);
  const first = createRecord(db, 'employees', { number: 'EXISTING-001', nameEn: 'Fictional existing employee', iqamaNumber: '2000000001' });
  createRecord(db, 'employees', { number: 'OTHER-002', nameEn: 'Fictional other employee', iqamaNumber: '2000000002' });
  const headers = ['number', 'nameAr', 'iqamaNumber'];
  const exact = await preview(db, [headers, [proposedCompanyEmployeeNumber(first.iqamaNumber), 'اسم خيالي محدث', first.iqamaNumber]], { matchBy: 'identity' });
  assert.equal(exact.summary.valid, 1); assert.equal(exact.rows[0].existingId, first.id); assert.equal(exact.rows[0].data.number, first.number); assert.ok(exact.rows[0].warnings.some(warning => /existing employee number is retained/.test(warning)));
  const conflict = await preview(db, [headers, ['OTHER-002', 'اسم خيالي', first.iqamaNumber]], { matchBy: 'identity' }); assert.equal(conflict.summary.valid, 0); assert.ok(conflict.rows[0].errors.some(error => /different records/.test(error)));
  const missing = await preview(db, [headers, ['NEW-001', 'اسم خيالي', '']], { matchBy: 'identity' }); assert.equal(missing.summary.valid, 0); assert.ok(missing.rows[0].errors.some(error => /exact 10-digit/.test(error)));
  const ordinary = await preview(db, [headers, ['DIFFERENT-CODE', 'اسم خيالي', first.iqamaNumber]]); assert.equal(ordinary.summary.valid, 1); assert.equal(ordinary.rows[0].data.number, first.number); assert.ok(ordinary.rows[0].warnings.some(warning => /existing employee number is retained/.test(warning)));
  await assert.rejects(preview(db, [headers, ['X', 'Fictional', '2000000003']], { matchBy: 'guess' }), /matching/);
});

test('company reference imports fail if an existing definition would weaken the source classification', async t => {
  const db = fixture(t), field = listRecords(db, 'customFields').find(item => item.key === 'company_gross_salary_reference');
  updateRecord(db, 'customFields', field.id, { version: field.version, classification: 'general' }, { internal: true });
  const result = await preview(db, [['number', 'nameAr', field.key], ['SAFE-001', 'اسم خيالي', '1000.00']]);
  assert.equal(result.summary.valid, 0); assert.ok(result.mappingErrors.some(error => /definition requires review/.test(error)));
});

test('same-key profile fields with conflicting reference semantics are preserved and blocked from preparation imports', async t => {
  for (const change of [{ sourceReferenceOnly: undefined }, { sourceReferenceOnly: false }, { companyProfile: undefined }, { companyProfile: 'another-profile' }]) {
    const db = fixture(t), field = listRecords(db, 'customFields').find(item => item.key === 'company_gross_salary_reference');
    const data = JSON.parse(db.prepare('SELECT data FROM custom_fields WHERE id=?').get(field.id).data);
    for (const [key, value] of Object.entries(change)) { if (value === undefined) delete data[key]; else data[key] = value; }
    const before = JSON.stringify(data); db.prepare('UPDATE custom_fields SET data=? WHERE id=?').run(before, field.id);
    const installed = installCompanyEmployeeProfile(db, { createRecord, getSetting, setSetting });
    assert.ok(installed.conflicts.some(item => item.key === field.key && item.reason === 'definition_mismatch'));
    assert.ok(!installed.installedKeys.includes(field.key));
    assert.equal(db.prepare('SELECT data FROM custom_fields WHERE id=?').get(field.id).data, before);
    const result = await preview(db, [['number', 'nameAr', field.key], ['SAFE-REFERENCE-001', 'اسم خيالي', '1000.00']]);
    assert.equal(result.summary.valid, 0); assert.ok(result.mappingErrors.some(error => /definition requires review/.test(error)));
  }
});
