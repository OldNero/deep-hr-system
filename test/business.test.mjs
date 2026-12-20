import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting } from '../server/db.mjs';
import { initBusiness, handleBusiness, createRecord, updateRecord, getRecord, listRecords, leaveBalance, schedulesForDate, recalculateAttendance, runReminders, computeStats } from '../server/business.mjs';
import { moveToTrash } from '../server/trash.mjs';

function fixture(){
  const db=openDatabase(':memory:');initBusiness(db);
  setSetting(db,'company',{nameAr:'شركة تجريبية',nameEn:'Fictional Company',demo:true});
  const user={id:'test-admin',role:'administrator',permissions:{salary:true,identity:true,medical:true},branches:[],modules:[]};
  const branch=createRecord(db,'branches',{nameAr:'فرع تجريبي',nameEn:'Demo Branch'});
  const employee=createRecord(db,'employees',{number:'0000123',iqamaNumber:'1234567890',nameAr:'اسم تجريبي',nameEn:'Fictional Person',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:500000,allowancesHalala:50000});
  const call=async(path,body={},method='POST',actor=user)=>(await handleBusiness({db,user:actor,method,path,body,audit:()=>{}}))?.data;
  return {db,user,branch,employee,call};
}

test('legacy identifier codes preserve leading zeros and duplicate codes roll back',async()=>{
  const {db,employee,call}=fixture();
  assert.equal(employee.number,'0000123');
  await assert.rejects(call('/api/employees',{number:employee.number,nameEn:'Duplicate'}),e=>e.status===409);
  assert.equal(listRecords(db,'employees').length,1);db.close();
});

test('concurrent edits fail and salary changes require effective dates',async()=>{
  const {db,employee,call}=fixture();
  const updated=await call(`/api/employees/${employee.id}`,{version:1,nameEn:'Changed'},'PUT');
  await assert.rejects(call(`/api/employees/${employee.id}`,{version:1,nameEn:'Stale'},'PUT'),e=>e.status===409);
  await assert.rejects(call(`/api/employees/${employee.id}`,{version:updated.version,basicSalaryHalala:600000},'PUT'),/effective date/);
  const salary=await call(`/api/employees/${employee.id}`,{version:updated.version,basicSalaryHalala:600000,effectiveDate:'2026-11-01'},'PUT');
  assert.equal(salary.basicSalaryHalala,600000);
  assert.equal(db.prepare('SELECT count(*) n FROM salary_history WHERE employee_id=?').get(employee.id).n,2);db.close();
});

test('custom field archive preserves historical typed values and stable keys',async()=>{
  const {db,employee,call}=fixture();
  const field=await call('/api/customFields',{key:'health_date',labelAr:'تاريخ',labelEn:'Date',type:'date'});
  const updated=await call(`/api/employees/${employee.id}`,{version:1,customValues:{health_date:'2027-01-01'}},'PUT');
  await assert.rejects(call(`/api/customFields/${field.id}`,{version:1,type:'text'},'PUT'),e=>e.status===409);
  await call(`/api/customFields/${field.id}/archive`,{reason:'Archived definition'});
  assert.equal(getRecord(db,'employees',updated.id).customValues.health_date,'2027-01-01');db.close();
});

test('annual leave approval is charged once and cancellation reverses once',async()=>{
  const {db,employee,call}=fixture();
  const before=leaveBalance(db,employee,'2026-11-10').availableDays;
  const record=await call('/api/leave',{employeeId:employee.id,type:'annual',startDate:'2026-11-10',endDate:'2026-11-12'});
  await call(`/api/leave/${record.id}/approve`);await call(`/api/leave/${record.id}/approve`);
  assert.equal(leaveBalance(db,employee,'2026-11-10').availableDays,before-3);
  assert.equal(leaveBalance(db,employee,'2026-11-10').usedDays,3);
  const overlap=await call('/api/leave',{employeeId:employee.id,type:'annual',startDate:'2026-11-11',endDate:'2026-11-13'});
  await assert.rejects(call(`/api/leave/${overlap.id}/approve`),e=>e.status===409);
  await call(`/api/leave/${record.id}/cancel`,{reason:'Plan changed'});await call(`/api/leave/${record.id}/cancel`,{reason:'Retry'});
  assert.equal(leaveBalance(db,employee,'2026-11-10').availableDays,before);
  assert.equal(leaveBalance(db,employee,'2026-11-10').usedDays,0);
  assert.equal(db.prepare('SELECT count(*) n FROM leave_ledger').get().n,2);db.close();
});

test('sick leave year continues across January and pay-band boundary',async()=>{
  const {db,employee,call}=fixture();
  const first=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2025-12-10',endDate:'2026-01-08'});
  const approved=await call(`/api/leave/${first.id}/approve`);assert.equal(approved.sickBreakdown.fullDays,30);
  const second=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2026-01-15',endDate:'2026-01-19'});
  const next=await call(`/api/leave/${second.id}/approve`);assert.equal(next.sickBreakdown.yearStart,'2025-12-10');
  assert.equal(next.sickBreakdown.threeQuarterDays,5);assert.equal(next.sickBreakdown.fullDays,0);db.close();
});

test('as-of annual opening replaces historic accrual and cannot be imported twice',async()=>{
  const {db,employee,call}=fixture();
  const input={asOf:'2026-01-01',daysMilli:25000,reference:'OPEN-001',reason:'Reviewed legacy balance'};
  await call(`/api/employees/${employee.id}/leave-opening`,input);
  assert.equal(leaveBalance(db,employee,'2026-01-01').availableDays,25);
  await call(`/api/employees/${employee.id}/leave-opening`,input);
  assert.equal(db.prepare('SELECT count(*) n FROM leave_ledger').get().n,1);
  await assert.rejects(call(`/api/employees/${employee.id}/leave-opening`,{...input,daysMilli:26000}),e=>e.status===409);
  await assert.rejects(call(`/api/employees/${employee.id}/leave-opening`,{...input,reference:'OPEN-002'}),e=>e.status===409);db.close();
});

