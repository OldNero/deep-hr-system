import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {createApplication} from '../server/index.mjs';
import {openDatabase} from '../server/db.mjs';

process.env.STORAGE_PATH=path.resolve('test-output','trash-uploads');
process.env.KEY_PATH=path.resolve('test-output','trash-storage.key');
const ownerBody={companyNameAr:'شركة اختبار خيالية',companyNameEn:'Fictional Trash Test',adminName:'Test owner',email:'trash-owner@example.invalid',password:'Fictional-Trash-Password!',branchNameAr:'فرع اختبار',branchNameEn:'Test branch'};

async function fixture(t){
  const db=openDatabase(':memory:');const {server}=createApplication({db,disableJobs:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;let cookie;
  const api=async(route,method='GET',body)=>{const response=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}return {status:response.status,data,text,cookie:response.headers.get('set-cookie')?.split(';')[0]};};
  const anonymous=async(route,method='GET',body)=>{const response=await fetch(base+route,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},...(body!==undefined?{body:JSON.stringify(body)}:{})});return response;};
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();});
  const setup=await api('/api/setup','POST',ownerBody);assert.equal(setup.status,201,JSON.stringify(setup.data));cookie=setup.cookie;
  const boot=await api('/api/bootstrap');assert.equal(boot.status,200,JSON.stringify(boot.data));
  const makeEmployee=async(number)=>{const response=await api('/api/employees','POST',{number,nameAr:'موظف اختبار خيالي',nameEn:'Fictional recycle-bin employee',branchId:boot.data.branches[0].id,joinDate:'2020-01-01',basicSalaryHalala:300000});assert.equal(response.status,201,JSON.stringify(response.data));return response.data;};
  return {db,api,anonymous,makeEmployee,branch:boot.data.branches[0]};
}

test('moving a branch to trash hides it, restore returns it, and purge requires the exact phrase',async t=>{
  const {api,anonymous,branch}=await fixture(t);
  assert.equal((await anonymous('/api/trash')).status,401);
  const moved=await api('/api/trash','POST',{collection:'branches',recordId:branch.id,reason:'Fictional branch cleanup'});
  assert.equal(moved.status,201,JSON.stringify(moved.data));
  assert.equal((await api('/api/branches')).data.some(item=>item.id===branch.id),false);
  assert.equal((await api(`/api/branches/${branch.id}`)).status,404);
  assert.equal((await api('/api/trash')).data.some(item=>item.id===moved.data.id),true);
  const restored=await api(`/api/trash/${moved.data.id}/restore`,'POST',{reason:'Fictional restore check'});
  assert.equal(restored.status,200,JSON.stringify(restored.data));
  assert.equal((await api('/api/branches')).data.some(item=>item.id===branch.id),true);
  const movedAgain=await api('/api/trash','POST',{collection:'branches',recordId:branch.id,reason:'Fictional final removal check'});
  assert.equal(movedAgain.status,201);
  assert.equal((await api(`/api/trash/${movedAgain.data.id}/purge`,'POST',{reason:'Fictional purge check',confirmPhrase:'DELETE'})).status,400);
  const purged=await api(`/api/trash/${movedAgain.data.id}/purge`,'POST',{reason:'Fictional purge check',confirmPhrase:'احذف نهائياً'});
  assert.equal(purged.status,200,JSON.stringify(purged.data));
  assert.equal(purged.data.deleted,true);
  assert.equal((await api('/api/branches')).data.some(item=>item.id===branch.id),false);
  assert.equal((await api('/api/trash')).data.some(item=>item.id===movedAgain.data.id),false);
});

