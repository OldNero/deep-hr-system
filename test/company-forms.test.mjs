import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, setSetting, getSetting } from '../server/db.mjs';
import { initBusiness, createRecord, updateRecord, getRecord, listRecords, handleBusiness, previewTemplate, validateTemplateInputs, runReminders } from '../server/business.mjs';
import { renderSafeContent } from '../server/template-layout.mjs';
import { renderIssued } from '../server/printing.mjs';
import { documentAllowed } from '../server/security.mjs';
import { installCompanyEmployeeProfile } from '../server/company-employee-profile.mjs';

function fixture(t){
  const db=openDatabase(':memory:');initBusiness(db);t.after(()=>db.close());
  setSetting(db,'company',{nameAr:'شركة خيالية',nameEn:'Fictional Company',demo:true});
  const user={id:'fictional-owner',role:'administrator',branches:[],modules:[],permissions:{salary:true,identity:true,medical:true,bank:true,attachments:true}};
  const branch=createRecord(db,'branches',{nameAr:'فرع خيالي',nameEn:'Fictional Branch'}),department=createRecord(db,'departments',{nameEn:'Fictional Department'}),job=createRecord(db,'jobs',{nameEn:'Fictional Job'});
  const employee=createRecord(db,'employees',{number:'FORM-0001',nameEn:'Fictional Employee',branchId:branch.id,departmentId:department.id,jobTitleId:job.id,joinDate:'2020-01-01',basicSalaryHalala:500000,allowancesHalala:50000});
  const call=async(path,body={},method='POST',actor=user)=>(await handleBusiness({db,user:actor,method,path,body,audit:()=>{}}))?.data;
  const template=(input={})=>createRecord(db,'templates',{nameEn:'Fictional form',language:'en',content:'Employee {{employee.display_name}}',...input});
  return {db,user,employee,call,template};
}
const field=(key,type,extra={})=>({key,type,labelEn:key,...extra});

test('typed form answers keep exact money and explicit dates while optional blanks remain optional',t=>{
  const {db,user,employee,template}=fixture(t);
  const form=template({inputFields:[field('notes','textarea',{required:true}),field('day','date',{required:true}),field('at','time'),field('days','number',{min:0,max:10}),field('amount','money',{classification:'salary',min:0}),field('agreed','boolean'),field('kind','dropdown',{options:[{value:'annual',labelAr:'سنوية',labelEn:'Annual'}]}),field('optional','text')],content:'{{employee.display_name}} / {{employee.job_title}} / {{employee.department}} / {{input.notes}} / {{input.day}} / {{input.at}} / {{input.days}} / {{input.amount}} / {{input.agreed}} / {{input.kind}} / {{input.optional}}'});
  const inputs={notes:'Fictional purpose',day:'2026-11-07',at:'09:05',days:1.5,amount:123456,agreed:false,kind:'annual'};
  const preview=previewTemplate(db,form,employee,null,{inputs},user);
  assert.deepEqual(preview.missing,[]);assert.deepEqual(preview.inputs,inputs);
  assert.match(preview.content,/Fictional Employee \/ Fictional Job \/ Fictional Department/);
  assert.match(preview.content,/2026-11-07 \/ 09:05 \/ 1.5 \/ 1234.56 \/ No \/ Annual \/ $/);
  assert.deepEqual(preview.requiredPermissions,['salary']);assert.equal(db.prepare('SELECT count(*) n FROM finance_ledger').get().n,0);
  const empty=previewTemplate(db,form,employee,null,{},user);assert.deepEqual(empty.missing,['input.notes','input.day']);
});

test('form inputs reject undeclared overrides and invalid types before any issuance',t=>{
  const {db,template}=fixture(t),form=template({inputFields:[field('day','date'),field('at','time'),field('amount','money'),field('count','number',{min:0,max:3}),field('ok','boolean'),field('notes','text',{maxLength:4}),field('kind','dropdown',{options:['one','two']})]});
  for(const inputs of [null,[],{'employee.name_ar':'Override'},{'salary.basic':1},{unknown:'value'},{day:'2026-02-30'},{at:'24:00'},{amount:1.5},{amount:'100'},{count:Infinity},{count:4},{ok:'false'},{notes:'longer'},{notes:'x\u0000'},{kind:'missing'}])assert.throws(()=>validateTemplateInputs(form,inputs),error=>error.status===400);
  assert.equal(listRecords(db,'issued').length,0);
});

