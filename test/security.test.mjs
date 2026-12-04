import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {createApplication} from '../server/index.mjs';
import {openDatabase} from '../server/db.mjs';
import {totp} from '../server/security.mjs';
import {createRecord} from '../server/business.mjs';

test('malformed request paths return a recoverable error without stopping the server',async t=>{
  const {api}=await fixture(t);
  const invalid=await api('/api/%E0%A4%A');assert.equal(invalid.status,400);
  assert.equal((await api('/api/health')).status,200);
});

test('restricted custom-date metadata is filtered together with its stored value',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  for(const [key,classification]of [['screening_date','medical'],['training_date','general']]){
    const field=await api('/api/customFields',{method:'POST',cookie:owner.cookie,body:{key,labelEn:key,type:'date',classification}});assert.equal(field.status,201);
  }
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'META-001',nameEn:'Fictional metadata test',customValues:{screening_date:'2027-02-03',training_date:'2027-03-04'},customValueOriginals:{screening_date:{calendar:'hijri',value:'1448-08-26'},training_date:{calendar:'gregorian',value:'2027-03-04'}},originalDates:{'custom.screening_date':{calendar:'hijri',value:'1448-08-26'},'custom.training_date':{calendar:'gregorian',value:'2027-03-04'}}}});assert.equal(employee.status,201);
  const viewer=await createViewer(api,owner.cookie);
  for(const route of ['/api/bootstrap',`/api/employees/${employee.data.id}`]){
    const result=await api(route,{cookie:viewer.cookie});assert.equal(result.status,200);
    assert.ok(!result.text.includes('1448-08-26'),'Original sensitive date leaked');
    assert.ok(!result.text.includes('2027-02-03'),'Sensitive stored date leaked');
    assert.ok(result.text.includes('2027-03-04'),'Permitted date was removed');
  }
});

test('branch-scoped viewers retain permitted nested repayment transactions',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const branch=(await api('/api/bootstrap',{cookie:owner.cookie})).data.branches[0];
  const employee=(await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'NEST-001',nameEn:'Fictional repayment viewer',branchId:branch.id}})).data;
  const advance=(await api('/api/advances',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.id,amountHalala:100000,reason:'Fictional advance'}})).data;
  assert.equal((await api(`/api/advances/${advance.id}/approve`,{method:'POST',cookie:owner.cookie,body:{}})).status,200);
  assert.equal((await api(`/api/advances/${advance.id}/disburse`,{method:'POST',cookie:owner.cookie,body:{reference:'VIEW-DISBURSE'}})).status,200);
  assert.equal((await api(`/api/advances/${advance.id}/repay`,{method:'POST',cookie:owner.cookie,body:{reference:'VIEW-REPAY',amountHalala:25000}})).status,200);
  const viewer=await createViewer(api,owner.cookie,{branches:[branch.id],modules:['employees','advances'],permissions:{salary:true}});
  const direct=await api(`/api/advances/${advance.id}`,{cookie:viewer.cookie});assert.equal(direct.status,200);assert.equal(direct.data.transactions.length,2);assert.equal(direct.data.outstandingHalala,75000);
  const boot=await api('/api/bootstrap',{cookie:viewer.cookie});assert.equal(boot.status,200);assert.equal(boot.data.advances[0].transactions.length,2);
});

test('invalid account scopes are rejected before changing the saved user',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll(),viewer=await createViewer(api,owner.cookie);
  for(const invalid of [{branches:null},{modules:null},{permissions:null},{active:'false'},{branches:'all'}]){
    const result=await api(`/api/users/${viewer.user.id}`,{method:'PUT',cookie:owner.cookie,body:{version:viewer.user.version,...invalid}});assert.equal(result.status,400,JSON.stringify(invalid));
  }
  const stored=(await api('/api/users',{cookie:owner.cookie})).data.find(user=>user.id===viewer.user.id);assert.equal(stored.version,viewer.user.version);assert.deepEqual(stored.branches,[]);assert.deepEqual(stored.modules,[]);
});

test('using a password reset revokes all other outstanding reset links',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();const path=`/api/users/${owner.data.user.id}/reset-token`;
  const first=await api(path,{method:'POST',cookie:owner.cookie,body:{}}),second=await api(path,{method:'POST',cookie:owner.cookie,body:{}});assert.equal(first.status,200);assert.equal(second.status,200);
  assert.equal((await api('/api/reset',{method:'POST',body:{token:second.data.token,password:'Fictional-New-Reset-Password!'}})).status,200);
  assert.equal((await api('/api/reset',{method:'POST',body:{token:first.data.token,password:'Fictional-Old-Link-Password!'}})).status,400);
});

