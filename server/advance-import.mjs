// Advance opening-balance import — migrates existing cash advances (سلف) into
// the system as already-disbursed records with their outstanding balance.
//
// Follows the same preview → commit pattern as the ZKTeco attendance import:
// the uploaded file is parsed and validated into a stored preview batch, and
// committing re-validates every row inside one transaction before creating the
// advance, approving it and recording its disbursement in the finance ledger.
// Helpers are injected by the caller so this module never imports business.mjs.
import ExcelJS from 'exceljs';
import { createHash, randomUUID } from 'node:crypto';
import { parseCsv, excelSerialDate } from './imports.mjs';
import { fail } from './security.mjs';
import { moneyToHalalas } from './calculations.mjs';

const aliases = {
  employee: ['employee id', 'iqama number', 'id number', 'personnel number', 'employee number', 'ac-no', 'user id', 'رقم الهوية', 'رقم الإقامة', 'رقم الموظف', 'الرقم', 'الرقم الوطني', 'رقم الموظف'],
  amount: ['amount', 'advance amount', 'principal', 'outstanding', 'المبلغ', 'قيمة السلفة', 'مبلغ السلفة', 'الرصيد'],
  date: ['date', 'disbursement date', 'request date', 'التاريخ', 'تاريخ الصرف', 'تاريخ الطلب'],
  reference: ['reference', 'disbursement reference', 'المرجع', 'رقم المرجع'],
};

const isoDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