test('opening balance corrections change the ledger only once approved',async()=>{
  const {db,employee,call}=fixture();
  await call(`/api/employees/${employee.id}/leave-opening`,{asOf:'2026-01-01',daysMilli:25000,reference:'OPEN-001',reason:'Reviewed legacy balance'});
  const request=await call(`/api/employees/${employee.id}/leave-opening-request`,{daysMilli:21500,asOf:'2026-02-01',reason:'Year-end reconciliation with the payroll file'});
  assert.equal(request.status,'pending');
  await assert.rejects(call(`/api/employees/${employee.id}/leave-opening-request`,{daysMilli:21000,asOf:'2026-02-01',reason:'Duplicate attempt'}),e=>e.status===409);
  const edited=await call(`/api/employees/${employee.id}/leave-opening-request-edit`,{requestId:request.id,daysMilli:22000,asOf:'2026-02-01',reason:'Year-end reconciliation with the payroll file'});
  assert.equal(edited.daysMilli,22000);
  assert.equal(leaveBalance(db,employee,'2026-02-01').availableDays,27.548);
  const approved=await call(`/api/employees/${employee.id}/leave-opening-request-decide`,{requestId:request.id,decision:'approve',note:'Checked against the payroll export'});
  assert.equal(approved.status,'approved');
  assert.equal(leaveBalance(db,employee,'2026-02-01').availableDays,22);
  const ledger=db.prepare("SELECT data FROM leave_ledger WHERE employee_id=? AND kind='opening' ORDER BY rowid DESC LIMIT 1").get(employee.id);
  assert.equal(JSON.parse(ledger.data).asOf,'2026-02-01');
  await assert.rejects(call(`/api/employees/${employee.id}/leave-opening-request-edit`,{requestId:request.id,daysMilli:23000,asOf:'2026-02-01',reason:'Too late'}),e=>e.status===409);
  const withdrawn=await call(`/api/employees/${employee.id}/leave-opening-request`,{daysMilli:20000,asOf:'2026-02-01',reason:'Second reviewed attempt'});
  await call(`/api/employees/${employee.id}/leave-opening-request-withdraw`,{requestId:withdrawn.id});
  assert.equal(leaveBalance(db,employee,'2026-02-01').availableDays,22);
  assert.equal(db.prepare("SELECT status FROM leave_opening_requests WHERE id=?").get(withdrawn.id).status,'withdrawn');
  db.close();
});

test('overnight corrections preserve raw events and require a reason',async()=>{
  const {db,employee,call}=fixture();
  const record=await call('/api/attendance',{employeeId:employee.id,workDate:'2026-11-07',scheduledStart:'22:00',scheduledEnd:'06:00',checkIn:'22:10',checkOut:'06:05'});
  assert.equal(record.workedMinutes,475);assert.equal(record.automaticDeductionHalalas,0);
  await assert.rejects(call(`/api/attendance/${record.id}`,{version:1,checkIn:'22:00'},'PUT'),/Correction reason/);
  const fixed=await call(`/api/attendance/${record.id}`,{version:1,checkIn:'22:00',reason:'Verified original punch'},'PUT');
  assert.equal(fixed.workedMinutes,485);assert.equal(fixed.originalEvents.checkIn,'22:10');assert.equal(fixed.corrections.length,1);db.close();
});

test('advance repayments reconcile exactly and reject over-recovery',async()=>{
  const {db,employee,call}=fixture();
  const advance=await call('/api/advances',{employeeId:employee.id,amountHalala:100001});
  await call(`/api/advances/${advance.id}/approve`);
  const disbursed=await call(`/api/advances/${advance.id}/disburse`,{reference:'BANK-001'});
  await call(`/api/advances/${advance.id}/disburse`,{reference:'BANK-001'});
  await assert.rejects(call(`/api/advances/${advance.id}`,{version:disbursed.version,outstandingHalala:0},'PUT'),e=>e.status===409);
  await call(`/api/advances/${advance.id}/repay`,{amountHalala:25001,reference:'REPAY-001'});
  const retry=await call(`/api/advances/${advance.id}/repay`,{amountHalala:25001,reference:'REPAY-001'});assert.equal(retry.outstandingHalala,75000);
  await assert.rejects(call(`/api/advances/${advance.id}/repay`,{amountHalala:75001,reference:'OVER'}),e=>e.status===409);
  assert.equal(db.prepare('SELECT sum(amount_halala) total FROM finance_ledger').get().total,75000);
  const final=await call(`/api/advances/${advance.id}/repay`,{amountHalala:75000,reference:'FINAL-REPAY'});assert.equal(final.status,'repaid');
  const finalRetry=await call(`/api/advances/${advance.id}/repay`,{amountHalala:75000,reference:'FINAL-REPAY'});assert.equal(finalRetry.outstandingHalala,0);
  await assert.rejects(call(`/api/advances/${advance.id}/repay`,{amountHalala:74999,reference:'FINAL-REPAY'}),e=>e.status===409);
  assert.equal(db.prepare('SELECT sum(amount_halala) total FROM finance_ledger').get().total,0);db.close();
});

test('posting unreviewed deductions fails closed and shortage reports create no debt',async()=>{
  const {db,employee,branch,call}=fixture();
  const shortage=await call('/api/shortages',{branchId:branch.id,businessDate:'2026-11-07',expectedHalala:50000,countedHalala:49975});
  assert.equal(shortage.shortageHalala,25);assert.equal(shortage.employeeLiabilityHalala,0);
  assert.equal(listRecords(db,'deductions').length,0);
  const deduction=await call('/api/deductions',{employeeId:employee.id,amountHalala:1000,category:'other_authorized',period:'2026-11',legalBasis:'Draft review basis',reason:'Example'});
  await call(`/api/deductions/${deduction.id}/approve`,{legalBasis:'Draft review basis',reason:'Example'});
  await assert.rejects(call(`/api/deductions/${deduction.id}/post`),e=>e.status===409&&e.code==='RULE_REVIEW_REQUIRED');
  assert.equal(db.prepare('SELECT count(*) n FROM finance_ledger').get().n,0);db.close();
});

