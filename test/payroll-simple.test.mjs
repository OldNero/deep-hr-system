import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, createRecord, handleBusiness, listRecords } from '../server/business.mjs';

function fixture(){
  const db=openDatabase(':memory:');initBusiness(db);
  setSetting(db,'company',{nameAr:'شركة تجريبية',nameEn:'Simple Payroll Co',demo:true});
  const user={id:'test-admin',role:'administrator',permissions:{salary:true,identity:true,medical:true},branches:[],modules:[]};
  const branch=createRecord(db,'branches',{nameAr:'فرع',nameEn:'Branch'});
  const call=async(path,body={},method='POST')=>(await handleBusiness({db,user,method,path,body,audit:()=>{}}))?.data;
  const shift=listRecords(db,'shifts').find(entry=>entry.builtinKey==='attendance.hq');
  const employee=createRecord(db,'employees',{number:'0000500',nameEn:'Simple Worker',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:0});
  const absent=createRecord(db,'employees',{number:'0000501',nameEn:'Absent Worker',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:0});
  createRecord(db,'shiftAssignments',{employeeId:employee.id,shiftId:shift.id,branchId:branch.id,startDate:'2026-11-02',endDate:'2026-11-02',weekdays:[0,1,2,3,4,5,6]});
  createRecord(db,'shiftAssignments',{employeeId:absent.id,shiftId:shift.id,branchId:branch.id,startDate:'2026-11-02',endDate:'2026-11-02',weekdays:[0,1,2,3,4,5,6]});
  return {db,call,employee,absent,shift};
}

test('simple payroll sums salary, bonuses, late time, violations and advances',async()=>{
  const {db,call,employee,absent,shift}=fixture();
  await call('/api/attendance',{employeeId:employee.id,shiftId:shift.id,workDate:'2026-11-02',checkIn:'10:30',checkOut:'18:00'});
  const deduction=await call('/api/deductions',{employeeId:employee.id,amountHalala:20000,category:'disciplinary',period:'2026-11',legalBasis:'Internal penalty schedule',reason:'Repeated lateness'});
  await call(`/api/deductions/${deduction.id}/approve`,{legalBasis:'Internal penalty schedule',reason:'Repeated lateness'});
  const advance=await call('/api/advances',{employeeId:employee.id,amountHalala:100000,installmentHalala:10000,reason:'Salary advance'});
  await call(`/api/advances/${advance.id}/approve`);
  await call(`/api/advances/${advance.id}/disburse`,{reference:'ADV-SIMPLE-1'});
  let payroll=await call('/api/payroll',{period:'2026-11'});
  payroll=await call(`/api/payroll/${payroll.id}/adjust-lines`,{version:payroll.version,reason:'Performance bonus',lines:[{employeeId:employee.id,additionsHalala:50000}]});
  const line=payroll.lines.find(entry=>entry.employeeId===employee.id),absentLine=payroll.lines.find(entry=>entry.employeeId===absent.id);
  assert.equal(line.additionsHalala,50000);
  assert.equal(line.additions.bonusHalala,50000);
  assert.equal(line.additions.overtimeHalala,0);
  assert.equal(line.deductions.lateHalala,625,'thirty late minutes at 100.00 a day over eight hours');
  assert.equal(line.deductions.violationsHalala,20000);
  assert.equal(line.deductions.advanceHalala,10000);
  assert.equal(line.deductions.totalHalala,30625);
  assert.equal(line.deductionHalala,30000);
  assert.equal(line.netHalala,319375);
  assert.equal(line.lateText,'30m');
  assert.match(line.explanation,/late 30m/);
  assert.match(line.explanation,/bonus 500\.00/);
  assert.match(line.explanation,/violation 200\.00/);
  assert.equal(absentLine.deductions.absenceHalala,10000);
  assert.equal(absentLine.deductions.lateHalala,0);
  assert.equal(absentLine.netHalala,290000);
  assert.equal(payroll.totals.additionsHalala,50000);
  assert.equal(payroll.totals.totalDeductionHalala,40625);
  assert.equal(payroll.adjustments[employee.id].reason,'Performance bonus');
  const recalculated=await call(`/api/payroll/${payroll.id}/calculate`);
  assert.equal(recalculated.lines.find(entry=>entry.employeeId===employee.id).additionsHalala,50000,'the saved bonus survives recalculation');
  const validated=await call(`/api/payroll/${payroll.id}/validate`);
  assert.equal(validated.status,'validated');
  const approved=await call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true});
  assert.equal(approved.status,'approved');
  await assert.rejects(call(`/api/payroll/${payroll.id}/adjust-lines`,{version:approved.version,reason:'After approval',lines:[{employeeId:employee.id,additionsHalala:1000}]}),e=>e.status===409);
  db.close();
});

test('payroll additions must be non-negative whole halalas and lines must exist',async()=>{
  const {db,call,employee}=fixture();
  const payroll=await call('/api/payroll',{period:'2026-11'});
  await assert.rejects(call(`/api/payroll/${payroll.id}/adjust-lines`,{version:payroll.version,reason:'Bad amount',lines:[{employeeId:employee.id,additionsHalala:-1}]}),e=>e.status===400);
  await assert.rejects(call(`/api/payroll/${payroll.id}/adjust-lines`,{version:payroll.version,reason:'Missing line',lines:[{employeeId:'missing',additionsHalala:100}]}),e=>e.status===404);
  db.close();
});