test('personal and administrator password changes revoke previously issued reset links',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll(),viewer=await createViewer(api,owner.cookie),newPassword='Fictional-Changed-Password-2026!';
  const ownReset=await api(`/api/users/${owner.data.user.id}/reset-token`,{method:'POST',cookie:owner.cookie,body:{}});
  const changed=await api('/api/password',{method:'PUT',cookie:owner.cookie,body:{currentPassword:password,password:newPassword}});assert.equal(changed.status,200);
  assert.equal((await api('/api/reset',{method:'POST',body:{token:ownReset.data.token,password:'Fictional-Expired-Link-Password!'}})).status,400);
  const viewerReset=await api(`/api/users/${viewer.user.id}/reset-token`,{method:'POST',cookie:changed.cookie,body:{}});assert.equal(viewerReset.status,200);
  assert.equal((await api(`/api/users/${viewer.user.id}`,{method:'PUT',cookie:changed.cookie,body:{version:viewer.user.version,password:newPassword}})).status,200);
  assert.equal((await api('/api/reset',{method:'POST',body:{token:viewerReset.data.token,password:'Fictional-Expired-Link-Password!'}})).status,400);
});

test('a configured owner enrollment token is enforced on loopback too',async t=>{
  const previousToken=process.env.SETUP_TOKEN,previousHost=process.env.HOST;process.env.SETUP_TOKEN='Fictional-Setup-Enrollment-Token';process.env.HOST='127.0.0.1';
  t.after(()=>{if(previousToken===undefined)delete process.env.SETUP_TOKEN;else process.env.SETUP_TOKEN=previousToken;if(previousHost===undefined)delete process.env.HOST;else process.env.HOST=previousHost;});
  const {api}=await fixture(t);assert.equal((await api('/api/status')).data.setupTokenRequired,true);
  assert.equal((await api('/api/setup',{method:'POST',body:fixtureCompany})).status,403);
  assert.equal((await api('/api/setup',{method:'POST',body:{...fixtureCompany,setupToken:'wrong-token'}})).status,403);
  assert.equal((await api('/api/setup',{method:'POST',body:{...fixtureCompany,setupToken:process.env.SETUP_TOKEN}})).status,201);
});

const password='Fictional-Owner-Password-2026!';
const fixtureCompany={companyNameAr:'شركة اختبار خيالية',companyNameEn:'Fictional Test Co.',adminName:'Test Owner',email:'owner@example.invalid',password,branchNameAr:'فرع الاختبار',branchNameEn:'Test branch',language:'ar'};
mkdirSync('test-output',{recursive:true});
process.env.STORAGE_PATH=path.resolve('test-output','security-uploads');
process.env.KEY_PATH=path.resolve('test-output','test-storage.key');