test('issued template snapshots remain frozen and viewer preview protects variables',async()=>{
  const {db,employee,call}=fixture();
  const template=await call('/api/templates',{nameAr:'بيان',nameEn:'Statement',content:'الموظف {{employee.name_ar}}'});
  await call(`/api/templates/${template.id}/approve`,{reason:'Company wording approved'});
  const issued=await call(`/api/templates/${template.id}/issue`,{employeeId:employee.id});
  await call(`/api/employees/${employee.id}`,{version:1,nameAr:'اسم جديد'},'PUT');
  assert.equal(getRecord(db,'issued',issued.id).content,'الموظف اسم تجريبي');
  const viewer={id:'viewer',role:'viewer',permissions:{salary:false,identity:false},branches:[]};
  const preview=await call(`/api/templates/${template.id}/preview`,{employeeId:employee.id},'POST',viewer);
  assert.equal(Object.hasOwn(preview.variables,'salary.basic'),false);
  const salary=await call('/api/templates',{nameEn:'Salary',content:'{{salary.basic}}'});
  await assert.rejects(call(`/api/templates/${salary.id}/preview`,{employeeId:employee.id},'POST',viewer),e=>e.status===403);
  await assert.rejects(call('/api/employees',{number:'V',nameEn:'Forbidden'},'POST',viewer),e=>e.status===403);db.close();
});

test('reminder retries deduplicate and a renewal resolves stale reminders',async()=>{
  const {db,employee,call}=fixture();
  const now=new Date(),date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  await call(`/api/employees/${employee.id}`,{version:1,iqamaExpiry:date},'PUT');
  const first=await call('/api/jobs/run');const retry=await call('/api/jobs/run');assert.equal(first.generated,1);assert.equal(retry.generated,0);
  await call(`/api/employees/${employee.id}`,{version:2,iqamaExpiry:'2030-01-01'},'PUT');
  const renewed=await call('/api/jobs/run');assert.equal(renewed.resolved,1);assert.equal(listRecords(db,'notifications')[0].status,'resolved');db.close();
});

test('reminder titles name the employee, document type and remaining days',async()=>{
  const {db,employee,call}=fixture();const rule=listRecords(db,'reminderRules').find(r=>(r.documentTypes||[]).includes('contract'));
  await call(`/api/reminderRules/${rule.id}`,{version:rule.version,thresholds:[30,7,0],documentTypes:['iqama','contract']},'PUT');
  await call(`/api/employees/${employee.id}`,{version:1,iqamaExpiry:'2026-11-27'},'PUT');
  await call('/api/contracts',{employeeId:employee.id,type:'fixed',startDate:'2026-01-01',endDate:'2026-12-07'});
  runReminders(db,{now:new Date('2026-11-07T09:00:00+03:00')});
  const notifications=listRecords(db,'notifications');
  const iqama=notifications.find(n=>n.type==='iqama'),contract=notifications.find(n=>n.type==='contract');
  assert.equal(iqama.titleAr,'إقامة اسم تجريبي تنتهي خلال 20 يوم');
  assert.equal(iqama.titleEn,'Iqama for Fictional Person expires in 20 days');
  assert.equal(contract.titleAr,'عقد اسم تجريبي ينتهي خلال 30 يوم');
  assert.equal(contract.titleEn,'Contract for Fictional Person expires in 30 days');
  updateRecord(db,'notifications',iqama.id,{titleAr:'مستند يحتاج إلى متابعة',titleEn:'Document needs attention'},{internal:true});
  runReminders(db,{now:new Date('2026-11-07T09:00:00+03:00')});
  assert.equal(getRecord(db,'notifications',iqama.id).titleAr,'إقامة اسم تجريبي تنتهي خلال 20 يوم');
  db.close();
});

test('configured reminder thresholds distinguish due today, overdue and contract action dates',async()=>{
  const {db,employee,call}=fixture();const rule=listRecords(db,'reminderRules').find(r=>(r.documentTypes||[]).includes('contract'));
  await call(`/api/reminderRules/${rule.id}`,{version:rule.version,thresholds:[30,7,0],documentTypes:['contract','contract_notice','iqama']},'PUT');
  await call(`/api/employees/${employee.id}`,{version:1,iqamaExpiry:'2026-11-07'},'PUT');
  await call('/api/contracts',{employeeId:employee.id,type:'fixed',startDate:'2026-01-01',endDate:'2026-12-07',noticeDays:30});
  const first=runReminders(db,{now:new Date('2026-11-07T09:00:00+03:00')});assert.equal(first.generated,3);
  const due=listRecords(db,'notifications').filter(n=>n.threshold===0);assert.equal(due.length,2);assert.ok(due.some(n=>n.type==='contract_notice'&&n.dueDate==='2026-11-07'));
  const next=runReminders(db,{now:new Date('2026-11-08T09:00:00+03:00')});assert.equal(next.generated,2);
  assert.equal(listRecords(db,'notifications').filter(n=>n.status!=='resolved'&&n.urgency==='overdue').length,2);
  assert.equal(listRecords(db,'notifications').filter(n=>n.threshold===0&&n.status!=='resolved').length,0);
  assert.equal(runReminders(db,{now:new Date('2026-11-08T09:00:00+03:00')}).generated,0);db.close();
});

