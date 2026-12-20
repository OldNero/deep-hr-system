// Pulls punches from a ZKTeco terminal and creates daily attendance records.
// Read-only towards the device: it only requests the attendance log.
import { randomUUID } from 'node:crypto';
import { createRecord, listRecords, updateRecord, inTransaction } from './business.mjs';
import { getSetting } from './db.mjs';

const pad = n => String(n).padStart(2, '0');
const dateOnly = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
const minutesOf = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const weekdayOf = date => new Date(date + 'T00:00:00Z').getUTCDay();

// Payroll follows the company cycle (by default the 21st to the 20th), so a settled
// '2026-11' payroll locks 21 Oct–20 Nov — not the whole calendar month of November.
// Locking by `workDate.slice(0, 7)` therefore dropped punches for the open days of a
// partially settled month.
function payrollStartDayOf(db) {
  try {
    const day = Number(getSetting(db, 'payrollRules', {})?.periodStartDay);
    return Number.isInteger(day) && day >= 1 && day <= 28 ? day : 1;
  } catch {
    return 1;
  }
}

// Inverse of the app's periodBounds(): same rules as payrollPeriodForDate() in
// business.mjs, so the sync locks exactly the cycles payroll considers closed.
export function payrollPeriodForDate(workDate, startDayRaw = 1) {
  const startDay = Math.min(Math.max(Number(startDayRaw) || 1, 1), 28);
  const text = String(workDate || '').slice(0, 10);
  if (startDay === 1) return text.slice(0, 7);
  const [year, month, day] = text.split('-').map(Number);
  let nextYear = year, nextMonth = month;
  if (day >= startDay) {
    nextMonth += 1;
    if (nextMonth > 12) { nextMonth = 1; nextYear += 1; }
  }
  return `${nextYear}-${pad(nextMonth)}`;
}

function assignmentActive(assignment, date) {
  if (assignment.status !== 'active') return false;
  if (date < assignment.startDate) return false;
  if (assignment.endDate && date > assignment.endDate) return false;
  if (!(assignment.weekdays || [0, 1, 2, 3, 4, 5, 6]).includes(weekdayOf(date))) return false;
  const weeks = Math.floor(daysBetween(assignment.rotationAnchorDate || assignment.startDate, date) / 7);
  const cycle = assignment.rotationWeeks || 1;
  return weeks >= 0 && weeks % cycle === (assignment.rotationOffset || 0);
}

function shiftEffectiveOn(shift, date) {
  const data = shift?.data || shift;
  if (!data) return true;
  if (data.effectiveFrom && date < data.effectiveFrom) return false;
  if (data.effectiveTo && date > data.effectiveTo) return false;
  return true;
}

function windowsOf(assignment) {
  const snapshot = assignment.shiftSnapshot;
  if (snapshot?.windows?.length) return snapshot.windows;
  return [{ start: assignment.scheduledStart, end: assignment.scheduledEnd, startMinute: 0, endMinute: 0 }];
}

function workDateFor(punchDate, minutes, windows) {
  const first = windows[0];
  if (!first || !Number.isFinite(first.startMinute) || !Number.isFinite(first.endMinute)) return punchDate;
  if (windows.length === 1 && first.endMinute > 1440) {
    // overnight shift: a punch after midnight belongs to the previous work date
    return minutes <= first.endMinute - 1440 + 240 ? addDays(punchDate, -1) : punchDate;
  }
  return punchDate;
}

// A punch far outside the scheduled window is device noise or a stray
// verification, not a real arrival/departure for this shift.
function withinWindow(minutes, windows) {
  const first = windows[0], last = windows.at(-1);
  if (!first || !Number.isFinite(first.startMinute) || !first.endMinute) return true;
  if (last.endMinute > 1440) {
    return minutes >= first.startMinute - 120 || minutes <= last.endMinute - 1440 + 240;
  }
  return minutes >= first.startMinute - 120 && minutes <= last.endMinute + 240;
}

