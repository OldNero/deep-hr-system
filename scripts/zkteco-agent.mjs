#!/usr/bin/env node
// Read-only work-PC agent: pulls the ZKTeco attendance log and pushes the
// punches to Deep HR. The device is never written to; the cloud never connects
// to the device.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const env = process.env;
const base = String(env.DEEP_HR_URL || '').replace(/\/+$/, '');
const token = String(env.DEVICE_INGEST_TOKEN || '');
const deviceIp = String(env.ZKTECO_IP || '');
const port = Number(env.ZKTECO_PORT || 4370);
const deviceId = String(env.DEVICE_ID || 'zkteco-mb20-vl');
const statePath = env.AGENT_STATE_PATH || path.join('data', 'zkteco-agent-state.json');
const dryRun = process.argv.includes('--dry-run');

function fail(message) { console.error('agent:', message); process.exit(1); }
if (!base) fail('DEEP_HR_URL is required');
if (!/^https:\/\//i.test(base) && env.AGENT_ALLOW_HTTP !== 'true') fail('DEEP_HR_URL must be HTTPS (or set AGENT_ALLOW_HTTP=true for local testing)');
if (!token || token.length < 24) fail('DEVICE_INGEST_TOKEN must be set (24+ characters)');
if (!deviceIp) fail('ZKTECO_IP is required');

function readState() {
  try { return JSON.parse(readFileSync(statePath, 'utf8')); } catch { return {}; }
}
function writeState(value) {
  mkdirSync(path.dirname(path.resolve(statePath)), { recursive: true });
  const temp = statePath + '.tmp';
  writeFileSync(temp, JSON.stringify(value, null, 1));
  renameSync(temp, statePath);
}

async function readDevice() {
  const require = createRequire(import.meta.url);
  const ZKLib = require('node-zklib');
  const zk = new ZKLib(deviceIp, port, 20000, 4000);
  const originalLog = console.log;
  console.log = () => {};
  try { await zk.createSocket(); } finally { console.log = originalLog; }
  try {
    const result = await zk.getAttendances();
    return (result?.data || []).map(record => {
      const d = record.recordTime;
      const pad = n => String(n).padStart(2, '0');
      return {
        deviceUserId: String(record.deviceUserId),
        at: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
      };
    });
  } finally {
    try { await zk.disconnect(); } catch {}
  }
}

async function post(batch) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(base + '/api/device/punches', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-device-token': token },
        body: JSON.stringify({ deviceId, punches: batch }),
      });
      const text = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
      return JSON.parse(text);
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    }
  }
  throw lastError;
}

const state = readState();
const lookbackDays = Number(env.AGENT_LOOKBACK_DAYS || 60);
const allPunches = await readDevice();
const cutoff = process.argv.includes('--all') ? 0 : Date.now() - Math.max(1, lookbackDays) * 24 * 60 * 60 * 1000;
const punches = cutoff ? allPunches.filter(p => Date.parse(p.at.replace(' ', 'T')) >= cutoff) : allPunches;
console.log(`device=${deviceIp}:${port} logs=${allPunches.length} to-send=${punches.length} window=${cutoff ? lookbackDays + 'd' : 'all'}${state.lastAt ? ` last=${state.lastAt}` : ''}`);
if (!punches.length) { console.log('nothing new'); process.exit(0); }
if (dryRun) { console.log('dry run: not posting'); process.exit(0); }

let created = 0, refreshed = 0;
for (let i = 0; i < punches.length; i += 2000) {
  const batch = punches.slice(i, i + 2000);
  const result = await post(batch);
  created += Number(result?.data?.created || 0);
  refreshed += Number(result?.data?.refreshed || 0);
  console.log(`sent ${batch.length} punches; created=${result?.data?.created || 0} refreshed=${result?.data?.refreshed || 0}`);
}
const lastAt = punches.map(p => p.at).sort().at(-1);
writeState({ deviceId, lastAt, lastRunAt: new Date().toISOString(), sent: punches.length, created, refreshed });
console.log(`done: sent=${punches.length} created=${created} refreshed=${refreshed} lastAt=${lastAt}`);