test('recurring rotation and split schedules survive shift-definition edits',async()=>{
  const {db,employee,call}=fixture();
  const shift=await call('/api/shifts',{nameEn:'Split overnight',segments:[{start:'20:00',end:'23:00'},{start:'00:30',end:'03:00'}],graceMinutes:5});
  const assignment=await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-01',weekdays:[0,1,2,3,4,5,6],rotationWeeks:2,rotationOffset:0});
  assert.equal(schedulesForDate(db,'2026-11-02').length,1);assert.equal(schedulesForDate(db,'2026-11-09').length,0);assert.equal(schedulesForDate(db,'2026-11-16').length,1);
  await call(`/api/shifts/${shift.id}`,{version:1,segments:[{start:'18:00',end:'22:00'}]},'PUT');
  const schedule=schedulesForDate(db,'2026-11-02')[0];assert.equal(schedule.assignmentId,assignment.id);assert.equal(schedule.scheduleSnapshot.windows[1].end,'03:00');
  recalculateAttendance(db,{fromDate:'2026-11-02',now:new Date('2026-11-03T04:00:00+03:00')});assert.equal(listRecords(db,'attendance')[0].scheduledMinutes,330);
  await assert.rejects(call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-02',weekdays:[1]}),e=>e.status===409);db.close();
});

test('shift effective dates bound scheduling, conflicts and recalculation',async()=>{
  const {db,employee,call}=fixture();
  const first=await call('/api/shifts',{nameEn:'First',startTime:'08:00',endTime:'12:00',effectiveFrom:'2026-11-01',effectiveTo:'2026-11-10'});
  const second=await call('/api/shifts',{nameEn:'Second',startTime:'13:00',endTime:'17:00',effectiveFrom:'2026-11-11'});
  await assert.rejects(call(`/api/shifts/${first.id}`,{version:1,effectiveTo:'2026-10-31'},'PUT'),/Shift effective end/);
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:first.id,startDate:'2026-11-01',weekdays:[0,1,2,3,4,5,6]});
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:second.id,startDate:'2026-11-01',weekdays:[0,1,2,3,4,5,6]});
  assert.equal(schedulesForDate(db,'2026-10-31').length,0);
  assert.deepEqual(schedulesForDate(db,'2026-11-10').map(s=>s.shiftId),[first.id]);
  assert.deepEqual(schedulesForDate(db,'2026-11-11').map(s=>s.shiftId),[second.id]);
  const result=recalculateAttendance(db,{fromDate:'2026-11-10',toDate:'2026-11-11',now:new Date('2026-11-12T08:00:00+03:00')});
  assert.equal(result.created,2);
  assert.equal(listRecords(db,'attendance').length,2);
  db.close();
});

test('schedule recalculation defers absence until overnight shift closure and skips locked payroll',async()=>{
  const {db,employee,call}=fixture();
  const shift=await call('/api/shifts',{nameEn:'Overnight',startTime:'22:00',endTime:'06:00'});
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-07',endDate:'2026-11-08',weekdays:[0,1,2,3,4,5,6]});
  const before=recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-07T21:00:00+03:00')});assert.equal(before.created,1);let record=listRecords(db,'attendance')[0];assert.equal(record.status,'scheduled');assert.equal(record.automaticDeductionHalalas,0);
  recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-08T05:00:00+03:00')});assert.equal(listRecords(db,'attendance')[0].status,'awaiting_punch');
  recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-08T07:00:00+03:00')});assert.equal(listRecords(db,'attendance')[0].status,'absent');
  const retry=recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-08T07:00:00+03:00')});assert.equal(retry.updated,0);assert.equal(retry.unchanged,1);
  const payroll=await call('/api/payroll',{period:'2026-11'});updateRecord(db,'payroll',payroll.id,{status:'locked'},{internal:true});
  const locked=recalculateAttendance(db,{fromDate:'2026-11-08',now:new Date('2026-11-09T07:00:00+03:00')});assert.deepEqual(locked.skippedLocked,['2026-11-08']);assert.equal(listRecords(db,'attendance').length,1);db.close();
});

test('attendance recalculation preserves corrected punches and flags approved-leave conflict',async()=>{
  const {db,employee,call}=fixture();const shift=await call('/api/shifts',{nameEn:'Day',startTime:'08:00',endTime:'16:00'});
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-07',weekdays:[0,1,2,3,4,5,6]});
  const raw=await call('/api/attendance',{employeeId:employee.id,shiftId:shift.id,workDate:'2026-11-07',checkIn:'08:15',checkOut:'16:00'});
  const corrected=await call(`/api/attendance/${raw.id}`,{version:1,checkIn:'08:00',reason:'Verified clock evidence'},'PUT');
  const leave=await call('/api/leave',{employeeId:employee.id,type:'annual',startDate:'2026-11-07',endDate:'2026-11-07'});await call(`/api/leave/${leave.id}/approve`);
  recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-07T18:00:00+03:00')});const record=getRecord(db,'attendance',raw.id);
  assert.equal(record.status,'leave_conflict');assert.equal(record.checkIn,'08:00');assert.equal(record.originalEvents.checkIn,'08:15');assert.deepEqual(record.corrections,corrected.corrections);
  const data=Object.fromEntries(Object.keys((await call('/api/bootstrap',{},'GET'))).filter(k=>k!=='stats').map(k=>[k,[]]));Object.assign(data,await call('/api/bootstrap',{},'GET'));
  const stats=computeStats(db,data,new Date('2026-11-07T18:00:00+03:00'));assert.equal(stats.scheduledToday,1);assert.equal(stats.attendanceEligibleToday,0);assert.equal(stats.attendanceRate,null);db.close();
});

test('schedule recalculation leaves manual-override attendance untouched',async()=>{
  const {db,employee,call}=fixture();
  const shift=await call('/api/shifts',{nameEn:'Day',startTime:'08:00',endTime:'16:00'});
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-07',weekdays:[0,1,2,3,4,5,6]});
  recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-07T18:00:00+03:00')});
  const record=listRecords(db,'attendance')[0];
  updateRecord(db,'attendance',record.id,{manualOverride:true,status:'present',manualStatus:'present'},{internal:true});
  const out=recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-08T07:00:00+03:00')});
  const after=getRecord(db,'attendance',record.id);
  assert.equal(after.status,'present');assert.equal(after.manualOverride,true);assert.equal(listRecords(db,'attendance').length,1);assert.equal(out.unchanged,1);
  db.close();
});

test('schedule recalculation skips a day whose attendance row is in the recycle bin',async()=>{
  const {db,employee,call}=fixture();
  const shift=await call('/api/shifts',{nameEn:'Day',startTime:'08:00',endTime:'16:00'});
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-07',weekdays:[0,1,2,3,4,5,6]});
  recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-07T18:00:00+03:00')});
  const record=listRecords(db,'attendance')[0];
  moveToTrash(db,{collection:'attendance',recordId:record.id,userId:'test',reason:'test trash',audit:()=>{}});
  const out=recalculateAttendance(db,{fromDate:'2026-11-07',now:new Date('2026-11-08T07:00:00+03:00')});
  assert.equal(out.created,0);assert.equal(out.skippedTrashed,1);assert.equal(listRecords(db,'attendance').length,0);
  db.close();
});