async function fixture(t){
  const db=openDatabase(':memory:');const {server}=createApplication({db,disableJobs:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const api=async(route,{method='GET',body,cookie,headers={}}={})=>{
    const response=await fetch(base+route,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
    return {status:response.status,data,text,headers:response.headers,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();});
  const enroll=async()=>{const result=await api('/api/setup',{method:'POST',body:fixtureCompany});assert.equal(result.status,201,JSON.stringify(result.data));return result;};
  return {db,api,enroll};
}
async function createViewer(api,adminCookie,overrides={}){
  const result=await api('/api/users',{method:'POST',cookie:adminCookie,body:{name:'Read only test',email:'viewer@example.invalid',password:'Fictional-Viewer-Password!',role:'viewer',...overrides}});
  assert.equal(result.status,201,JSON.stringify(result.data));
  const login=await api('/api/login',{method:'POST',body:{email:'viewer@example.invalid',password:'Fictional-Viewer-Password!'}});assert.equal(login.status,200,JSON.stringify(login.data));
  return {user:result.data,cookie:login.cookie};
}

test('owner enrollment has no default account, cookie protection, closed registration and working logout',async t=>{
  const {api,enroll}=await fixture(t);
  assert.equal((await api('/api/status')).data.setupRequired,true);
  assert.equal((await api('/api/bootstrap')).status,401);
  const setup=await enroll();assert.ok(setup.cookie);assert.match(setup.headers.get('set-cookie'),/HttpOnly/);assert.match(setup.headers.get('set-cookie'),/SameSite=Strict/);
  assert.equal((await api('/api/status')).data.setupRequired,false);
  assert.equal((await api('/api/setup',{method:'POST',body:fixtureCompany})).status,409);
  assert.equal((await api('/api/login',{method:'POST',body:{email:fixtureCompany.email,password:'wrong-password'}})).status,401);
  assert.equal((await api('/api/me',{cookie:setup.cookie})).data.user.email,fixtureCompany.email);
  assert.equal((await api('/api/logout',{method:'POST',cookie:setup.cookie,body:{}})).status,200);
  assert.equal((await api('/api/me',{cookie:setup.cookie})).status,401);
});

test('Vite development origins may use the proxied API while unrelated origins remain blocked',async t=>{
  const previous=process.env.DEV_APP_ORIGINS;process.env.DEV_APP_ORIGINS='http://127.0.0.1:5173,http://localhost:5173';
  t.after(()=>{if(previous===undefined)delete process.env.DEV_APP_ORIGINS;else process.env.DEV_APP_ORIGINS=previous;});
  const {api}=await fixture(t);
  const blocked=await api('/api/setup',{method:'POST',headers:{Origin:'https://untrusted.example'},body:fixtureCompany});assert.equal(blocked.status,403);
  const setup=await api('/api/setup',{method:'POST',headers:{Origin:'http://127.0.0.1:5173'},body:fixtureCompany});assert.equal(setup.status,201,JSON.stringify(setup.data));
});

test('viewer direct writes are denied and branch/sensitive data are excluded from reads and exports',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const boot=await api('/api/bootstrap',{cookie:owner.cookie});assert.equal(boot.status,200,JSON.stringify(boot.data));const firstBranch=boot.data.branches[0];
  const second=await api('/api/branches',{method:'POST',cookie:owner.cookie,body:{nameAr:'الفرع السري',nameEn:'Outside scope'}});assert.equal(second.status,201);
  const field=await api('/api/customFields',{method:'POST',cookie:owner.cookie,body:{key:'clinical_flag',labelAr:'حقل طبي',labelEn:'Medical field',type:'text',classification:'medical'}});assert.equal(field.status,201);
  const inside=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'SEC-001',nameAr:'موظف تجريبي',nameEn:'Allowed fictional employee',branchId:firstBranch.id,joinDate:'2020-01-01',basicSalaryHalala:987654321,iqamaNumber:'0123456789',iban:'SA'+'1'.repeat(22),customValues:{clinical_flag:'CONFIDENTIAL_MEDICAL_7X'}}});assert.equal(inside.status,201,JSON.stringify(inside.data));
  const outside=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'SEC-002',nameAr:'سري',nameEn:'UNAUTHORIZED_BRANCH_2',branchId:second.data.id,joinDate:'2020-01-01'}});assert.equal(outside.status,201);
  const viewer=await createViewer(api,owner.cookie,{branches:[firstBranch.id]});
  for(const [route,method,body]of [['/api/employees','POST',{number:'ATTACK',nameEn:'No'}],[`/api/employees/${inside.data.id}`,'PUT',{version:inside.data.version,nameEn:'Changed'}],[`/api/employees/${inside.data.id}`,'DELETE',{version:inside.data.version,reason:'No'}],['/api/imports/preview','POST',{}],['/api/files','POST',{}],['/api/settings','PUT',{company:{nameEn:'Changed'}}],['/api/jobs/run','POST',{}],['/api/demo/seed','POST',{}]]){
    assert.equal((await api(route,{method,cookie:viewer.cookie,body})).status,403,route);
  }
  const limited=await api('/api/bootstrap',{cookie:viewer.cookie});assert.equal(limited.status,200,JSON.stringify(limited.data));assert.deepEqual(limited.data.employees.map(e=>e.id),[inside.data.id]);
  for(const secret of ['987654321','0123456789','SA'+'1'.repeat(22),'CONFIDENTIAL_MEDICAL_7X','UNAUTHORIZED_BRANCH_2'])assert.ok(!limited.text.includes(secret),`Leaked ${secret}`);
  const direct=await api(`/api/employees/${inside.data.id}`,{cookie:viewer.cookie});assert.equal(direct.status,200);assert.ok(!direct.text.includes('987654321'));assert.ok(!direct.text.includes('CONFIDENTIAL_MEDICAL_7X'));
  assert.equal((await api(`/api/employees/${outside.data.id}`,{cookie:viewer.cookie})).status,403);
  assert.equal((await api('/api/reports/employees.csv',{cookie:viewer.cookie})).status,403);
  assert.equal((await api('/api/users',{cookie:viewer.cookie})).status,403);
  assert.equal((await api('/api/audit',{cookie:viewer.cookie})).status,403);
});