export function aggregateDevicePunches({ punches, employees, assignments, shifts = [], sinceDate, existing = new Set(), lockedPeriods = new Set(), payrollStartDay = 1 }) {
  const byDevice = new Map();
  for (const e of employees) {
    if (e.status !== 'active' || !e.zktecoId) continue;
    byDevice.set(String(e.zktecoId), e);
  }
  const shiftById = new Map((shifts || []).map(shift => [shift.id, shift]));
  const assignedByEmployee = new Map();
  for (const a of assignments) {
    if (a.status !== 'active') continue;
    if (!assignedByEmployee.has(a.employeeId)) assignedByEmployee.set(a.employeeId, []);
    assignedByEmployee.get(a.employeeId).push(a);
  }

  const ignored = { unknownDevice: 0, unassigned: 0, outsideWindow: 0, beforeSince: 0, beforeJoin: 0, afterEnd: 0, duplicatePunch: 0, existing: 0, locked: 0, trashed: 0 };
  const seenPunch = new Set();
  const groups = new Map();

  for (const punch of punches) {
    const employee = byDevice.get(String(punch.deviceUserId));
    if (!employee) { ignored.unknownDevice++; continue; }
    const punchDate = punch.at.slice(0, 10);
    const time = punch.at.slice(11, 16);
    if (punchDate < addDays(sinceDate, -1)) { ignored.beforeSince++; continue; }
    const key = `${punch.deviceUserId}|${punch.at}`;
    if (seenPunch.has(key)) { ignored.duplicatePunch++; continue; }
    seenPunch.add(key);

    const candidates = assignedByEmployee.get(employee.id) || [];
    const sameDay = candidates.find(a => assignmentActive(a, punchDate) && shiftEffectiveOn(shiftById.get(a.shiftId), punchDate));
    const previousDay = candidates.find(a => assignmentActive(a, addDays(punchDate, -1)) && shiftEffectiveOn(shiftById.get(a.shiftId), addDays(punchDate, -1)));
    const assignment = sameDay || previousDay;
    if (!assignment) { if (punchDate < sinceDate) ignored.beforeSince++; else ignored.unassigned++; continue; }
    const windows = windowsOf(assignment);
    const minutes = minutesOf(time);
    if (!withinWindow(minutes, windows)) { ignored.outsideWindow++; continue; }
    const workDate = workDateFor(punchDate, minutes, windows);
    if (!shiftEffectiveOn(shiftById.get(assignment.shiftId), workDate)) { ignored.unassigned++; continue; }

    if (workDate < sinceDate) { ignored.beforeSince++; continue; }
    if (employee.joinDate && workDate < employee.joinDate) { ignored.beforeJoin++; continue; }
    if (employee.endDate && workDate > employee.endDate) { ignored.afterEnd++; continue; }

    const groupKey = `${employee.id}|${workDate}`;
    if (!groups.has(groupKey)) groups.set(groupKey, { employee, assignment, workDate, times: [] });
    groups.get(groupKey).times.push(punch.at);
  }

  const rows = [];
  for (const group of groups.values()) {
    const { employee, assignment, workDate, times } = group;
    const existingKey = `${employee.id}|${workDate}`;
    if (existing.has(existingKey)) { ignored.existing++; continue; }
    if (lockedPeriods.has(payrollPeriodForDate(workDate, payrollStartDay))) { ignored.locked++; continue; }
    times.sort();
    const windows = assignment ? windowsOf(assignment) : [];
    const single = times.length === 1;
    let checkIn = null, checkOut = null;
    if (single) {
      const first = windows[0], last = windows.at(-1);
      const mid = first && last && first.startMinute && last.endMinute ? (first.startMinute + last.endMinute) / 2 : 840;
      if (minutesOf(times[0].slice(11, 16)) < mid) checkIn = times[0].slice(11, 16);
      else checkOut = times[0].slice(11, 16);
    } else {
      checkIn = times[0].slice(11, 16);
      checkOut = times.at(-1).slice(11, 16);
    }
    rows.push({
      employeeId: employee.id,
      employeeName: employee.nameAr || employee.nameEn || employee.id,
      workDate,
      shiftId: assignment?.shiftId || null,
      assignmentId: assignment?.id || null,
      assignmentVersion: assignment?.version ?? null,
      checkIn,
      checkOut,
      punchCount: times.length,
      punches: times,
    });
  }
  rows.sort((a, b) => a.workDate.localeCompare(b.workDate) || a.employeeName.localeCompare(b.employeeName));
  return { rows, ignored };
}