test('dashboard denominator includes assigned staff who have no attendance record',async()=>{
  const {db,employee,call}=fixture();const shift=await call('/api/shifts',{nameEn:'Day',startTime:'08:00',endTime:'16:00'});
  await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-07',weekdays:[0,1,2,3,4,5,6]});
  const data=await call('/api/bootstrap',{},'GET');assert.equal(data.attendance.length,0);
  const stats=computeStats(db,data,new Date('2026-11-07T18:00:00+03:00'));assert.equal(stats.scheduledToday,1);assert.equal(stats.presentToday,0);assert.equal(stats.attendanceRate,0);assert.equal(stats.absentToday,1);db.close();
});

test('payroll refuses to finalise a line that has no salary to compute from',async()=>{
  const prior=process.env.HR_FINANCIAL_RULES_REVIEWED;process.env.HR_FINANCIAL_RULES_REVIEWED='true';
  try{
    const {db,call}=fixture();
    await assert.rejects(call('/api/payroll',{period:'2026-10',lines:[{calculationStatus:'complete',netHalala:1}]}),e=>e.status===409);
    await call('/api/employees',{number:'0000124',nameEn:'Unpaid Person',joinDate:'2021-03-01'});
    let payroll=await call('/api/payroll',{period:'2026-11'});
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    const blank=payroll.lines.find(line=>line.grossHalala===0);
    assert.ok(blank,'a salary-less employee must still be listed');
    assert.equal(blank.calculationStatus,'review_required');
    assert.match(blank.explanation,/No salary is recorded/);
    assert.equal(payroll.lines.filter(line=>line.grossHalala>0).every(line=>line.calculationStatus==='complete'),true);
    await call(`/api/payroll/${payroll.id}/validate`);
    await assert.rejects(call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true}),e=>e.status===409&&e.code==='PAYROLL_CALCULATION_INCOMPLETE');
    db.close();
  }finally{if(prior===undefined)delete process.env.HR_FINANCIAL_RULES_REVIEWED;else process.env.HR_FINANCIAL_RULES_REVIEWED=prior;}
});

test('an automatic payroll validates and approves without typing a single figure',async()=>{
  const prior=process.env.HR_FINANCIAL_RULES_REVIEWED;process.env.HR_FINANCIAL_RULES_REVIEWED='true';
  const {db,employee,call}=fixture();
  try{
    const shift=await call('/api/shifts',{nameEn:'Weekday shift',startTime:'09:00',endTime:'17:00'});
    await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-01',weekdays:[1,2,3,4,5]});
    let deduction=await call('/api/deductions',{employeeId:employee.id,period:'2026-11',amountHalala:20000,category:'disciplinary',reason:'Recorded warning'});
    deduction=await call(`/api/deductions/${deduction.id}/approve`,{reason:'Verified warning issued',legalBasis:'Article 88 internal penalty schedule'});
    assert.equal(deduction.status,'approved');
    let payroll=await call('/api/payroll',{period:'2026-11'});
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    const line=payroll.lines[0];
    assert.equal(line.calculationStatus,'complete');
    assert.equal(line.autoCalculated,true);
    assert.ok(line.basis.attendance.scheduledDays>=20);
    assert.ok(line.unpaidTimeHalala>0);
    assert.equal(line.deductionHalala,20000);
    assert.equal(payroll.totals.netHalala,line.netHalala);
    assert.deepEqual(payroll.warnings,[]);
    const validated=await call(`/api/payroll/${payroll.id}/validate`);
    assert.equal(validated.status,'validated');
    const approved=await call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true});
    assert.equal(approved.status,'approved');
    assert.equal(approved.lines[0].reviewedInput,undefined);
    db.close();
  }finally{if(prior===undefined)delete process.env.HR_FINANCIAL_RULES_REVIEWED;else process.env.HR_FINANCIAL_RULES_REVIEWED=prior;}
});

test('advance schedules are advisory and partial direct repayment reversals reconcile once',async()=>{
  const {db,employee,call}=fixture();let advance=await call('/api/advances',{employeeId:employee.id,amountHalala:100001});
  await call(`/api/advances/${advance.id}/approve`);await call(`/api/advances/${advance.id}/disburse`,{reference:'DISB'});
  advance=await call(`/api/advances/${advance.id}/repay`,{amountHalala:25001,reference:'R1'});
  await assert.rejects(call(`/api/advances/${advance.id}/reschedule`,{version:advance.version,installments:[{dueDate:'2026-12-01',amountHalala:75001}],reason:'New plan'}),e=>e.status===409);
  advance=await call(`/api/advances/${advance.id}/reschedule`,{version:advance.version,installments:[{dueDate:'2026-12-01',amountHalala:30000},{dueDate:'2027-01-01',amountHalala:45000}],reason:'New plan'});
  assert.equal(advance.outstandingHalala,75000);assert.equal(db.prepare('SELECT count(*) n FROM finance_ledger').get().n,2);
  await call(`/api/advances/${advance.id}/repay`,{amountHalala:25000,reference:'R2'});
  const body={reference:'R2',reversalReference:'REV-R2-1',amountHalala:10000,reason:'Verified receipt correction'};
  const reversed=await call(`/api/advances/${advance.id}/reverse-repayment`,body);assert.equal(reversed.outstandingHalala,60000);
  const retry=await call(`/api/advances/${advance.id}/reverse-repayment`,body);assert.equal(retry.outstandingHalala,60000);
  await assert.rejects(call(`/api/advances/${advance.id}/reverse-repayment`,{...body,amountHalala:10001}),e=>e.status===409);
  await assert.rejects(call(`/api/advances/${advance.id}/reverse-repayment`,{...body,reversalReference:'REV-OVER',amountHalala:15001}),e=>e.status===409);
  const statement=await call(`/api/advances/${advance.id}/statement`,{},'GET');assert.equal(statement.ledgerOutstandingHalala,60000);assert.equal(statement.reconciled,true);assert.equal(statement.scheduleNeedsReview,true);db.close();
});