test('module restrictions apply to bootstrap, direct endpoints and report exports',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{iqamaNumber:'1234567890',nameEn:'Module test',joinDate:'2020-01-01'}});assert.equal(employee.status,201);
  const viewer=await createViewer(api,owner.cookie,{modules:['employees'],permissions:{exports:true,reports:true}});
  assert.equal((await api('/api/contracts',{cookie:viewer.cookie})).status,403);
  assert.equal((await api('/api/reports/contracts.csv',{cookie:viewer.cookie})).status,403);
  const boot=await api('/api/bootstrap',{cookie:viewer.cookie});assert.equal(boot.status,200);assert.equal(boot.data.employees.length,1);assert.ok(!boot.data.templates?.length);assert.ok(!boot.data.contracts?.length);
  const report=await api('/api/reports/employees.csv',{cookie:viewer.cookie});assert.equal(report.status,200);assert.ok(report.text.includes('Module test'));assert.ok(!report.text.includes('basicSalaryHalala'));
});

test('medical documents and sick-leave explanations respect medical confidentiality',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'MED-001',nameEn:'Medical privacy test',joinDate:'2020-01-01'}});assert.equal(employee.status,201);
  const document=await api('/api/documents',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,name:'CONFIDENTIAL_MEDICAL_DOCUMENT_7X',type:'medical',classification:'medical',notes:'CONFIDENTIAL_DOCUMENT_NOTES_7X'}});assert.equal(document.status,201);
  const leave=await api('/api/leave',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,type:'sick',startDate:'2026-11-01',endDate:'2026-11-02',reason:'CONFIDENTIAL_SICK_REASON_7X'}});assert.equal(leave.status,201);
  const viewer=await createViewer(api,owner.cookie);
  const responses=await Promise.all(['/api/bootstrap',`/api/documents/${document.data.id}`,`/api/leave/${leave.data.id}`].map(route=>api(route,{cookie:viewer.cookie})));
  for(const response of responses){assert.ok([200,403,404].includes(response.status));for(const secret of ['CONFIDENTIAL_MEDICAL_DOCUMENT_7X','CONFIDENTIAL_DOCUMENT_NOTES_7X','CONFIDENTIAL_SICK_REASON_7X'])assert.ok(!response.text.includes(secret),`Medical detail leaked: ${secret}`);}
});

test('private attachments require authentication, file permission and export grant',async t=>{
  const {db,api,enroll}=await fixture(t);const owner=await enroll();
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'FILE-001',nameEn:'File test'}});assert.equal(employee.status,201);
  const content=Buffer.from('%PDF-1.7\nFictional protected test document\n%%EOF');
  const upload=await api('/api/files',{method:'POST',cookie:owner.cookie,body:{name:'Fictional test.pdf',mime:'application/pdf',content:content.toString('base64'),employeeId:employee.data.id,classification:'identity'}});assert.equal(upload.status,201,JSON.stringify(upload.data));
  const stored=db.prepare('SELECT * FROM files WHERE id=?').get(upload.data.id);assert.ok(!readFileSync(stored.path).includes(Buffer.from('Fictional protected')));
  assert.equal((await api(`/api/files/${upload.data.id}`)).status,401);
  const viewer=await createViewer(api,owner.cookie,{permissions:{attachments:true,identity:true,exports:false}});assert.equal((await api(`/api/files/${upload.data.id}`,{cookie:viewer.cookie})).status,403);
  const ownerRead=await api(`/api/files/${upload.data.id}`,{cookie:owner.cookie});assert.equal(ownerRead.status,200);assert.equal(ownerRead.text,content.toString());
  assert.equal((await api('/api/files',{method:'POST',cookie:owner.cookie,body:{name:'bad.pdf',mime:'application/pdf',content:Buffer.from('not a pdf').toString('base64')}})).status,400);
});

