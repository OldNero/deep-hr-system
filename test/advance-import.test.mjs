import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, listRecords, ledger } from '../server/business.mjs';
import { advanceOpeningImport } from '../server/advance-import.mjs';

const audit = () => {};
const user = { id: 'admin-1', role: 'administrator' };

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const e1 = createRecord(db, 'employees', { nameEn: 'Advance One', iqamaNumber: '2000000001', joinDate: '2020-01-01', status: 'active' }, { audit });
  const e2 = createRecord(db, 'employees', { nameEn: 'Advance Two', iqamaNumber: '2000000002', joinDate: '2020-01-01', status: 'active' }, { audit });
  const helpers = { db, user, audit, createRecord, updateRecord, listRecords, ledger };
  return { db, e1, e2, helpers };
}

const csv = (rows) => Buffer.from(rows.join('\r\n'), 'utf8').toString('base64');

const FILE = csv([
  'الرقم,المبلغ,التاريخ,المرجع',
  '2000000001,1500,2025-06-01,ADV-001',
  '2000000002,2500.50,2025-06-02,ADV-002',
  'UNKNOWN,1000,2025-06-01,ADV-003',
  '2000000001,abc,2025-06-01,ADV-004',
]);

test('preview maps bilingual headers and validates every row', async () => {
  const { db, helpers } = fixture();
  const result = await advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'advances.csv', content: FILE, headerRow: 1 } });
  assert.equal(result.data.rows.length, 4);
  const [valid1, valid2, unknown, badAmount] = result.data.rows;
  assert.deepEqual(valid1.errors, []);
  assert.equal(valid1.employeeId, (await import('../server/business.mjs')).listRecords(db, 'employees').find(e => e.iqamaNumber === '2000000001').id);
  assert.equal(valid1.amountHalala, 150000);
  assert.equal(valid1.workDate, '2025-06-01');
  assert.equal(valid1.reference, 'ADV-001');
  assert.equal(valid2.amountHalala, 250050);
  assert.equal(unknown.errors.length, 1);
  assert.match(unknown.errors[0], /Unknown|غير معروف/);
  assert.equal(badAmount.errors.length, 1);
  assert.match(badAmount.errors[0], /amount|مبلغ/);
  db.close();
});

test('preview rejects duplicate references and missing required columns', async () => {
  const { db, helpers } = fixture();
  const duplicate = csv([
    'iqama number,amount,reference',
    '2000000001,1000,DUP-1',
    '2000000001,2000,DUP-1',
  ]);
  const result = await advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'dup.csv', content: duplicate } });
  assert.equal(result.data.rows[1].errors.length, 1);
  const noAmount = await advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'x.csv', content: csv(['iqama,date', '2000000001,2025-01-01']), mapping: { employee: 0 } } });
  assert.ok(noAmount.data.mappingErrors.includes('required'));
  db.close();
});

test('commit creates disbursed advances with finance ledger entries and is idempotent', async () => {
  const { db, helpers } = fixture();
  const preview = await advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'advances.csv', content: FILE } });
  const result = await advanceOpeningImport({ ...helpers, action: 'commit', body: { previewId: preview.data.id } });
  assert.equal(result.data.imported, 2);
  const advances = listRecords(db, 'advances');
  assert.equal(advances.length, 2);
  for (const advance of advances) {
    assert.equal(advance.status, 'disbursed');
    assert.equal(advance.disbursedHalala, advance.outstandingHalala);
    assert.ok(advance.disbursementReference);
    assert.equal(advance.transactions.length, 1);
    assert.equal(advance.transactions[0].type, 'disbursement');
  }
  const byReference = Object.fromEntries(advances.map(advance => [advance.disbursementReference, advance]));
  assert.equal(byReference['ADV-001'].amountHalala, 150000);
  assert.equal(byReference['ADV-002'].amountHalala, 250050);
  assert.equal(byReference['ADV-001'].disbursementDate, '2025-06-01');
  const ledgerRows = db.prepare("SELECT * FROM finance_ledger WHERE kind='disbursement'").all();
  assert.equal(ledgerRows.length, 2);
  assert.ok(ledgerRows.every(row => JSON.parse(row.data).method === 'opening_import'));
  // Committing the same preview again returns the stored result without duplicating.
  const again = await advanceOpeningImport({ ...helpers, action: 'commit', body: { previewId: preview.data.id } });
  assert.equal(again.data.imported, 2);
  assert.equal(listRecords(db, 'advances').length, 2);
  // Re-uploading the same file is refused as already imported.
  await assert.rejects(() => advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'advances.csv', content: FILE } }), /already imported|بالفعل/);
  db.close();
});

test('commit re-validates employee versions and existing references', async () => {
  const { db, e1, helpers } = fixture();
  const preview = await advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'advances.csv', content: FILE } });
  // Change the employee after previewing: the commit must refuse the stale row.
  updateRecord(db, 'employees', e1.id, { phone: '0500000000', version: e1.version }, { audit });
  await assert.rejects(() => advanceOpeningImport({ ...helpers, action: 'commit', body: { previewId: preview.data.id } }), /changed|تغيّر/);
  assert.equal(listRecords(db, 'advances').length, 0, 'the whole batch rolls back');
  db.close();
});

test('preview parses XLSX workbooks with dates and money cells', async () => {
  const { db, helpers } = fixture();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Advances');
  sheet.addRow(['Employee ID', 'Amount', 'Date', 'Reference']);
  sheet.addRow(['2000000001', 1750.25, new Date('2025-07-01T00:00:00Z'), 'XLSX-1']);
  const bytes = await workbook.xlsx.writeBuffer();
  const result = await advanceOpeningImport({ ...helpers, action: 'preview', body: { filename: 'advances.xlsx', content: Buffer.from(bytes).toString('base64') } });
  assert.equal(result.data.rows.length, 1);
  assert.deepEqual(result.data.rows[0].errors, []);
  assert.equal(result.data.rows[0].amountHalala, 175025);
  assert.equal(result.data.rows[0].workDate, '2025-07-01');
  assert.equal(result.data.rows[0].reference, 'XLSX-1');
  db.close();
});
