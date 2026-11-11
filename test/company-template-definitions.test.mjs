import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,listRecords,updateRecord,previewTemplate,getRecord} from '../server/business.mjs';
import {companyTemplateDefinitions,installCompanyTemplates,syncCompanyTemplates} from '../server/company-templates.mjs';

const keys=companyTemplateDefinitions.map(template=>template.builtinKey);

test('the seven supplied company forms are transcribed with their wording intact',()=>{
  assert.equal(companyTemplateDefinitions.length,7);
  assert.equal(new Set(keys).size,7);
  for(const template of companyTemplateDefinitions){
    assert.equal(template.status,'draft');assert.equal(template.requiresReview,true);
    assert.equal(template.layoutProfile,'company_form_v1');
    assert.match(template.sourceHash,/^[a-f0-9]{64}$/);assert.match(template.definitionHash,/^[a-f0-9]{64}$/);
    assert.ok(template.sourceFile&&template.sourceFile.length>0,`${template.builtinKey} keeps its source file name`);
    assert.equal(template.financialEffect,'none');
    assert.equal(template.sourceLetterhead.commercialRegistration,'5855348496');
    // every form names the employee and identifies them by a number, the way the
    // supplied document does (the permission form carries the employee number
    // rather than the identity number)
    assert.ok(template.content.includes('{{employee.display_name}}'),`${template.builtinKey} names the employee`);
    assert.ok(template.content.includes('{{employee.iqama_number}}')||template.content.includes('{{employee.number}}'));
    for(const [key,variable] of [['department_reference','employee.department'],['job_title_reference','employee.job_title']]){
      const reference=template.inputFields.find(field=>field.key===key);
      assert.equal(reference.type,'text');assert.notEqual(reference.required,true);assert.equal(reference.defaultVariable,variable);
    }
    const declared=new Set(template.inputFields.map(field=>field.key));
    for(const [,key] of template.content.matchAll(/\{\{input\.([a-z0-9_]+)\}\}/g))assert.ok(declared.has(key),`${template.builtinKey}: ${key}`);
    assert.ok(!template.content.includes('{{salary.basic}}')&&!template.content.includes('{{salary.gross}}'));
  }
});

test('every company form prints the company letterhead and logo unchanged',async()=>{
  const {existsSync}=await import('node:fs');
  assert.ok(existsSync('web/public/forms/letterhead-logo.jpg'),'company logo asset is present');
  for(const template of companyTemplateDefinitions){
    assert.equal(template.sourceLetterhead.nameAr,'شركة أبو مهل للوجبات السريعة');
    assert.equal(template.sourceLetterhead.nameEn,'ABU MAHAL FAST FOOD . CO');
    assert.equal(template.sourceLetterhead.commercialRegistration,'5855348496');
    assert.equal(template.sourceLetterhead.email,'info@abumahal.com');
    assert.equal(template.sourceLetterhead.logo,'/forms/letterhead-logo.jpg');
  }
  const {renderIssued}=await import('../server/printing.mjs');
  const html=renderIssued({id:'FICTIONAL-1',reference:'FICTIONAL-REF-1',nameAr:'نموذج الإجازات',nameEn:'Leave Form',language:'ar',layoutProfile:'company_form_v1',content:'اختبار خيالي',sourceLetterhead:companyTemplateDefinitions[0].sourceLetterhead,issuedAt:'2026-11-11'},{});
  assert.ok(html.includes('ABU MAHAL FAST FOOD . CO'));
  assert.ok(!html.includes('SAMPLE COMPANY'));
  assert.ok(html.includes('base64'));
});