test('frozen issued salary documents do not bypass field restrictions',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'DOC-001',nameEn:'Frozen data test',nameAr:'موظف اختبار',joinDate:'2020-01-01',basicSalaryHalala:8765432,iqamaNumber:'0123456789'}});assert.equal(employee.status,201);
  const template=await api('/api/templates',{method:'POST',cookie:owner.cookie,body:{nameAr:'شهادة راتب اختبار',nameEn:'Test salary certificate',content:'Private salary {{salary.basic}} identity {{employee.iqama_number}}',status:'draft'}});assert.equal(template.status,201);
  const approved=await api(`/api/templates/${template.data.id}/approve`,{method:'POST',cookie:owner.cookie,body:{version:template.data.version,reason:'Fictional wording approval for test'}});assert.equal(approved.status,200,JSON.stringify(approved.data));
  const issued=await api(`/api/templates/${template.data.id}/issue`,{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id}});assert.equal(issued.status,201,JSON.stringify(issued.data));assert.ok(issued.text.includes('87654.32'));
  const viewer=await createViewer(api,owner.cookie,{permissions:{print:true,exports:true,attachments:true}});
  const read=await api(`/api/issued/${issued.data.id}`,{cookie:viewer.cookie});assert.ok([200,403,404].includes(read.status));assert.ok(!read.text.includes('87654.32'));assert.ok(!read.text.includes('0123456789'));
  const html=await api(`/api/issued/${issued.data.id}/html`,{cookie:viewer.cookie});assert.equal(html.status,403);
  const boot=await api('/api/bootstrap',{cookie:viewer.cookie});assert.ok(!boot.text.includes('87654.32'));assert.ok(!boot.text.includes('0123456789'));
});

test('last administrator, origin checks, audit immutability, reset and MFA work',async t=>{
  const {db,api,enroll}=await fixture(t);const owner=await enroll();const id=owner.data.user.id;
  assert.equal((await api(`/api/users/${id}`,{method:'PUT',cookie:owner.cookie,body:{version:1,active:false}})).status,409);
  assert.equal((await api(`/api/users/${id}`,{method:'PUT',cookie:owner.cookie,body:{version:1,role:'viewer'}})).status,409);
  assert.equal((await api('/api/branches',{method:'POST',cookie:owner.cookie,body:{nameEn:'CSRF'},headers:{Origin:'https://untrusted.example'}})).status,403);
  assert.throws(()=>db.exec("UPDATE audit_events SET action='tampered'"),/append only/);assert.throws(()=>db.exec('DELETE FROM audit_events'),/append only/);
  const pending=await api('/api/mfa/enroll',{method:'POST',cookie:owner.cookie,body:{password}});assert.equal(pending.status,200,JSON.stringify(pending.data));
  assert.equal((await api('/api/mfa/confirm',{method:'POST',cookie:owner.cookie,body:{code:totp(pending.data.secret)}})).status,200);
  const mfaLogin=await api('/api/login',{method:'POST',body:{email:fixtureCompany.email,password}});assert.equal(mfaLogin.status,401);assert.equal(mfaLogin.data.mfaRequired,true);
  const mfaValid=await api('/api/login',{method:'POST',body:{email:fixtureCompany.email,password,totp:totp(pending.data.secret)}});assert.equal(mfaValid.status,200);
  const reset=await api(`/api/users/${id}/reset-token`,{method:'POST',cookie:mfaValid.cookie,body:{}});assert.equal(reset.status,200);
  const newPassword='Fictional-Replacement-Password-2026!';assert.equal((await api('/api/reset',{method:'POST',body:{token:reset.data.token,password:newPassword}})).status,200);
  assert.equal((await api('/api/reset',{method:'POST',body:{token:reset.data.token,password:newPassword}})).status,400);
  assert.equal((await api('/api/me',{cookie:owner.cookie})).status,401);
  assert.equal((await api('/api/login',{method:'POST',body:{email:fixtureCompany.email,password:newPassword,totp:totp(pending.data.secret)}})).status,200);
  const audit=JSON.stringify(db.prepare('SELECT changes FROM audit_events').all());assert.ok(!audit.includes(password));assert.ok(!audit.includes(reset.data.token));assert.ok(!audit.includes(pending.data.secret));
});