test('template input definitions reject ambiguous schemas and unsafe layout profiles',t=>{
  const {db,template}=fixture(t),before=listRecords(db,'templates').length;
  for(const input of [
    {inputFields:[field('same','text'),field('same','date')]},
    {inputFields:[field('employee.name_ar','text')]},
    {inputFields:[field('answer','html')]},
    {inputFields:[field('answer','text',{classification:'public'})]},
    {inputFields:[field('kind','dropdown',{options:['one','one']})]},
    {inputFields:[field('notes','text',{maxLength:10001})]},
    {inputFields:[field('amount','money',{min:0.5})]},
    {inputFields:[field('answer','text',{defaultVariable:'salary.basic'})]},
    {inputFields:[field('answer','money',{defaultVariable:'employee.job_title'})]},
    {layoutProfile:'arbitrary_html'},
    {sourceLetterhead:{script:'run this'}}
  ])assert.throws(()=>template(input),error=>error.status===400);
  assert.equal(listRecords(db,'templates').length,before);
});

test('form answers cannot add table cells, approval rows, page breaks or executable HTML',t=>{
  const {db,user,employee,template}=fixture(t),form=template({inputFields:[field('answer','textarea')],content:'| Field | Value |\n| Answer | {{input.answer}} |'});
  const answer='a | b\n\n[[pagebreak]]\n## Surprise\n<script>alert(1)</script> **bold** __underlined__ \\';
  const preview=previewTemplate(db,form,employee,null,{inputs:{answer}},user),html=renderSafeContent(preview.content);
  assert.equal((html.match(/<table /g)||[]).length,1);assert.equal((html.match(/<tr>/g)||[]).length,2);assert.equal((html.match(/<td>/g)||[]).length,2);
  assert.doesNotMatch(html,/<script|class="page-break"|<h2>|<strong>bold|<u>underlined/);assert.match(html,/a \| b<br><br>\[\[pagebreak\]\]/);assert.match(html,/&lt;script&gt;/);assert.equal(preview.inputs.answer,answer);
});

test('classified supplied answers require their grants and remain protected after issuance',async t=>{
  const {db,employee,call,template}=fixture(t),form=template({inputFields:[field('medical_note','text',{classification:'medical',required:true}),field('amount','money',{classification:'salary'})],content:'{{employee.display_name}} — {{input.medical_note}}'});
  const viewer={id:'fictional-viewer',role:'viewer',branches:[],modules:[],permissions:{salary:true,medical:false}};
  await assert.rejects(call(`/api/templates/${form.id}/preview`,{employeeId:employee.id,inputs:{medical_note:'Fictional confidential answer'}},'POST',viewer),error=>error.status===403);
  const approved=await call(`/api/templates/${form.id}/approve`,{reason:'Fictional wording review'});
  const issued=await call(`/api/templates/${form.id}/issue`,{employeeId:employee.id,version:approved.version,inputs:{medical_note:'Fictional confidential answer',amount:0}});
  assert.deepEqual(new Set(issued.requiredPermissions),new Set(['medical','salary']));assert.equal(documentAllowed(db,viewer,issued),false);
  assert.equal(documentAllowed(db,{...viewer,permissions:{salary:true,medical:true}},issued),true);
});

test('company forms freeze answers, letterhead and layout without adding duplicate signatures or finance entries',async t=>{
  const {db,employee,call,template}=fixture(t),form=template({layoutProfile:'company_form_v1',sourceLetterhead:{nameAr:'شركة نموذج خيالي',nameEn:'Fictional Source Letterhead',commercialRegistration:'FICTIONAL',email:'forms@example.invalid'},inputFields:[field('reason','textarea',{required:true})],content:'| Approval | Signature |\n| HR review | __________________ |\n\n{{employee.display_name}}\n{{input.reason}}'});
  await assert.rejects(call(`/api/templates/${form.id}/issue`,{employeeId:employee.id,inputs:{reason:'Fictional first reason'}}),error=>error.status===409);
  const approved=await call(`/api/templates/${form.id}/approve`,{reason:'Fictional wording review'});
  await assert.rejects(call(`/api/templates/${form.id}/issue`,{employeeId:employee.id,version:approved.version-1,inputs:{reason:'Fictional first reason'}}),error=>error.status===409);
  const issued=await call(`/api/templates/${form.id}/issue`,{employeeId:employee.id,version:approved.version,inputs:{reason:'Fictional first reason'}}),originalHtml=renderIssued(issued,{nameEn:'Ignored current company'});
  assert.equal(issued.layoutProfile,'company_form_v1');assert.deepEqual(issued.sourceLetterhead,form.sourceLetterhead);assert.deepEqual(issued.snapshot.inputs,{reason:'Fictional first reason'});assert.equal(issued.snapshot.layoutProfile,'company_form_v1');
  assert.match(originalHtml,/<body class="company-form">/);assert.match(originalHtml,/Fictional Source Letterhead/);assert.match(originalHtml,/HR review/);assert.doesNotMatch(originalHtml,/class="signatures"/);
  const edited=await call(`/api/templates/${form.id}`,{version:approved.version,content:'Changed wording {{input.reason}}',sourceLetterhead:{nameEn:'Changed source'}},'PUT');assert.equal(edited.status,'draft');assert.equal(edited.requiresReview,true);
  await call(`/api/employees/${employee.id}`,{version:employee.version,nameEn:'Changed fictional employee'},'PUT');
  const saved=getRecord(db,'issued',issued.id);assert.equal(renderIssued(saved,{nameEn:'Changed company'}),originalHtml);assert.equal(saved.snapshot.inputs.reason,'Fictional first reason');assert.equal(saved.snapshot.template.sourceLetterhead.nameEn,'Fictional Source Letterhead');
  assert.equal(db.prepare('SELECT count(*) n FROM finance_ledger').get().n,0);assert.equal(listRecords(db,'deductions').length,0);
});

