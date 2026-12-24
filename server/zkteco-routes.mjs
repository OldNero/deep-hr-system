// Administrator-only HTTP surface for the read-only ZKTeco module.
// Every handler is synchronous except the device reads; no device write exists.
import { randomUUID } from 'node:crypto';
import { readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { getSetting, setSetting } from './db.mjs';
import { readDeviceInfo, readPunches, normaliseZktecoSettings, ZKTECO_DEFAULTS } from './zkteco-client.mjs';
import { decodeDeviceName } from './zkteco-arabic.mjs';
import { syncZkteco } from './zkteco-sync.mjs';
import { computeDailyReport, summarise, dayCounts, localDateOf, addDays } from './zkteco-attendance.mjs';
import { updateRecord } from './business.mjs';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const weekday = z.number().int().min(0).max(6);
const settingsSchema = z.object({
  ip: z.string().trim().min(1).max(64).regex(/^[0-9A-Za-z.:-]+$/, 'IP address or host name'),
  port: z.coerce.number().int().min(1).max(65535),
  commKey: z.coerce.number().int().min(0).max(999999),
  timeoutMs: z.coerce.number().int().min(1000).max(60000),
  inport: z.coerce.number().int().min(1).max(65535),
  autoSyncTimes: z.array(z.string().regex(timePattern)).max(6),
  livePollSeconds: z.coerce.number().int().min(5).max(120),
  duplicateMinutes: z.coerce.number().int().min(0).max(60),
  defaultShiftStart: z.string().regex(timePattern),
  defaultShiftEnd: z.string().regex(timePattern),
  defaultGraceMinutes: z.coerce.number().int().min(0).max(120),
  defaultEarlyToleranceMinutes: z.coerce.number().int().min(0).max(120),
  defaultWeekendDays: z.array(weekday).max(7),
});

function storedSettings(db) {
  return normaliseZktecoSettings({ ...ZKTECO_DEFAULTS, ...(getSetting(db, 'zktecoSettings', {}) || {}) });
}

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

const ZKT_ZONE = 'Asia/Riyadh';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function parseJson(value, fallback = {}) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function isDate(value) {
  return typeof value === 'string' && datePattern.test(value) && !Number.isNaN(new Date(`${value}T12:00:00+03:00`).getTime());
}

function todayLocal() {
  return localDateOf(new Date().toISOString(), ZKT_ZONE);
}

function localStamp(date, time) {
  const normal = /^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time;
  return `${date}T${normal}+03:00`;
}

function hhmm(minutes) {
  if (minutes == null) return '';
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function listEmployees(db) {
  const departments = new Map(
    db.prepare('SELECT id,data FROM departments').all().map((row) => [row.id, parseJson(row.data).nameAr || parseJson(row.data).nameEn || '']),
  );
  return db
    .prepare('SELECT id,data FROM employees')
    .all()
    .map((row) => {
      const data = parseJson(row.data);
      const acNo = String(data.zktecoId ?? data.zktecoAcNo ?? '').trim();
      if (!acNo) return null;
      return {
        id: row.id,
        acNo,
        name: data.nameAr || data.nameEn || acNo,
        department: data.departmentId ? departments.get(data.departmentId) || '' : '',
        shiftId: data.zktecoShiftId || data.shiftId || null,
        active: !['inactive', 'terminated', 'archived'].includes(data.status),
      };
    })
    .filter(Boolean);
}

function listShifts(db) {
  return db.prepare('SELECT id,data FROM shifts').all().map((row) => ({ id: row.id, ...parseJson(row.data) }));
}

function listAssignments(db) {
  return db.prepare('SELECT id,data FROM shift_assignments').all().map((row) => ({ id: row.id, ...parseJson(row.data) }));
}

function punchesBetween(db, from, to) {
  return db
    .prepare('SELECT id,ac_no,punch_time,source,note,kind FROM raw_punches WHERE substr(punch_time,1,10) BETWEEN ? AND ? ORDER BY punch_time')
    .all(from, to);
}

function overridesBetween(db, from, to) {
  return db
    .prepare('SELECT id,ac_no,work_date,status,note FROM daily_overrides WHERE work_date BETWEEN ? AND ? ORDER BY work_date')
    .all(from, to)
    .map((row) => ({ id: row.id, acNo: row.ac_no, date: row.work_date, status: row.status, note: row.note }));
}

function buildReport(db, params = {}) {
  const to = params.to || params.from || todayLocal();
  const from = params.from || to;
  if (!isDate(from) || !isDate(to)) fail('Invalid date range / نطاق تواريخ غير صالح', 400);
  if (from > to) fail('The start date must be on or before the end date / تاريخ البداية يجب أن يسبق تاريخ النهاية', 400);
  const stored = storedSettings(db);
  const settings = {
    startTime: stored.defaultShiftStart,
    endTime: stored.defaultShiftEnd,
    graceMinutes: stored.defaultGraceMinutes,
    earlyToleranceMinutes: stored.defaultEarlyToleranceMinutes,
    weekendDays: stored.defaultWeekendDays,
    duplicateMinutes: stored.duplicateMinutes,
  };
  const employees = listEmployees(db).filter((employee) => employee.active);
  const punches = punchesBetween(db, from, to).map((row) => ({ acNo: row.ac_no, at: row.punch_time, kind: row.kind || null }));
  for (const acNo of new Set(punches.map((punch) => punch.acNo))) {
    if (!employees.some((employee) => employee.acNo === acNo)) {
      employees.push({ id: null, acNo, name: `غير مربوط / Unmapped ${acNo}`, department: '', shiftId: null, active: true });
    }
  }
  const rows = computeDailyReport({
    punches,
    employees,
    shifts: listShifts(db),
    assignments: listAssignments(db),
    overrides: overridesBetween(db, from, to),
    settings,
    from,
    to,
    timeZone: ZKT_ZONE,
  });
  const statuses = String(params.status || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const filtered = rows.filter(
    (row) =>
      (!params.acNo || row.acNo === String(params.acNo)) &&
      (!params.department || row.department === String(params.department)) &&
      (!statuses.length || statuses.includes(row.status)),
  );
  return {
    from,
    to,
    rows: filtered,
    summary: summarise(filtered),
    counts: dayCounts(rows.filter((row) => row.date === to)),
    totalRows: rows.length,
  };
}

const STATUS_LABELS = {
  present: { ar: 'حاضر', en: 'Present' },
  late: { ar: 'متأخر', en: 'Late' },
  early_leave: { ar: 'انصراف مبكر', en: 'Early leave' },
  missing_check_in: { ar: 'بصمة خروج فقط', en: 'Missing check-in' },
  missing_check_out: { ar: 'بصمة دخول فقط', en: 'Missing check-out' },
  absent: { ar: 'غائب', en: 'Absent' },
  weekend: { ar: 'عطلة أسبوعية', en: 'Weekly off' },
  leave: { ar: 'إجازة معتمدة', en: 'Approved leave' },
  excused: { ar: 'غياب بعذر', en: 'Excused absence' },
  holiday: { ar: 'عطلة', en: 'Holiday' },
};
const WEEKDAY_LABELS = {
  ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

function exportColumns(lang) {
  const ar = lang === 'ar';
  return [
    { key: 'date', label: ar ? 'التاريخ' : 'Date', width: 12 },
    { key: 'weekday', label: ar ? 'اليوم' : 'Day', width: 10 },
    { key: 'acNo', label: ar ? 'الرقم' : 'Employee no.', width: 10 },
    { key: 'name', label: ar ? 'الاسم' : 'Name', width: 24 },
    { key: 'department', label: ar ? 'القسم' : 'Department', width: 18 },
    { key: 'shiftName', label: ar ? 'الوردية' : 'Shift', width: 18 },
    { key: 'clockIn', label: ar ? 'الدخول' : 'Clock in', width: 10 },
    { key: 'clockOut', label: ar ? 'الخروج' : 'Clock out', width: 10 },
    { key: 'lateMinutes', label: ar ? 'دقائق التأخير' : 'Late minutes', width: 12 },
    { key: 'earlyMinutes', label: ar ? 'دقائق الانصراف المبكر' : 'Early minutes', width: 12 },
    { key: 'workedHours', label: ar ? 'ساعات العمل' : 'Worked hours', width: 10 },
    { key: 'status', label: ar ? 'الحالة' : 'Status', width: 16 },
    { key: 'note', label: ar ? 'ملاحظة' : 'Note', width: 18 },
  ];
}

function exportRow(row, lang) {
  return {
    date: row.date,
    weekday: WEEKDAY_LABELS[lang === 'ar' ? 'ar' : 'en'][row.weekday] || '',
    acNo: row.acNo,
    name: row.name,
    department: row.department || '',
    shiftName: row.shiftName || '',
    clockIn: hhmm(row.clockInMinutes),
    clockOut: hhmm(row.clockOutMinutes),
    lateMinutes: row.lateMinutes ?? 0,
    earlyMinutes: row.earlyMinutes ?? 0,
    workedHours: row.workedHours ?? 0,
    status: STATUS_LABELS[row.status]?.[lang === 'ar' ? 'ar' : 'en'] || row.status,
    note: row.override?.note || '',
  };
}

function toCsv(report, lang) {
  const columns = exportColumns(lang);
  const escape = (value) => {
    const text = value == null ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [columns.map((column) => escape(column.label)).join(',')];
  for (const row of report.rows) {
    const item = exportRow(row, lang);
    lines.push(columns.map((column) => escape(item[column.key])).join(','));
  }
  return `\ufeff${lines.join('\r\n')}`;
}

async function toXlsx(report, lang) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Deep HR';
  workbook.created = new Date();
  const ar = lang === 'ar';
  const usedNames = new Set();
  const sheetName = (name) => {
    let base = String(name || (ar ? 'موظف' : 'Employee'))
      .replace(/[\[\]:*?\/\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^'+|'+$/g, '');
    if (!base) base = ar ? 'موظف' : 'Employee';
    base = base.slice(0, 31);
    let candidate = base;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const tail = ` (${suffix++})`;
      candidate = `${base.slice(0, 31 - tail.length).trim()}${tail}`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };
  const addAttendanceSheet = (rows, title) => {
    const sheet = workbook.addWorksheet(sheetName(title), {
      views: [{ rightToLeft: ar, state: 'frozen', ySplit: 1 }],
    });
    sheet.columns = exportColumns(lang).map((column) => ({ header: column.label, key: column.key, width: column.width }));
    for (const row of rows) sheet.addRow(exportRow(row, lang));
    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: 'FF0E0E10' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD4AF37' } };
    header.alignment = { vertical: 'middle', horizontal: 'center' };
    return sheet;
  };
  const byEmployee = new Map();
  for (const row of report.rows) {
    const key = row.employeeId || `ac:${row.acNo}`;
    if (!byEmployee.has(key)) byEmployee.set(key, []);
    byEmployee.get(key).push(row);
  }
  for (const rows of byEmployee.values()) {
    const first = rows[0];
    addAttendanceSheet(rows, first.name || first.acNo);
  }

  const summary = workbook.addWorksheet(sheetName(ar ? 'الملخص' : 'Summary'), { views: [{ rightToLeft: ar }] });
  summary.columns = [
    { header: ar ? 'الرقم' : 'Employee no.', key: 'acNo', width: 12 },
    { header: ar ? 'الاسم' : 'Name', key: 'name', width: 24 },
    { header: ar ? 'أيام العمل' : 'Workdays', key: 'workdays', width: 10 },
    { header: ar ? 'أيام الحضور' : 'Present days', key: 'presentDays', width: 10 },
    { header: ar ? 'دقائق التأخير' : 'Late minutes', key: 'lateMinutes', width: 12 },
    { header: ar ? 'دقائق الانصراف المبكر' : 'Early minutes', key: 'earlyMinutes', width: 12 },
    { header: ar ? 'البصمات الناقصة' : 'Missing punches', key: 'missingPunches', width: 12 },
    { header: ar ? 'أيام الغياب' : 'Absent days', key: 'absentDays', width: 10 },
    { header: ar ? 'ساعات العمل' : 'Worked hours', key: 'workedHours', width: 10 },
  ];
  for (const item of report.summary) summary.addRow(item);
  summary.getRow(1).font = { bold: true };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

const punchSchema = z.object({
  acNo: z.string().trim().min(1).max(32).regex(/^[0-9A-Za-z_-]+$/, 'Invalid employee number'),
  date: z.string(),
  time: z.string().regex(timePattern),
  kind: z.enum(['in', 'out']),
  note: z.string().trim().min(3).max(500),
});

const overrideSchema = z.object({
  acNo: z.string().trim().min(1).max(32).regex(/^[0-9A-Za-z_-]+$/, 'Invalid employee number'),
  date: z.string(),
  status: z.enum(['leave', 'excused', 'holiday']),
  note: z.string().trim().min(3).max(500),
});

function adminOnly(user) {
  if (user?.role !== 'administrator') {
    const error = new Error('Administrator access is required / يلزم حساب مدير النظام');
    error.status = 403;
    throw error;
  }
}

/** Pull the terminal log into raw_punches. Shared by the HTTP route and the scheduler. */
export async function pullZkteco(db, { audit } = {}) {
  const settings = storedSettings(db);
  const result = await syncZkteco({
    db,
    ip: settings.ip,
    port: settings.port,
    sinceDays: 60,
    audit,
    fetchPunches: () => readPunches(settings),
  });
  audit?.({ action: 'zkteco.synced', entity: 'attendance', details: { ip: settings.ip, created: result.created, refreshed: result.refreshed, fetched: result.fetchedPunches } });
  return result;
}

export async function handleZkteco({ db, user, method, path: pathname, url, body, audit }) {
  if (!pathname.startsWith('/api/zkteco')) return null;
  // The global write gate already limits writes to administrators; reads are
  // restricted here because device data is an administrative surface.
  adminOnly(user);

  if (pathname === '/api/zkteco/settings' && method === 'GET') {
    return { data: { settings: storedSettings(db) } };
  }

  if (pathname === '/api/zkteco/settings' && method === 'PUT') {
    const current = storedSettings(db);
    const merged = { ...current, ...(body && typeof body === 'object' ? body : {}) };
    const input = settingsSchema.parse(merged);
    const next = normaliseZktecoSettings(input);
    setSetting(db, 'zktecoSettings', next);
    audit({ action: 'zkteco.settings-updated', entity: 'settings', recordId: 'zktecoSettings', before: current, after: next });
    return { data: { settings: next } };
  }

  if (pathname === '/api/zkteco/device' && method === 'GET') {
    const settings = storedSettings(db);
    try {
      const info = await readDeviceInfo(settings);
      return { data: info };
    } catch (error) {
      // Offline is a normal state: the page shows the badge and the reason
      // instead of failing the whole dashboard.
      return { data: { connected: false, ip: settings.ip, port: settings.port, model: 'ZKTeco MB20-VL', error: error.message, serverTime: new Date().toISOString() } };
    }
  }

  if (pathname === '/api/zkteco/sync' && method === 'POST') {
    const settings = storedSettings(db);
    try {
      const result = await pullZkteco(db, { audit });
      return { data: { ...result, settings: { ip: settings.ip, port: settings.port } } };
    } catch (error) {
      // The device being offline or busy is a normal, retryable state — return
      // the reason instead of the generic 500 the UI would otherwise show.
      audit({ action: 'zkteco.sync-failed', entity: 'attendance', details: { message: error.message } });
      return { status: 503, data: { error: `Device sync failed / تعذرت المزامنة مع الجهاز: ${error.message}` } };
    }
  }

  if (pathname === '/api/zkteco/backup' && method === 'GET') {
    // VACUUM INTO produces a consistent snapshot without closing the live connection.
    const target = join(tmpdir(), `attendance-${Date.now()}.db`);
    try {
      db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
      const buffer = readFileSync(target);
      audit({ action: 'zkteco.backup-created', entity: 'attendance', details: { bytes: buffer.length } });
      return {
        data: buffer,
        headers: {
          'Content-Type': 'application/vnd.sqlite3',
          'Content-Disposition': `attachment; filename="attendance-${todayLocal()}.db"`,
        },
        raw: true,
      };
    } finally {
      try { unlinkSync(target); } catch { /* already gone */ }
    }
  }

  if (pathname === '/api/zkteco/report' && method === 'GET') {
    const query = url?.searchParams || new URLSearchParams();
    return { data: buildReport(db, Object.fromEntries(query)) };
  }

  if (pathname === '/api/zkteco/report/export' && method === 'GET') {
    const query = url?.searchParams || new URLSearchParams();
    const lang = query.get('lang') === 'en' ? 'en' : 'ar';
    const format = query.get('format') === 'xlsx' ? 'xlsx' : 'csv';
    const report = buildReport(db, Object.fromEntries(query));
    const baseName = `attendance-${report.from}-${report.to}.${format}`;
    audit({ action: 'zkteco.report-exported', entity: 'attendance', details: { from: report.from, to: report.to, format, rows: report.rows.length, lang } });
    if (format === 'xlsx') {
      const buffer = await toXlsx(report, lang);
      return {
        data: buffer,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}"`,
        },
        raw: true,
      };
    }
    return {
      data: toCsv(report, lang),
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${baseName}"`,
      },
      raw: true,
    };
  }

  if (pathname === '/api/zkteco/punches' && method === 'GET') {
    const query = url?.searchParams || new URLSearchParams();
    const from = query.get('from') || '0000-01-01';
    const to = query.get('to') || '9999-12-31';
    const rows = punchesBetween(db, from, to);
    const names = new Map(listEmployees(db).map((employee) => [employee.acNo, employee.name]));
    const acNo = query.get('acNo');
    const source = query.get('source');
    const limit = Math.min(Math.max(Number(query.get('limit')) || 200, 1), 1000);
    const punches = rows
      .filter((row) => (!acNo || row.ac_no === acNo) && (!source || row.source === source))
      .slice(-limit)
      .map((row) => ({
        id: row.id,
        acNo: row.ac_no,
        name: names.get(row.ac_no) || '',
        punchTime: row.punch_time,
        source: row.source,
        note: row.note,
        kind: row.kind || null,
      }));
    return { data: { punches } };
  }

  if (pathname === '/api/zkteco/punches' && method === 'POST') {
    const input = punchSchema.parse(body || {});
    if (!isDate(input.date)) fail('Invalid punch date / تاريخ البصمة غير صالح', 400);
    const id = randomUUID();
    const punchTime = localStamp(input.date, input.time);
    try {
      db.prepare("INSERT INTO raw_punches(id,ac_no,punch_time,source,note,kind,created_at) VALUES(?,?,?,?,?,?,?)").run(id, input.acNo, punchTime, 'manual', input.note, input.kind, new Date().toISOString());
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) fail('Punch already exists / البصمة مسجلة مسبقاً', 409);
      throw error;
    }
    audit({ action: 'zkteco.manual-punch-added', entity: 'attendance', recordId: id, after: { acNo: input.acNo, punchTime, kind: input.kind, note: input.note } });
    return { data: { punch: { id, acNo: input.acNo, punchTime, source: 'manual', kind: input.kind, note: input.note } }, status: 201 };
  }

  const punchMatch = pathname.match(/^\/api\/zkteco\/punches\/([^/]+)$/);
  if (punchMatch && method === 'DELETE') {
    const id = decodeURIComponent(punchMatch[1]);
    const row = db.prepare('SELECT * FROM raw_punches WHERE id=?').get(id);
    if (!row) fail('Punch not found / البصمة غير موجودة', 404);
    if (row.source !== 'manual') fail('Only manual punches can be deleted / يمكن حذف البصمات اليدوية فقط', 403);
    db.prepare('DELETE FROM raw_punches WHERE id=?').run(id);
    audit({ action: 'zkteco.manual-punch-deleted', entity: 'attendance', recordId: id, before: { acNo: row.ac_no, punchTime: row.punch_time, note: row.note } });
    return { data: { id, deleted: true } };
  }

  if (pathname === '/api/zkteco/overrides' && method === 'GET') {
    const query = url?.searchParams || new URLSearchParams();
    const from = query.get('from') || '0000-01-01';
    const to = query.get('to') || '9999-12-31';
    const names = new Map(listEmployees(db).map((employee) => [employee.acNo, employee.name]));
    const overrides = overridesBetween(db, from, to).map((row) => ({ ...row, name: names.get(row.acNo) || '' }));
    return { data: { overrides } };
  }

  if (pathname === '/api/zkteco/overrides' && method === 'POST') {
    const input = overrideSchema.parse(body || {});
    if (!isDate(input.date)) fail('Invalid override date / تاريخ التجاوز غير صالح', 400);
    const overrideId = randomUUID();
    db.prepare(
      'INSERT INTO daily_overrides(id,ac_no,work_date,status,note,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(ac_no,work_date) DO UPDATE SET status=excluded.status, note=excluded.note',
    ).run(overrideId, input.acNo, input.date, input.status, input.note, new Date().toISOString());
    const row = db.prepare('SELECT id,ac_no,work_date,status,note FROM daily_overrides WHERE ac_no=? AND work_date=?').get(input.acNo, input.date);
    audit({ action: 'zkteco.override-saved', entity: 'attendance', recordId: row.id, after: input });
    return { data: { override: { id: row.id, acNo: row.ac_no, date: row.work_date, status: row.status, note: row.note } }, status: 201 };
  }

  const overrideMatch = pathname.match(/^\/api\/zkteco\/overrides\/([^/]+)$/);
  if (overrideMatch && method === 'DELETE') {
    const id = decodeURIComponent(overrideMatch[1]);
    const row = db.prepare('SELECT * FROM daily_overrides WHERE id=?').get(id);
    if (!row) fail('Override not found / التجاوز غير موجود', 404);
    db.prepare('DELETE FROM daily_overrides WHERE id=?').run(id);
    audit({ action: 'zkteco.override-deleted', entity: 'attendance', recordId: id, before: row });
    return { data: { id, deleted: true } };
  }

  if (pathname === '/api/zkteco/employees' && method === 'GET') {
    const settings = storedSettings(db);
    const employees = listEmployees(db)
      .filter((employee) => employee.active)
      .map((employee) => ({
      id: employee.id,
      name: employee.name,
      department: employee.department || '',
      acNo: employee.acNo || '',
      // `listEmployees` already resolves the legacy zktecoAcNo fallback, so expose the
      // resolved badge as the link value the UI compares against device users.
      zktecoId: employee.acNo || '',
    }));
    let device = { connected: false, users: [], error: null };
    try {
      const info = await readDeviceInfo(settings);
      const mapped = new Map(employees.filter((employee) => employee.zktecoId).map((employee) => [employee.zktecoId, employee]));
      device = {
        connected: true,
        error: info.usersError || null,
        users: (info.usersSample || []).map((user) => ({
          uid: user.uid,
          acNo: user.acNo,
          name: user.name,
          nameAr: decodeDeviceName(user.name),
          role: user.role,
          localEmployeeId: mapped.get(user.acNo)?.id || null,
          localName: mapped.get(user.acNo)?.name || null,
        })),
      };
    } catch (error) {
      device.error = error.message;
    }
    return { data: { employees, device } };
  }

  if (pathname === '/api/zkteco/employees/map' && method === 'POST') {
    const employeeId = String(body?.employeeId || '');
    const acNo = String(body?.acNo ?? '').trim();
    const row = db.prepare('SELECT data,version FROM employees WHERE id=?').get(employeeId);
    if (!row) fail('الموظف غير موجود / Employee not found', 404);
    if (acNo && !/^\d{1,10}$/.test(acNo)) fail('رقم المستخدم غير صالح / Invalid device user number', 400);
    // One employee per badge: detach the previous holder before assigning this badge.
    if (acNo) {
      for (const candidate of db.prepare('SELECT id,data,version FROM employees').all()) {
        const data = parseJson(candidate.data);
        if (candidate.id !== employeeId && String(data.zktecoId || '') === acNo) {
          updateRecord(db, 'employees', candidate.id, { version: candidate.version, zktecoId: '' }, { audit });
        }
      }
    }
    const employee = updateRecord(db, 'employees', employeeId, { version: row.version, zktecoId: acNo || '' }, { audit });
    return { data: { employee: { id: employee.id, acNo: employee.zktecoId || '' } } };
  }

  return null;
}