test('employee data and authenticated accounts persist after reopening the database',async t=>{
  const folder=mkdtempSync(path.resolve('test-output','persistence-'));const filename=path.join(folder,'fictional-test.sqlite');
  let db=openDatabase(filename);let app=createApplication({db,disableJobs:true});await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{if(app.server.listening)await new Promise(resolve=>app.server.close(resolve));try{db.close();}catch{}});
  const url=()=>`http://127.0.0.1:${app.server.address().port}`;
  const setup=await fetch(url()+'/api/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fixtureCompany)});assert.equal(setup.status,201,await setup.clone().text());const cookie=setup.headers.get('set-cookie').split(';')[0];
  const write=await fetch(url()+'/api/employees',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({number:'PERSIST-0001',nameEn:'Persistent fictional employee'})});assert.equal(write.status,201,await write.clone().text());const employee=await write.json();
  await new Promise(resolve=>app.server.close(resolve));db.close();
  db=openDatabase(filename);app=createApplication({db,disableJobs:true});await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const response=await fetch(url()+`/api/employees/${employee.id}`,{headers:{Cookie:cookie}});assert.equal(response.status,200);const restored=await response.json();assert.equal(restored.number,'PERSIST-0001');assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('report exports apply branch, selected IDs and month filters and retain permitted archived custom values',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();const boot=await api('/api/bootstrap',{cookie:owner.cookie});const branch=boot.data.branches[0];
  const otherBranch=await api('/api/branches',{method:'POST',cookie:owner.cookie,body:{nameEn:'Other report branch'}});assert.equal(otherBranch.status,201);
  const custom=await api('/api/customFields',{method:'POST',cookie:owner.cookie,body:{key:'uniform_tag',labelAr:'وسم الزي',labelEn:'Uniform tag',type:'text',classification:'general'}});assert.equal(custom.status,201);
  const make=async(number,branchId,joinDate='2020-01-01')=>{const result=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number,nameEn:number,nameAr:number,branchId,joinDate,customValues:{uniform_tag:'ARCHIVED-UNIFORM-'+number}}});assert.equal(result.status,201);return result.data;};
  const allowed=await make('EXPORT-ALLOWED-001',branch.id),unselected=await make('EXPORT-UNSELECTED-002',branch.id),outside=await make('EXPORT-OTHER-003',otherBranch.data.id),future=await make('EXPORT-FUTURE-004',branch.id,'2027-01-01');
  assert.equal((await api(`/api/customFields/${custom.data.id}`,{method:'DELETE',cookie:owner.cookie,body:{version:custom.data.version,reason:'Fictional archived field history'}})).status,200);
  const viewer=await createViewer(api,owner.cookie,{branches:[branch.id],permissions:{reports:true,exports:true,print:true}});
  for(const alias of ['branch','branchId']){
    const query=new URLSearchParams({[alias]:branch.id,ids:[allowed.id,outside.id].join(','),lang:'en'});const report=await api('/api/reports/employees.csv?'+query,{cookie:viewer.cookie});assert.equal(report.status,200,JSON.stringify(report.data));assert.ok(report.text.includes('EXPORT-ALLOWED-001'));assert.ok(!report.text.includes('EXPORT-OTHER-003'));assert.ok(!report.text.includes('EXPORT-UNSELECTED-002'));assert.ok(report.text.includes('Uniform tag'));assert.ok(report.text.includes('ARCHIVED-UNIFORM-EXPORT-ALLOWED-001'));
  }
  const arabic=await api('/api/reports/employees.csv?'+new URLSearchParams({branch:branch.id,ids:allowed.id,lang:'ar'}),{cookie:viewer.cookie});assert.equal(arabic.status,200);assert.ok(arabic.text.includes('وسم الزي'));
  const month=await api('/api/reports/employees.csv?'+new URLSearchParams({branch:branch.id,period:'2026-11',lang:'en'}),{cookie:viewer.cookie});assert.equal(month.status,200);assert.ok(!month.text.includes('EXPORT-FUTURE-004'));assert.ok(month.text.includes('EXPORT-UNSELECTED-002'));
  const foreignOnly=await api('/api/reports/employees.csv?'+new URLSearchParams({ids:outside.id,lang:'en'}),{cookie:viewer.cookie});assert.equal(foreignOnly.status,200);assert.ok(!foreignOnly.text.includes('EXPORT-OTHER-003'));
  for(const date of ['2026-10-31','2026-11-01'])assert.equal((await api('/api/attendance',{method:'POST',cookie:owner.cookie,body:{employeeId:allowed.id,workDate:date,scheduledStart:'08:00',scheduledEnd:'16:00',checkIn:'08:00',checkOut:'16:00'}})).status,201);
  const attendance=await api('/api/reports/attendance.csv?'+new URLSearchParams({branch:branch.id,month:'2026-11',lang:'en'}),{cookie:viewer.cookie});assert.equal(attendance.status,200);assert.ok(attendance.text.includes('2026-11-01'));assert.ok(!attendance.text.includes('2026-10-31'));
  const printable=await api('/api/reports/employees.html?'+new URLSearchParams({branch:branch.id,ids:allowed.id,lang:'en'}),{cookie:viewer.cookie});assert.equal(printable.status,200,JSON.stringify(printable.data));assert.ok(printable.text.includes('EXPORT-ALLOWED-001'));assert.ok(!printable.text.includes('EXPORT-OTHER-003'));
});

