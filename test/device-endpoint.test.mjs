import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { createApplication } from '../server/index.mjs';
import { listRecords, createRecord } from '../server/business.mjs';

async function server(t) {
  const db = openDatabase(':memory:');
  const app = createApplication({ db, disableJobs: true });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => {
    await new Promise(resolve => app.server.close(resolve));
    db.close();
    delete process.env.DEVICE_INGEST_TOKEN;
    delete process.env.DEVICE_ID;
  });
  return { db, base };
}

test('the device ingest endpoint refuses a missing token', async t => {
  delete process.env.DEVICE_INGEST_TOKEN;
  const { base } = await server(t);
  const response = await fetch(base + '/api/device/punches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ punches: [] }) });
  assert.equal(response.status, 503);
});

test('the device ingest endpoint accepts a valid token and writes attendance', async t => {
  const { db, base } = await server(t);
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const worker = createRecord(db, 'employees', { nameEn: 'Fictional endpoint worker', joinDate: '2026-01-01', status: 'active', zktecoId: '9' });
  createRecord(db, 'shiftAssignments', { employeeId: worker.id, shiftId: shift.id, startDate: '2026-09-01', weekdays: [0, 1, 2, 3, 4, 6] });
  process.env.DEVICE_INGEST_TOKEN = 'test-token-' + 'x'.repeat(32);
  process.env.DEVICE_ID = 'agent-test';
  const response = await fetch(base + '/api/device/punches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-device-token': process.env.DEVICE_INGEST_TOKEN },
    body: JSON.stringify({ deviceId: 'agent-test', punches: [{ deviceUserId: '9', at: '2026-11-22 09:55:00' }, { deviceUserId: '9', at: '2026-11-22 18:05:00' }] }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.data.created, 1);
  const saved = listRecords(db, 'attendance').find(a => a.employeeId === worker.id);
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
});
