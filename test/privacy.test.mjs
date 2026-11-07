import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/index.mjs';
import {openDatabase} from '../server/db.mjs';

const password='Fictional-Privacy-Owner-Password!';
async function fixture(t){
  const db=openDatabase(':memory:');const {server}=createApplication({db,disableJobs:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
  const api=async(route,{method='GET',body,cookie}={})=>{const response=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}return {status:response.status,data,text,cookie:response.headers.get('set-cookie')?.split(';')[0]};};
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();});
  const enrolled=await api('/api/setup',{method:'POST',body:{companyNameAr:'شركة اختبار خصوصية خيالية',companyNameEn:'Fictional Privacy Test',adminName:'Fictional privacy owner',email:'privacy-owner@example.invalid',password,branchNameAr:'فرع الاختبار'}});assert.equal(enrolled.status,201,JSON.stringify(enrolled.data));const cookie=enrolled.cookie;
  const employee=async(number)=>{const result=await api('/api/employees',{method:'POST',cookie,body:{number,nameAr:'موظف خصوصية خيالي',nameEn:'Fictional privacy employee',joinDate:'2020-01-01'}});assert.equal(result.status,201,JSON.stringify(result.data));return result.data;};
  return {db,api,cookie,employee,owner:enrolled.data.user};
}
const purpose={nameAr:'إدارة ملفات الموظفين',nameEn:'Fictional personnel administration',purpose:'PRIVATE_PROCESSING_PURPOSE_4X',legalBasis:'Fictional documented employment administration basis for test',categories:'Employee names, employment assignments',retentionDays:365,reviewDate:'2026-11-07'};

test('privacy registers and their exports remain administrator-only, including direct requests',async t=>{
  const {api,cookie,employee}=await fixture(t);const subject=await employee('PRIV-001');
  const request=await api('/api/privacyRequests',{method:'POST',cookie,body:{employeeId:subject.id,type:'access',requestedDate:'2026-11-07',reason:'PRIVATE_RIGHTS_REQUEST_4X'}});assert.equal(request.status,201);
  const processing=await api('/api/processingPurposes',{method:'POST',cookie,body:purpose});assert.equal(processing.status,201);
  const created=await api('/api/users',{method:'POST',cookie,body:{name:'Fictional privacy viewer',email:'privacy-viewer@example.invalid',password:'Fictional-Privacy-Viewer-Password!',role:'viewer',permissions:{reports:true,exports:true,print:true}}});assert.equal(created.status,201);
  const login=await api('/api/login',{method:'POST',body:{email:'privacy-viewer@example.invalid',password:'Fictional-Privacy-Viewer-Password!'}});assert.equal(login.status,200);const viewer=login.cookie;
  for(const [collection,id]of [['privacyRequests',request.data.id],['processingPurposes',processing.data.id]]){
    for(const route of [`/api/${collection}`,`/api/${collection}/${id}`,`/api/reports/${collection}.csv`,`/api/reports/${collection}.html`,`/api/reports/${collection}.pdf`])assert.equal((await api(route,{cookie:viewer})).status,403,route);
    assert.equal((await api(`/api/${collection}`,{method:'POST',cookie:viewer,body:collection==='processingPurposes'?purpose:{employeeId:subject.id,type:'deletion',requestedDate:'2026-11-07',reason:'Forbidden'}})).status,403);
    assert.equal((await api(`/api/${collection}/${id}`,{method:'PUT',cookie:viewer,body:{version:1,status:'closed'}})).status,403);
    assert.equal((await api(`/api/${collection}/${id}`,{method:'DELETE',cookie:viewer,body:{reason:'Forbidden'}})).status,403);
  }
  const boot=await api('/api/bootstrap',{cookie:viewer});assert.equal(boot.status,200);assert.ok(!boot.text.includes('PRIVATE_RIGHTS_REQUEST_4X'));assert.ok(!boot.text.includes('PRIVATE_PROCESSING_PURPOSE_4X'));assert.ok(!boot.data.privacyRequests?.length);assert.ok(!boot.data.processingPurposes?.length);
  const ownerBoot=await api('/api/bootstrap',{cookie});assert.equal(ownerBoot.data.privacyRequests.length,1);assert.equal(ownerBoot.data.processingPurposes.length,1);
});

test('processing-purpose approval requires a responsible party and decision, with version conflict protection',async t=>{
  const {api,cookie,db,owner}=await fixture(t);
  const invalid=await api('/api/processingPurposes',{method:'POST',cookie,body:{...purpose,status:'approved'}});assert.equal(invalid.status,400);
  const draft=await api('/api/processingPurposes',{method:'POST',cookie,body:purpose});assert.equal(draft.status,201);assert.deepEqual(draft.data.categories,['Employee names','employment assignments']);assert.equal(draft.data.status,'draft');
  assert.equal((await api(`/api/processingPurposes/${draft.data.id}`,{method:'PUT',cookie,body:{version:1,status:'approved',approvedBy:'Fictional controller'}})).status,400);
  assert.equal((await api(`/api/processingPurposes/${draft.data.id}`,{method:'PUT',cookie,body:{version:1,status:'approved',approvedBy:'  ',reason:'  '}})).status,400);
  const approved=await api(`/api/processingPurposes/${draft.data.id}`,{method:'PUT',cookie,body:{version:1,status:'approved',approvedBy:'Fictional responsible controller',reason:'Fictional processing decision documented'}});assert.equal(approved.status,200,JSON.stringify(approved.data));assert.equal(approved.data.version,2);
  assert.equal((await api(`/api/processingPurposes/${draft.data.id}`,{method:'PUT',cookie,body:{version:1,purpose:'Stale overwrite'}})).status,409);
  assert.equal((await api(`/api/processingPurposes/${draft.data.id}`,{method:'DELETE',cookie,body:{reason:'Do not delete history'}})).status,405);
  const audit=db.prepare("SELECT * FROM audit_events WHERE entity='processingPurposes' AND record_id=? ORDER BY rowid").all(draft.data.id);assert.equal(audit.length,2);assert.deepEqual(audit.map(row=>row.action),['privacy.created','privacy.updated']);assert.ok(audit.every(row=>row.actor_id===owner.id));
});

