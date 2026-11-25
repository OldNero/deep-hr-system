import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, listRecords, createRecord } from '../server/business.mjs';

function fixture(t) {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  const employee = createRecord(db, 'employees', { nameEn: 'Fictional branch worker', joinDate: '2026-01-01', status: 'active' });
  const shifts = listRecords(db, 'shifts');
  return {
    db, employee,
    branches: shifts.find(s => s.builtinKey === 'attendance.branches'),
    hq: shifts.find(s => s.builtinKey === 'attendance.hq'),
  };
}
const manual = (employeeId, shiftId, over = {}) => ({
  employeeId, shiftId, workDate: '2026-10-27', manualStatus: 'present',
  whatsappReference: 'WhatsApp group 2026-10-27', reason: 'Branch WhatsApp report', ...over,
});

test('WhatsApp late minutes are counted with no allowance', t => {
  const { db, employee, branches } = fixture(t);
  const record = createRecord(db, 'attendance', manual(employee.id, branches.id, { manualLateMinutes: 25 }));
  assert.equal(record.lateMinutes, 25);
  assert.equal(record.rawLateMinutes, 25);
  assert.equal(record.policyLateMinutes, 25);
  assert.equal(record.status, 'late');
  assert.equal(record.hasConfirmedPresence, true);
  assert.equal(record.hasCheckIn, false);
});

test('manual late minutes are accepted on a fingerprint shift as an audited override', t => {
  const { db, employee, hq } = fixture(t);
  const record = createRecord(db, 'attendance', manual(employee.id, hq.id, { manualLateMinutes: 10 }));
  assert.equal(record.status, 'late');
  assert.equal(record.policyLateMinutes, 10);
  assert.equal(record.manualOverride, true);
  assert.equal(record.attendanceMethod, 'fingerprint');
});

test('a Sehaty report number accepts an excuse without a PDF', t => {
  const { db, employee, branches } = fixture(t);
  const record = createRecord(db, 'attendance', manual(employee.id, branches.id, { manualStatus: 'excused', medicalReportNumber: 'SEH-2026-1042' }));
  assert.equal(record.status, 'excused');
  assert.equal(record.medicalReportAccepted, true);
  assert.equal(record.medicalReportNumber, 'SEH-2026-1042');
  assert.equal(record.medicalEvidenceType, 'sehaty_reference');
});

test('an excuse without a number or PDF is refused', t => {
  const { db, employee, branches } = fixture(t);
  assert.throws(() => createRecord(db, 'attendance', manual(employee.id, branches.id, { manualStatus: 'excused' })), /Sehaty/);
});

test('a pending Sehaty report is recorded as excused until uploaded', t => {
  const { db, employee, branches } = fixture(t);
  const record = createRecord(db, 'attendance', manual(employee.id, branches.id, { manualStatus: 'excused', medicalReportPending: true }));
  assert.equal(record.status, 'excused');
  assert.equal(record.medicalReportAccepted, false);
  assert.equal(record.medicalReportPending, true);
  assert.equal(record.medicalReviewRequired, true);
});