test('all seven forms print one identical corporate header and footer',async()=>{
  const {renderIssued}=await import('../server/printing.mjs');
  const headers=new Set(),footers=new Set();
  for(const template of companyTemplateDefinitions){
    const html=renderIssued({id:'FICTIONAL-ID',reference:'FICTIONAL-REF',nameAr:template.nameAr,nameEn:template.nameEn,language:'ar',layoutProfile:'company_form_v1',content:template.content,sourceLetterhead:template.sourceLetterhead,issuedAt:'2026-11-11'},{});
    headers.add(html.match(/<header class="company-letterhead">[\s\S]*?<\/header>/)[0]);
    footers.add(html.match(/<footer class="company-form-footer">[\s\S]*?<\/footer>/)[0]);
  }
  assert.equal(headers.size,1,'every form shares one header');
  assert.equal(footers.size,1,'every form shares one footer');
  const [header]=[...headers],[footer]=[...footers];
  assert.ok(header.includes('ABU MAHAL FAST FOOD . CO'));
  assert.ok(header.includes('شركة أبو مهل للوجبات السريعة'));
  assert.ok(header.includes('data:image/jpeg;base64,'),'the corporate mark, not the app logo');
  assert.ok(footer.includes('C.R5855348496'));
  assert.ok(footer.includes('E-mail : info@abumahal.com'));
  assert.ok(footer.includes('Khamis Mushayt'));
  assert.ok(footer.includes('AL Madinah AL Munawarah RD'));
  // nothing of the application's own is mixed into the corporate blocks
  assert.ok(!footer.includes('FICTIONAL-REF'));
  assert.ok(!footer.includes('2026-11-11'));
  assert.ok(!header.includes('FICTIONAL-REF'));
});

test('each form keeps the distinctive wording and fields of its own document',()=>{
  const find=key=>companyTemplateDefinitions.find(template=>template.builtinKey===`abu_mahal.${key}`);

  const leave=find('leave_request');
  assert.ok(leave.content.includes('Covering Employee Signature'));
  assert.ok(leave.content.includes('Employee balance after request'));
  assert.ok(leave.content.includes('رصيد الموظف حاليا'));
  assert.ok(leave.content.includes('Stating from'));

  const permission=find('permission_request');
  assert.ok(permission.inputFields.some(field=>field.key==='from_time'&&field.type==='time'));
  assert.ok(permission.inputFields.some(field=>field.key==='to_time'&&field.type==='time'));
  assert.ok(permission.content.includes('أتعهد بالالتزام بأوقات المغادرة والعودة'));
  assert.ok(permission.content.includes('I undertake to adhere to the departure and return times'));

  const violation=find('violation_notice');
  assert.ok(violation.content.includes('| 50% | يوم / 1 Day | يومان / 2 Days | 3 أيام / 3 Days |'));
  assert.ok(violation.reviewNotesEn.includes('posts no deduction'));
  assert.ok(violation.content.includes('واستناداً الى لائحة العمل والجزاءات الداخلية المعتمدة لدى {{company.name_ar}}'));

  const job=find('job_tasks');
  assert.ok(job.content.includes('Employee Acknowledgment'));
  assert.ok(job.inputFields.some(field=>field.key==='responsibilities'&&field.required));

  const advance=find('advance_request');
  assert.ok(advance.content.includes('أقر أنا الموظف المذكور أعلاه'));
  assert.ok(advance.content.includes('I, the undersigned, being of full legal capacity'));
  assert.ok(advance.content.includes('Proposed Repayment Schedule'));

  const absence=find('absence_notice');
  assert.ok(absence.content.includes('نفيدكم بأنه تم رصد تغيبكم عن العمل من تاريخ {{input.absence_from}}'));
  assert.ok(absence.inputFields.some(field=>field.key==='absence_from'&&field.type==='date'));

  const commencement=find('work_commencement');
  assert.ok(commencement.content.includes('National address'));
  assert.ok(commencement.content.includes('Bank account number'));
  assert.ok(commencement.inputFields.some(field=>field.key==='commencement_type'&&field.type==='dropdown'));
});

test('no supplied form ships the sample employee details it was filled with',()=>{
  const serialized=JSON.stringify(companyTemplateDefinitions);
  for(const personal of ['سعيد مشبب','محمد سعد بن علي','وليد أحمد','1109946262','1112544224','25321034109','0558483515','Walof8009'])
    assert.equal(serialized.includes(personal),false,`leaked: ${personal}`);
});

