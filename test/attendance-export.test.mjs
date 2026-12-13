import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord } from '../server/business.mjs';
import {
  AttendanceExportError,
  attendanceExportFilename,
  attendanceExportWorkbook,
  clockTime,
  collectAttendanceExport,
  summarizeAttendance,
} from '../server/attendance-export.mjs';

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const branch = createRecord(db, 'branches', { nameAr: 'أحد رفيدة', nameEn: 'Ohud Rufaidah' });
  const employee = createRecord(db, 'employees', {
    number: 'ATT-0001',
    nameAr: 'عبدالرحمن محمد',
    nameEn: 'Abdulrahman Mohammed',
    iqamaNumber: '1098713488',
    joinDate: '2024-01-01',
    branchId: branch.id,
    totalSalaryHalala: 600000,
  });
  const other = createRecord(db, 'employees', {
    number: 'ATT-0002',
    nameAr: 'موظف ثانٍ',
    nameEn: 'Second Employee',
    iqamaNumber: '1024234369',
    joinDate: '2024-03-01',
    totalSalaryHalala: 500000,
  });
  const shift = createRecord(db, 'shifts', { nameAr: 'صباحية', nameEn: 'Morning', startTime: '08:00', endTime: '17:00' });
  const rows = [
    { employeeId: employee.id, workDate: '2026-12-01', shiftId: shift.id, status: 'present', checkIn: '2026-12-01T08:00:00+03:00', checkOut: '2026-12-01T17:00:00+03:00' },
    { employeeId: employee.id, workDate: '2026-12-02', shiftId: shift.id, status: 'late', checkIn: '2026-12-02T08:25:00+03:00', checkOut: '2026-12-02T17:00:00+03:00' },
    { employeeId: other.id, workDate: '2026-12-01', shiftId: shift.id, status: 'absent' },
  ].map(row => createRecord(db, 'attendance', row));
  return { db, branch, employee: { ...employee }, other: { ...other }, rows };
}

const employeesOf = (...list) => list.map(row => ({ id: row.id, nameAr: row.nameAr, nameEn: row.nameEn, iqamaNumber: row.iqamaNumber, branchId: row.branchId }));

test('clock time is rendered in Riyadh time', () => {
  assert.equal(clockTime('2026-12-01T08:05:00+03:00'), '08:05');
  assert.equal(clockTime('2026-12-01T05:05:00Z'), '08:05');
  assert.equal(clockTime(''), '');
  assert.equal(clockTime(null), '');
});

test('collects only the requested period and employee set', () => {
  const { db, employee, other } = fixture();
  const all = collectAttendanceExport(db, { fromDate: '2026-12-01', toDate: '2026-12-02', employees: employeesOf(employee, other), lang: 'ar' });
  assert.equal(all.length, 3);
  const one = collectAttendanceExport(db, { fromDate: '2026-12-01', toDate: '2026-12-02', employeeIds: [employee.id], employees: employeesOf(employee, other), lang: 'ar' });
  assert.deepEqual(one.map(row => row.employeeId), [employee.id, employee.id]);
  const none = collectAttendanceExport(db, { fromDate: '2026-12-05', toDate: '2026-12-06', employees: employeesOf(employee), lang: 'ar' });
  assert.equal(none.length, 0);
});

test('rejects a backwards period, a missing date and a very long span', () => {
  const { db, employee } = fixture();
  const employees = employeesOf(employee);
  assert.throws(() => collectAttendanceExport(db, { fromDate: '2026-12-05', toDate: '2026-12-01', employees, lang: 'ar' }), AttendanceExportError);
  assert.throws(() => collectAttendanceExport(db, { fromDate: '', toDate: '2026-12-01', employees, lang: 'ar' }), AttendanceExportError);
  assert.throws(() => collectAttendanceExport(db, { fromDate: '2024-01-01', toDate: '2026-12-01', employees, lang: 'ar' }), /one year|سنة واحدة/);
});

test('an unknown employee id is refused instead of silently ignored', () => {
  const { db, employee } = fixture();
  assert.throws(
    () => collectAttendanceExport(db, { fromDate: '2026-12-01', toDate: '2026-12-02', employeeIds: ['missing'], employees: employeesOf(employee), lang: 'ar' }),
    /Employee not found/,
  );
});

test('the summary groups by employee and totals the columns', () => {
  const { db, employee, other } = fixture();
  const rows = collectAttendanceExport(db, { fromDate: '2026-12-01', toDate: '2026-12-02', employees: employeesOf(employee, other), lang: 'en', branchName: () => 'Ohud' });
  const summary = summarizeAttendance(rows, 'en');
  assert.equal(summary.length, 2);
  const first = summary.find(row => row.employeeId === employee.id);
  assert.equal(first.records, 2);
  assert.equal(first.present, 2);
  assert.equal(first.lateMinutes, 25);
  assert.equal(first.scheduledHours, 18);
  assert.equal(Number(first.workedHours.toFixed(2)), 17.58);
  assert.equal(summary.reduce((total, row) => total + row.records, 0), 3);
  assert.equal(summary.reduce((total, row) => total + row.absent, 0), 1);
});

test('the workbook carries both sheets, a frozen header and the company title', async () => {
  const { db, employee, other } = fixture();
  const rows = collectAttendanceExport(db, { fromDate: '2026-12-01', toDate: '2026-12-02', employees: employeesOf(employee, other), lang: 'ar', branchName: () => 'أحد رفيدة' });
  const buffer = await attendanceExportWorkbook(rows, { fromDate: '2026-12-01', toDate: '2026-12-02', lang: 'ar', company: { nameAr: 'شركة الاختبار' } });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['السجلات', 'الملخص']);
  for (const sheet of workbook.worksheets) assert.equal(sheet.views[0].rightToLeft, true);
  const detail = workbook.worksheets[0];
  assert.match(String(detail.getRow(1).getCell(1).value), /شركة الاختبار/);
  assert.equal(String(detail.getRow(1).getCell(1).value).includes('2026-12-01'), true);
  assert.deepEqual(detail.views[0].state, 'frozen');
  assert.equal(detail.getRow(3).getCell(1).value, 'التاريخ');
  assert.equal(detail.views[0].ySplit, 3);
  assert.equal(detail.columnCount, 15);
  assert.equal(detail.rowCount, 6);
  const english = await attendanceExportWorkbook(rows, { fromDate: '2026-12-01', toDate: '2026-12-02', lang: 'en', company: { nameAr: 'شركة الاختبار' } });
  const englishBook = new ExcelJS.Workbook();
  await englishBook.xlsx.load(english);
  assert.notEqual(englishBook.worksheets[0].views[0].rightToLeft, true);
  assert.equal(englishBook.worksheets[0].getRow(3).getCell(1).value, 'Date');
});

test('the file name names the period', () => {
  assert.equal(attendanceExportFilename('2026-12-01', '2026-12-14'), 'attendance-2026-12-01-2026-12-14.xlsx');
});