export async function advanceOpeningImport({ db, action, body, user, audit, createRecord, updateRecord, listRecords, ledger }) {
  db.exec('CREATE TABLE IF NOT EXISTS advance_import_batches(id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL UNIQUE, data TEXT NOT NULL, result TEXT)');

  if (action === 'preview') {
    const filename = String(body.filename || '');
    if (!/\.(csv|xlsx)$/i.test(filename)) fail('Upload CSV or XLSX / ارفع ملف CSV أو XLSX');
    const bytes = Buffer.from(body.content || '', 'base64');
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) fail('Maximum file size: 5 MB / الحد الأقصى 5 ميجابايت');
    let data = [], worksheets = [], date1904 = false;
    if (/\.csv$/i.test(filename)) data = parseCsv(bytes.toString('utf8').replace(/^\ufeff/, ''));
    else {
      const workbook = new ExcelJS.Workbook();
      try { await workbook.xlsx.load(bytes); } catch { fail('Invalid Excel file / ملف إكسل غير صالح'); }
      date1904 = !!workbook.properties.date1904;
      worksheets = workbook.worksheets.map(sheet => sheet.name);
      const sheet = body.worksheet ? workbook.getWorksheet(body.worksheet) : workbook.worksheets[0];
      if (!sheet || sheet.rowCount > 5001 || sheet.columnCount > 100) fail('Choose a worksheet with up to 5,000 rows and 100 columns / اختر ورقة بحد أقصى 5000 صف و100 عمود');
      sheet.eachRow({ includeEmpty: true }, row => data.push(Array.from({ length: sheet.columnCount }, (_, index) => {
        const cell = row.getCell(index + 1);
        if (cell.formula || cell.sharedFormula || cell.type === ExcelJS.ValueType.Formula) fail('Formula cells must be replaced with exported values / خلايا الصيغ يجب استبدالها بقيم');
        return cell.value instanceof Date || typeof cell.value === 'number' ? cell.value : cell.text;
      })));
    }
    if (data.length > 5001) fail('Maximum 5,000 records / الحد الأقصى 5000 سجل');
    const headerRow = Number(body.headerRow || 1);
    if (!Number.isInteger(headerRow) || headerRow < 1 || headerRow >= data.length) fail('Invalid header row / صف العناوين غير صالح');
    const headers = data[headerRow - 1].map(String), mapping = {}, mappingErrors = [];
    for (const key of Object.keys(aliases)) {
      const chosen = body.mapping?.[key];
      if (chosen !== undefined && chosen !== '') {
        mapping[key] = Number(chosen);
        if (!Number.isInteger(mapping[key]) || mapping[key] < 0 || mapping[key] >= headers.length) mappingErrors.push(key);
      } else {
        mapping[key] = headers.findIndex(header => aliases[key].includes(header.trim().toLowerCase()));
        // Only the employee and amount columns are required; date and reference
        // may be absent from the file (date then defaults to today).
        if ((key === 'employee' || key === 'amount') && mapping[key] < 0) mappingErrors.push(key);
      }
    }
    if (!Number.isInteger(mapping.employee) || mapping.employee < 0 || !Number.isInteger(mapping.amount) || mapping.amount < 0) mappingErrors.push('required');
    const requiredColumns = [mapping.employee, mapping.amount].filter(index => Number.isInteger(index) && index >= 0);
    if (new Set(requiredColumns).size !== requiredColumns.length) mappingErrors.push('duplicate');
    if (mappingErrors.length) return { data: { headers, worksheets, mapping, rows: [], mappingErrors } };

    const employees = listRecords(db, 'employees'), existing = listRecords(db, 'advances'), rows = [], seen = new Map(), seenReferences = new Set();
    for (let index = headerRow; index < data.length; index++) {
      const raw = data[index];
      if (!raw.some(value => String(value ?? '').trim())) continue;
      const row = { rowNumber: index + 1, errors: [] };
      try {
        const identifier = String(raw[mapping.employee] ?? '').trim();
        const matches = employees.filter(employee => employee.status === 'active' && (employee.iqamaNumber === identifier || String(employee.number || '') === identifier));
        if (matches.length !== 1) fail('Unknown or ambiguous ID/Iqama or employee number / رقم هوية أو رقم موظف غير معروف أو مكرر');
        const employee = matches[0];
        let amountHalala;
        try { amountHalala = moneyToHalalas(String(raw[mapping.amount] ?? '').trim()); } catch (error) { fail(`Invalid amount / مبلغ غير صالح: ${error.message}`); }
        if (!Number.isSafeInteger(amountHalala) || amountHalala <= 0) fail('Advance amount must be positive / مبلغ السلفة يجب أن يكون موجباً');
        let date = new Date().toISOString().slice(0, 10);
        const rawDate = mapping.date >= 0 ? raw[mapping.date] : null;
        if (rawDate !== null && String(rawDate ?? '').trim() !== '') {
          date = rawDate instanceof Date ? rawDate.toISOString().slice(0, 10) : typeof rawDate === 'number' ? excelSerialDate(rawDate, date1904) : String(rawDate).trim();
          if (!isoDate(date)) fail('Use Gregorian YYYY-MM-DD dates / استخدم تواريخ ميلادية YYYY-MM-DD');
        }
        const reference = mapping.reference >= 0 ? String(raw[mapping.reference] ?? '').trim() : '';
        if (reference && existing.some(advance => advance.disbursementReference === reference)) fail('Disbursement reference already exists / مرجع الصرف موجود بالفعل');
        if (reference && seenReferences.has(reference)) fail('Duplicate reference in file / مرجع مكرر في الملف');
        if (reference) seenReferences.add(reference);
        const key = `${employee.id}:${date}:${amountHalala}:${reference}`;
        if (seen.has(key)) fail('Duplicate row in file / صف مكرر في الملف');
        seen.set(key, row);
        Object.assign(row, { employeeId: employee.id, employeeVersion: employee.version, employeeName: employee.nameAr || employee.nameEn || '', workDate: date, amountHalala, reference });
      } catch (error) { row.errors.push(error.message); }
      rows.push(row);
    }
    const fingerprint = createHash('sha256').update(bytes).update(JSON.stringify({ mapping, headerRow, worksheet: body.worksheet })).digest('hex');
    const prior = db.prepare('SELECT id,result FROM advance_import_batches WHERE fingerprint=?').get(fingerprint);
    if (prior?.result) fail('This file was already imported / تم استيراد هذا الملف بالفعل', 409);
    const id = prior?.id || randomUUID(), preview = { id, filename, headers, worksheets, mapping, rows, createdBy: user.id };
    db.prepare('INSERT INTO advance_import_batches(id,fingerprint,data) VALUES(?,?,?) ON CONFLICT(fingerprint) DO UPDATE SET data=excluded.data').run(id, fingerprint, JSON.stringify(preview));
    return { data: preview };
  }

  if (action === 'commit') {
    const batch = db.prepare('SELECT * FROM advance_import_batches WHERE id=?').get(body.previewId);
    if (!batch) fail('Preview not found / المعاينة غير موجودة', 404);
    if (batch.result) return { data: JSON.parse(batch.result) };
    const preview = JSON.parse(batch.data);
    const valid = preview.rows.filter(row => !row.errors.length);
    if (!valid.length) fail('No valid rows / لا توجد صفوف صالحة');
    db.exec('BEGIN IMMEDIATE');
    try {
      const ids = [];
      for (const row of valid) {
        const employee = listRecords(db, 'employees').find(item => item.id === row.employeeId);
        if (!employee || employee.version !== row.employeeVersion) fail('Employee changed; preview again / تغيّر بيانات الموظف؛ أعد المعاينة', 409);
        if (row.reference && listRecords(db, 'advances').some(advance => advance.disbursementReference === row.reference)) fail('Disbursement reference already exists / مرجع الصرف موجود بالفعل', 409);
        const advance = createRecord(db, 'advances', {
          employeeId: row.employeeId,
          amountHalala: row.amountHalala,
          requestDate: row.workDate,
          reason: 'Opening balance import / استيراد رصيد افتتاحي',
        }, { audit });
        updateRecord(db, 'advances', advance.id, { status: 'approved', approvedBy: user.id, approvedAt: new Date().toISOString() }, { audit, internal: true });
        const reference = row.reference || `OPENING-${preview.id.slice(0, 8).toUpperCase()}-${row.rowNumber}`;
        ledger(db, {
          employeeId: row.employeeId, entity: 'advances', recordId: advance.id, kind: 'disbursement',
          amountHalala: row.amountHalala, reference: `advance:${advance.id}:disbursement`,
          data: { reference, method: 'opening_import', actor: user.id, importBatchId: preview.id },
        });
        updateRecord(db, 'advances', advance.id, {
          status: 'disbursed', disbursedHalala: row.amountHalala, outstandingHalala: row.amountHalala,
          disbursementDate: row.workDate, disbursementReference: reference,
          transactions: [{ id: randomUUID(), type: 'disbursement', amountHalala: row.amountHalala, at: new Date().toISOString(), reference, method: 'opening_import' }],
        }, { audit, internal: true });
        ids.push(advance.id);
      }
      const result = { imported: ids.length, ids };
      db.prepare('UPDATE advance_import_batches SET result=? WHERE id=?').run(JSON.stringify(result), preview.id);
      db.exec('COMMIT');
      audit?.({ action: 'advance-import.committed', entity: 'advances', recordId: preview.id, details: { count: ids.length } });
      return { data: result };
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  fail('Unknown advance import action / إجراء استيراد غير معروف', 404);
}
