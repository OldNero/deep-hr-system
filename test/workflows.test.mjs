import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createApplication} from '../server/index.mjs';
import {openDatabase} from '../server/db.mjs';

delete process.env.HR_FINANCIAL_RULES_REVIEWED;
process.env.STORAGE_PATH=path.resolve('test-output','workflow-uploads');
process.env.KEY_PATH=path.resolve('test-output','workflow-storage.key');
const ownerBody={companyNameAr:'شركة اختبار خيالية',companyNameEn:'Fictional Workflow Test',adminName:'Test owner',email:'owner@example.invalid',password:'Fictional-Workflow-Password!',branchNameAr:'فرع اختبار',branchNameEn:'Test branch'};
async function fixture(t){
  const db=openDatabase(':memory:');const {server}=createApplication({db,disableJobs:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;let cookie;
  const api=async(route,method='GET',body)=>{const response=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}return {status:response.status,data,text,cookie:response.headers.get('set-cookie')?.split(';')[0]};};
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();});const setup=await api('/api/setup','POST',ownerBody);assert.equal(setup.status,201,JSON.stringify(setup.data));cookie=setup.cookie;
  const boot=await api('/api/bootstrap');assert.equal(boot.status,200,JSON.stringify(boot.data));const branch=boot.data.branches[0];
  const makeEmployee=async(number='WF-001',extra={})=>{const response=await api('/api/employees','POST',{number,nameAr:'موظف اختبار خيالي',nameEn:'Fictional test employee',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:300000,allowancesHalala:50000,...extra});assert.equal(response.status,201,JSON.stringify(response.data));return response.data;};
  return {db,api,branch,makeEmployee};
}

test('custom fields survive archiving, old employees remain readable, and stale updates fail',async t=>{
  const {api,makeEmployee}=await fixture(t);const employee=await makeEmployee();
  const field=await api('/api/customFields','POST',{key:'health_expiry',labelAr:'انتهاء الشهادة',labelEn:'Certificate expiry',type:'date',classification:'general'});assert.equal(field.status,201);
  assert.equal((await api(`/api/employees/${employee.id}`)).status,200);
  const changed=await api(`/api/employees/${employee.id}`,'PUT',{version:employee.version,customValues:{health_expiry:'2027-01-01'}});assert.equal(changed.status,200,JSON.stringify(changed.data));
  assert.equal((await api(`/api/employees/${employee.id}`,'PUT',{version:employee.version,nameEn:'Stale overwrite'})).status,409);
  assert.equal((await api('/api/customFields','POST',{key:'health_expiry',labelEn:'Duplicate',type:'date'})).status,409);
  assert.equal((await api(`/api/customFields/${field.data.id}`,'PUT',{version:field.data.version,type:'number'})).status,409);
  assert.equal((await api(`/api/customFields/${field.data.id}`,'DELETE',{version:field.data.version,reason:'Fictional field archive'})).status,200);
  const reopened=await api(`/api/employees/${employee.id}`);assert.equal(reopened.data.customValues.health_expiry,'2027-01-01');
});

test('overnight attendance preserves raw events and corrections, rejects duplicates and missing reasons',async t=>{
  const {api,makeEmployee}=await fixture(t);const employee=await makeEmployee();
  const body={employeeId:employee.id,workDate:'2026-11-07',scheduledStart:'22:00',scheduledEnd:'06:00',checkIn:'22:07',checkOut:'05:50',graceMinutes:5};
  const attendance=await api('/api/attendance','POST',body);assert.equal(attendance.status,201,JSON.stringify(attendance.data));assert.equal(attendance.data.workedMinutes,463);assert.equal(attendance.data.lateMinutes,7);
  assert.equal((await api('/api/attendance','POST',body)).status,409);
  assert.equal((await api(`/api/attendance/${attendance.data.id}`,'PUT',{version:attendance.data.version,checkIn:'22:00'})).status,400);
  const corrected=await api(`/api/attendance/${attendance.data.id}`,'PUT',{version:attendance.data.version,checkIn:'22:00',reason:'Verified fictional clock correction'});assert.equal(corrected.status,200,JSON.stringify(corrected.data));assert.equal(corrected.data.originalEvents.checkIn,'22:07');assert.equal(corrected.data.corrections.length,1);assert.equal(corrected.data.lateMinutes,0);
  const missing=await api('/api/attendance','POST',{...body,workDate:'2026-11-08',checkOut:null});assert.equal(missing.status,201);assert.equal(missing.data.status,'missing_punch');
  assert.equal((await api('/api/deductions')).data.length,0);
});