test('reviewed payroll inputs freeze an exact worksheet and manual settlement retries once',async()=>{
  {
    const {db,employee,call}=fixture();const policy=await call('/api/policies',{nameEn:'Reviewed wage convention',effectiveDate:'2026-01-01'});let payroll=await call('/api/payroll',{period:'2026-11'});
    payroll=await call(`/api/payroll/${payroll.id}/review-line`,{version:payroll.version,employeeId:employee.id,earningsDueHalala:400000,additionsHalala:10000,unpaidTimeHalala:20000,sickPayAdjustmentHalala:10000,employerCostHalala:50000,policyId:policy.id,ruleReference:'Reviewed purpose-specific wage basis',evidenceReference:'REVIEW-2026-11-001',reason:'Verified company records'});
    assert.equal(payroll.lines[0].wagesDueHalala,380000);assert.equal(payroll.lines[0].employerCostHalala,50000);assert.equal(payroll.lines[0].netHalala,380000);
    await call(`/api/payroll/${payroll.id}/validate`);await call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true});payroll=await call(`/api/payroll/${payroll.id}/lock`);
    assert.equal(payroll.snapshot.lines[0].wagesDueHalala,380000);assert.equal(payroll.totals.employerCostHalala,50000);
    await call(`/api/payroll/${payroll.id}/lock`);assert.equal(db.prepare("SELECT count(*) n FROM finance_ledger WHERE kind='payroll_prepared'").get().n,1);
    await call(`/api/employees/${employee.id}`,{version:1,basicSalaryHalala:700000,effectiveDate:'2026-12-01'},'PUT');assert.equal(getRecord(db,'payroll',payroll.id).snapshot.lines[0].wagesDueHalala,380000);
    const settled=await call(`/api/payroll/${payroll.id}/settle`,{reference:'EXTERNAL-PAYMENT-EVIDENCE'});assert.equal(settled.status,'settled');await call(`/api/payroll/${payroll.id}/settle`,{reference:'EXTERNAL-PAYMENT-EVIDENCE'});
    assert.equal(db.prepare("SELECT count(*) n FROM finance_ledger WHERE kind='payroll_settlement_recorded'").get().n,1);db.close();
  }
});

test('deduction ceilings use reviewed wages after unpaid-time adjustments',async()=>{
  const prior=process.env.HR_FINANCIAL_RULES_REVIEWED;process.env.HR_FINANCIAL_RULES_REVIEWED='true';
  try{
    const {db,employee,call}=fixture();const policy=await call('/api/policies',{nameEn:'Wages due basis',effectiveDate:'2026-01-01'});const advance=await call('/api/advances',{employeeId:employee.id,amountHalala:100000});await call(`/api/advances/${advance.id}/approve`);await call(`/api/advances/${advance.id}/disburse`,{reference:'DISB-LOAN'});
    const deduction=await call('/api/deductions',{employeeId:employee.id,amountHalala:6000,advanceId:advance.id,category:'employer_loan',period:'2026-11',legalBasis:'Employer loan category',reason:'Installment review'});await call(`/api/deductions/${deduction.id}/approve`,{legalBasis:'Employer loan category',reason:'Installment review'});
    let payroll=await call('/api/payroll',{period:'2026-11'});payroll=await call(`/api/payroll/${payroll.id}/review-line`,{version:payroll.version,employeeId:employee.id,earningsDueHalala:100000,unpaidTimeHalala:50000,policyId:policy.id,ruleReference:'Reviewed current wages due',evidenceReference:'BASIS-001',reason:'Unpaid time reviewed'});
    assert.equal(payroll.lines[0].wagesDueHalala,50000);assert.equal(payroll.lines[0].validation.allowed,false);
    await assert.rejects(call(`/api/deductions/${deduction.id}/post`),e=>e.status===409&&/limit/.test(e.message));assert.equal(getRecord(db,'advances',advance.id).outstandingHalala,100000);db.close();
  }finally{if(prior===undefined)delete process.env.HR_FINANCIAL_RULES_REVIEWED;else process.env.HR_FINANCIAL_RULES_REVIEWED=prior;}
});

test('leave approval and cancellation cannot cross a locked middle or end month',async()=>{
  const {db,employee,call}=fixture();
  try{
    const approved=await call('/api/leave',{employeeId:employee.id,type:'annual',startDate:'2026-11-29',endDate:'2026-12-02'});
    await call(`/api/leave/${approved.id}/approve`);
    const locked=await call('/api/payroll',{period:'2026-12'});updateRecord(db,'payroll',locked.id,{status:'locked'},{internal:true});
    await assert.rejects(call(`/api/leave/${approved.id}/cancel`,{reason:'Correction requested'}),e=>e.status===409&&/locked/i.test(e.message));
    assert.equal(getRecord(db,'leave',approved.id).status,'approved');
    const otherEmployee=await call('/api/employees',{number:'0000124',nameEn:'Another Fictional Person',joinDate:'2020-01-01'});
    const spanning=await call('/api/leave',{employeeId:otherEmployee.id,type:'other',startDate:'2026-11-01',endDate:'2027-01-01'});
    await assert.rejects(call(`/api/leave/${spanning.id}/approve`),e=>e.status===409&&/locked/i.test(e.message));
    assert.equal(getRecord(db,'leave',spanning.id).status,'pending');
  }finally{db.close();}
});

test('a locked attendance work date cannot be moved into an unlocked month',async()=>{
  const {db,employee,call}=fixture();
  try{
    const attendance=await call('/api/attendance',{employeeId:employee.id,workDate:'2026-11-07',scheduledStart:'08:00',scheduledEnd:'16:00',checkIn:'08:00',checkOut:'16:00'});
    const payroll=await call('/api/payroll',{period:'2026-11'});updateRecord(db,'payroll',payroll.id,{status:'locked'},{internal:true});
    await assert.rejects(call(`/api/attendance/${attendance.id}`,{version:attendance.version,workDate:'2026-12-07',reason:'Move date'},'PUT'),e=>e.status===409&&/locked/i.test(e.message));
    assert.equal(getRecord(db,'attendance',attendance.id).workDate,'2026-11-07');
  }finally{db.close();}
});