test('restricted custom definitions, defaults and medical custom-date notifications remain private',async t=>{
  const {db,api,enroll}=await fixture(t);const owner=await enroll();const boot=await api('/api/bootstrap',{cookie:owner.cookie});const branch=boot.data.branches[0];
  const protectedField=await api('/api/customFields',{method:'POST',cookie:owner.cookie,body:{key:'screening_date',labelAr:'فحص خاص',labelEn:'Restricted screening',type:'date',classification:'medical',defaultValue:'HIDDEN_DEFAULT_VALUE_9X'}});assert.equal(protectedField.status,201);
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'CLASS-001',nameEn:'Classified field test',branchId:branch.id,customValues:{screening_date:'2026-11-07'}}});assert.equal(employee.status,201);
  createRecord(db,'notifications',{employeeId:employee.data.id,branchId:branch.id,kind:'expiry',type:'custom.screening_date',field:'screening_date',dueDate:'2026-11-07',status:'unread',titleEn:'PRIVATE_SCREENING_REMINDER_9X'},{internal:true});
  const viewer=await createViewer(api,owner.cookie,{branches:[branch.id],permissions:{reports:true,exports:true}});
  const direct=await api(`/api/customFields/${protectedField.data.id}`,{cookie:viewer.cookie});assert.equal(direct.status,403);assert.ok(!direct.text.includes('HIDDEN_DEFAULT_VALUE_9X'));
  for(const route of ['/api/customFields','/api/bootstrap','/api/notifications','/api/reports/customFields.csv?lang=en','/api/reports/notifications.csv?lang=en']){
    const read=await api(route,{cookie:viewer.cookie});assert.equal(read.status,200,route+JSON.stringify(read.data));assert.ok(!read.text.includes('HIDDEN_DEFAULT_VALUE_9X'),route);assert.ok(!read.text.includes('PRIVATE_SCREENING_REMINDER_9X'),route);assert.ok(!read.text.includes('screening_date'),route);
  }
});

