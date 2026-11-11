import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,listRecords,updateRecord,previewTemplate,getRecord} from '../server/business.mjs';
import {companyTemplateDefinitions,installCompanyTemplates,syncCompanyTemplates} from '../server/company-templates.mjs';

test('the installation holds one company form: مباشرة موظف جديد',()=>{
  assert.equal(companyTemplateDefinitions.length,1);
  const [template]=companyTemplateDefinitions;
  assert.equal(template.builtinKey,'abu_mahal.work_commencement');
  assert.equal(template.nameAr,'مباشرة موظف جديد');
  assert.equal(template.nameEn,'New Employee Commencement');
  assert.equal(template.status,'draft');assert.equal(template.requiresReview,true);
  assert.equal(template.layoutProfile,'company_form_v1');
  assert.equal(template.financialEffect,'none');
  assert.match(template.sourceHash,/^[a-f0-9]{64}$/);assert.match(template.definitionHash,/^[a-f0-9]{64}$/);
  const declared=new Set(template.inputFields.map(field=>field.key));
  for(const [,key] of template.content.matchAll(/\{\{input\.([a-z0-9_]+)\}\}/g))assert.ok(declared.has(key),key);
  assert.equal(template.inputFields.find(field=>field.key==='job_title_reference').defaultVariable,'employee.job_title');
});

test('every row reads as one English label, the value, then the Arabic label',()=>{
  const [template]=companyTemplateDefinitions;
  for(const row of ['| اسم الموظف | {{employee.display_name}} | Employee Name |','| رقم الهوية | {{employee.iqama_number}} | ID Number |','| تاريخ المباشرة | {{input.commencement_date}} | Joining date |','| رقم الجوال | {{employee.phone}} | Phone number |']){
    assert.ok(template.content.includes(row),row);
  }
  assert.ok(template.inputFields.some(field=>field.key==='commencement_date'&&field.type==='date'&&field.required===true));
  assert.ok(template.content.includes('بيانات مباشرة العمل'));
  assert.ok(template.content.includes('Work commencement details'));
  assert.ok(template.content.includes('تعيين جديد / new Employee'));
  assert.ok(template.content.includes('Employee signature'));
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
  assert.equal(template.sourceLetterhead.nameEn,'ABU MAHAL FAST FOOD . CO');
  assert.equal(template.sourceLetterhead.commercialRegistration,'5855348496');
  assert.equal(template.sourceLetterhead.email,'info@abumahal.com');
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
  assert.ok(footer.includes('Khamis Mushayt'));
  assert.ok(!footer.includes('FICTIONAL-REF'));
  assert.ok(!footer.includes('2026-11-11'));
});

test('installation keeps exactly one form and is idempotent',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const forms=()=>listRecords(db,'templates');
    assert.equal(forms().length,1,'no starter drafts are seeded');
    const result=installCompanyTemplates(db,{createRecord,listRecords});
    assert.equal(result.created.length,0);assert.equal(result.skipped.length,1);
    initBusiness(db);
    assert.equal(forms().length,1);
  }finally{db.close();}
});

test('a stale draft of the form is refreshed while an approved one is left alone',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const record=listRecords(db,'templates')[0];
    updateRecord(db,'templates',record.id,{version:record.version,definitionHash:'0'.repeat(64),content:'Earlier wording'},{internal:true});
    const result=syncCompanyTemplates(db,{updateRecord,listRecords});
    assert.equal(result.updated.length,1);
    assert.ok(listRecords(db,'templates')[0].content.includes('بيانات مباشرة العمل'));

    const approved=listRecords(db,'templates')[0];
    updateRecord(db,'templates',approved.id,{version:approved.version,definitionHash:'1'.repeat(64),status:'approved'},{internal:true});
    const again=syncCompanyTemplates(db,{updateRecord,listRecords});
    assert.equal(again.updated.length,0);
    assert.equal(listRecords(db,'templates')[0].status,'approved');
  }finally{db.close();}
});

test('a sparse employee record can still be issued, but identity is mandatory',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const form=listRecords(db,'templates')[0];
    const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true,bank:true}};
    const inputs={commencement_date:'2026-11-11',commencement_type:'new'};
    // no employee number, phone, e-mail or job title recorded
    const sparse=createRecord(db,'employees',{nameAr:'موظف بلا رقم',iqamaNumber:'0000000000'});
    const preview=previewTemplate(db,form,sparse,null,{inputs},user);
    assert.deepEqual(preview.missing,[],'optional employee fields must not block issuance');
    assert.ok(!preview.content.includes('⟦'),'no placeholder brackets are printed');
    assert.ok(preview.content.includes('موظف بلا رقم'));
    // an employee who cannot be identified must not produce a document
    const anonymous=createRecord(db,'employees',{nameAr:'موظف بلا هوية'});
    const blocked=previewTemplate(db,form,anonymous,null,{inputs},user);
    assert.ok(blocked.missing.includes('employee.iqama_number'));
  }finally{db.close();}
});

test('the form fills from the employee record without altering it',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const employee=createRecord(db,'employees',{number:'FICTIONAL-FORM-1',nameAr:'موظف خيالي',iqamaNumber:'0000000000',joinDate:'2026-01-01',jobTitle:'مسمى وظيفي خيالي',phone:'0500000000',email:'fictional@example.invalid'});
    const form=listRecords(db,'templates')[0];
    const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true,bank:true}};
    const inputs={commencement_date:'2026-11-11',national_address:'عنوان خيالي',bank_account:'SA0000000000000000000000',commencement_type:'new'};
    const preview=previewTemplate(db,form,employee,null,{inputs},user);
    assert.deepEqual(preview.missing,[]);
    assert.ok(preview.content.includes('موظف خيالي'));
    assert.ok(preview.content.includes('مسمى وظيفي خيالي'));
    assert.ok(preview.content.includes('عنوان خيالي'));
    const unchanged=getRecord(db,'employees',employee.id);
    assert.equal(unchanged.version,employee.version);
    assert.equal(unchanged.jobTitle,'مسمى وظيفي خيالي');
  }finally{db.close();}
});