test('cancelling earlier sick leave cannot leave later approved pay bands stale',async()=>{
  const {db,employee,call}=fixture();
  try{
    const first=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2026-01-01',endDate:'2026-01-30'});await call(`/api/leave/${first.id}/approve`);
    const second=await call('/api/leave',{employeeId:employee.id,type:'sick',startDate:'2026-02-01',endDate:'2026-02-05'});await call(`/api/leave/${second.id}/approve`);
    assert.equal(getRecord(db,'leave',second.id).sickBreakdown.threeQuarterDays,5);
    await assert.rejects(call(`/api/leave/${first.id}/cancel`,{reason:'Earlier record correction'}),e=>e.status===409&&/later approved/i.test(e.message));
    assert.equal(getRecord(db,'leave',first.id).status,'approved');
    await call(`/api/leave/${second.id}/cancel`,{reason:'Cancel dependent record first'});
    await call(`/api/leave/${first.id}/cancel`,{reason:'Earlier record correction'});
    assert.equal(getRecord(db,'leave',first.id).status,'cancelled');
  }finally{db.close();}
});

test('salary autofill uses the issue date rather than a later salary in the same month',async t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-11-07T09:00:00Z')});
  const {db,employee,call}=fixture();
  try{
    await call(`/api/employees/${employee.id}`,{version:employee.version,basicSalaryHalala:900000,effectiveDate:'2026-11-20'},'PUT');
    const template=await call('/api/templates',{nameEn:'Salary basis check',content:'Basic: {{salary.basic}}',language:'en'});
    const preview=await call(`/api/templates/${template.id}/preview`,{employeeId:employee.id});
    assert.equal(preview.content,'Basic: 5000.00');
  }finally{db.close();}
});

test('salary autofill requires an effective salary and resolves same-timestamp changes deterministically',async()=>{
  const {db,employee,call}=fixture();
  try{
    const template=await call('/api/templates',{nameEn:'Salary history check',content:'Basic: {{salary.basic}}',language:'en'});
    const futureEmployee=await call('/api/employees',{number:'0000124',nameEn:'Future Fictional Person',joinDate:'2099-01-01',basicSalaryHalala:900000});
    const missing=await call(`/api/templates/${template.id}/preview`,{employeeId:futureEmployee.id});
    assert.deepEqual(missing.missing,['salary.basic']);
    let updated=await call(`/api/employees/${employee.id}`,{version:employee.version,basicSalaryHalala:600000,effectiveDate:'2020-01-01'},'PUT');
    updated=await call(`/api/employees/${employee.id}`,{version:updated.version,basicSalaryHalala:700000,effectiveDate:'2020-01-01'},'PUT');
    db.prepare('UPDATE salary_history SET created_at=? WHERE employee_id=?').run('2026-11-07T09:00:00.000Z',employee.id);
    const preview=await call(`/api/templates/${template.id}/preview`,{employeeId:employee.id});
    assert.equal(preview.content,'Basic: 7000.00');
  }finally{db.close();}
});

test('department-only transfers retain an effective-dated employment history entry',async()=>{
  const {db,employee,call}=fixture();
  try{
    const department=await call('/api/departments',{nameEn:'New department'});
    await call(`/api/employees/${employee.id}`,{version:employee.version,departmentId:department.id,effectiveDate:'2026-11-01'},'PUT');
    const history=db.prepare('SELECT data,effective_date FROM employment_history WHERE employee_id=? ORDER BY rowid DESC').all(employee.id);
    assert.equal(history.length,2);assert.equal(JSON.parse(history[0].data).departmentId,department.id);assert.equal(history[0].effective_date,'2026-11-01');
  }finally{db.close();}
});

test('deductions reject invalid payroll months on creation and correction',async()=>{
  const {db,employee,call}=fixture();
  try{
    const input={employeeId:employee.id,amountHalala:1000,category:'other_authorized',period:'2026-13'};
    await assert.rejects(call('/api/deductions',input),e=>e.status===400);
    const deduction=await call('/api/deductions',{...input,period:'2026-11'});
    await assert.rejects(call(`/api/deductions/${deduction.id}`,{version:deduction.version,period:'2026-00'},'PUT'),e=>e.status===400);
    assert.equal(getRecord(db,'deductions',deduction.id).period,'2026-11');
  }finally{db.close();}
});

test('absence, attendance corrections and approved leave move the automatic wages due',async()=>{
  const {db,employee,call}=fixture();
  try{
    const shift=await call('/api/shifts',{nameEn:'Sunday shift',startTime:'08:00',endTime:'16:00'});
    await call('/api/shiftAssignments',{employeeId:employee.id,shiftId:shift.id,startDate:'2026-11-01',weekdays:[0]});
    const sundays=['2026-11-01','2026-11-08','2026-11-15','2026-11-22','2026-11-29'];
    let payroll=await call('/api/payroll',{period:'2026-11'});
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    const line=()=>payroll.lines.find(item=>item.employeeId===employee.id);
    assert.equal(line().calculationStatus,'complete');
    assert.equal(line().basis.attendance.scheduledDays,sundays.length);
    assert.equal(line().basis.attendance.absentDays,sundays.length);
    const daily=line().basis.dailyRateHalala;
    assert.equal(line().unpaidTimeHalala,daily*sundays.length);
    assert.equal(line().wagesDueHalala,500000-daily*sundays.length);
    const attendance=await call('/api/attendance',{employeeId:employee.id,workDate:sundays[0],shiftId:shift.id,checkIn:'08:00',checkOut:'16:00'});
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    assert.equal(line().basis.attendance.absentDays,sundays.length-1);
    assert.equal(line().unpaidTimeHalala,daily*(sundays.length-1));
    await call(`/api/attendance/${attendance.id}`,{version:attendance.version,checkIn:'09:30',reason:'Verified late arrival'},'PUT');
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    assert.ok(line().basis.attendance.lateMinutes>=90);
    assert.ok(line().unpaidTimeHalala>daily*(sundays.length-1));
    const leave=await call('/api/leave',{employeeId:employee.id,type:'annual',startDate:sundays[1],endDate:sundays[1]});
    await call(`/api/leave/${leave.id}/approve`);
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    assert.equal(line().basis.attendance.absentDays,sundays.length-2);
    assert.equal(line().basis.attendance.paidLeaveDays,1);
    assert.equal(line().calculationStatus,'complete');
  }finally{db.close();}
});

