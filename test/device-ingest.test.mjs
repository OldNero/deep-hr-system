import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, listRecords, createRecord } from '../server/business.mjs';
import { ingestDevicePunches } from '../server/zkteco-sync.mjs';

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  const shift = listRecords(db, 'shifts').find(s => s.builtinKey === 'attendance.hq');
  const worker = createRecord(db, 'employees', { nameEn: 'Fictional agent worker', joinDate: '2026-01-01', status: 'active', zktecoId: '9' });
  createRecord(db, 'shiftAssignments', { employeeId: worker.id, shiftId: shift.id, startDate: '2026-09-01', weekdays: [0, 1, 2, 3, 4, 6] });
  return { db, worker };
}
const punch = (at, deviceUserId = '9') => ({ deviceUserId, at });

test('ingestDevicePunches accepts a work-PC batch without contacting the device', t => {
  const { db, worker } = fixture(t);
  const result = ingestDevicePunches({
    db, deviceId: 'agent-test', now: new Date('2026-11-22T19:00:00'),
    punches: [punch('2026-11-22 09:55:00'), punch('2026-11-22 18:05:00')],
    audit: () => {},
  });
  assert.equal(result.created, 1);
  const saved = listRecords(db, 'attendance').find(a => a.employeeId === worker.id);
  assert.equal(saved.source, 'zkteco_device');
  assert.equal(saved.checkIn, '09:55');
  assert.equal(saved.checkOut, '18:05');
  assert.equal(saved.device, 'agent-test');
  assert.equal(saved.devicePunches.length, 2);
});

test('ingestDevicePunches is retry safe', t => {
  const { db } = fixture(t);
  const options = {
    db, deviceId: 'agent-test', now: new Date('2026-11-22T19:00:00'),
    punches: [punch('2026-11-22 09:55:00'), punch('2026-11-22 18:05:00')],
    audit: () => {},
  };
  assert.equal(ingestDevicePunches(options).created, 1);
  const second = ingestDevicePunches(options);
  assert.equal(second.created, 0);
  assert.equal(second.ignored.existing, 1);
  assert.equal(listRecords(db, 'attendance').length, 1);
});
