import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceFormTimes, canCommitImport, defaultImportOptions, hasAttendanceSchedule, importPreviewChanges, importTargetKey, updateImportMapping } from '../src/workflow-utils.ts';
import { openDatabase } from '../../server/db.mjs';
import { initBusiness, listRecords } from '../../server/business.mjs';
import { attendanceSummary, moneyToHalalas, hijriToGregorian } from '../../server/calculations.mjs';
import { makePreview, csv } from '../../server/imports.mjs';

test('frontend import defaults and remapped duplicate headers reach a valid salary preview', async t => {
  const db = openDatabase(':memory:');
  initBusiness(db);
  t.after(() => db.close());
  let mapping = updateImportMapping({ 0: 'number', 1: '', 2: '', 3: '', 4: '', 5: '' }, undefined, 1, 'nameAr');
  mapping = updateImportMapping(mapping, undefined, 2, 'nameEn');
  mapping = updateImportMapping(mapping, undefined, 3, importTargetKey('basicSalaryHalala'));
  mapping = updateImportMapping(mapping, undefined, 4, 'joinDate');
  mapping = updateImportMapping(mapping, undefined, 5, 'iqamaNumber');
  const content = Buffer.from(csv([
    ['Employee number', 'Detail', 'Detail', 'Salary', 'Date', 'Identity number'],
    ['0001', 'موظف خيالي', 'Fictional employee', '1234.56', '2026-11-07', '2000000001'],
  ])).toString('base64');
  const preview = await makePreview(db, { id: 'fictional-owner', role: 'administrator' }, {
    filename: 'fictional.csv', content, ...defaultImportOptions, mapping,
  }, { listRecords, moneyToHalalas, hijriToGregorian });
  assert.deepEqual(preview.mappingErrors, []);
  assert.equal(preview.summary.valid, 1, JSON.stringify(preview.rows));
  assert.equal(preview.rows[0].data.number, '0001');
  assert.equal(preview.rows[0].data.nameAr, 'موظف خيالي');
  assert.equal(preview.rows[0].data.nameEn, 'Fictional employee');
  assert.equal(preview.rows[0].data.basicSalaryHalala, 123456);
  assert.equal(listRecords(db, 'employees').length, 0);
});

test('employee form fields expose only supported importer targets and money units', () => {
  assert.equal(importTargetKey('basicSalaryHalala'), 'basicSalary');
  assert.equal(importTargetKey('allowancesHalala'), 'allowances');
  assert.equal(importTargetKey('iqamaNumber'), 'iqamaNumber');
  assert.equal(importTargetKey('notes'), undefined);
  assert.equal(importTargetKey('passportNumber'), undefined);
  assert.equal(importTargetKey('photoFileId'), undefined);
});

test('an already committed workbook cannot be resubmitted from its preview',()=>{
  const options={calendar:'gregorian',dateFormat:'iso'},validated=JSON.stringify(options);
  const preview={mappingErrors:[],alreadyCommitted:null,rows:[{errors:[]}]};
  assert.equal(canCommitImport(preview,true,false,options,validated),true);
  assert.equal(canCommitImport({...preview,alreadyCommitted:'prior-batch'},true,false,options,validated),false);
  assert.equal(canCommitImport({...preview,rows:[{errors:['invalid']}]},true,false,options,validated),false);
  assert.equal(canCommitImport(preview,true,false,{...options,calendar:'hijri'},validated),false);
  assert.equal(canCommitImport(preview,false,false,options,validated),false);
  assert.equal(canCommitImport(preview,true,true,options,validated),false);
});

