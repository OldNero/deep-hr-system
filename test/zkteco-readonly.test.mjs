// The owner's constraint is absolute: the terminal is read-only. This test
// scans every server/script module for a device-write command so a future edit
// cannot silently start pushing data to the MB20-VL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZKTECO_DEFAULTS, normaliseZktecoSettings, withDeviceLock } from '../server/zkteco-client.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const FORBIDDEN = /\b(setUser|setDeviceTime|clearAttendance|clearData|deleteUser|setTime)\b/;

function moduleFiles(directory) {
  return readdirSync(path.join(ROOT, directory), { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.mjs'))
    .map(entry => path.join(ROOT, directory, entry.name));
}

function executableSource(file) {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')      // block comments
    .replace(/^\s*\/\/.*$/gm, '');         // whole-line comments
}

test('no device-write command exists in server or agent code', () => {
  const files = [...moduleFiles('server'), ...moduleFiles('scripts')];
  const offenders = [];
  for (const file of files) {
    const match = executableSource(file).match(FORBIDDEN);
    if (match) offenders.push(`${path.relative(ROOT, file)}: ${match[1]}`);
  }
  assert.deepEqual(offenders, [], 'Device writes are forbidden; only read commands may exist');
});

test('the browser never talks to the terminal directly', () => {
  const webDirectory = path.join(ROOT, 'web', 'src');
  const files = [];
  const walk = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(directory, entry.name));
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(path.join(directory, entry.name));
    }
  };
  walk(webDirectory);
  const references = files.filter(file => /node-zklib|zkteco-client|zkteco-sync/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(references.map(file => path.relative(ROOT, file)), []);
});

test('stored settings merge over the documented defaults', () => {
  assert.equal(ZKTECO_DEFAULTS.ip, '192.168.2.201');
  assert.equal(ZKTECO_DEFAULTS.port, 4370);
  assert.equal(ZKTECO_DEFAULTS.defaultGraceMinutes, 15);
  assert.deepEqual(ZKTECO_DEFAULTS.defaultWeekendDays, [5]);
  const merged = normaliseZktecoSettings({ ip: '10.0.0.5', defaultWeekendDays: [4, 5], autoSyncTimes: ['07:15'] });
  assert.equal(merged.ip, '10.0.0.5');
  assert.deepEqual(merged.defaultShiftStart, '10:00');
  assert.deepEqual(merged.defaultShiftEnd, '18:00');
  assert.deepEqual(merged.defaultWeekendDays, [4, 5]);
  assert.deepEqual(merged.autoSyncTimes, ['07:15']);
  assert.equal(merged.duplicateMinutes, 2);
});

test('invalid values fall back instead of reaching the device', () => {
  const merged = normaliseZktecoSettings({ port: 70000, commKey: -1, livePollSeconds: 1, defaultWeekendDays: [9] });
  assert.equal(merged.port, ZKTECO_DEFAULTS.port);
  assert.equal(merged.commKey, ZKTECO_DEFAULTS.commKey);
  assert.equal(merged.livePollSeconds, ZKTECO_DEFAULTS.livePollSeconds);
  assert.deepEqual(merged.defaultWeekendDays, ZKTECO_DEFAULTS.defaultWeekendDays);
});

test('device calls are serialised through one queue', async () => {
  const order = [];
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  await Promise.all([
    withDeviceLock(async () => { order.push('a:start'); await pause(20); order.push('a:end'); }),
    withDeviceLock(async () => { order.push('b:start'); await pause(5); order.push('b:end'); }),
  ]);
  assert.deepEqual(order, ['a:start', 'a:end', 'b:start', 'b:end']);
});
