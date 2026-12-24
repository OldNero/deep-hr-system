import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {openDatabase} from '../server/db.mjs';
import {createApplication} from '../server/index.mjs';
import {passwordHash,createSession} from '../server/security.mjs';

// Builds a one page PDF with real text so the parser can read it back.
function textPdf(lines){
  const content=lines.map((line,index)=>`BT /F1 ${index===0?18:12} Tf 72 ${780-index*24} Td (${line.replace(/([()\\])/g,'\\$1')}) Tj ET`).join('\n');
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf='%PDF-1.4\n';
  const offsets=[];
  for(const [index,body] of objects.entries()){offsets.push(pdf.length);pdf+=`${index+1} 0 obj\n${body}\nendobj\n`;}
  const xref=pdf.length;
  pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  for(const offset of offsets)pdf+=`${String(offset).padStart(10,'0')} 00000 n \n`;
  pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf,'latin1');
}

const resume=textPdf([
  'Ahmed Ali Saleh',
  'Senior Accountant',
  'ahmed.saleh@example.com',
  '+966551234567',
  'Riyadh, Saudi Arabia',
  'Summary',
  '7 years of experience in accounting and payroll.',
  'Education',
  'Bachelor of Accounting, King Saud University, 2015',
  'Skills',
  'Excel, QuickBooks, Payroll',
]);

const wait=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));

test('uploading a resume without a candidate creates the person from the file',async t=>{
  const folder=mkdtempSync(path.join(tmpdir(),'intake-'));
  const storage=path.join(folder,'storage'),key=path.join(folder,'storage.key');
  process.env.STORAGE_PATH=storage;
  process.env.KEY_PATH=key;
  const db=openDatabase(':memory:');
  const app=createApplication({db,disableJobs:true});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${app.server.address().port}`;
  const ownerId='fictional-intake-owner';
  db.prepare('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)')
    .run(ownerId,'intake-owner@example.invalid','Fictional intake owner',passwordHash('Fictional-Intake-Owner-Password!'),'administrator',new Date().toISOString());
  const token=createSession(db,ownerId);
  const call=async(route,options={})=>{
    const response=await fetch(base+route,{...options,headers:{'content-type':'application/json',cookie:`amhr_session=${token}`,...options.headers}});
    return {status:response.status,body:await response.json().catch(()=>null)};
  };
  const candidateRow=id=>db.prepare('SELECT data FROM candidates WHERE id=?').get(id);
  t.after(()=>{app.server.close();db.close();rmSync(folder,{recursive:true,force:true});delete process.env.STORAGE_PATH;delete process.env.KEY_PATH;});

  const upload=await call('/api/recruitment/intake',{method:'POST',body:JSON.stringify({name:'Ahmed_Ali_Saleh_Resume.pdf',mime:'application/pdf',content:resume.toString('base64')})});
  assert.equal(upload.status,201);
  const candidate=upload.body.candidate;
  assert.equal(candidate.source,'resume-upload');
  assert.equal(candidate.intakeStatus,'pending');
  assert.equal(candidate.intakeFileName,'Ahmed_Ali_Saleh_Resume.pdf');
  assert.equal(candidate.nameEn,'Ahmed Ali Saleh Resume');
  const documentsFor=id=>db.prepare('SELECT data FROM candidate_documents').all().map(row=>JSON.parse(row.data)).filter(record=>record.candidateId===id);
  const documents=documentsFor(candidate.id);
  assert.equal(documents.length,1);
  assert.equal(upload.body.document.queued,true);

  let saved=JSON.parse(candidateRow(candidate.id).data);
  for(let attempt=0;attempt<60&&saved.intakeStatus==='pending';attempt+=1){await wait(100);saved=JSON.parse(candidateRow(candidate.id).data);}
  assert.equal(saved.intakeStatus,'parsed',`intake failed: ${saved.intakeReason||''}`);
  assert.equal(saved.nameEn,'Ahmed Ali Saleh');
  assert.equal(saved.email,'ahmed.saleh@example.com');
  assert.equal(saved.phone,'+966551234567');
  assert.equal(saved.totalYears,7);
  assert.equal(saved.educationLevel,'bachelor');
  assert.ok(saved.intakeFields.includes('nameEn'));
  assert.ok(saved.intakeFields.includes('email'));
  const document=documentsFor(candidate.id)[0];
  assert.equal(document.parseStatus,'parsed');

  const duplicate=await call('/api/recruitment/intake',{method:'POST',body:JSON.stringify({name:'Another_Copy.pdf',mime:'application/pdf',content:resume.toString('base64')})});
  assert.equal(duplicate.status,409);
  assert.equal(db.prepare('SELECT count(*) count FROM candidates').get().count,1);
});

test('recruitment intake request limit allows the UI 15 MB PDF uploads',async t=>{
  const folder=mkdtempSync(path.join(tmpdir(),'intake-limit-'));
  process.env.STORAGE_PATH=path.join(folder,'storage');
  process.env.KEY_PATH=path.join(folder,'storage.key');
  const db=openDatabase(':memory:');
  const app=createApplication({db,disableJobs:true});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${app.server.address().port}`;
  t.after(()=>{app.server.close();db.close();rmSync(folder,{recursive:true,force:true});delete process.env.STORAGE_PATH;delete process.env.KEY_PATH;});

  // The body parser runs before authentication. A 401 proves this large request
  // passed the body limit instead of being rejected with a 413 response.
  const content=Buffer.concat([resume,Buffer.alloc(9*1024*1024,32)]).toString('base64');
  const response=await fetch(base+'/api/recruitment/intake',{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({name:'large.pdf',mime:'application/pdf',content}),
  });
  assert.equal(response.status,401);
});
