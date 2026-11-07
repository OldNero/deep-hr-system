import test from 'node:test';
import assert from 'node:assert/strict';
import { companyInputPayload, companyMissingLabels } from '../src/company-form-utils.ts';

test('one-off company form answers preserve money precision, false and declared keys only', () => {
  const fields = [{key:'salary',type:'money'},{key:'days',type:'number'},{key:'travel',type:'boolean'},{key:'notes',type:'textarea'},{key:'blank',type:'text'}];
  assert.deepEqual(companyInputPayload(fields, {salary:'1234.56',days:'2.5',travel:'false',notes:'Fictional | note\nSecond line',blank:'',employeeId:'untrusted override'}), {
    salary:123456,days:2.5,travel:false,notes:'Fictional | note\nSecond line',
  });
  assert.equal(companyInputPayload(fields,{salary:'-0.01'}).salary,-1);
  assert.equal(companyInputPayload(fields,{salary:'١٢٣٤٫٥٦'}).salary,123456);
  for (const value of ['1.234','1e4','1,000','9007199254740991']) assert.throws(() => companyInputPayload(fields,{salary:value}));
  assert.throws(() => companyInputPayload(fields,{days:'not a number'}));
  assert.throws(() => companyInputPayload(fields,{travel:'yes'}));
});

test('clearing an optional form default preserves an explicit blank answer', () => {
  const fields = [{key:'department',type:'text',defaultVariable:'employee.department'}];
  assert.deepEqual(companyInputPayload(fields,{}),{});
  assert.deepEqual(companyInputPayload(fields,{department:''}),{department:''});
});

test('missing company answers use readable bilingual field labels', () => {
  const fields = [{key:'reason',labelAr:'السبب',labelEn:'Reason'}];
  assert.deepEqual(companyMissingLabels(['input.reason','employee.name_ar'],fields,'ar'),['السبب','employee.name_ar']);
  assert.deepEqual(companyMissingLabels(['input.reason'],fields,'en'),['Reason']);
});