test('annual leave charges once, prevents overlap and cancellation restores the ledger',async t=>{
  const {api,makeEmployee}=await fixture(t);const employee=await makeEmployee();
  const before=(await api(`/api/employees/${employee.id}`)).data.leaveBalance;
  const request=await api('/api/leave','POST',{employeeId:employee.id,type:'annual',startDate:'2026-11-15',endDate:'2026-11-17',reason:'Fictional annual request'});assert.equal(request.status,201);
  const approved=await api(`/api/leave/${request.data.id}/approve`,'POST',{});assert.equal(approved.status,200,JSON.stringify(approved.data));
  assert.equal((await api(`/api/leave/${request.data.id}/approve`,'POST',{})).status,200);
  const charged=(await api(`/api/employees/${employee.id}`)).data.leaveBalance;assert.equal(Math.round((before.availableDays-charged.availableDays)*1000),3000);
  const overlap=await api('/api/leave','POST',{employeeId:employee.id,type:'annual',startDate:'2026-11-17',endDate:'2026-11-19'});assert.equal(overlap.status,201);assert.equal((await api(`/api/leave/${overlap.data.id}/approve`,'POST',{})).status,409);
  assert.equal((await api(`/api/leave/${request.data.id}/cancel`,'POST',{reason:'Fictional cancellation'})).status,200);
  assert.equal((await api(`/api/leave/${request.data.id}/cancel`,'POST',{reason:'Retry same cancellation'})).status,200);
  const restored=(await api(`/api/employees/${employee.id}`)).data.leaveBalance;assert.equal(restored.availableDays,before.availableDays);
});

test('sick leave crossing January carries first-sick-year usage into the next band',async t=>{
  const {api,makeEmployee}=await fixture(t);const employee=await makeEmployee();
  const first=await api('/api/leave','POST',{employeeId:employee.id,type:'sick',startDate:'2026-12-01',endDate:'2026-12-30'});assert.equal(first.status,201);const initial=await api(`/api/leave/${first.data.id}/approve`,'POST',{});assert.equal(initial.status,200);assert.equal(initial.data.sickBreakdown.fullDays,30);
  const next=await api('/api/leave','POST',{employeeId:employee.id,type:'sick',startDate:'2026-12-31',endDate:'2027-01-02'});assert.equal(next.status,201);const approved=await api(`/api/leave/${next.data.id}/approve`,'POST',{});assert.equal(approved.status,200);assert.equal(approved.data.sickBreakdown.yearStart,'2026-12-01');assert.equal(approved.data.sickBreakdown.fullDays,0);assert.equal(approved.data.sickBreakdown.threeQuarterDays,3);
});

