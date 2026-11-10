import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,listRecords,updateRecord,previewTemplate,getRecord} from '../server/business.mjs';
import {companyTemplateDefinitions,installCompanyTemplates} from '../server/company-templates.mjs';

test('company form drafts retain the four source structures and explicit salary references',()=>{
  assert.equal(companyTemplateDefinitions.length,4);
  assert.equal(new Set(companyTemplateDefinitions.map(template=>template.builtinKey)).size,4);
  for(const template of companyTemplateDefinitions){
    assert.equal(template.status,'draft');assert.equal(template.requiresReview,true);
    assert.equal(template.layoutProfile,'company_form_v1');
    assert.match(template.sourceHash,/^[a-f0-9]{64}$/);assert.match(template.definitionHash,/^[a-f0-9]{64}$/);
    assert.equal(template.sourceLetterhead.commercialRegistration,'0000000000');
    assert.ok(template.content.includes('{{employee.iqama_number}}'));
    assert.ok(template.content.includes('{{input.department_reference}}'));
    assert.ok(template.content.includes('{{input.job_title_reference}}'));
    for(const [key,variable] of [['department_reference','employee.department'],['job_title_reference','employee.job_title']]){
      const reference=template.inputFields.find(field=>field.key===key);
      assert.equal(reference.type,'text');assert.notEqual(reference.required,true);assert.equal(reference.defaultVariable,variable);
    }
    const salary=template.inputFields.find(field=>field.key==='salary_reference');
    assert.equal(salary.type,'money');assert.equal(salary.required,true);assert.equal(salary.classification,'salary');
    assert.ok(!template.content.includes('{{salary.basic}}')&&!template.content.includes('{{salary.gross}}'));
    const declared=new Set(template.inputFields.map(field=>field.key));
    for(const [,key] of template.content.matchAll(/\{\{input\.([a-z0-9_]+)\}\}/g))assert.ok(declared.has(key),key);
  }
  const violation=companyTemplateDefinitions.find(template=>template.builtinKey==='abu_mahal.violation_notice');
  assert.equal(violation.financialEffect,'none');
  assert.ok(violation.content.includes('| 50% | خصم يوم 1 | خصم يومان 2 | 3 خصم أيام |'));
  assert.ok(violation.reviewNotesEn.includes('posts no deduction'));
  assert.ok(violation.inputFields.find(field=>field.key==='regulation_reference').required);
  const leave=companyTemplateDefinitions.find(template=>template.builtinKey==='abu_mahal.leave_request');
  assert.ok(leave.content.includes('Covering Employee Signature'));
  assert.ok(leave.content.includes('Employee Balance After Request'));
  const permission=companyTemplateDefinitions.find(template=>template.builtinKey==='abu_mahal.permission_request');
  assert.ok(permission.inputFields.some(field=>field.key==='from_time'&&field.type==='time'));
  assert.ok(permission.inputFields.some(field=>field.key==='undertaking'));
  const job=companyTemplateDefinitions.find(template=>template.builtinKey==='abu_mahal.job_tasks');
  assert.ok(job.content.includes('Employee Acknowledgment'));
});

test('company form installation is idempotent and preserves edited or archived templates',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const templates=()=>listRecords(db,'templates').filter(template=>template.builtinKey?.startsWith('abu_mahal.'));
    assert.equal(templates().length,4);
    const source=templates().find(template=>template.builtinKey==='abu_mahal.leave_request');
    assert.equal(source.inputFields.find(field=>field.key==='department_reference').defaultVariable,'employee.department');
    assert.equal(source.inputFields.find(field=>field.key==='job_title_reference').defaultVariable,'employee.job_title');
    const edited=updateRecord(db,'templates',source.id,{version:source.version,content:'Company wording retained',status:'archived'},{internal:true});
    const before=JSON.stringify(templates());
    const result=installCompanyTemplates(db,{createRecord,listRecords});
    assert.equal(result.created.length,0);assert.equal(result.skipped.length,4);
    initBusiness(db);
    assert.equal(JSON.stringify(templates()),before);
    assert.equal(templates().find(template=>template.id===edited.id).content,'Company wording retained');
    assert.equal(templates().find(template=>template.id===edited.id).status,'archived');
  }finally{db.close();}
});

test('company forms allow a missing department and one-off reference text without altering the employee',()=>{
  const db=openDatabase(':memory:');
  try{
    initBusiness(db);
    const employee=createRecord(db,'employees',{number:'FICTIONAL-FORM-1',nameAr:'موظف خيالي',iqamaNumber:'0000000000',joinDate:'2026-01-01',jobTitle:'مسمى وظيفي خيالي'});
    const form=listRecords(db,'templates').find(template=>template.builtinKey==='abu_mahal.job_tasks');
    const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true}};
    const inputs={salary_reference:0,job_objective:'هدف خيالي للاختبار',responsibilities:'مسؤوليات خيالية للاختبار'};
    const automatic=previewTemplate(db,form,employee,null,{inputs},user);
    assert.deepEqual(automatic.missing,[]);assert.ok(automatic.content.includes('مسمى وظيفي خيالي'));
    assert.ok(!automatic.content.includes('{{employee.department}}'));
    const manual=previewTemplate(db,form,employee,null,{inputs:{...inputs,department_reference:'قسم مدخل لهذا النموذج فقط',job_title_reference:'مسمى مدخل لهذا النموذج فقط'}},user);
    assert.deepEqual(manual.missing,[]);assert.ok(manual.content.includes('قسم مدخل لهذا النموذج فقط'));assert.ok(manual.content.includes('مسمى مدخل لهذا النموذج فقط'));
    const unchanged=getRecord(db,'employees',employee.id);assert.equal(unchanged.departmentId,undefined);assert.equal(unchanged.jobTitle,'مسمى وظيفي خيالي');assert.equal(unchanged.version,employee.version);
  }finally{db.close();}
});
