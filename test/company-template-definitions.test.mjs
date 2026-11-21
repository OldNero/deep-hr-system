import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,listRecords,updateRecord,previewTemplate} from '../server/business.mjs';
import {companyTemplateDefinitions,installCompanyTemplates,syncCompanyTemplates} from '../server/company-templates.mjs';

const blank=()=>({commencement_type:'new',employee_name:'موظف جديد',identity_number:'1234567890',commencement_date:'2026-11-11'});

test('the commencement form is installed with its corporate identity',()=>{
  assert.ok(companyTemplateDefinitions.length >= 3);
  const [template]=companyTemplateDefinitions;
  assert.equal(template.builtinKey,'abu_mahal.work_commencement');
  assert.equal(template.nameAr,'مباشرة موظف جديد');
  assert.equal(template.nameEn,'New Employee Commencement');
  assert.equal(template.status,'draft');assert.equal(template.requiresReview,true);
  assert.equal(template.layoutProfile,'company_form_v1');
  assert.equal(template.financialEffect,'none');
  assert.match(template.sourceHash,/^[a-f0-9]{64}$/);assert.match(template.definitionHash,/^[a-f0-9]{64}$/);
});

test('the type chooser comes first and the identity fields are required',()=>{
  const [template]=companyTemplateDefinitions;
  const keys=template.inputFields.map(field=>field.key);
  assert.equal(keys[0],'commencement_type','the new-hire/return choice is the first question');
  const required=template.inputFields.filter(field=>field.required).map(field=>field.key);
  assert.deepEqual(required,['commencement_type','employee_name','identity_number','commencement_date']);
  assert.equal(template.inputFields.find(field=>field.key==='identity_number').classification,'identity');
  assert.equal(template.inputFields.find(field=>field.key==='bank_account').classification,'bank');
  const declared=new Set(keys);
  for(const [,key] of template.content.matchAll(/\{\{input\.([a-z0-9_]+)\}\}/g))assert.ok(declared.has(key),key);
});

test('every row reads as one English label, the value, then the Arabic label',()=>{
  const [template]=companyTemplateDefinitions;
  for(const row of ['| اسم الموظف | {{input.employee_name}} | Employee Name |','| رقم الهوية | {{input.identity_number}} | ID Number |','| تاريخ المباشرة | {{input.commencement_date}} | Joining date |','| رقم الجوال | {{input.phone}} | Phone number |']){
    assert.ok(template.content.includes(row),row);
  }
  assert.ok(template.content.includes('بيانات مباشرة العمل'));
  assert.ok(template.content.includes('Work commencement details'));
  assert.ok(template.content.includes('تعيين جديد / new Employee'));
});

test('nothing of the sample employee survives in the form',()=>{
  const serialized=JSON.stringify(companyTemplateDefinitions);
  for(const personal of ['وليد أحمد','25321034109','0558483515','Walof8009'])
    assert.equal(serialized.includes(personal),false,`leaked: ${personal}`);
});

test('the form prints the corporate header and footer, and nothing of the application',async()=>{
  const {existsSync}=await import('node:fs');
  assert.ok(existsSync('web/public/forms/letterhead-logo.jpg'),'company logo asset is present');
  const [template]=companyTemplateDefinitions;
  assert.equal(template.sourceLetterhead.nameAr,'شركة أبو مهل للوجبات السريعة');
  assert.equal(template.sourceLetterhead.commercialRegistration,'5855348496');
  assert.equal(template.sourceLetterhead.logo,'/forms/letterhead-logo.jpg');

  const {renderIssued}=await import('../server/printing.mjs');
  const html=renderIssued({id:'FICTIONAL-ID',reference:'FICTIONAL-REF',nameAr:template.nameAr,nameEn:template.nameEn,language:'ar',layoutProfile:'company_form_v1',content:template.content,sourceLetterhead:template.sourceLetterhead,issuedAt:'2026-11-11'},{});
  const header=html.match(/<header class="company-letterhead">[\s\S]*?<\/header>/)[0];
  const footer=html.match(/<footer class="company-form-footer">[\s\S]*?<\/footer>/)[0];
  assert.ok(header.includes('ABU MAHAL FAST FOOD . CO'));
  assert.ok(header.includes('شركة أبو مهل للوجبات السريعة'));
  assert.ok(header.includes('data:image/jpeg;base64,'));
  assert.ok(footer.includes('C.R5855348496'));
  assert.ok(footer.includes('E-mail : info@abumahal.com'));
  assert.ok(!footer.includes('FICTIONAL-REF'));
});

test('installation keeps every defined form and is idempotent',()=>{
  const expected=companyTemplateDefinitions.length;
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    assert.equal(listRecords(db,'templates').length,expected,'no starter drafts are seeded');
    const result=installCompanyTemplates(db,{createRecord,listRecords});
    assert.equal(result.created.length,0);assert.equal(result.skipped.length,expected);
    initBusiness(db);
    assert.equal(listRecords(db,'templates').length,expected);
  }finally{db.close();}
});

test('a stale draft of the form is refreshed while an approved one is left alone',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const record=listRecords(db,'templates').find(x=>x.builtinKey==='abu_mahal.work_commencement');
    updateRecord(db,'templates',record.id,{version:record.version,definitionHash:'0'.repeat(64),content:'Earlier wording'},{internal:true});
    assert.equal(syncCompanyTemplates(db,{updateRecord,listRecords}).updated.length,1);
    assert.ok(listRecords(db,'templates').find(x=>x.builtinKey==='abu_mahal.work_commencement').content.includes('بيانات مباشرة العمل'));

    const approved=listRecords(db,'templates').find(x=>x.builtinKey==='abu_mahal.work_commencement');
    updateRecord(db,'templates',approved.id,{version:approved.version,definitionHash:'1'.repeat(64),status:'approved'},{internal:true});
    assert.equal(syncCompanyTemplates(db,{updateRecord,listRecords}).updated.length,0);
    assert.equal(listRecords(db,'templates').find(x=>x.builtinKey==='abu_mahal.work_commencement').status,'approved');
  }finally{db.close();}
});

test('a blank new-hire form previews without any employee record',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const form=listRecords(db,'templates').find(x=>x.builtinKey==='abu_mahal.work_commencement');
    const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true,bank:true}};
    const preview=previewTemplate(db,form,null,null,{inputs:{...blank(),job_title:'عامل',employee_number:'EMP-9',phone:'0500000000'}},user);
    assert.deepEqual(preview.missing,[],'a new hire needs no existing employee');
    assert.ok(!preview.content.includes('⟦'));
    assert.ok(preview.content.includes('موظف جديد'));
    assert.ok(preview.content.includes('1234567890'));
    assert.ok(preview.content.includes('EMP-9'));
    assert.equal(listRecords(db,'employees').length,0,'preview creates nothing');
  }finally{db.close();}
});

test('the required identity fields cannot be skipped',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const form=listRecords(db,'templates').find(x=>x.builtinKey==='abu_mahal.work_commencement');
    const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true,bank:true}};
    const preview=previewTemplate(db,form,null,null,{inputs:{commencement_type:'new',employee_name:'بلا هوية',commencement_date:'2026-11-11'}},user);
    assert.ok(preview.missing.includes('input.identity_number'));
  }finally{db.close();}
});