test('advance approval, disbursement, partial repayment and retry reconcile without duplicate postings',async t=>{
  const {db,api,makeEmployee}=await fixture(t);const employee=await makeEmployee();
  const request=await api('/api/advances','POST',{employeeId:employee.id,amountHalala:100000,reason:'Fictional advance'});assert.equal(request.status,201);
  assert.equal(request.data.outstandingHalala,0);assert.equal((await api(`/api/advances/${request.data.id}/approve`,'POST',{})).status,200);
  const paid=await api(`/api/advances/${request.data.id}/disburse`,'POST',{reference:'TEST-DISBURSE-001'});assert.equal(paid.status,200);assert.equal(paid.data.outstandingHalala,100000);
  assert.equal((await api(`/api/advances/${request.data.id}/disburse`,'POST',{reference:'TEST-DISBURSE-001'})).status,200);
  const repayment={amountHalala:25000,reference:'TEST-REPAY-001'};const partial=await api(`/api/advances/${request.data.id}/repay`,'POST',repayment);assert.equal(partial.status,200);assert.equal(partial.data.outstandingHalala,75000);
  const retried=await api(`/api/advances/${request.data.id}/repay`,'POST',repayment);assert.equal(retried.status,200);assert.equal(retried.data.outstandingHalala,75000);
  assert.equal((await api(`/api/advances/${request.data.id}/repay`,'POST',{...repayment,amountHalala:25001})).status,409);
  assert.equal((await api(`/api/advances/${request.data.id}/repay`,'POST',{amountHalala:75001,reference:'OVER-RECOVERY'})).status,409);
  assert.equal(db.prepare('SELECT count(*) count FROM finance_ledger WHERE record_id=?').get(request.data.id).count,2);
  const ledger=db.prepare('SELECT sum(amount_halala) balance FROM finance_ledger WHERE record_id=?').get(request.data.id);assert.equal(ledger.balance,75000);
  const settlement={amountHalala:75000,reference:'TEST-REPAY-FINAL'};assert.equal((await api(`/api/advances/${request.data.id}/repay`,'POST',settlement)).status,200);
  const finalRetry=await api(`/api/advances/${request.data.id}/repay`,'POST',settlement);assert.equal(finalRetry.status,200,JSON.stringify(finalRetry.data));assert.equal(finalRetry.data.outstandingHalala,0);
  assert.equal(db.prepare('SELECT count(*) count FROM finance_ledger WHERE record_id=?').get(request.data.id).count,3);
});

test('till shortages create no liability and unreviewed deductions stay blocked',async t=>{
  const {db,api,branch,makeEmployee}=await fixture(t);const employee=await makeEmployee();
  const shortage=await api('/api/shortages','POST',{branchId:branch.id,businessDate:'2026-11-07',till:'TEST-POS-01',employeeIds:[employee.id],expectedHalala:100000,countedHalala:97000});assert.equal(shortage.status,201);assert.equal(shortage.data.shortageHalala,3000);assert.equal(shortage.data.employeeLiabilityHalala,0);
  assert.equal((await api('/api/deductions')).data.length,0);assert.equal(db.prepare('SELECT count(*) count FROM finance_ledger').get().count,0);
  assert.equal((await api(`/api/shortages/${shortage.data.id}/transition`,'POST',{status:'investigating',reason:'Fictional evidence review'})).status,200);
  assert.equal((await api(`/api/shortages/${shortage.data.id}/transition`,'POST',{status:'proposed_recovery',reason:'Missing lawful evidence'})).status,400);
  const deduction=await api('/api/deductions','POST',{employeeId:employee.id,period:'2026-11',amountHalala:10000,category:'other_authorized',reason:'Fictional reviewed claim',legalBasis:'Not a production approval'});assert.equal(deduction.status,201);
  assert.equal((await api(`/api/deductions/${deduction.data.id}/approve`,'POST',{})).status,200);
  const blocked=await api(`/api/deductions/${deduction.data.id}/post`,'POST',{});assert.equal(blocked.status,409);assert.match(blocked.data.error,/review|مراجعة/i);
  const policy=await api('/api/policies','POST',{nameEn:'Cannot self-authorize statutory override',effectiveDate:'2026-11-01',financialRulesVerified:true,reviewStatus:'approved'});assert.equal(policy.status,201);assert.equal(policy.data.financialRulesVerified,false);
  const payroll=await api('/api/payroll','POST',{period:'2026-11'});assert.equal(payroll.status,201);assert.equal((await api(`/api/payroll/${payroll.data.id}/validate`,'POST',{})).status,200);const approved=await api(`/api/payroll/${payroll.data.id}/approve`,'POST',{reviewConfirmed:true});assert.equal(approved.status,200,JSON.stringify(approved.data));assert.equal(approved.data.status,'approved');
});

