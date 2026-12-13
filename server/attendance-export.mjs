import ExcelJS from 'exceljs';

// Attendance export: one row per attendance record inside the chosen period,
// limited to the employees the caller picked (or everyone they may see).
// The workbook carries a per-employee summary sheet next to the detail sheet.

const STATUS = {
  present: ['حاضر', 'Present'],
  late: ['متأخر', 'Late'],
  absent: ['غائب', 'Absent'],
  excused: ['عذر مسجل', 'Reported excuse'],
  missing_punch: ['بصمة ناقصة', 'Missing punch'],
  exception: ['استثناء للمراجعة', 'Exception'],
  pending_manual: ['بانتظار التسجيل اليدوي', 'Awaiting manual entry'],
};

const METHOD = {
  fingerprint: ['بصمة', 'Fingerprint'],
  whatsapp: ['واتساب', 'WhatsApp'],
  manual: ['إدخال يدوي', 'Manual entry'],
  import: ['استيراد', 'Import'],
  sheet: ['ورقة دوام', 'Timesheet'],
};

export class AttendanceExportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const fail = (message, status) => {
  throw new AttendanceExportError(message, status);
};

const DAY_NAMES = {
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

/** Local Riyadh clock time for an ISO instant, or empty when the punch is missing. */
export function clockTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

/**
 * Collects the export rows. Pure apart from reading the database, so the route
 * and the tests share exactly the same filtering.
 */
export function collectAttendanceExport(db, { fromDate, toDate, employeeIds, employees, lang = 'ar', branchName = () => '' } = {}) {
  if (!fromDate || !toDate) fail('اختر فترة التصدير / Choose the export period');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate) || fromDate > toDate) {
    fail('فترة غير صالحة / Invalid period');
  }
  const span = (Date.parse(toDate) - Date.parse(fromDate)) / 86400000;
  if (!Number.isFinite(span) || span > 366) fail('أقصى فترة للتصدير سنة واحدة / The export period is limited to one year');

  const wanted = employeeIds && employeeIds.length ? new Set(employeeIds) : null;
  const byId = new Map((employees || []).map(employee => [employee.id, employee]));
  if (wanted) {
    const missing = [...wanted].filter(id => !byId.has(id));
    if (missing.length) fail('موظف غير موجود أو غير مسموح / Employee not found or not permitted', 404);
  }

  const index = lang === 'en' ? 1 : 0;
  const rows = [];
  for (const record of db.prepare('SELECT data FROM attendance').all()) {
    const item = JSON.parse(String(record.data));
    const workDate = String(item.workDate || '').slice(0, 10);
    if (!workDate || workDate < fromDate || workDate > toDate) continue;
    if (wanted && !wanted.has(item.employeeId)) continue;
    const employee = byId.get(item.employeeId);
    if (!employee) continue;
    const day = new Date(workDate + 'T00:00:00Z').getUTCDay();
    const status = STATUS[String(item.status || '')] || [String(item.status || ''), String(item.status || '')];
    const method = METHOD[String(item.attendanceMethod || item.source || '')] || [String(item.attendanceMethod || item.source || ''), String(item.attendanceMethod || item.source || '')];
    const scheduled = Number(item.scheduledMinutes || 0);
    const worked = Number(item.workedMinutes || 0);
    rows.push({
      workDate,
      dayOfWeek: DAY_NAMES[lang === 'en' ? 'en' : 'ar'][day],
      employeeId: item.employeeId,
      employeeName: (lang === 'en' ? employee.nameEn || employee.nameAr : employee.nameAr || employee.nameEn) || '',
      iqamaNumber: employee.iqamaNumber || '',
      branch: branchName(employee.branchId) || '',
      checkIn: clockTime(item.checkIn),
      checkOut: clockTime(item.checkOut),
      status: status[index],
      lateMinutes: Number(item.policyLateMinutes ?? item.lateMinutes ?? 0) || 0,
      earlyMinutes: Number(item.earlyDepartureMinutes || 0) || 0,
      scheduledHours: scheduled / 60,
      workedHours: worked / 60,
      varianceHours: (worked - scheduled) / 60,
      method: method[index],
      note: String(item.reason || '').slice(0, 200),
      source: item.deductionId ? 'violation' : '',
    });
  }
  rows.sort((a, b) => a.workDate.localeCompare(b.workDate) || a.employeeName.localeCompare(b.employeeName, lang === 'en' ? 'en' : 'ar'));
  return rows;
}