test('changing an approved payroll month recomputes the new period instead of reusing the review',async()=>{
  const prior=process.env.HR_FINANCIAL_RULES_REVIEWED;process.env.HR_FINANCIAL_RULES_REVIEWED='true';
  const {db,employee,call}=fixture();
  try{
    const policy=await call('/api/policies',{nameEn:'Period-specific review',effectiveDate:'2026-01-01'});
    let payroll=await call('/api/payroll',{period:'2026-11'});
    payroll=await call(`/api/payroll/${payroll.id}/review-line`,{version:payroll.version,employeeId:employee.id,earningsDueHalala:400000,policyId:policy.id,ruleReference:'Reviewed November earnings',evidenceReference:'NOV-EVIDENCE',reason:'November records checked'});
    assert.equal(payroll.lines[0].reviewedInput.evidenceReference,'NOV-EVIDENCE');
    await call(`/api/payroll/${payroll.id}/validate`);payroll=await call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true});
    payroll=await call(`/api/payroll/${payroll.id}`,{version:payroll.version,period:'2026-12'},'PUT');
    assert.equal(db.prepare("SELECT count(*) n FROM finance_ledger WHERE kind='payroll_prepared'").get().n,0);
    payroll=await call(`/api/payroll/${payroll.id}/calculate`);
    assert.equal(payroll.lines[0].reviewedInput,undefined);
    assert.equal(payroll.lines[0].autoCalculated,true);
    assert.equal(payroll.lines[0].basis.periodDays,31);
    assert.equal(payroll.lines[0].wagesDueHalala,500000);
  }finally{db.close();if(prior===undefined)delete process.env.HR_FINANCIAL_RULES_REVIEWED;else process.env.HR_FINANCIAL_RULES_REVIEWED=prior;}
});

test('manual attendance needs a schedule and rejects invalid calculation inputs as validation errors',async()=>{
  const {db,employee,call}=fixture();
  try{
    const base={employeeId:employee.id,workDate:'2026-11-07',checkIn:'08:00',checkOut:'16:00'};
    await assert.rejects(call('/api/attendance',base),e=>e.status===400&&/Select a shift|scheduled/i.test(e.message));
    const valid={...base,scheduledStart:'08:00',scheduledEnd:'16:00'};
    for(const invalid of [
      {segments:[{scheduledStart:'08:00'}]},
      {segments:[{start:'08:00',end:'12:00'},{start:'10:00',end:'14:00'}]},
      {segments:'invalid'},
      {segments:[null]},
      {checkIn:'25:00'},
      {graceMinutes:1.5},
      {checkIn:'2026-11-07T08:00:00'},
    ])await assert.rejects(call('/api/attendance',{...valid,...invalid}),e=>e.status===400&&e.code==='VALIDATION');
    await assert.rejects(call('/api/attendance',{...valid,shiftId:'missing-shift'}),e=>e.status===404);
    assert.equal(listRecords(db,'attendance').length,0);
    const shift=await call('/api/shifts',{nameEn:'Fictional day shift',startTime:'08:00',endTime:'16:00',segments:null});
    const saved=await call('/api/attendance',{...base,shiftId:shift.id});assert.equal(saved.workedMinutes,480);
    await assert.rejects(call(`/api/attendance/${saved.id}`,{version:saved.version,segments:[{start:'08:00'}],reason:'Invalid correction'},'PUT'),e=>e.status===400);
    assert.equal(getRecord(db,'attendance',saved.id).version,saved.version);
  }finally{db.close();}
});

test('reviewing several payroll lines at once keeps one policy and one evidence trail',async()=>{
  const {db,employee,call}=fixture();
  const second=await call('/api/employees',{number:'0000124',nameEn:'Second Person',joinDate:'2021-03-01',basicSalaryHalala:300000,allowancesHalala:0});
  const policy=await call('/api/policies',{nameEn:'Bulk reviewed convention',effectiveDate:'2026-01-01'});
  let payroll=await call('/api/payroll',{period:'2026-11'});
  payroll=await call(`/api/payroll/${payroll.id}/calculate`);
  assert.equal(payroll.lines.length,2);
  assert.equal(payroll.lines.every(l=>l.calculationStatus==='complete'&&l.autoCalculated===true),true);
  assert.equal(payroll.lines.find(l=>l.employeeId===employee.id).wagesDueHalala,500000);
  payroll=await call(`/api/payroll/${payroll.id}/review-lines`,{version:payroll.version,policyId:policy.id,ruleReference:'Article 87 review',evidenceReference:'NOV-2026-TIMESHEET',reason:'Reviewed November basis',lines:[
    {employeeId:employee.id,earningsDueHalala:500000,additionsHalala:25000,unpaidTimeHalala:0,sickPayAdjustmentHalala:0,employerCostHalala:60000},
    {employeeId:second.id,earningsDueHalala:300000}
  ]});
  assert.equal(payroll.lines.every(l=>l.calculationStatus==='complete'),true);
  const first=payroll.lines.find(l=>l.employeeId===employee.id);
  assert.equal(first.wagesDueHalala,525000);assert.equal(first.employerCostHalala,60000);assert.equal(first.reviewedInput.policyVersion,policy.version);
  const other=payroll.lines.find(l=>l.employeeId===second.id);
  assert.equal(other.wagesDueHalala,300000);assert.equal(other.employerCostHalala,0);
  assert.equal(payroll.totals.grossHalala,825000);
  await assert.rejects(call(`/api/payroll/${payroll.id}/review-lines`,{version:payroll.version,policyId:policy.id,ruleReference:'x',evidenceReference:'y',reason:'z',lines:[{employeeId:employee.id},{employeeId:employee.id}]}),e=>e.status===400);
  await assert.rejects(call(`/api/payroll/${payroll.id}/review-lines`,{version:payroll.version,policyId:policy.id,ruleReference:'x',evidenceReference:'y',reason:'z',lines:[{employeeId:'missing'}]}),e=>e.status===404);
  await assert.rejects(call(`/api/payroll/${payroll.id}/review-lines`,{version:payroll.version,lines:[{employeeId:employee.id}]}),e=>e.status===400);
  const validated=await call(`/api/payroll/${payroll.id}/validate`);
  assert.equal(validated.status,'validated');
  const approved=await call(`/api/payroll/${payroll.id}/approve`,{reviewConfirmed:true,reason:'Reconciled against the November timesheet'});assert.equal(approved.status,'approved');assert.equal(approved.approvedBy,'test-admin');
  db.close();
});