test('CSV import validates before writes, keeps leading zeros and commits once',async t=>{
  const {api}=await fixture(t);const text='الاسم,رقم الهوية,تاريخ المباشرة,الأساسي 65%\nموظف خيالي,0123456789,2020-01-01,3000.10\nموظف مكرر,0123456789,2020-01-01,3000.10\nتاريخ ملتبس,0123456790,01/02/2026,\n';
  const preview=await api('/api/imports/preview','POST',{filename:'fictional.csv',content:Buffer.from(text).toString('base64')});assert.equal(preview.status,200,JSON.stringify(preview.data));assert.equal(preview.data.summary.total,3);assert.equal(preview.data.summary.valid,1);assert.ok(preview.data.rows[1].errors.some(e=>/Duplicate/.test(e)));assert.ok(preview.data.rows[2].errors.some(e=>/YYYY-MM-DD/.test(e)));assert.equal((await api('/api/employees')).data.length,0);
  const committed=await api(`/api/imports/${preview.data.id}/commit`,'POST',{});assert.equal(committed.status,200,JSON.stringify(committed.data));assert.equal(committed.data.committed,1);
  const repeated=await api(`/api/imports/${preview.data.id}/commit`,'POST',{});assert.equal(repeated.status,200);assert.deepEqual(repeated.data,committed.data);
  const employees=(await api('/api/employees')).data;assert.equal(employees.length,1);assert.equal(employees[0].iqamaNumber,'0123456789');assert.equal(employees[0].basicSalaryHalala,300010);
  const next=await api('/api/imports/preview','POST',{filename:'fictional-repeat.csv',content:Buffer.from(text).toString('base64')});assert.equal(next.status,200);assert.equal(next.data.alreadyCommitted,preview.data.id);
  assert.equal((await api(`/api/imports/${next.data.id}/commit`,'POST',{})).status,200,'a repeat upload refreshes by identity instead of being rejected');assert.equal((await api('/api/employees')).data.length,1);
});
test('import rollback blocks employees already used by shift assignments, uploads or privacy requests',async t=>{
  for(const dependency of ['shift','upload','privacy']){
    const {api}=await fixture(t),content=`الاسم,رقم الهوية\nFictional rollback ${dependency},2000000001\n`;
    const preview=await api('/api/imports/preview','POST',{filename:'fictional-rollback.csv',content:Buffer.from(content).toString('base64')});assert.equal(preview.status,200,JSON.stringify(preview.data));
    const committed=await api(`/api/imports/${preview.data.id}/commit`,'POST',{});assert.equal(committed.status,200,JSON.stringify(committed.data));const employeeId=committed.data.rows[0].id;
    if(dependency==='shift'){
      const shift=await api('/api/shifts','POST',{nameEn:'Fictional import rollback shift',startTime:'08:00',endTime:'16:00'});assert.equal(shift.status,201);
      assert.equal((await api('/api/shiftAssignments','POST',{employeeId,shiftId:shift.data.id,startDate:'2026-11-07'})).status,201);
    }else if(dependency==='upload')assert.equal((await api('/api/files','POST',{employeeId,name:'Fictional rollback evidence.pdf',mime:'application/pdf',content:Buffer.from('%PDF-1.7\nFictional import evidence\n%%EOF').toString('base64')})).status,201);
    else assert.equal((await api('/api/privacyRequests','POST',{employeeId,type:'access',requestedDate:'2026-11-07',reason:'Fictional data subject request'})).status,201);
    const rollback=await api(`/api/imports/${preview.data.id}/rollback`,'POST',{reason:'Fictional rollback must preserve used employee'});assert.equal(rollback.status,409,dependency);
    assert.equal((await api(`/api/employees/${employeeId}`)).data.status,'active');assert.equal((await api('/api/imports')).data.find(batch=>batch.id===preview.data.id).status,'committed');
  }
});
test('unused import rollback archives employees and preserves its final batch status',async t=>{
  const {api}=await fixture(t),content='الاسم,رقم الهوية\nFictional unused rollback employee,2000000001\n';
  const preview=await api('/api/imports/preview','POST',{filename:'fictional-unused.csv',content:Buffer.from(content).toString('base64')}),committed=await api(`/api/imports/${preview.data.id}/commit`,'POST',{});assert.equal(committed.status,200,JSON.stringify(committed.data));
  assert.equal((await api(`/api/imports/${preview.data.id}/rollback`,'POST',{reason:'Fictional unused batch rollback'})).status,200);
  assert.equal((await api(`/api/employees/${committed.data.rows[0].id}`)).data.status,'archived');
  assert.equal((await api(`/api/imports/${preview.data.id}/commit`,'POST',{})).status,409);
  assert.equal((await api(`/api/imports/${preview.data.id}/rollback`,'POST',{reason:'Repeated rollback'})).status,409);
  assert.equal((await api('/api/imports')).data.find(batch=>batch.id===preview.data.id).status,'rolled_back');
});
test('reminder retries deduplicate and renewal resolves the obsolete due-date notification',async t=>{
  const {api,makeEmployee}=await fixture(t);const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const employee=await makeEmployee('EXP-001',{iqamaExpiry:today});
  const first=await api('/api/jobs/run','POST',{});assert.equal(first.status,200,JSON.stringify(first.data));assert.equal(first.data.generated,1);
  const repeat=await api('/api/jobs/run','POST',{});assert.equal(repeat.status,200);assert.equal(repeat.data.generated,0);
  const before=await api('/api/notifications');assert.equal(before.data.length,1);assert.equal(before.data[0].daysRemaining,0);
  const far=new Date(Date.parse(today+'T00:00:00Z')+200*86400000).toISOString().slice(0,10);assert.equal((await api(`/api/employees/${employee.id}`,'PUT',{version:employee.version,iqamaExpiry:far})).status,200);
  assert.equal((await api('/api/jobs/run','POST',{})).status,200);const notifications=(await api('/api/notifications')).data;assert.equal(notifications.length,1);assert.equal(notifications[0].status,'resolved');
});