test('rights-request resolution preserves its original subject, audit history and employee records',async t=>{
  const {api,cookie,db,employee,owner}=await fixture(t);const subject=await employee('RIGHTS-001'),other=await employee('RIGHTS-002');
  const request=await api('/api/privacyRequests',{method:'POST',cookie,body:{employeeId:subject.id,type:'deletion',requestedDate:'2026-11-07',dueDate:'2026-11-30',reason:'Fictional deletion request subject to retention review'}});assert.equal(request.status,201);assert.equal(request.data.version,1);
  assert.equal((await api(`/api/privacyRequests/${request.data.id}`,{method:'PUT',cookie,body:{version:1,status:'closed',resolution:'Reviewed retention obligations'}})).status,400);
  assert.equal((await api(`/api/privacyRequests/${request.data.id}`,{method:'PUT',cookie,body:{version:1,status:'closed',resolution:' ',completionReference:' '}})).status,400);
  const review=await api(`/api/privacyRequests/${request.data.id}`,{method:'PUT',cookie,body:{version:1,status:'in_review'}});assert.equal(review.status,200);assert.equal(review.data.version,2);
  assert.equal((await api(`/api/privacyRequests/${request.data.id}`,{method:'PUT',cookie,body:{version:2,employeeId:other.id}})).status,409);
  assert.equal((await api(`/api/privacyRequests/${request.data.id}`,{method:'PUT',cookie,body:{version:1,status:'closed',resolution:'Stale decision',completionReference:'STALE'}})).status,409);
  const resolved=await api(`/api/privacyRequests/${request.data.id}`,{method:'PUT',cookie,body:{version:2,status:'closed',resolution:'Fictional documented retention hold; no automatic erasure authorized',completionReference:'FICTIONAL-REVIEW-001'}});assert.equal(resolved.status,200,JSON.stringify(resolved.data));assert.equal(resolved.data.version,3);assert.equal(resolved.data.employeeId,subject.id);
  const current=await api(`/api/employees/${subject.id}`,{cookie});assert.equal(current.status,200);assert.equal(current.data.number,'RIGHTS-001');assert.equal(current.data.status,'active');assert.equal(db.prepare('SELECT count(*) count FROM employees').get().count,2);
  assert.equal(db.prepare('SELECT employee_id FROM privacy_requests WHERE id=?').get(request.data.id).employee_id,subject.id);
  const audit=db.prepare("SELECT * FROM audit_events WHERE entity='privacyRequests' AND record_id=? ORDER BY rowid").all(request.data.id);assert.equal(audit.length,3);assert.deepEqual(audit.map(row=>row.action),['privacy.created','privacy.updated','privacy.updated']);assert.ok(audit.every(row=>row.actor_id===owner.id));assert.ok(audit[2].changes.includes('FICTIONAL-REVIEW-001'));
  assert.equal((await api(`/api/privacyRequests/${request.data.id}`,{method:'DELETE',cookie,body:{reason:'Preserve history'}})).status,405);
});

test('privacy request validation rejects missing subjects and impossible dates before insertion',async t=>{
  const {api,cookie,employee,db}=await fixture(t);const subject=await employee('VALIDATE-001');
  assert.equal((await api('/api/privacyRequests',{method:'POST',cookie,body:{employeeId:subject.id,type:'correction',requestedDate:'2026-02-30',reason:'Invalid date'}})).status,400);
  assert.equal((await api('/api/privacyRequests',{method:'POST',cookie,body:{employeeId:'00000000-0000-4000-8000-000000000000',type:'correction',requestedDate:'2026-11-07',reason:'Unknown subject'}})).status,404);
  assert.equal(db.prepare('SELECT count(*) count FROM privacy_requests').get().count,0);assert.equal(db.prepare('SELECT max(version) version FROM schema_migrations').get().version,1);
});

test('an unknown future schema version fails closed instead of opening with older application code',t=>{
  const db=openDatabase(':memory:');t.after(()=>db.close());db.exec("CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,description TEXT NOT NULL,applied_at TEXT NOT NULL);INSERT INTO schema_migrations VALUES(99,'Fictional future migration','2026-11-07T00:00:00Z')");
  assert.throws(()=>createApplication({db,disableJobs:true}),error=>error.status===503&&/newer application/.test(error.message));
});
