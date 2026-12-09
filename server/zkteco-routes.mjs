// Administrator-only HTTP surface for the read-only ZKTeco module.
// Every handler is synchronous except the device reads; no device write exists.
import { z } from 'zod';
import { getSetting, setSetting } from './db.mjs';
import { readDeviceInfo, readPunches, normaliseZktecoSettings, ZKTECO_DEFAULTS } from './zkteco-client.mjs';
import { syncZkteco } from './zkteco-sync.mjs';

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

function adminOnly(user) {
  if (user?.role !== 'administrator') {
    const error = new Error('Administrator access is required / يلزم حساب مدير النظام');
    error.status = 403;
    throw error;
  }
}

export async function handleZkteco({ db, user, method, path: pathname, body, audit }) {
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
    const result = await syncZkteco({
      db,
      ip: settings.ip,
      port: settings.port,
      sinceDays: 60,
      audit,
      fetchPunches: () => readPunches(settings),
    });
    audit({ action: 'zkteco.synced', entity: 'attendance', details: { ip: settings.ip, created: result.created, refreshed: result.refreshed, fetched: result.fetchedPunches } });
    return { data: { ...result, settings: { ip: settings.ip, port: settings.port } } };
  }

  return null;
}