/** Per-employee totals for the summary sheet. */
export function summarizeAttendance(rows, lang = 'ar') {
  const index = lang === 'en' ? 1 : 0;
  const byEmployee = new Map();
  for (const row of rows) {
    const entry = byEmployee.get(row.employeeId) || {
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      iqamaNumber: row.iqamaNumber,
      branch: row.branch,
      scheduledHours: 0,
      workedHours: 0,
      lateMinutes: 0,
      earlyMinutes: 0,
      present: 0,
      absent: 0,
      excused: 0,
      missingPunch: 0,
      exception: 0,
      records: 0,
    };
    entry.records += 1;
    entry.scheduledHours += row.scheduledHours;
    entry.workedHours += row.workedHours;
    entry.lateMinutes += row.lateMinutes;
    entry.earlyMinutes += row.earlyMinutes;
    const status = row.status;
    if (status === STATUS.present[index] || status === STATUS.late[index]) entry.present += 1;
    else if (status === STATUS.absent[index]) entry.absent += 1;
    else if (status === STATUS.excused[index]) entry.excused += 1;
    else if (status === STATUS.missing_punch[index]) entry.missingPunch += 1;
    else entry.exception += 1;
    byEmployee.set(row.employeeId, entry);
  }
  return [...byEmployee.values()].sort((a, b) => a.employeeName.localeCompare(b.employeeName, lang === 'en' ? 'en' : 'ar'));
}