test('changing a declared input schema withdraws prior wording approval',async t=>{
  const {call,template}=fixture(t),form=template({inputFields:[field('answer','text')],content:'{{input.answer}}'}),approved=await call(`/api/templates/${form.id}/approve`,{reason:'Fictional wording review'});
  const edited=await call(`/api/templates/${form.id}`,{version:approved.version,inputFields:[field('answer','text',{classification:'identity'})]},'PUT');
  assert.equal(edited.status,'draft');assert.equal(edited.requiresReview,true);assert.equal(edited.templateVersion,approved.templateVersion+1);
});

test('optional department and job defaults resolve permitted source data and allow one-off overrides',async t=>{
  const {db,user,employee,call,template}=fixture(t);installCompanyEmployeeProfile(db,{createRecord,getSetting,setSetting});const form=template({inputFields:[field('department_reference','text',{defaultVariable:'employee.department'}),field('job_title_reference','text',{defaultVariable:'employee.job_title'})],content:'Department: {{input.department_reference}}\nJob: {{input.job_title_reference}}'});
  const normal=previewTemplate(db,form,employee,null,{},user);assert.deepEqual(normal.missing,[]);assert.deepEqual(normal.inputs,{});assert.deepEqual(normal.resolvedInputs,{department_reference:'Fictional Department',job_title_reference:'Fictional Job'});
  const manual=previewTemplate(db,form,employee,null,{inputs:{department_reference:'One-off fictional team',job_title_reference:''}},user);assert.deepEqual(manual.missing,[]);assert.deepEqual(manual.inputs,{department_reference:'One-off fictional team',job_title_reference:''});assert.deepEqual(manual.resolvedInputs,{department_reference:'One-off fictional team'});assert.equal(getRecord(db,'employees',employee.id).departmentId,employee.departmentId);
  const sourceEmployee=createRecord(db,'employees',{number:'FORM-SOURCE-02',nameEn:'Fictional source employee',customValues:{company_source_job_title:'Fictional source role'}});
  const source=previewTemplate(db,form,sourceEmployee,null,{},user);assert.deepEqual(source.missing,[]);assert.deepEqual(source.resolvedInputs,{job_title_reference:'Fictional source role'});assert.match(source.content,/Department: \nJob: Fictional source role/);
  const approved=await call(`/api/templates/${form.id}/approve`,{reason:'Fictional wording review'}),issued=await call(`/api/templates/${form.id}/issue`,{employeeId:employee.id,version:approved.version,inputs:{department_reference:'One-off fictional team'}});
  assert.deepEqual(issued.snapshot.inputs,{department_reference:'One-off fictional team'});assert.deepEqual(issued.snapshot.resolvedInputs,{department_reference:'One-off fictional team',job_title_reference:'Fictional Job'});
  const denied={id:'fictional-other-branch',role:'viewer',branches:['not-this-branch'],modules:[],permissions:{}};
  await assert.rejects(call(`/api/templates/${form.id}/preview`,{employeeId:employee.id},'POST',denied),error=>error.status===404);
  const sourceField=listRecords(db,'customFields').find(field=>field.key==='company_source_job_title');await call(`/api/customFields/${sourceField.id}`,{version:sourceField.version,classification:'identity'},'PUT');
  const restricted={id:'fictional-viewer',role:'viewer',branches:[],modules:[],permissions:{identity:false}},hidden=previewTemplate(db,form,sourceEmployee,null,{},restricted);assert.deepEqual(hidden.missing,[]);assert.deepEqual(hidden.resolvedInputs,{});assert.doesNotMatch(hidden.content,/Fictional source role/);
  const permitted=previewTemplate(db,form,sourceEmployee,null,{},user);assert.deepEqual(permitted.requiredPermissions,['identity']);
});

