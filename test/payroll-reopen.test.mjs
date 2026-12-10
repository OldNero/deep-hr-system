import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords } from '../server/business.mjs';

function fixture(){
  const db=openDatabase(':memory:');initBusiness(db);
  setSetting(db,'company',{nameAr:'شركة تجريبية',nameEn:'Payroll Undo Co',demo:true});
  const user={id:'test-admin',role:'administrator',permissions:{salary:true,identity:true,medical:true},branches:[],modules:[]};
  const branch=createRecord(db,'branches',{nameAr:'فرع',nameEn:'Branch'});
  const call=async(path,body={},method='POST')=>(await handleBusiness({db,user,method,path,body,audit:()=>{}}))?.data;
  const employee=createRecord(db,'employees',{number:'0000700',nameEn:'Payroll Undo Worker',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:0});
  return {db,call,employee};
}
async function lockedPayroll(call){
  let payroll=await call('/api/payroll',{period:'2026-11'});
  payroll=await call(`/api/payroll/${payroll.id}/validate`);
  payroll=await call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true});
  return call(`/api/payroll/${payroll.id}/lock`);
}
const ledgerRows=(db,id)=>db.prepare('SELECT kind,amount_halala AS amount,reference FROM finance_ledger WHERE record_id=? ORDER BY created_at,id').all(id);
const ledgerNet=rows=>rows.reduce((sum,row)=>sum+row.amount,0);
const payrollNet=payroll=>payroll.lines.reduce((sum,line)=>sum+line.netHalala,0);

test('undoing a lock reverses the prepared ledger and a new lock nets to one payroll',async()=>{
  const {db,call}=fixture();
  const locked=await lockedPayroll(call);
  assert.equal(locked.status,'locked');
  assert.equal(ledgerNet(ledgerRows(db,locked.id)),payrollNet(locked));
  const reopened=await call(`/api/payroll/${locked.id}/reopen`,{reason:'Wrong month end close'});
  assert.equal(reopened.status,'draft');
  assert.equal(reopened.snapshot,null);
  assert.equal(ledgerNet(ledgerRows(db,locked.id)),0,'the reversal mirrors every prepared line');
  assert.deepEqual(ledgerRows(db,locked.id).map(row=>row.kind).sort(),['payroll_prepared','payroll_prepared_reversal']);
  await call(`/api/payroll/${locked.id}/validate`);
  await call(`/api/payroll/${locked.id}/approve`,{reviewConfirmed:true});
  const relocked=await call(`/api/payroll/${locked.id}/lock`);
  assert.equal(relocked.status,'locked');
  assert.equal(relocked.lockSequence,2);
  assert.equal(ledgerNet(ledgerRows(db,locked.id)),payrollNet(relocked),'one payroll is counted once after undo and re-lock');
  db.close();
});

test('removing a locked payroll reverses the ledger and moves it to the recycle bin',async()=>{
  const {db,call}=fixture();
  const locked=await lockedPayroll(call);
  const removed=await call(`/api/payroll/${locked.id}/discard`,{reason:'Duplicate preparation',version:locked.version});
  assert.equal(removed.status,'trashed');
  assert.equal(listRecords(db,'payroll').length,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM trash_items WHERE collection=? AND record_id=?').get('payroll',locked.id).n,1);
  assert.equal(ledgerNet(ledgerRows(db,locked.id)),0);
  db.close();
});

test('a settled payroll cannot be removed or reopened',async()=>{
  const {db,call}=fixture();
  const locked=await lockedPayroll(call);
  const settled=await call(`/api/payroll/${locked.id}/settle`,{reference:'BANK-REF-1'});
  assert.equal(settled.status,'settled');
  await assert.rejects(call(`/api/payroll/${locked.id}/discard`,{reason:'Too late'}),error=>error.status===409);
  await assert.rejects(call(`/api/payroll/${locked.id}/reopen`,{reason:'Too late'}),error=>error.status===409);
  assert.equal(listRecords(db,'payroll').length,1,'the settled payroll stays');
  db.close();
});

test('undoing a settlement reverses the settlement rows and returns the run to locked',async()=>{
  const {db,call}=fixture();
  const locked=await lockedPayroll(call);
  const settled=await call(`/api/payroll/${locked.id}/settle`,{reference:'BANK-REF-2'});
  assert.equal(settled.status,'settled');
  const settlementRows=()=>ledgerRows(db,locked.id).filter(row=>row.kind.startsWith('payroll_settlement'));
  assert.equal(ledgerNet(settlementRows()),payrollNet(settled));
  const undone=await call(`/api/payroll/${locked.id}/unsettle`,{reason:'Bank returned the transfer',version:settled.version});
  assert.equal(undone.status,'locked');
  assert.equal(undone.settlementReference,null);
  assert.equal(ledgerNet(settlementRows()),0,'the settlement reversal mirrors the settlement rows');
  assert.equal(ledgerNet(ledgerRows(db,locked.id)),payrollNet(undone),'the prepared rows are untouched by the settlement reversal');
  const reopened=await call(`/api/payroll/${locked.id}/reopen`,{reason:'Correct the November run'});
  assert.equal(reopened.status,'draft');
  assert.equal(ledgerNet(ledgerRows(db,locked.id)),0);
  db.close();
});