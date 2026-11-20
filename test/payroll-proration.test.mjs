import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords } from '../server/business.mjs';

function fixture(){
  const db=openDatabase(':memory:');initBusiness(db);
  setSetting(db,'company',{nameAr:'شركة تجريبية',nameEn:'Fictional Company',demo:true});
  const user={id:'test-admin',role:'administrator',permissions:{salary:true,identity:true,medical:true},branches:[],modules:[]};
  const branch=createRecord(db,'branches',{nameAr:'فرع تجريبي',nameEn:'Demo Branch'});
  const call=async(path,body={},method='POST',actor=user)=>(await handleBusiness({db,user:actor,method,path,body,audit:()=>{}}))?.data;
  const run=async period=>{
    const created=await call('/api/payroll',{period});
    return call('/api/payroll/'+created.id+'/calculate');
  };
  return {db,user,branch,call,run};
}

test('a mid-month joiner is paid for the days employed, not the whole month',async()=>{
  const {db,branch,run}=fixture();
  // November has 30 days: joining on the 16th means 15 employed days.
  const joiner=createRecord(db,'employees',{number:'0000200',nameEn:'Mid Month',branchId:branch.id,joinDate:'2026-11-16',basicSalaryHalala:300000,allowancesHalala:0});
  const payroll=await run('2026-11');
  const line=payroll.lines.find(entry=>entry.employeeId===joiner.id);
  assert.ok(line,'the joiner appears on the payroll');
  assert.equal(line.basis.periodDays,30);
  assert.equal(line.basis.employedDays,15);
  assert.equal(line.basis.amounts.earningsHalala,150000,'half of a 3,000.00 salary');
  assert.equal(line.grossHalala,300000,'the full salary stays the basis');
  assert.equal(line.calculationStatus,'complete');
  db.close();
});

test('an employee who left mid-month is paid up to the leaving date',async()=>{
  const {db,branch,run}=fixture();
  const leaver=createRecord(db,'employees',{number:'0000201',nameEn:'Left Early',branchId:branch.id,joinDate:'2020-01-01',endDate:'2026-11-10',status:'ended',basicSalaryHalala:300000,allowancesHalala:0});
  const payroll=await run('2026-11');
  const line=payroll.lines.find(entry=>entry.employeeId===leaver.id);
  assert.ok(line,'the leaver is included for the month they left');
  assert.equal(line.basis.employedDays,10);
  assert.equal(line.basis.amounts.earningsHalala,100000);
  db.close();
});

test('sick days inside the first thirty days are paid in full and reported as a band',async()=>{
  const {db,branch,call,run}=fixture();
  const employee=createRecord(db,'employees',{number:'0000202',nameEn:'Sick Person',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:0});
  // Sick days only count on days the employee was scheduled to work.
  const shift=listRecords(db,'shifts').find(entry=>entry.builtinKey==='attendance.hq');
  createRecord(db,'shiftAssignments',{employeeId:employee.id,shiftId:shift.id,branchId:branch.id,startDate:'2026-11-01',endDate:'2026-11-30',weekdays:[0,1,2,3,4,5,6]});
  const leave=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2026-11-02',endDate:'2026-11-04'});
  await call('/api/leave/'+leave.id+'/approve');
  const payroll=await run('2026-11');
  const line=payroll.lines.find(entry=>entry.employeeId===employee.id);
  assert.ok(line,'the employee appears on the payroll');
  assert.equal(line.basis.attendance.scheduledDays,30);
  assert.equal(line.basis.attendance.sickDays,3);
  assert.equal(line.basis.sickBands.fullDays,3);
  assert.equal(line.sickPayAdjustmentHalala,0,'the first thirty sick days are paid in full');
  assert.equal(line.basis.amounts.earningsHalala,300000);
  assert.match(line.explanation,/sick 3d/);
  db.close();
});

test('sick days past thirty reduce pay by a quarter and say so',async()=>{
  const {db,branch,call,run}=fixture();
  const employee=createRecord(db,'employees',{number:'0000204',nameEn:'Long Sick',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:0});
  const shift=listRecords(db,'shifts').find(entry=>entry.builtinKey==='attendance.hq');
  createRecord(db,'shiftAssignments',{employeeId:employee.id,shiftId:shift.id,branchId:branch.id,startDate:'2026-10-01',endDate:'2026-11-30',weekdays:[0,1,2,3,4,5,6]});
  // Thirty days in October use up the full-pay band; November days then drop to
  // three-quarters of the daily wage (25% deducted).
  const first=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2026-10-01',endDate:'2026-10-30'});
  await call('/api/leave/'+first.id+'/approve');
  const second=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2026-11-02',endDate:'2026-11-04'});
  await call('/api/leave/'+second.id+'/approve');
  const payroll=await run('2026-11');
  const line=payroll.lines.find(entry=>entry.employeeId===employee.id);
  assert.equal(line.basis.sickBands.threeQuarterDays,3);
  assert.equal(line.sickPayAdjustmentHalala,7500,'a quarter of three days at 100.00 a day');
  db.close();
});

test('a full month without absences pays the whole salary',async()=>{
  const {db,branch,run}=fixture();
  const employee=createRecord(db,'employees',{number:'0000203',nameEn:'Plain Month',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:0});
  const payroll=await run('2026-11');
  const line=payroll.lines.find(entry=>entry.employeeId===employee.id);
  assert.equal(line.basis.employedDays,30);
  assert.equal(line.basis.amounts.earningsHalala,300000);
  assert.equal(line.sickPayAdjustmentHalala,0);
  assert.equal(line.wagesDueHalala,300000);
  assert.equal(listRecords(db,'payroll').length,1);
  db.close();
});