export async function attendanceExportWorkbook(rows, { fromDate, toDate, lang = 'ar', company = {} } = {}) {
  const index = lang === 'en' ? 1 : 0;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Deep HR';
  workbook.created = new Date();

  const heading = [
    ['التاريخ', 'Date'],
    ['اليوم', 'Day'],
    ['الموظف', 'Employee'],
    ['رقم الهوية / الإقامة', 'Identity / iqama'],
    ['الفرع', 'Branch'],
    ['الحضور', 'Check-in'],
    ['الانصراف', 'Check-out'],
    ['الحالة', 'Status'],
    ['دقائق التأخير', 'Late minutes'],
    ['دقائق المغادرة المبكرة', 'Early minutes'],
    ['ساعات مقررة', 'Scheduled hours'],
    ['ساعات العمل', 'Worked hours'],
    ['الفرق', 'Variance'],
    ['المصدر', 'Source'],
    ['ملاحظات', 'Note'],
  ].map(pair => pair[index]);

  const detail = workbook.addWorksheet(index ? 'Records' : 'السجلات', {
    views: [{ rightToLeft: index === 0, state: 'frozen', xSplit: 0, ySplit: 3 }],
  });
  detail.columns = [
    { width: 12 }, { width: 11 }, { width: 28 }, { width: 16 }, { width: 18 },
    { width: 9 }, { width: 9 }, { width: 12 }, { width: 12 }, { width: 14 },
    { width: 11 }, { width: 11 }, { width: 10 }, { width: 12 }, { width: 30 },
  ];

  const title = index ? `Attendance export ${fromDate} → ${toDate}` : `تصدير سجلات الحضور ${fromDate} ← ${toDate}`;
  detail.mergeCells(1, 1, 1, heading.length);
  detail.getCell(1, 1).value = `${company.nameAr || company.nameEn || ''}`.trim() ? `${company.nameAr || company.nameEn} — ${title}` : title;
  detail.getCell(1, 1).font = { bold: true, size: 14 };
  detail.getCell(1, 1).alignment = { horizontal: 'center' };
  detail.getRow(2).height = 6;
  detail.getRow(3).values = heading;
  detail.getRow(3).font = { bold: true };
  detail.getRow(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  detail.getRow(3).alignment = { horizontal: 'center' };
  detail.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: heading.length } };

  for (const row of rows) {
    const added = detail.addRow([
      row.workDate,
      row.dayOfWeek,
      row.employeeName,
      row.iqamaNumber,
      row.branch,
      row.checkIn,
      row.checkOut,
      row.status,
      row.lateMinutes || null,
      row.earlyMinutes || null,
      Number(row.scheduledHours.toFixed(2)),
      Number(row.workedHours.toFixed(2)),
      Number(row.varianceHours.toFixed(2)),
      row.method,
      row.note,
    ]);
    added.getCell(13).numFmt = '+0.00;-0.00;0.00';
  }

  const summary = summarizeAttendance(rows, lang);
  const sheet = workbook.addWorksheet(index ? 'Summary' : 'الملخص', {
    views: [{ rightToLeft: index === 0, state: 'frozen', xSplit: 0, ySplit: 2 }],
  });
  sheet.columns = [
    { width: 28 }, { width: 16 }, { width: 18 }, { width: 9 }, { width: 9 },
    { width: 9 }, { width: 9 }, { width: 9 }, { width: 13 }, { width: 13 },
    { width: 12 }, { width: 14 },
  ];
  sheet.addRow(index
    ? ['Employee', 'Identity / iqama', 'Branch', 'Records', 'Present', 'Absent', 'Excused', 'Missing a punch', 'Late minutes', 'Early minutes', 'Scheduled hours', 'Worked hours']
    : ['الموظف', 'رقم الهوية / الإقامة', 'الفرع', 'السجلات', 'حضور', 'غياب', 'أعذار', 'بصمة ناقصة', 'دقائق التأخير', 'المغادرة المبكرة', 'ساعات مقررة', 'ساعات العمل']);
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  for (const entry of summary) {
    sheet.addRow([
      entry.employeeName,
      entry.iqamaNumber,
      entry.branch,
      entry.records,
      entry.present,
      entry.absent,
      entry.excused,
      entry.missingPunch,
      entry.lateMinutes || null,
      entry.earlyMinutes || null,
      Number(entry.scheduledHours.toFixed(2)),
      Number(entry.workedHours.toFixed(2)),
    ]);
  }
  const totalRow = index
    ? ['', '', 'Total', summary.reduce((sum, entry) => sum + entry.records, 0), summary.reduce((sum, entry) => sum + entry.present, 0), summary.reduce((sum, entry) => sum + entry.absent, 0), summary.reduce((sum, entry) => sum + entry.excused, 0), summary.reduce((sum, entry) => sum + entry.missingPunch, 0), summary.reduce((sum, entry) => sum + entry.lateMinutes, 0), summary.reduce((sum, entry) => sum + entry.earlyMinutes, 0), Number(summary.reduce((sum, entry) => sum + entry.scheduledHours, 0).toFixed(2)), Number(summary.reduce((sum, entry) => sum + entry.workedHours, 0).toFixed(2))]
    : ['', '', 'الإجمالي', summary.reduce((sum, entry) => sum + entry.records, 0), summary.reduce((sum, entry) => sum + entry.present, 0), summary.reduce((sum, entry) => sum + entry.absent, 0), summary.reduce((sum, entry) => sum + entry.excused, 0), summary.reduce((sum, entry) => sum + entry.missingPunch, 0), summary.reduce((sum, entry) => sum + entry.lateMinutes, 0), summary.reduce((sum, entry) => sum + entry.earlyMinutes, 0), Number(summary.reduce((sum, entry) => sum + entry.scheduledHours, 0).toFixed(2)), Number(summary.reduce((sum, entry) => sum + entry.workedHours, 0).toFixed(2))];
  const totals = sheet.addRow(totalRow);
  totals.font = { bold: true };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function attendanceExportFilename(fromDate, toDate) {
  return `attendance-${fromDate}-${toDate}.xlsx`;
}

