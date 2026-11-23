// Pulls punches from a ZKTeco terminal and creates daily attendance records.
// Read-only towards the device: it only requests the attendance log.
import { randomUUID } from 'node:crypto';
import { createRecord, listRecords, updateRecord, inTransaction } from './business.mjs';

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

function assignmentActive(assignment, date) {
  if (assignment.status !== 'active') return false;
  if (date < assignment.startDate) return false;
  if (assignment.endDate && date > assignment.endDate) return false;
  if (!(assignment.weekdays || [0, 1, 2, 3, 4, 5, 6]).includes(weekdayOf(date))) return false;
  const weeks = Math.floor(daysBetween(assignment.rotationAnchorDate || assignment.startDate, date) / 7);
  const cycle = assignment.rotationWeeks || 1;
  return weeks >= 0 && weeks % cycle === (assignment.rotationOffset || 0);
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

export function aggregateDevicePunches({ punches, employees, assignments, sinceDate, existing = new Set(), lockedPeriods = new Set() }) {
  const byDevice = new Map();
  for (const e of employees) {
    if (e.status !== 'active' || !e.zktecoId) continue;
    byDevice.set(String(e.zktecoId), e);
  }
  const assignedByEmployee = new Map();
  for (const a of assignments) {
    if (a.status !== 'active') continue;
    if (!assignedByEmployee.has(a.employeeId)) assignedByEmployee.set(a.employeeId, []);
    assignedByEmployee.get(a.employeeId).push(a);
  }

  const ignored = { unknownDevice: 0, unassigned: 0, outsideWindow: 0, beforeSince: 0, beforeJoin: 0, afterEnd: 0, duplicatePunch: 0, existing: 0, locked: 0 };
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
    const sameDay = candidates.find(a => assignmentActive(a, punchDate));
    const previousDay = candidates.find(a => assignmentActive(a, addDays(punchDate, -1)));
    const assignment = sameDay || previousDay;
    if (!assignment) { if (punchDate < sinceDate) ignored.beforeSince++; else ignored.unassigned++; continue; }
    const windows = windowsOf(assignment);
    const minutes = minutesOf(time);
    if (!withinWindow(minutes, windows)) { ignored.outsideWindow++; continue; }
    const workDate = workDateFor(punchDate, minutes, windows);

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
    if (lockedPeriods.has(workDate.slice(0, 7))) { ignored.locked++; continue; }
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

/** Accepts punches already read by a work-PC agent; the cloud never contacts the device. */
export function ingestDevicePunches({ db, punches, deviceId = 'zkteco-agent', sinceDays = 60, now = new Date(), audit }) {
  return applyDevicePunches({ db, punches, device: deviceId, sinceDays, now, audit, dryRun: false, startedAt: new Date().toISOString(), kind: 'zkteco-ingest' });
}

function applyDevicePunches({ db, punches, device, sinceDays, now, audit, dryRun, startedAt, kind }) {
  const sinceDate = addDays(dateOnly(now), -(Math.max(1, sinceDays) - 1));
  const employees = listRecords(db, 'employees');
  const assignments = listRecords(db, 'shiftAssignments');
  const existingByKey = new Map(listRecords(db, 'attendance').map(a => [`${a.employeeId}|${a.workDate}`, a]));
  const lockedPeriods = new Set(listRecords(db, 'payroll').filter(p => ['locked', 'settled', 'paid'].includes(p.status)).map(p => p.period));
  const { rows, ignored } = aggregateDevicePunches({ punches, employees, assignments, sinceDate, existing: new Set(), lockedPeriods });
  const openSince = addDays(dateOnly(now), -1);
  const toCreate = [], toRefresh = [];
  for (const row of rows) {
    const existing = existingByKey.get(`${row.employeeId}|${row.workDate}`);
    if (!existing) { toCreate.push(row); continue; }
    const canRefresh = existing.source === 'zkteco_device' && row.workDate >= openSince && !existing.manualStatus && !(existing.corrections || []).length;
    const mergedPunches = [...new Set([...(existing.devicePunches || []), ...row.punches])].sort();
    const next = {
      ...row,
      punches: mergedPunches,
      checkIn: mergedPunches[0]?.slice(11, 16) || row.checkIn,
      checkOut: mergedPunches.at(-1)?.slice(11, 16) || row.checkOut,
    };
    const changed = existing.checkIn !== next.checkIn || existing.checkOut !== next.checkOut || JSON.stringify(existing.devicePunches || []) !== JSON.stringify(next.punches);
    if (canRefresh && changed) toRefresh.push({ row: next, existing });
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
    for (const { row, existing } of toRefresh) {
      updateRecord(db, 'attendance', existing.id, {
        version: existing.version,
        checkIn: row.checkIn,
        checkOut: row.checkOut,
        devicePunches: row.punches,
        deviceSyncRefresh: true,
        reason: 'تحديث مزامنة جهاز البصمة ZKTeco MB20-VL / ZKTeco MB20-VL device sync refresh',
      }, { audit });
      refreshed++;
    }
  });
  recordRun(db, kind, startedAt, 'success', { device, sinceDays, ...summary, created, refreshed });
  return { ...summary, created, refreshed };
}

function recordRun(db, kind, startedAt, status, data) {
  try {
    db.prepare('INSERT INTO job_runs(id,kind,status,started_at,completed_at,data) VALUES(?,?,?,?,?,?)').run(
      randomUUID(), kind, status, startedAt, new Date().toISOString(), JSON.stringify(data));
  } catch {}
}