async function fetchFromDevice(ip, port) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const ZKLib = require('node-zklib');
  const zk = new ZKLib(ip, port, 20000, 4000);
  const originalLog = console.log;
  console.log = () => {};
  try {
    await zk.createSocket();
  } finally {
    console.log = originalLog;
  }
  try {
    const result = await zk.getAttendances();
    return (result?.data || []).map(r => ({
      deviceUserId: String(r.deviceUserId),
      at: `${r.recordTime.getFullYear()}-${pad(r.recordTime.getMonth() + 1)}-${pad(r.recordTime.getDate())} ${pad(r.recordTime.getHours())}:${pad(r.recordTime.getMinutes())}:${pad(r.recordTime.getSeconds())}`,
    }));
  } finally {
    try { await zk.disconnect(); } catch {}
  }
}

export async function syncZkteco({ db, ip, port = 4370, sinceDays = 60, now = new Date(), audit, dryRun = false, fetchPunches = fetchFromDevice }) {
  const startedAt = new Date().toISOString();
  let punches;
  try {
    punches = await fetchPunches(ip, port);
  } catch (error) {
    recordRun(db, 'zkteco-sync', startedAt, 'failed', { ip, sinceDays, error: error.message });
    throw error;
  }
  return applyDevicePunches({ db, punches, device: ip, sinceDays, now, audit, dryRun, startedAt, kind: 'zkteco-sync' });
}

function applyDevicePunches({ db, punches, device, sinceDays, now, audit, dryRun, startedAt, kind }) {
  const sinceDate = addDays(dateOnly(now), -(Math.max(1, sinceDays) - 1));
  const employees = listRecords(db, 'employees');
  const assignments = listRecords(db, 'shiftAssignments');
  const shifts = listRecords(db, 'shifts');
  // A row moved to the recycle bin still occupies the attendance unique indexes
  // (employee_id, workDate, shiftId) and sourceReference. Remember those rows so
  // the sync skips their day instead of attempting a duplicate insert that rolls
  // back the whole batch.
  const trashedIds = new Set(db.prepare("SELECT record_id FROM trash_items WHERE collection='attendance'").all().map(r => r.record_id));
  const existingByKey = new Map(listRecords(db, 'attendance').map(a => [`${a.employeeId}|${a.workDate}`, a]));
  for (const raw of db.prepare('SELECT id,version,created_at,updated_at,data FROM attendance').all()) {
    if (!trashedIds.has(raw.id)) continue;
    const data = JSON.parse(raw.data), key = `${data.employeeId}|${data.workDate}`;
    if (!existingByKey.has(key)) existingByKey.set(key, { ...data, id: raw.id, version: raw.version, createdAt: raw.created_at, updatedAt: raw.updated_at, _trashed: true });
  }
  const lockedPeriods = new Set(listRecords(db, 'payroll').filter(p => ['locked', 'settled', 'paid'].includes(p.status)).map(p => p.period));
  const { rows, ignored } = aggregateDevicePunches({ punches, employees, assignments, shifts, sinceDate, existing: new Set(), lockedPeriods, payrollStartDay: payrollStartDayOf(db) });
  const openSince = addDays(dateOnly(now), -1);
  const toCreate = [], toRefresh = [];
  for (const row of rows) {
    const existing = existingByKey.get(`${row.employeeId}|${row.workDate}`);
    if (existing?._trashed) { ignored.trashed++; continue; }
    if (!existing) { toCreate.push(row); continue; }
    // recalculateAttendance() pre-creates an empty 'schedule' row for every scheduled
    // employee at the start of the work date, so a day the device reports can already
    // exist with no punches at all. Adopt only such untouched placeholders; a row that
    // carries punches, a manual override or a correction is never overwritten.
    const placeholder = existing.source === 'schedule' && !existing.checkIn && !existing.checkOut
      && !existing.hasCheckIn && !existing.hasCheckOut && !existing.manualOverride
      && !existing.manualStatus && !(existing.corrections || []).length;
    // Device rows keep the short refresh window so an old closed day is not rewritten.
    // Empty schedule placeholders are adopted at any age: they contain no attendance at
    // all, and ignoring them leaves a day the device reports absent until manual review.
    const canRefresh = ((existing.source === 'zkteco_device' && row.workDate >= openSince) || placeholder)
      && !existing.manualStatus && !(existing.corrections || []).length;
    const mergedPunches = [...new Set([...(existing.devicePunches || []), ...row.punches])].sort();
    const next = {
      ...row,
      punches: mergedPunches,
      // A single punch is either the arrival or the departure; taking both ends of a
      // one-item list stored a zero-hour day whose checkOut equalled its checkIn.
      checkIn: mergedPunches.length > 1 ? mergedPunches[0].slice(11, 16) : (row.checkIn ?? existing.checkIn ?? null),
      checkOut: mergedPunches.length > 1 ? mergedPunches.at(-1).slice(11, 16) : (row.checkOut ?? existing.checkOut ?? null),
    };
    const changed = existing.checkIn !== next.checkIn || existing.checkOut !== next.checkOut || JSON.stringify(existing.devicePunches || []) !== JSON.stringify(next.punches);
    if (canRefresh && changed) toRefresh.push({ row: next, existing, adopt: placeholder });
    else ignored.existing++;
  }
  const summary = {
    sinceDate, fetchedPunches: punches.length, toCreate: toCreate.length, toRefresh: toRefresh.length, ignored,
    employees: [...new Set([...toCreate, ...toRefresh.map(r => r.row)].map(r => r.employeeName))],
    sample: [...toCreate, ...toRefresh.map(r => r.row)].slice(0, 5).map(r => `${r.workDate} ${r.employeeName} ${r.checkIn || '-'}→${r.checkOut || '-'}`),
  };

  if (dryRun) {
    recordRun(db, kind, startedAt, 'dry-run', { device, sinceDays, ...summary });
    return { ...summary, created: 0, refreshed: 0, rows };
  }

  let created = 0, refreshed = 0;
  inTransaction(db, () => {
    recordRawPunches(db, punches, employees, device);
    for (const row of toCreate) {
      createRecord(db, 'attendance', {
        employeeId: row.employeeId,
        workDate: row.workDate,
        shiftId: row.shiftId || undefined,
        assignmentId: row.assignmentId || undefined,
        assignmentVersion: row.assignmentVersion ?? undefined,
        checkIn: row.checkIn,
        checkOut: row.checkOut,
        source: 'zkteco_device',
        sourceReference: `zkteco:${device}:${row.employeeId}:${row.workDate}`,
        devicePunches: row.punches,
        device,
        reason: 'مزامنة جهاز البصمة ZKTeco MB20-VL / ZKTeco MB20-VL device sync',
      }, { audit });
      created++;
    }
    for (const { row, existing, adopt } of toRefresh) {
      updateRecord(db, 'attendance', existing.id, {
        version: existing.version,
        // The adopted row keeps its id and version history but becomes a device row so
        // the next same-day run can still refresh the departure time.
        ...(adopt ? {
          source: 'zkteco_device',
          sourceReference: `zkteco:${device}:${row.employeeId}:${row.workDate}`,
          device,
        } : {}),
        checkIn: row.checkIn,
        checkOut: row.checkOut,
        devicePunches: row.punches,
        deviceSyncRefresh: true,
        reason: adopt
          ? 'اعتماد سجل الجدولة الفارغ ببصمة الجهاز ZKTeco MB20-VL / ZKTeco MB20-VL device sync adopted an empty scheduled row'
          : 'تحديث مزامنة جهاز البصمة ZKTeco MB20-VL / ZKTeco MB20-VL device sync refresh',
      }, { audit });
      refreshed++;
    }
  });
  recordRun(db, kind, startedAt, 'success', { device, sinceDays, ...summary, created, refreshed });
  return { ...summary, created, refreshed };
}