test('a branch-scoped viewer can preview global permitted templates without exposing sick-event reasons',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();const boot=await api('/api/bootstrap',{cookie:owner.cookie});const branch=boot.data.branches[0];
  const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'PREVIEW-001',nameEn:'Permitted preview employee',branchId:branch.id,joinDate:'2020-01-01',basicSalaryHalala:9876500}});assert.equal(employee.status,201);
  const leave=await api('/api/leave',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,type:'sick',startDate:'2026-11-01',endDate:'2026-11-02',reason:'PRIVATE_PREVIEW_SICK_REASON_9X'}});assert.equal(leave.status,201);
  const general=await api('/api/templates',{method:'POST',cookie:owner.cookie,body:{nameEn:'Permitted global template',content:'{{employee.name_en}}',language:'en'}});assert.equal(general.status,201);
  const sensitive=await api('/api/templates',{method:'POST',cookie:owner.cookie,body:{nameEn:'Sensitive event template',content:'{{leave.reason}}',language:'en'}});assert.equal(sensitive.status,201);
  const viewer=await createViewer(api,owner.cookie,{branches:[branch.id]});
  const allowed=await api(`/api/templates/${general.data.id}/preview`,{method:'POST',cookie:viewer.cookie,body:{employeeId:employee.data.id}});assert.equal(allowed.status,200,JSON.stringify(allowed.data));assert.ok(allowed.text.includes('Permitted preview employee'));assert.ok(!allowed.text.includes('98765'));assert.ok(!allowed.text.includes('salary.basic'));
  const blocked=await api(`/api/templates/${sensitive.data.id}/preview`,{method:'POST',cookie:viewer.cookie,body:{employeeId:employee.data.id,eventType:'leave',eventId:leave.data.id}});assert.equal(blocked.status,403,JSON.stringify(blocked.data));assert.ok(!blocked.text.includes('PRIVATE_PREVIEW_SICK_REASON_9X'));
  assert.equal((await api(`/api/templates/${sensitive.data.id}/approve`,{method:'POST',cookie:owner.cookie,body:{reason:'Fictional sensitive wording review'}})).status,200);
  const issued=await api(`/api/templates/${sensitive.data.id}/issue`,{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,eventType:'leave',eventId:leave.data.id}});assert.equal(issued.status,201);assert.ok(issued.data.requiredPermissions.includes('medical'));
  assert.equal((await api(`/api/issued/${issued.data.id}`,{cookie:viewer.cookie})).status,403);
  const annual=await api('/api/leave',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,type:'annual',startDate:'2026-12-01',endDate:'2026-12-02'}});assert.equal(annual.status,201);
  const dates=await api('/api/templates',{method:'POST',cookie:owner.cookie,body:{nameEn:'Event module scope test',content:'{{leave.start_date}}',language:'en'}});assert.equal(dates.status,201);
  const restricted=await api(`/api/users/${viewer.user.id}`,{method:'PUT',cookie:owner.cookie,body:{version:viewer.user.version,modules:['employees','templates'],permissions:{...viewer.user.permissions,medical:true}}});assert.equal(restricted.status,200);
  const login=await api('/api/login',{method:'POST',body:{email:'viewer@example.invalid',password:'Fictional-Viewer-Password!'}});assert.equal(login.status,200);
  const moduleBlocked=await api(`/api/templates/${dates.data.id}/preview`,{method:'POST',cookie:login.cookie,body:{employeeId:employee.data.id,eventType:'leave',eventId:annual.data.id}});assert.equal(moduleBlocked.status,403,JSON.stringify(moduleBlocked.data));
});

test('classified identity/bank document events and plural financial variables require every sensitive grant',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();const employee=await api('/api/employees',{method:'POST',cookie:owner.cookie,body:{number:'EVENT-CLASS-001',nameEn:'Sensitive event classification test'}});assert.equal(employee.status,201);
  const documents=[];for(const classification of ['identity','bank']){
    const document=await api('/api/documents',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,name:`PRIVATE_${classification.toUpperCase()}_DOCUMENT_0X`,type:classification,classification,documentNumber:classification==='identity'?'0123456789':'SA'+'1'.repeat(22)}});assert.equal(document.status,201);documents.push(document.data);
  }
  const template=await api('/api/templates',{method:'POST',cookie:owner.cookie,body:{nameEn:'Classified document source',content:'{{documents.document_number}}',language:'en'}});assert.equal(template.status,201);
  const advance=await api('/api/advances',{method:'POST',cookie:owner.cookie,body:{employeeId:employee.data.id,amountHalala:1234500,classification:'medical',reason:'Fictional multi-class source'}});assert.equal(advance.status,201);
  const financial=await api('/api/templates',{method:'POST',cookie:owner.cookie,body:{nameEn:'Plural financial variable',content:'{{advances.amount_halala}}',language:'en'}});assert.equal(financial.status,201);
  const viewer=await createViewer(api,owner.cookie,{permissions:{medical:true,reports:true,exports:true}});
  for(const document of documents){assert.equal((await api(`/api/documents/${document.id}`,{cookie:viewer.cookie})).status,403);const preview=await api(`/api/templates/${template.data.id}/preview`,{method:'POST',cookie:viewer.cookie,body:{employeeId:employee.data.id,eventType:'documents',eventId:document.id}});assert.equal(preview.status,403,JSON.stringify(preview.data));}
  const plural=await api(`/api/templates/${financial.data.id}/preview`,{method:'POST',cookie:viewer.cookie,body:{employeeId:employee.data.id,eventType:'advances',eventId:advance.data.id}});assert.equal(plural.status,403,JSON.stringify(plural.data));
  const boot=await api('/api/bootstrap',{cookie:viewer.cookie});assert.ok(!boot.text.includes('PRIVATE_IDENTITY_DOCUMENT_0X'));assert.ok(!boot.text.includes('PRIVATE_BANK_DOCUMENT_0X'));
});
