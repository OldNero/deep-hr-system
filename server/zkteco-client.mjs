// Read-only ZKTeco access for the MB20-VL terminal.
//
// The device is never written to. The only commands this module may send are
// createSocket, getUsers, getAttendances, getTime and disconnect. A source scan
// test (test/zkteco-readonly.test.mjs) fails the suite if a write command ever
// appears in the repository, so changing the terminal is impossible by accident.
//
// Calls are serialised through one queue: the MB20-VL accepts a single TCP
// session, so overlapping requests would fight for the socket. Every session is
// closed in `finally`, including when the read fails.
import { createRequire } from 'node:module';
import { getSetting, setSetting } from './db.mjs';

const require = createRequire(import.meta.url);

export const ZKTECO_DEFAULTS = Object.freeze({
  ip: '192.168.2.201',
  port: 4370,
  commKey: 0,
  timeoutMs: 10000,
  inport: 4000,
  autoSyncTimes: ['10:30', '18:30'],
  livePollSeconds: 10,
  duplicateMinutes: 2,
  defaultShiftStart: '10:00',
  defaultShiftEnd: '18:00',
  defaultGraceMinutes: 15,
  defaultEarlyToleranceMinutes: 0,
  defaultWeekendDays: [5],
});

const pad = n => String(n).padStart(2, '0');

function toPunchTimestamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Merge stored settings over the defaults and coerce the numeric fields. */
export function normaliseZktecoSettings(settings = {}) {
  const source = settings && typeof settings === 'object' ? settings : {};
  const int = (value, fallback, min, max) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
  };
  const time = (value, fallback) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value)) ? String(value) : fallback);
  const defaultStart = time(source.defaultShiftStart, ZKTECO_DEFAULTS.defaultShiftStart);
  return {
    ip: String(source.ip || ZKTECO_DEFAULTS.ip).trim(),
    port: int(source.port, ZKTECO_DEFAULTS.port, 1, 65535),
    commKey: int(source.commKey, ZKTECO_DEFAULTS.commKey, 0, 999999),
    timeoutMs: int(source.timeoutMs, ZKTECO_DEFAULTS.timeoutMs, 1000, 60000),
    inport: int(source.inport, ZKTECO_DEFAULTS.inport, 1, 65535),
    autoSyncTimes: Array.isArray(source.autoSyncTimes)
      ? source.autoSyncTimes.map(value => String(value)).filter(value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)).slice(0, 6)
      : [...ZKTECO_DEFAULTS.autoSyncTimes],
    livePollSeconds: int(source.livePollSeconds, ZKTECO_DEFAULTS.livePollSeconds, 5, 120),
    duplicateMinutes: int(source.duplicateMinutes, ZKTECO_DEFAULTS.duplicateMinutes, 0, 60),
    defaultShiftStart: defaultStart,
    defaultShiftEnd: time(source.defaultShiftEnd, ZKTECO_DEFAULTS.defaultShiftEnd),
    defaultGraceMinutes: int(source.defaultGraceMinutes, ZKTECO_DEFAULTS.defaultGraceMinutes, 0, 120),
    defaultEarlyToleranceMinutes: int(source.defaultEarlyToleranceMinutes, ZKTECO_DEFAULTS.defaultEarlyToleranceMinutes, 0, 120),
    defaultWeekendDays: Array.isArray(source.defaultWeekendDays)
      ? (() => {
          const days = [...new Set(source.defaultWeekendDays.map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))].sort();
          return days.length ? days : [...ZKTECO_DEFAULTS.defaultWeekendDays];
        })()
      : [...ZKTECO_DEFAULTS.defaultWeekendDays],
  };
}

// One promise chain for the whole process: the next device call starts only
// after the previous session is closed, including after a failure.
let tail = Promise.resolve();

export function withDeviceLock(task) {
  const run = tail.then(task, task);
  tail = run.then(() => {}, () => {});
  return run;
}