test('company form installation is idempotent and preserves edited or archived templates',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const templates=()=>listRecords(db,'templates').filter(template=>template.builtinKey?.startsWith('abu_mahal.'));
    assert.equal(templates().length,7);
    const source=templates().find(template=>template.builtinKey==='abu_mahal.leave_request');
    const edited=updateRecord(db,'templates',source.id,{version:source.version,content:'Company wording retained',status:'archived'},{internal:true});
    const before=JSON.stringify(templates());
    const result=installCompanyTemplates(db,{createRecord,listRecords});
    assert.equal(result.created.length,0);assert.equal(result.skipped.length,7);
    initBusiness(db);
    assert.equal(JSON.stringify(templates()),before);
    assert.equal(templates().find(template=>template.id===edited.id).content,'Company wording retained');
    assert.equal(templates().find(template=>template.id===edited.id).status,'archived');
  }finally{db.close();}
});

test('a stale draft transcription is refreshed while an owner-managed one is left alone',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const record=listRecords(db,'templates').find(template=>template.builtinKey==='abu_mahal.absence_notice');
    // simulate an installation carrying an earlier transcription
    updateRecord(db,'templates',record.id,{version:record.version,definitionHash:'0'.repeat(64),content:'Earlier wording'},{internal:true});
    const approved=listRecords(db,'templates').find(template=>template.builtinKey==='abu_mahal.advance_request');
    updateRecord(db,'templates',approved.id,{version:approved.version,definitionHash:'1'.repeat(64),status:'approved'},{internal:true});

    const result=syncCompanyTemplates(db,{updateRecord,listRecords});
    assert.ok(result.updated.length>=1);
    const refreshed=listRecords(db,'templates').find(template=>template.id===record.id);
    assert.ok(refreshed.content.includes('نفيدكم بأنه تم رصد تغيبكم'));
    const untouched=listRecords(db,'templates').find(template=>template.id===approved.id);
    assert.equal(untouched.status,'approved');
    assert.equal(untouched.definitionHash,'1'.repeat(64));

    const again=syncCompanyTemplates(db,{updateRecord,listRecords});
    assert.equal(again.updated.length,0);
  }finally{db.close();}
});

test('company forms allow a missing department and one-off reference text without altering the employee',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const employee=createRecord(db,'employees',{number:'FICTIONAL-FORM-1',nameAr:'موظف خيالي',iqamaNumber:'0000000000',joinDate:'2026-01-01',jobTitle:'مسمى وظيفي خيالي'});
    const form=listRecords(db,'templates').find(template=>template.builtinKey==='abu_mahal.job_tasks');
    const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true}};
    const inputs={job_objective:'هدف خيالي للاختبار',responsibilities:'مسؤوليات خيالية للاختبار'};
    const automatic=previewTemplate(db,form,employee,null,{inputs},user);
    assert.deepEqual(automatic.missing,[]);assert.ok(automatic.content.includes('مسمى وظيفي خيالي'));
    assert.ok(!automatic.content.includes('{{employee.department}}'));
    const manual=previewTemplate(db,form,employee,null,{inputs:{...inputs,department_reference:'قسم مدخل لهذا النموذج فقط',job_title_reference:'مسمى مدخل لهذا النموذج فقط'}},user);
    assert.deepEqual(manual.missing,[]);assert.ok(manual.content.includes('قسم مدخل لهذا النموذج فقط'));assert.ok(manual.content.includes('مسمى مدخل لهذا النموذج فقط'));
    const unchanged=getRecord(db,'employees',employee.id);assert.equal(unchanged.departmentId,undefined);assert.equal(unchanged.jobTitle,'مسمى وظيفي خيالي');assert.equal(unchanged.version,employee.version);
  }finally{db.close();}
});
