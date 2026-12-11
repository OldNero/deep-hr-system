import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdirSync} from 'node:fs';
import {createApplication} from '../server/index.mjs';
import {openDatabase} from '../server/db.mjs';

const password='Fictional-Owner-Password-2026!';
const fixtureCompany={companyNameAr:'شركة اختبار خيالية',companyNameEn:'Fictional Test Co.',adminName:'Test Owner',email:'owner@example.invalid',password,branchNameAr:'فرع الاختبار',branchNameEn:'Test branch',language:'ar'};
mkdirSync('test-output',{recursive:true});
process.env.STORAGE_PATH=path.resolve('test-output','saved-views-uploads');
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

async function addUser(api,adminCookie,email,role='viewer'){
  const result=await api('/api/users',{method:'POST',cookie:adminCookie,body:{name:'Read only test',email,password:'Fictional-Viewer-Password!',role}});
  assert.equal(result.status,201,JSON.stringify(result.data));
  const login=await api('/api/login',{method:'POST',body:{email,password:'Fictional-Viewer-Password!'}});assert.equal(login.status,200,JSON.stringify(login.data));
  return {user:result.data,cookie:login.cookie};
}

const sampleData={search:'Ahmed',branch:'all',savedView:'active',customFilter:'nationality',customFilterValue:'EG',sponsorship:'all',gap:'',sort:'name',hiddenColumns:['position'],customColumn:''};

test('a saved view can be created, listed, renamed and deleted by its owner',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const empty=await api('/api/views',{cookie:owner.cookie});assert.equal(empty.status,200);assert.deepEqual(empty.data.views,[]);
  const created=await api('/api/views',{method:'POST',cookie:owner.cookie,body:{collection:'employees',name:'  Active engineers  ',data:sampleData}});
  assert.equal(created.status,201,JSON.stringify(created.data));
  assert.equal(created.data.name,'Active engineers');
  assert.equal(created.data.collection,'employees');
  assert.deepEqual(created.data.data,sampleData);
  assert.ok(created.data.createdAt&&created.data.updatedAt);
  const list=await api('/api/views?collection=employees',{cookie:owner.cookie});
  assert.equal(list.status,200);assert.equal(list.data.views.length,1);
  const other=await api('/api/views?collection=leave',{cookie:owner.cookie});assert.equal(other.data.views.length,0);
  const renamed=await api(`/api/views/${created.data.id}`,{method:'PUT',cookie:owner.cookie,body:{name:'Engineers on leave'}});
  assert.equal(renamed.status,200,JSON.stringify(renamed.data));assert.equal(renamed.data.name,'Engineers on leave');
  assert.deepEqual(renamed.data.data,sampleData);
  const updated=await api(`/api/views/${created.data.id}`,{method:'PUT',cookie:owner.cookie,body:{data:{...sampleData,search:'Sara'}}});
  assert.equal(updated.data.data.search,'Sara');
  const removed=await api(`/api/views/${created.data.id}`,{method:'DELETE',cookie:owner.cookie,body:{}});assert.equal(removed.status,200);
  assert.equal((await api('/api/views',{cookie:owner.cookie})).data.views.length,0);
});

test('saved view names are unique per table and limited, and bad input is rejected',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const body={collection:'employees',name:'Active engineers',data:sampleData};
  assert.equal((await api('/api/views',{method:'POST',cookie:owner.cookie,body})).status,201);
  assert.equal((await api('/api/views',{method:'POST',cookie:owner.cookie,body:{...body,name:'active engineers'}})).status,409);
  assert.equal((await api('/api/views',{method:'POST',cookie:owner.cookie,body:{...body,name:'Engineers payroll',collection:'payroll'}})).status,201);
  for(const bad of [
    {collection:'employees',name:'',data:{}},
    {collection:'employees',name:'x'.repeat(61),data:{}},
    {collection:'bad collection!',name:'Valid name',data:{}},
    {collection:'employees',name:'Too large',data:{blob:'x'.repeat(9000)}},
  ]) assert.equal((await api('/api/views',{method:'POST',cookie:owner.cookie,body:bad})).status,400,JSON.stringify(bad));
  for(let index=0;index<20;index+=1) assert.equal((await api('/api/views',{method:'POST',cookie:owner.cookie,body:{collection:'leave',name:`View ${index}`,data:{search:String(index)}}})).status,201);
  assert.equal((await api('/api/views',{method:'POST',cookie:owner.cookie,body:{collection:'leave',name:'One too many',data:{}}})).status,409);
});

test('views belong to their creator and refresh tokens are not required to list them',async t=>{
  const {api,enroll}=await fixture(t);const owner=await enroll();
  const viewer=await addUser(api,owner.cookie,'viewer@example.invalid');
  const created=await api('/api/views',{method:'POST',cookie:owner.cookie,body:{collection:'employees',name:'Owner only',data:sampleData}});
  assert.equal(created.status,201);
  assert.equal((await api('/api/views',{cookie:viewer.cookie})).data.views.length,0);
  assert.equal((await api(`/api/views/${created.data.id}`,{method:'DELETE',cookie:viewer.cookie,body:{}})).status,404);
  assert.equal((await api(`/api/views/${created.data.id}`,{method:'PUT',cookie:viewer.cookie,body:{name:'Hijacked'}})).status,404);
  const viewerView=await api('/api/views',{method:'POST',cookie:viewer.cookie,body:{collection:'employees',name:'Viewer view',data:{search:'x'}}});
  assert.equal(viewerView.status,201,JSON.stringify(viewerView.data));
  assert.equal((await api('/api/views?collection=employees',{cookie:viewer.cookie})).data.views.length,1);
  assert.equal((await api('/api/views?collection=employees',{cookie:owner.cookie})).data.views.length,1);
  assert.equal((await api('/api/views')).status,401);
});