test('import review lists actual field changes and omits internal metadata and unchanged custom values', () => {
  const fields = [{ key: 'number' }, { key: 'nameEn' }, { key: 'basicSalaryHalala', type: 'money' }, { key: 'joinDate', type: 'date' }];
  const custom = [{ key: 'uniform_size' }, { key: 'renewal_date' }];
  assert.deepEqual(importPreviewChanges({ action: 'create', data: {
    number: '0001', nameEn: 'Fictional employee', basicSalaryHalala: 123456,
    joinDate: '2026-11-07', originalDates: { joinDate: { raw: '2026-11-07' } },
    version: 1, createdAt: 'internal timestamp', customValues: { uniform_size: 'large', unknown: 'internal' },
  } }, fields, custom).map(({ key, custom, value }) => ({ key, custom, value })), [
    { key: 'basicSalaryHalala', custom: false, value: 123456 },
    { key: 'joinDate', custom: false, value: '2026-11-07' },
    { key: 'uniform_size', custom: true, value: 'large' },
  ]);
  assert.deepEqual(importPreviewChanges({ action: 'update', changes: {
    basicSalaryHalala: { before: 123456, after: 150000 },
    customValues: { before: { uniform_size: 'large', renewal_date: '2026-11-07' }, after: { uniform_size: 'large', renewal_date: '2027-11-07' } },
    originalDates: { before: {}, after: { renewal_date: { calendar: 'gregorian' } } },
  } }, fields, custom), [
    { key: 'basicSalaryHalala', custom: false, updated: true, before: 123456, value: 150000 },
    { key: 'renewal_date', custom: true, updated: true, before: '2026-11-07', value: '2027-11-07' },
  ]);
});

test('editing legacy time-only attendance preserves its calculated overnight work', () => {
  for (const record of [
    { workDate: '2026-11-07', scheduledStart: '22:00', scheduledEnd: '06:00', checkIn: '22:10', checkOut: '06:00' },
    { workDate: '2026-11-07', scheduledStart: '22:00', scheduledEnd: '06:00', checkIn: '00:10', checkOut: '06:00' },
    { workDate: '2026-11-07', scheduledStart: '09:00', scheduledEnd: '17:00', checkIn: '09:05', checkOut: '17:00' },
  ]) {
    const form = attendanceFormTimes(record);
    const saved = { ...record, ...Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value + ':00+03:00'])) };
    const before = attendanceSummary(record), after = attendanceSummary(saved);
    assert.equal(after.workedMinutes, before.workedMinutes);
    assert.equal(after.status, before.status);
    assert.equal(after.earlyDepartureMinutes, before.earlyDepartureMinutes);
  }
});

test('timestamp attendance edits retain explicit Riyadh dates and missing punches', () => {
  assert.deepEqual(attendanceFormTimes({
    workDate: '2026-11-07', checkIn: '2026-11-07T19:00:00Z', checkOut: '2026-11-08T03:00:00Z',
  }), { checkIn: '2026-11-07T22:00', checkOut: '2026-11-08T06:00' });
  assert.deepEqual(attendanceFormTimes({ workDate: '2026-11-07', checkIn: '09:00' }), {
    checkIn: '2026-11-07T09:00', checkOut: undefined,
  });
});

test('attendance requires a complete schedule without requiring actual punches', () => {
  assert.equal(hasAttendanceSchedule({}), false);
  assert.equal(hasAttendanceSchedule({ segments: [] }), false);
  assert.equal(hasAttendanceSchedule({ scheduledStart: '08:00' }), false);
  assert.equal(hasAttendanceSchedule({ shiftId: 'fictional-selected-shift' }), true);
  assert.equal(hasAttendanceSchedule({ scheduledStart: '22:00', scheduledEnd: '06:00' }), true);
  assert.equal(hasAttendanceSchedule({ scheduledStart: '2026-11-07T22:00:00+03:00', scheduledEnd: '2026-11-08T06:00:00+03:00' }), true);
  assert.equal(hasAttendanceSchedule({ segments: [{ scheduledStart: '08:00', scheduledEnd: '12:00' }, { start: '16:00', end: '20:00' }] }), true);
  assert.equal(hasAttendanceSchedule({ shiftId: 'fictional-selected-shift', segments: [{ scheduledStart: '08:00', scheduledEnd: '' }] }), false);
});