test('import flags duplicate identities before commit and XLSX formulas remain data',async t=>{
  const {api}=await fixture(t);
  const content='الاسم,رقم الهوية\nFictional one,0123456789\nFictional two,0123456789\n';
  const preview=await api('/api/imports/preview','POST',{filename:'duplicate-identities.csv',content:Buffer.from(content).toString('base64')});assert.equal(preview.status,200);assert.ok(preview.data.rows[1].errors.some(e=>/Duplicate/.test(e)),JSON.stringify(preview.data.rows[1]));
  const ExcelJS=(await import('exceljs')).default;const workbook=new ExcelJS.Workbook();const sheet=workbook.addWorksheet('Fictional');sheet.addRow(['الاسم','الأساسي 65%']);sheet.addRow(['Formula must not run',{formula:'1+2',result:3}]);const buffer=await workbook.xlsx.writeBuffer();
  const excel=await api('/api/imports/preview','POST',{filename:'formula.xlsx',content:Buffer.from(buffer).toString('base64')});assert.equal(excel.status,200,JSON.stringify(excel.data));assert.ok(excel.data.rows[0].errors.some(e=>/formula/i.test(e)));assert.equal((await api('/api/employees')).data.length,0);
});
test('an as-of annual opening balance replaces prior accrual and is retry safe',async t=>{
  const {db,api,makeEmployee}=await fixture(t);const employee=await makeEmployee('OPEN-001');
  const asOf=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const body={asOf,daysMilli:7500,reference:'LEAVE-OPEN-001',reason:'Fictional verified opening balance as of today'};
  const opening=await api(`/api/employees/${employee.id}/leave-opening`,'POST',body);assert.equal(opening.status,200,JSON.stringify(opening.data));assert.equal(opening.data.availableDays,7.5);
  assert.equal((await api(`/api/employees/${employee.id}/leave-opening`,'POST',body)).status,200);
  assert.equal((await api(`/api/employees/${employee.id}`)).data.leaveBalance.availableDays,7.5);
  assert.equal(db.prepare("SELECT count(*) count FROM leave_ledger WHERE employee_id=? AND kind='opening'").get(employee.id).count,1);
});