// Every pulled punch is kept in raw_punches as well: reports read this table
// directly, so they stay correct even when the payroll attendance rows are
// locked, refreshed or replaced. The UNIQUE(ac_no, punch_time) key makes a
// repeated sync idempotent.
function recordRawPunches(db, punches, employees, device) {
  const employeeByDevice = new Map(employees.filter(e => e.zktecoId).map(e => [String(e.zktecoId), e.id]));
  const insert = db.prepare('INSERT OR IGNORE INTO raw_punches(id,ac_no,employee_id,punch_time,source,device,note,created_at) VALUES(?,?,?,?,?,?,?,?)');
  const createdAt = new Date().toISOString();
  for (const punch of punches) {
    if (!punch?.deviceUserId || !punch?.at) continue;
    const punchTime = `${String(punch.at).replace(' ', 'T')}+03:00`;
    insert.run(randomUUID(), String(punch.deviceUserId), employeeByDevice.get(String(punch.deviceUserId)) || null, punchTime, 'device', device, null, createdAt);
  }
}

function recordRun(db, kind, startedAt, status, data) {
  try {
    db.prepare('INSERT INTO job_runs(id,kind,status,started_at,completed_at,data) VALUES(?,?,?,?,?,?)').run(
      randomUUID(), kind, status, startedAt, new Date().toISOString(), JSON.stringify(data));
  } catch {}
}
