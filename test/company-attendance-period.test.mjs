import test from 'node:test';
import assert from 'node:assert/strict';
import {attendancePeriod,validateReportRange,inAttendancePeriod} from '../server/company-period.mjs';
import {openDatabase} from '../server/db.mjs';
import {createApplication} from '../server/index.mjs';
import {parseCsv} from '../server/imports.mjs';

test('company attendance period matches the workbook 21-to-20 and handles January and leap years',()=>{
  assert.deepEqual(attendancePeriod('2026-10'),{fromDate:'2026-09-21',toDate:'2026-10-20'});
  assert.deepEqual(attendancePeriod('2027-01'),{fromDate:'2026-12-21',toDate:'2027-01-20'});
  assert.deepEqual(attendancePeriod('2028-02','calendar'),{fromDate:'2028-02-01',toDate:'2028-02-29'});
  const range=attendancePeriod('2026-10');
  assert.deepEqual(['2026-09-20','2026-09-21','2026-10-20','2026-10-21'].map(workDate=>inAttendancePeriod({workDate},range)),[false,true,true,false]);
  assert.equal(inAttendancePeriod({},range),false);
});

test('attendance date ranges reject incomplete, impossible and reversed ranges',()=>{
  assert.equal(validateReportRange(null,null),null);
  for(const values of [['2026-02-30','2026-03-01'],['2026-11-01',null],['2026-11-02','2026-11-01']])assert.throws(()=>validateReportRange(...values),e=>e.status===400);
  assert.throws(()=>attendancePeriod('2026-13'),e=>e.status===400);
});

test('attendance exports use inclusive company dates and keep branch permissions',async t=>{
  const db=openDatabase(':memory:'),{server}=createApplication({db,disableJobs:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();});
  const base='http://127.0.0.1:'+server.address().port;let cookie;
  const request=async(route,method='GET',body)=>{
    const response=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
    return {status:response.status,data,text,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const setup=await request('/api/setup','POST',{companyNameAr:'شركة اختبار خيالية',companyNameEn:'Fictional Period Test',adminName:'Fictional owner',email:'period-owner@example.invalid',password:'Fictional-Period-Password!',branchNameAr:'فرع خيالي أ',branchNameEn:'Fictional branch A'});
  assert.equal(setup.status,201);cookie=setup.cookie;
  const boot=await request('/api/bootstrap'),allowedBranch=boot.data.branches[0];
  const otherBranch=await request('/api/branches','POST',{nameAr:'فرع خيالي ب',nameEn:'Fictional branch B'});assert.equal(otherBranch.status,201);
  const employee=await request('/api/employees','POST',{number:'PERIOD-A',nameEn:'Allowed Fictional Person',branchId:allowedBranch.id,joinDate:'2020-01-01'});
  const other=await request('/api/employees','POST',{number:'PERIOD-B',nameEn:'Restricted Fictional Person',branchId:otherBranch.data.id,joinDate:'2020-01-01'});
  assert.equal(employee.status,201);assert.equal(other.status,201);
  for(const workDate of ['2026-09-20','2026-09-21','2026-10-20','2026-10-21'])assert.equal((await request('/api/attendance','POST',{employeeId:employee.data.id,workDate,scheduledStart:'08:00',scheduledEnd:'16:00',checkIn:'08:00',checkOut:'16:00'})).status,201);
  assert.equal((await request('/api/attendance','POST',{employeeId:other.data.id,workDate:'2026-09-21',scheduledStart:'08:00',scheduledEnd:'16:00',checkIn:'08:00',checkOut:'16:00'})).status,201);
  const viewer=await request('/api/users','POST',{email:'period-viewer@example.invalid',name:'Fictional branch viewer',password:'Fictional-Viewer-Password!',role:'viewer',branches:[allowedBranch.id],modules:['attendance','employees'],permissions:{reports:true,exports:true}});assert.equal(viewer.status,201);
  const login=await request('/api/login','POST',{email:'period-viewer@example.invalid',password:'Fictional-Viewer-Password!'});assert.equal(login.status,200);cookie=login.cookie;
  const report=await request('/api/reports/attendance.csv?fromDate=2026-09-21&toDate=2026-10-20');assert.equal(report.status,200);
  const rows=parseCsv(report.text);assert.equal(rows.filter(row=>row.includes('Allowed Fictional Person')).length,2);assert.ok(!report.text.includes('Restricted Fictional Person'));
  assert.ok(!report.text.includes('2026-09-20'));assert.ok(!report.text.includes('2026-10-21'));
  assert.ok(report.text.includes('2026-09-21 — 2026-10-20'));
  assert.equal((await request('/api/reports/attendance.csv?fromDate=2026-09-21&toDate=2026-10-20&period=2026-10')).status,400);
  assert.equal((await request('/api/reports/attendance.csv?fromDate=2026-02-30&toDate=2026-03-01')).status,400);
});