test('bulk employee archive requires phrase and a current count, then retains linked records',async t=>{
  const {db,api,makeEmployee}=await fixture(t),first=await makeEmployee('ARCHIVE-001'),second=await makeEmployee('ARCHIVE-002');
  const contract=await api('/api/contracts','POST',{employeeId:first.id,type:'fixed',startDate:'2020-01-01',endDate:'2027-01-01'});assert.equal(contract.status,201,JSON.stringify(contract.data));
  const wrongPhrase=await api('/api/employees/archive-all','POST',{expectedCount:2,confirmPhrase:'DELETE ALL EMPLOYEES'});assert.equal(wrongPhrase.status,400);
  const staleCount=await api('/api/employees/archive-all','POST',{expectedCount:1,confirmPhrase:'ARCHIVE ALL EMPLOYEES'});assert.equal(staleCount.status,409);
  assert.deepEqual(db.prepare("SELECT json_extract(data,'$.status') AS status FROM employees ORDER BY id").all().map(row=>row.status),['active','active']);
  const archived=await api('/api/employees/archive-all','POST',{expectedCount:2,confirmPhrase:'ARCHIVE ALL EMPLOYEES'});assert.equal(archived.status,200,JSON.stringify(archived.data));assert.deepEqual(archived.data,{archived:2});
  assert.equal(db.prepare('SELECT count(*) AS count FROM employees').get().count,2);assert.equal(db.prepare('SELECT count(*) AS count FROM contracts WHERE employee_id=?').get(first.id).count,1);
  assert.deepEqual(db.prepare("SELECT json_extract(data,'$.status') AS status FROM employees ORDER BY id").all().map(row=>row.status),['archived','archived']);
  assert.equal(db.prepare("SELECT count(*) AS count FROM audit_events WHERE action='employees.bulk-archived'").get().count,1);
  assert.ok(second.id);
});

test('notification order is a persisted company setting exposed to the browser',async t=>{
  const {api}=await fixture(t);
  const initial=await api('/api/settings');assert.equal(initial.status,200,JSON.stringify(initial.data));assert.equal(initial.data.notificationOrder,'due');
  let boot=await api('/api/bootstrap');assert.equal(boot.status,200,JSON.stringify(boot.data));assert.equal(boot.data.notificationSettings.order,'due');
  const changed=await api('/api/settings','PUT',{notificationOrder:'urgency'});assert.equal(changed.status,200,JSON.stringify(changed.data));assert.equal(changed.data.notificationOrder,'urgency');
  boot=await api('/api/bootstrap');assert.equal(boot.data.notificationSettings.order,'urgency');
  assert.equal((await api('/api/settings','PUT',{notificationOrder:'not-an-order'})).status,400);
  assert.equal((await api('/api/settings')).data.notificationOrder,'urgency');
});

test('salary changes have an explicit effective date and issued documents retain their original snapshot',async t=>{
  const {api,makeEmployee}=await fixture(t);const employee=await makeEmployee('HIST-001');
  const noDate=await api(`/api/employees/${employee.id}`,'PUT',{version:employee.version,basicSalaryHalala:400000});assert.equal(noDate.status,400,JSON.stringify(noDate.data));
  const template=await api('/api/templates','POST',{nameEn:'Historical test statement',content:'{{employee.name_en}}: {{salary.basic}}',language:'en'});assert.equal(template.status,201);
  const approved=await api(`/api/templates/${template.data.id}/approve`,'POST',{reason:'Fictional approved wording'});assert.equal(approved.status,200);
  const issued=await api(`/api/templates/${template.data.id}/issue`,'POST',{employeeId:employee.id});assert.equal(issued.status,201);assert.ok(issued.data.content.includes('3000.00'));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const change=await api(`/api/employees/${employee.id}`,'PUT',{version:employee.version,basicSalaryHalala:400000,effectiveDate:today,reason:'Fictional salary change'});assert.equal(change.status,200,JSON.stringify(change.data));
  const stored=await api(`/api/issued/${issued.data.id}`);assert.equal(stored.status,200);assert.equal(stored.data.content,issued.data.content);assert.equal(stored.data.snapshot.employee.basicSalaryHalala,300000);
  const history=(await api(`/api/employees/${employee.id}`)).data.salaryHistory;assert.equal(history.length,2);assert.ok(history.some(row=>row.effective_date===today&&row.data.basicSalaryHalala===400000));
});