test('bulk employee removal puts every active employee in the bin and restores individually',async t=>{
  const {api,makeEmployee}=await fixture(t);
  await makeEmployee('TRASH-001');await makeEmployee('TRASH-002');
  assert.equal((await api('/api/employees')).data.length,2);
  assert.equal((await api('/api/employees/trash-all','POST',{expectedCount:1,confirmPhrase:'MOVE ALL EMPLOYEES TO TRASH'})).status,409);
  assert.equal((await api('/api/employees/trash-all','POST',{expectedCount:2,confirmPhrase:'wrong'})).status,400);
  const moved=await api('/api/employees/trash-all','POST',{expectedCount:2,confirmPhrase:'MOVE ALL EMPLOYEES TO TRASH',reason:'Fictional bulk check'});
  assert.equal(moved.status,200,JSON.stringify(moved.data));assert.equal(moved.data.trashed,2);
  assert.equal((await api('/api/employees')).data.length,0);
  const trash=(await api('/api/trash')).data.filter(item=>item.collection==='employees');
  assert.equal(trash.length,2);
  assert.equal((await api('/api/attendance','POST',{employeeId:trash[0].recordId,workDate:'2026-11-09',scheduledStart:'10:00',scheduledEnd:'18:00'})).status,404);
  for(const item of trash)assert.equal((await api(`/api/trash/${item.id}/restore`,'POST',{reason:'Fictional employee restore check'})).status,200);
  assert.equal((await api('/api/employees')).data.length,2);
});

test('purging an employee erases their own salary and job history but a linked business record still blocks it',async t=>{
  const {api,db,makeEmployee}=await fixture(t);
  const employee=await makeEmployee('PURGE-001');
  assert.ok(db.prepare('SELECT COUNT(*) n FROM salary_history WHERE employee_id=?').get(employee.id).n>0);
  assert.ok(db.prepare('SELECT COUNT(*) n FROM employment_history WHERE employee_id=?').get(employee.id).n>0);
  const moved=await api('/api/trash','POST',{collection:'employees',recordId:employee.id,reason:'Fictional employee purge check'});
  assert.equal(moved.status,201,JSON.stringify(moved.data));
  const purged=await api(`/api/trash/${moved.data.id}/purge`,'POST',{reason:'Fictional employee purge',confirmPhrase:'احذف نهائياً'});
  assert.equal(purged.status,200,JSON.stringify(purged.data));
  assert.equal(purged.data.deleted,true);
  assert.equal(db.prepare('SELECT id FROM employees WHERE id=?').get(employee.id),undefined);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM salary_history WHERE employee_id=?').get(employee.id).n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM employment_history WHERE employee_id=?').get(employee.id).n,0);

  const linked=await makeEmployee('PURGE-002');
  const document=await api('/api/documents','POST',{employeeId:linked.id,name:'Fictional retained document'});
  assert.equal(document.status,201,JSON.stringify(document.data));
  const movedLinked=await api('/api/trash','POST',{collection:'employees',recordId:linked.id,reason:'Fictional linked purge check'});
  assert.equal(movedLinked.status,201,JSON.stringify(movedLinked.data));
  const blocked=await api(`/api/trash/${movedLinked.data.id}/purge`,'POST',{reason:'Fictional linked purge',confirmPhrase:'احذف نهائياً'});
  assert.equal(blocked.status,409,JSON.stringify(blocked.data));
  assert.ok(db.prepare('SELECT id FROM employees WHERE id=?').get(linked.id));
});

test('purging a trashed attachment removes its encrypted file only after the record purge',async t=>{
  const {api,db}=await fixture(t);
  const upload=await api('/api/files','POST',{name:'fictional-sehaty.pdf',mime:'application/pdf',classification:'general',content:Buffer.from('%PDF-1.4 fictional test').toString('base64')});
  assert.equal(upload.status,201,JSON.stringify(upload.data));
  const stored=db.prepare('SELECT path FROM files WHERE id=?').get(upload.data.id);assert.ok(stored&&existsSync(stored.path));
  const moved=await api('/api/trash','POST',{collection:'files',recordId:upload.data.id,reason:'Fictional attachment cleanup'});
  assert.equal(moved.status,201,JSON.stringify(moved.data));
  assert.equal((await api(`/api/files/${upload.data.id}`)).status,404);
  const result=await api(`/api/trash/${moved.data.id}/purge`,'POST',{reason:'Fictional encrypted-file purge',confirmPhrase:'احذف نهائياً'});
  assert.equal(result.status,200,JSON.stringify(result.data));
  assert.equal(db.prepare('SELECT id FROM files WHERE id=?').get(upload.data.id),undefined);
  assert.equal(existsSync(stored.path),false);
});
