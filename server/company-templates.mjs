import {createHash} from 'node:crypto';

// The single company form used by this installation: مباشرة موظف جديد.
// The wording is transcribed from the document the owner supplied, and the
// values that carried a real employee's details in the sample are variables so
// issuing the form fills them. It is bilingual row by row: English label, the
// entered value, then the Arabic label.
const sourceVersion='2026-11-11.2';
const sourceLetterhead={
  nameAr:'شركة أبو مهل للوجبات السريعة',
  nameEn:'ABU MAHAL FAST FOOD . CO',
  commercialRegistration:'5855348496',
  addressEn:'Kingdom of Saudi Arabia · Khamis Mushayt · AL Madinah AL Munawarah RD',
  email:'info@abumahal.com',
  logo:'/forms/letterhead-logo.jpg',
};

const input=(key,labelAr,labelEn,type='text',extra={})=>({key,labelAr,labelEn,type,...extra});
const table=rows=>rows.join('\n');
const section=(ar,en,rows)=>table([`| **${ar} / ${en}** |`,...rows]);
const signatureLine='__________________';
const blankSignatureRows=labels=>table([
  '| '+labels.join(' | ')+' |',
  '| '+labels.map(()=>signatureLine).join(' | ')+' |',
]);

const definitions=[
  {
    builtinKey:'abu_mahal.work_commencement',
    nameAr:'مباشرة موظف جديد',
    nameEn:'New Employee Commencement',
    category:'work_commencement',
    sourceFile:'مباشرة موظف جديد',
    sourceHash:'778bf1aa3db5606cdd8111011d1bcbfed00c2b8be30fba48b3395d9af11ade16',
    financialEffect:'none',
    inputFields:[
      // The choice comes first: a new hire is typed onto a blank form, while a
      // return from vacation is picked from the existing register.
      input('commencement_type','بيانات مباشرة العمل','Work commencement details','dropdown',{required:true,options:[
        {value:'new',labelAr:'تعيين جديد / new Employee',labelEn:'New employee / تعيين جديد'},
        {value:'vacation',labelAr:'العودة من الاجازة / Joining After Vacation',labelEn:'Joining after vacation / العودة من الاجازة'},
      ]}),
      input('employee_name','اسم الموظف','Employee Name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية','ID Number','text',{required:true,classification:'identity',maxLength:40}),
      input('job_title','المسمى الوظيفي','Job Title','text',{maxLength:200}),
      input('employee_number','الرقم الوظيفي','Employee Number','text',{maxLength:60}),
      input('commencement_date','تاريخ المباشرة','Joining date','date',{required:true}),
      input('phone','رقم الجوال','Phone number','text',{maxLength:40}),
      input('email','البريد الالكتروني','E-mail','text',{maxLength:200}),
      input('national_address','العنوان الوطني المختصر','National address','text',{maxLength:300}),
      input('bank_account','رقم الحساب البنكي','Bank account number','text',{classification:'bank',maxLength:64}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. لا يحفظ النسخة الموقعة، والاعتماد يبقى يدوياً.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. The signed copy is not stored and approval remains manual.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{input.employee_name}} | Employee Name |',
        '| رقم الهوية | {{input.identity_number}} | ID Number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job Title |',
        '| الرقم الوظيفي | {{input.employee_number}} | Employee Number |',
        '| تاريخ المباشرة | {{input.commencement_date}} | Joining date |',
        '| رقم الجوال | {{input.phone}} | Phone number |',
        '| البريد الالكتروني | {{input.email}} | E-mail |',
        '| العنوان الوطني المختصر | {{input.national_address}} | National address |',
        '| رقم الحساب البنكي | {{input.bank_account}} | Bank account number |',
      ]),
      section('بيانات مباشرة العمل','Work commencement details',[
        '| تعيين جديد / new Employee — العودة من الاجازة / Joining After Vacation | {{input.commencement_type}} | New employee — Joining after vacation |',
      ]),
      '## الاعتماد الإداري / Administrative Approval',
      blankSignatureRows(['توقيع الموظف / Employee signature','إدارة الموارد البشرية / Hr manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
];

export const companyTemplateDefinitions=Object.freeze(definitions.map(definition=>{
  const template={
    ...definition,sourceVersion,sourceLetterhead:{...sourceLetterhead},
    language:'ar',layoutProfile:'company_form_v1',status:'draft',requiresReview:true,
    sourceKind:'owner_supplied_form',manualExecution:true,
  };
  return Object.freeze({...template,definitionHash:createHash('sha256').update(JSON.stringify(template)).digest('hex')});
}));

export function installCompanyTemplates(db,{createRecord,listRecords}){
  const existing=new Set(listRecords(db,'templates').map(template=>template.builtinKey).filter(Boolean));
  const created=[],skipped=[];
  for(const definition of companyTemplateDefinitions){
    if(existing.has(definition.builtinKey)){skipped.push(definition.builtinKey);continue;}
    const record=createRecord(db,'templates',structuredClone(definition),{internal:true});
    existing.add(definition.builtinKey);created.push(record.id);
  }
  return {created,skipped};
}

// Brings an installation up to the current definition. Only a draft that has
// never been issued or approved is refreshed; anything the owner has moved
// forward is left alone. The previous content stays in the version history.
export function syncCompanyTemplates(db,{updateRecord,listRecords}){
  const installed=listRecords(db,'templates');
  const issued=new Set(listRecords(db,'issued').map(document=>document.templateId));
  const updated=[],kept=[];
  for(const definition of companyTemplateDefinitions){
    const record=installed.find(template=>template.builtinKey===definition.builtinKey);
    if(!record){kept.push(definition.builtinKey+':missing');continue;}
    if(record.definitionHash===definition.definitionHash){kept.push(definition.builtinKey+':current');continue;}
    const refreshable=record.status==='draft'&&!issued.has(record.id);
    if(!refreshable){kept.push(definition.builtinKey+':owner-managed');continue;}
    updateRecord(db,'templates',record.id,{...structuredClone(definition),version:record.version},{internal:true});
    updated.push(record.id);
  }
  return {updated,kept};
}