/** Seed the settings row once; older rows gain any missing keys on boot. */
export function initZkteco(db) {
  const stored = getSetting(db, 'zktecoSettings', null);
  const next = normaliseZktecoSettings({ ...ZKTECO_DEFAULTS, ...(stored || {}) });
  if (!stored || JSON.stringify(stored) !== JSON.stringify(next)) setSetting(db, 'zktecoSettings', next);
  // Existing databases predate the manual punch direction column; the guarded
  // ALTER keeps the migration idempotent and preserves every stored punch.
  const punchColumns = db.prepare('PRAGMA table_info(raw_punches)').all();
  if (punchColumns.length && !punchColumns.some((column) => column.name === 'kind')) {
    db.exec("ALTER TABLE raw_punches ADD COLUMN kind TEXT CHECK(kind IN ('in','out'))");
  }
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function connectOnce(settings) {
  const ZKLib = require('node-zklib');
  const zk = new ZKLib(settings.ip, settings.port, settings.timeoutMs, settings.inport);
  const originalLog = console.log;
  console.log = () => {};
  try {
    await Promise.race([
      zk.createSocket(),
      delay(settings.timeoutMs).then(() => { throw new Error(`Device ${settings.ip}:${settings.port} did not answer within ${settings.timeoutMs} ms`); }),
    ]);
  } catch (error) {
    // A half-open socket must never be left behind on the terminal.
    try { zk.zklibTcp?.socket?.destroy?.(); } catch { /* already gone */ }
    throw error;
  } finally {
    console.log = originalLog;
  }
  return zk;
}

/**
 * Terminals drop a session now and then when an earlier process was killed
 * mid-read, and the protocol layer then never completes the handshake. One
 * fresh retry recovers that case without hiding a genuinely offline device,
 * which answers the second attempt with the same error.
 */
async function connect(settings) {
  try {
    return await connectOnce(settings);
  } catch (error) {
    if (!/did not answer within/.test(error.message)) throw error;
    await delay(1500);
    return connectOnce(settings);
  }
}

/**
 * Run one read-only action against the terminal. The session is always closed.
 * @template T
 * @param {object} settings
 * @param {(zk: object) => Promise<T>} task
 * @returns {Promise<T>}
 */
export async function withDevice(settings, task) {
  const options = normaliseZktecoSettings(settings);
  return withDeviceLock(async () => {
    let zk;
    try {
      zk = await connect(options);
      return await task(zk);
    } finally {
      if (zk) {
        try { await zk.disconnect(); } catch { /* a closed socket is the goal either way */ }
      }
    }
  });
}

const rowsOf = result => (Array.isArray(result) ? result : result?.data || []);

/** Device identity and counters, all read-only. Individual reads may fail without failing the page. */
export async function readDeviceInfo(settings) {
  const options = normaliseZktecoSettings(settings);
  const serverTime = new Date().toISOString();
  return withDevice(options, async zk => {
    const info = { connected: true, ip: options.ip, port: options.port, model: 'ZKTeco MB20-VL', serverTime };
    // node-zklib 1.3 completes the CMD_CONNECT handshake inside createSocket().
    // Its device-clock reply is undocumented/undecodable here, so the clock stays
    // unavailable rather than showing a made-up time; the terminal is read-only anyway.
    info.deviceTime = null;
    info.driftSeconds = null;
    info.clockNote = 'Device clock is not readable through the read-only client / ساعة الجهاز غير متاحة في وضع القراءة';
    try {
      const users = rowsOf(await zk.getUsers());
      info.users = users.length;
      info.usersSample = users.slice(0, 200).map(user => ({
        uid: Number(user.uid),
        acNo: String(user.userId ?? user.acNo ?? ''),
        name: String(user.name || ''),
        role: Number(user.role) || 0,
      }));
    } catch (error) {
      info.users = null;
      info.usersError = error.message;
    }
    try {
      const logs = rowsOf(await zk.getAttendances());
      info.logs = logs.length;
      info.logsLatest = logs.length ? logs.map(row => row.recordTime).filter(Boolean).sort((a, b) => b - a)[0]?.toISOString?.() || null : null;
    } catch (error) {
      info.logs = null;
      info.logsError = error.message;
    }
    return info;
  });
}

/** The attendance log in the same shape the existing sync pipeline accepts. */
export async function readPunches(settings) {
  const options = normaliseZktecoSettings(settings);
  return withDevice(options, async zk => {
    const logs = rowsOf(await zk.getAttendances());
    return logs
      .filter(row => row?.recordTime instanceof Date)
      .map(row => ({ deviceUserId: String(row.deviceUserId), at: toPunchTimestamp(row.recordTime) }))
      .sort((a, b) => a.at.localeCompare(b.at) || a.deviceUserId.localeCompare(b.deviceUserId));
  });
}