test('only the versioned company profile expands section headers and bounds table width',()=>{
  const content='| **Fictional section** |\n| Field | Value | Label |',legacy=renderSafeContent(content),company=renderSafeContent(content,{layoutProfile:'company_form_v1'});
  assert.doesNotMatch(legacy,/colspan|<thead>/);assert.match(company,/<thead><tr><th colspan="3"><strong>Fictional section<\/strong><\/th><\/tr><\/thead>/);
  const wide='| Header |\n| '+Array.from({length:21},(_,index)=>'Cell '+index).join(' | ')+' |';assert.doesNotMatch(renderSafeContent(wide,{layoutProfile:'company_form_v1'}),/<table/);
});

test('reference-only source dates cannot drive reminders through selected keys or legacy rules',async t=>{
  const {db,employee,call}=fixture(t);installCompanyEmployeeProfile(db,{createRecord,getSetting,setSetting});const sourceKey='company_contract_expiry_reference',due='2026-11-20';
  await call(`/api/employees/${employee.id}`,{version:employee.version,customValues:{[sourceKey]:due}},'PUT');
  await assert.rejects(call('/api/reminderRules',{nameEn:'Fictional reference date rule',documentTypes:['custom'],customFieldKeys:[sourceKey],thresholds:[30]}),error=>error.status===400);
  const sourceField=listRecords(db,'customFields').find(field=>field.key===sourceKey),rule=listRecords(db,'reminderRules')[0];
  updateRecord(db,'customFields',sourceField.id,{reminders:true},{internal:true});
  const legacyRule=updateRecord(db,'reminderRules',rule.id,{documentTypes:['custom'],customFieldKeys:[sourceKey],thresholds:[30]},{internal:true});
  const legacyNotice=createRecord(db,'notifications',{employeeId:employee.id,kind:'expiry',type:'custom',field:sourceKey,sourceId:employee.id,sourceKey:`${employee.id}:${sourceKey}:${due}`,dueDate:due,ruleId:legacyRule.id,ruleVersion:legacyRule.version,status:'unread'},{internal:true});
  const result=runReminders(db,{now:new Date('2026-11-07T09:00:00Z')});assert.equal(result.generated,0);assert.equal(getRecord(db,'notifications',legacyNotice.id).status,'resolved');assert.equal(getRecord(db,'notifications',legacyNotice.id).resolution,'source_reference_only');
  const operational=createRecord(db,'customFields',{key:'fictional_expiry',labelEn:'Fictional reviewed expiry',type:'date',reminders:false});
  const current=getRecord(db,'employees',employee.id);await call(`/api/employees/${employee.id}`,{version:current.version,customValues:{...current.customValues,[operational.key]:due}},'PUT');
  await call('/api/reminderRules',{nameEn:'Fictional reviewed date rule',documentTypes:['custom'],customFieldKeys:[operational.key],thresholds:[30]});
  assert.ok(runReminders(db,{now:new Date('2026-11-07T09:00:00Z')}).generated>0);
  assert.equal(listRecords(db,'notifications').filter(notice=>notice.status!=='resolved'&&notice.field===sourceKey).length,0);
  assert.ok(listRecords(db,'notifications').some(notice=>notice.status!=='resolved'&&notice.field===operational.key));
});

test('legacy issued documents keep the default printer and generic signatures',()=>{
  const html=renderIssued({reference:'FICTIONAL-LEGACY',nameAr:'نموذج خيالي',nameEn:'Fictional legacy form',language:'ar',content:'Legacy content',issuedAt:'2026-11-07T00:00:00Z',snapshot:{employee:{nameAr:'موظف خيالي'},company:{nameAr:'شركة خيالية',nameEn:'Fictional Company'}}});
  assert.match(html,/<body><header>/);assert.match(html,/class="signatures"/);assert.doesNotMatch(html,/<body class="company-form">/);
  const bilingual=renderIssued({reference:'FICTIONAL-BILINGUAL',nameAr:'نموذج خيالي',nameEn:'Fictional bilingual form',language:'ar',layoutProfile:'company_form_v1',content:'Fictional body',snapshot:{company:{nameAr:'شركة خيالية',nameEn:'Fictional Company'}}});
  assert.match(bilingual,/<span class="form-title-subtitle" dir="ltr">Fictional bilingual form<\/span>/);
  // the Arabic title stays on the first line and the English one sits below it
  assert.match(bilingual,/<h1>نموذج خيالي<span class="form-title-subtitle"/);
  assert.doesNotMatch(bilingual,/form-title-divider/);
  const oneTitle=renderIssued({reference:'FICTIONAL-ONE-TITLE',nameEn:'Fictional title only',language:'ar',layoutProfile:'company_form_v1',content:'Fictional body',snapshot:{company:{nameAr:'شركة خيالية'}}});assert.match(oneTitle,/<h1>Fictional title only<\/h1>/);
});
