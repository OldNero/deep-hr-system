// Administrator API tests for the ZKTeco module: reports, exports, manual
// punches and overrides all run against an in-memory database, never the real
// terminal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord } from '../server/business.mjs';
import { handleZkteco } from '../server/zkteco-routes.mjs';

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const department = createRecord(db, 'departments', { nameAr: 'المالية' });
  const employee = createRecord(db, 'employees', {
    nameAr: 'سالم العتيبي',
    nameEn: 'Salem Alotaibi',
    departmentId: department.id,
    status: 'active',
    joinDate: '2026-01-01',
    zktecoId: '1001',
  });
  return { db, employee, department };
}

function addPunch(db, acNo, punchTime, source = 'device', kind = null, note = null) {
  const id = randomUUID();
  db.prepare('INSERT INTO raw_punches(id,ac_no,punch_time,source,note,kind,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(id, acNo, punchTime, source, note, kind, new Date().toISOString());
  return id;
}

function call(db, { method = 'GET', path, url, body, role = 'administrator' }) {
  return handleZkteco({
    db,
    user: { role },
    method,
    path,
    url: url ? new URL(url, 'http://localhost') : undefined,
    body,
    audit: () => {},
  });
}

function report(db, query) {
  return call(db, { path: '/api/zkteco/report', url: `/api/zkteco/report?${query}` });
}

function seedWeek(db) {
  addPunch(db, '1001', '2026-12-03T09:55:00+03:00');
  addPunch(db, '1001', '2026-12-03T12:30:00+03:00');
  addPunch(db, '1001', '2026-12-03T18:05:00+03:00');
  addPunch(db, '1001', '2026-12-05T10:20:00+03:00');
  addPunch(db, '9999', '2026-12-03T10:05:00+03:00');
}

test('status endpoint requires an administrator', async () => {
  const { db } = fixture();
  await assert.rejects(call(db, { path: '/api/zkteco/settings', role: 'employee' }), (error) => error.status === 403);
  db.close();
});

test('daily report labels weekend, missing and absent rows with exact minutes', async () => {
  const { db } = fixture();
  seedWeek(db);
  const result = await report(db, 'from=2026-12-03&to=2026-12-06');
  assert.equal(result.data.totalRows, 8);
  const byKey = new Map(result.data.rows.map((row) => [`${row.acNo}|${row.date}`, row]));

  const weekend = byKey.get('1001|2026-12-04');
  assert.equal(weekend.status, 'weekend');
  assert.equal(weekend.lateMinutes, 0);
  assert.equal(weekend.earlyMinutes, 0);

  const missing = byKey.get('1001|2026-12-05');
  assert.equal(missing.status, 'missing_check_out');
  assert.equal(missing.lateMinutes, 20);
  assert.equal(missing.earlyMinutes, null);
  assert.equal(missing.clockInMinutes, 620);

  const absent = byKey.get('1001|2026-12-06');
  assert.equal(absent.status, 'absent');
  assert.ok(absent.absent);

  const unmapped = byKey.get('9999|2026-12-03');
  assert.equal(unmapped.status, 'missing_check_out');
  assert.match(unmapped.name, /غير مربوط/);
  assert.equal(byKey.get('9999|2026-12-06').status, 'absent');

  const summaryRow = result.data.summary.find((row) => row.acNo === '1001');
  assert.equal(summaryRow.absentDays, 1);
  assert.equal(summaryRow.lateMinutes, 20);
  assert.equal(summaryRow.missingPunches, 1);
  assert.equal(summaryRow.weekendDays, 1);
  assert.equal(summaryRow.workdays, 3);

  assert.equal(result.data.counts.absent, 2);
  assert.equal(result.data.counts.weekend, 0);
  db.close();
});

test('report filters by status, department and employee', async () => {
  const { db, department } = fixture();
  seedWeek(db);
  const range = 'from=2026-12-03&to=2026-12-06';
  const weekends = await report(db, `${range}&status=weekend`);
  assert.equal(weekends.data.rows.length, 2);
  assert.equal(weekends.data.rows.every((row) => row.date === '2026-12-04'), true);

  const departmentRows = await report(db, `${range}&department=${encodeURIComponent(department.nameAr)}`);
  assert.equal(departmentRows.data.rows.every((row) => row.department === department.nameAr), true);

  const oneEmployee = await report(db, `${range}&acNo=1001`);
  assert.equal(oneEmployee.data.rows.length, 4);
  assert.equal(oneEmployee.data.rows.some((row) => row.acNo === '9999'), false);
  db.close();
});

test('archived employees stop appearing as employees in the report', async () => {
  const { db } = fixture();
  const archived = createRecord(db, 'employees', {
    nameAr: 'موظف مؤرشف',
    status: 'archived',
    zktecoId: '1002',
  });
  addPunch(db, '1002', '2026-12-03T09:00:00+03:00');
  const result = await report(db, 'from=2026-12-03&to=2026-12-03');
  const archivedRow = result.data.rows.find((row) => row.acNo === '1002');
  assert.equal(archivedRow.employeeId, null);
  assert.match(archivedRow.name, /غير مربوط/);
  assert.equal(result.data.rows.some((row) => row.employeeId === archived.id), false);
  db.close();
});

test('csv and xlsx exports download with the expected content', async () => {
  const { db } = fixture();
  seedWeek(db);
  const csv = await call(db, { path: '/api/zkteco/report/export', url: '/api/zkteco/report/export?from=2026-12-03&to=2026-12-06&format=csv' });
  assert.equal(csv.headers['Content-Type'], 'text/csv; charset=utf-8');
  assert.match(csv.headers['Content-Disposition'], /attendance-2026-12-03-2026-12-06\.csv/);
  assert.equal(csv.data.charCodeAt(0), 0xFEFF);
  assert.match(csv.data, /التاريخ/);
  assert.match(csv.data, /غائب/);

  const xlsx = await call(db, { path: '/api/zkteco/report/export', url: '/api/zkteco/report/export?from=2026-12-03&to=2026-12-06&format=xlsx&lang=en' });
  assert.match(xlsx.headers['Content-Type'], /spreadsheetml/);
  assert.equal(Buffer.isBuffer(xlsx.data), true);
  assert.equal(xlsx.data.subarray(0, 2).toString(), 'PK');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(xlsx.data);
  const sheetNames = workbook.worksheets.map((sheet) => sheet.name);
  assert.equal(sheetNames.includes('Summary'), true);
  assert.equal(sheetNames.includes('سالم العتيبي'), true);
  assert.equal(sheetNames.some((name) => name.startsWith('غير مربوط')), true);
  const salemSheet = workbook.getWorksheet('سالم العتيبي');
  assert.equal(salemSheet.getRow(1).getCell(1).value, 'Date');
  assert.equal(salemSheet.actualRowCount, 5);
  assert.equal(salemSheet.getRow(2).getCell(3).value, '1001');
  assert.equal(String(salemSheet.getRow(2).getCell(1).value).slice(0, 10), '2026-12-03');

  const second = createRecord(db, 'employees', {
    nameAr: 'موظف ثانٍ',
    nameEn: 'Second Employee',
    status: 'active',
    joinDate: '2026-01-01',
    zktecoId: '1002',
  });
  addPunch(db, '1002', '2026-12-03T10:05:00+03:00');
  const grouped = await call(db, { path: '/api/zkteco/report/export', url: '/api/zkteco/report/export?from=2026-12-03&to=2026-12-06&format=xlsx&lang=en' });
  const groupedWorkbook = new ExcelJS.Workbook();
  await groupedWorkbook.xlsx.load(grouped.data);
  assert.deepEqual(groupedWorkbook.worksheets.map((sheet) => sheet.name), ['سالم العتيبي', 'موظف ثانٍ', 'غير مربوط Unmapped 9999', 'Summary']);
  const secondSheet = groupedWorkbook.getWorksheet('موظف ثانٍ');
  assert.equal(secondSheet.getRow(2).getCell(3).value, '1002');
  assert.equal(secondSheet.actualRowCount, 5);
  assert.equal(second.id.length > 0, true);

  const english = await call(db, { path: '/api/zkteco/report/export', url: '/api/zkteco/report/export?from=2026-12-03&to=2026-12-06&format=csv&lang=en' });
  assert.match(english.data, /Date/);
  assert.match(english.data, /Absent/);
  db.close();
});

test('manual punches are auditable and only manual rows can be deleted', async () => {
  const { db } = fixture();
  const created = await call(db, {
    method: 'POST',
    path: '/api/zkteco/punches',
    body: { acNo: '1001', date: '2026-12-07', time: '10:05', kind: 'in', note: 'نسيت البصمة' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.punch.source, 'manual');
  assert.equal(created.data.punch.punchTime, '2026-12-07T10:05:00+03:00');

  await assert.rejects(
    call(db, { method: 'POST', path: '/api/zkteco/punches', body: { acNo: '1001', date: '2026-12-07', time: '10:05', kind: 'in', note: 'مكرر' } }),
    (error) => error.status === 409,
  );

  const listed = await call(db, { path: '/api/zkteco/punches', url: '/api/zkteco/punches?from=2026-12-07&to=2026-12-07' });
  assert.equal(listed.data.punches.length, 1);
  assert.equal(listed.data.punches[0].name, 'سالم العتيبي');

  const deleted = await call(db, { method: 'DELETE', path: `/api/zkteco/punches/${created.data.punch.id}` });
  assert.equal(deleted.data.deleted, true);

  const deviceId = addPunch(db, '1001', '2026-12-08T10:00:00+03:00');
  await assert.rejects(
    call(db, { method: 'DELETE', path: `/api/zkteco/punches/${deviceId}` }),
    (error) => error.status === 403,
  );
  db.close();
});

test('overrides upsert per day and win over punches', async () => {
  const { db } = fixture();
  addPunch(db, '1001', '2026-12-08T10:30:00+03:00');
  const created = await call(db, {
    method: 'POST',
    path: '/api/zkteco/overrides',
    body: { acNo: '1001', date: '2026-12-08', status: 'leave', note: 'إجازة معتمدة' },
  });
  assert.equal(created.status, 201);

  const reportWithOverride = await report(db, 'from=2026-12-08&to=2026-12-08');
  const row = reportWithOverride.data.rows.find((item) => item.acNo === '1001');
  assert.equal(row.status, 'leave');
  assert.equal(row.lateMinutes, 0);
  assert.equal(row.clockInMinutes, 630);

  await call(db, {
    method: 'POST',
    path: '/api/zkteco/overrides',
    body: { acNo: '1001', date: '2026-12-08', status: 'holiday', note: 'عطلة رسمية' },
  });
  const overrides = await call(db, { path: '/api/zkteco/overrides', url: '/api/zkteco/overrides?from=2026-12-08&to=2026-12-08' });
  assert.equal(overrides.data.overrides.length, 1);
  assert.equal(overrides.data.overrides[0].status, 'holiday');

  await call(db, { method: 'DELETE', path: `/api/zkteco/overrides/${created.data.override.id}` });
  const afterDelete = await report(db, 'from=2026-12-08&to=2026-12-08');
  const restored = afterDelete.data.rows.find((item) => item.acNo === '1001');
  assert.equal(restored.status, 'missing_check_out');
  assert.equal(restored.lateMinutes, 30);
  db.close();
});

test('invalid report ranges are rejected', async () => {
  const { db } = fixture();
  await assert.rejects(report(db, 'from=2026-12-09&to=2026-12-01'), (error) => error.status === 400);
  await assert.rejects(report(db, 'from=not-a-date&to=2026-12-01'), (error) => error.status === 400);
  db.close();
});
