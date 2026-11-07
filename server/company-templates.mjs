import {createHash} from 'node:crypto';

// Blank company forms supplied by the owner. These definitions are content, not
// payroll policies, disciplinary rules, approvals or employee transactions.
const sourceVersion='2026-11-07.1';
const sourceLetterhead={
  nameAr:'شركة أبو مهل للوجبات السريعة',
  nameEn:'ABU MAHAL FAST FOOD . CO',
  commercialRegistration:'5855348496',
  addressEn:'Kingdom of Saudi Arabia Khamis Mushayt AL Madinah AL Munawarah RD',
  email:'info@abumahal.com',
};

const input=(key,labelAr,labelEn,type='text',extra={})=>({key,labelAr,labelEn,type,...extra});
const salaryReference=input('salary_reference','الراتب المرجعي للنموذج (ريال)','Salary reference for this form (SAR)','money',{required:true,classification:'salary',min:0});
const requestDate=input('request_date','تاريخ الطلب','Request date','date',{required:true});
const employeeReferences=[
  input('job_title_reference','المسمى الوظيفي في النموذج','Job title for this form','text',{defaultVariable:'employee.job_title',maxLength:200}),
  input('department_reference','القسم / الإدارة في النموذج','Department for this form','text',{defaultVariable:'employee.department',maxLength:200}),
];
const employeeRows=[
  '| اسم الموظف | {{employee.display_name}} | Employee Name |',
  '| رقم الهوية / الرقم الوظيفي | {{employee.iqama_number}} / {{employee.number}} | ID / Employee Number |',
  '| المسمى الوظيفي | {{input.job_title_reference}} | Job Title |',
  '| القسم / الإدارة | {{input.department_reference}} | Department / Section |',
  '| الراتب | {{input.salary_reference}} | Salary (SAR) |',
];
const table=rows=>rows.join('\n');
const section=(ar,en,rows)=>table([`| **${ar} / ${en}** |`,...rows]);
const signatureLine='__________________';
const blankSignatureRows=labels=>table([
  '| '+labels.join(' | ')+' |',
  '| '+labels.map(()=>signatureLine).join(' | ')+' |',
]);

const definitions=[
  {
    builtinKey:'abu_mahal.leave_request',
    nameAr:'طلب إجازة — نموذج أبو مهل',
    nameEn:'Abu Mahal Leave Request',
    sourceFile:'اجازة.docx',
    sourceHash:'5c4496de88d779dfbb8950ccad4d066dc586ce4af6017c320ca7556a6356c182',
    category:'leave_request',
    inputFields:[
      ...employeeReferences,salaryReference,requestDate,
      input('leave_type','نوع الإجازة','Leave type','dropdown',{required:true,options:[
        {value:'annual',labelAr:'سنوية / Annual',labelEn:'Annual / سنوية'},
        {value:'sick',labelAr:'مرضية / Sick leave',labelEn:'Sick leave / مرضية'},
        {value:'unpaid',labelAr:'بدون راتب / Unpaid vacation',labelEn:'Unpaid vacation / بدون راتب'},
        {value:'other',labelAr:'أخرى / Others',labelEn:'Other / أخرى'},
      ]}),
      input('duration_days','مدة الإجازة بالأيام','Leave duration in days','number',{required:true,min:1,max:366}),
      input('start_date','تاريخ بداية الإجازة','Leave starting date','date',{required:true}),
      input('covering_employee','اسم الموظف البديل','Covering employee name','text',{maxLength:200}),
      input('covering_decision','موافقة الموظف البديل على التغطية','Covering employee response','dropdown',{options:[
        {value:'agree',labelAr:'موافق / Agree',labelEn:'Agree / موافق'},
        {value:'reject',labelAr:'غير موافق / Disagree',labelEn:'Disagree / غير موافق'},
      ]}),
      input('current_balance_days','الرصيد السنوي الحالي بعد المراجعة (يوم)','Reviewed current annual balance (days)','number',{min:0}),
      input('balance_after_days','الرصيد السنوي بعد الطلب بعد المراجعة (يوم)','Reviewed balance after request (days)','number',{min:0}),
    ],
    reviewNotesAr:'اختيار نوع الإجازة وتعبئة الأرصدة لا يعتمد الطلب ولا يغيّر رصيد الموظف. راجع الراتب المرجعي والأرصدة وأسماء الأطراف قبل الإصدار.',
    reviewNotesEn:'Choosing the leave type and entering balances does not approve leave or change its ledger. Review the salary reference, balances and participants before issue.',
    content:[
      section('بيانات الموظف','Employee Data',[
        ...employeeRows.slice(0,4),
        '| تاريخ الطلب | {{input.request_date}} | Date of Request |',
        employeeRows[4],
      ]),
      section('بيانات الإجازة','Vacation',[
        '| نوع الإجازة | {{input.leave_type}} | Leave Type |',
        '| مدة الإجازة (يوم) | {{input.duration_days}} | Duration (days) |',
        '| تاريخ بداية الإجازة | {{input.start_date}} | Starting From |',
      ]),
      section('الموظف البديل','Alternative Employee',[
        '| اسم الموظف البديل | {{input.covering_employee}} | Covering Employee |',
        '| الموافقة على تغطية أعمال الموظف لحين عودته / غير موافق | {{input.covering_decision}} | Agree to cover duties until return / Disagree |',
        `| توقيع الموظف البديل | ${signatureLine} | Covering Employee Signature |`,
      ]),
      blankSignatureRows(['الموظف طالب الإجازة / Employee','المدير المباشر (الموافقة أو الرفض) / Supervisor']),
      section('رصيد الموظف السنوي','Employee’s Annual Balance',[
        '| رصيد الموظف حالياً | {{input.current_balance_days}} | Current Accrued Annual Leave Balance |',
        '| رصيد الموظف بعد الطلب | {{input.balance_after_days}} | Employee Balance After Request |',
      ]),
      blankSignatureRows(['إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.permission_request',
    nameAr:'نموذج طلب استئذان رسمي',
    nameEn:'Official Permission Request Form',
    sourceFile:'استئذان.docx',
    sourceHash:'c0292b6b8427abf19d4aa01cc5bbba377b33dd1a498f65f461ebc5e5441cc6a9',
    category:'permission_request',
    inputFields:[
      ...employeeReferences,salaryReference,requestDate,
      input('permission_date','تاريخ الاستئذان','Permission date','date',{required:true}),
      input('permission_period','فترة الاستئذان','Permission period','dropdown',{required:true,options:[
        {value:'morning',labelAr:'صباحاً / Morning',labelEn:'Morning / صباحاً'},
        {value:'evening',labelAr:'مساءً / Evening',labelEn:'Evening / مساءً'},
      ]}),
      input('from_time','من الساعة','From time','time',{required:true}),
      input('to_time','إلى الساعة','To time','time',{required:true}),
      input('reason','سبب الاستئذان','Reason for permission','textarea',{required:true,maxLength:1500}),
      input('undertaking','الإقرار والتعهد','Acknowledgment and undertaking','textarea',{maxLength:1500}),
      input('administrative_decision','القرار الإداري المسجل','Recorded administrative decision','dropdown',{options:[
        {value:'approved',labelAr:'موافق / Approved',labelEn:'Approved / موافق'},
        {value:'rejected',labelAr:'غير موافق / Rejected',labelEn:'Rejected / غير موافق'},
      ]}),
    ],
    reviewNotesAr:'هذا النموذج يوثق طلب الاستئذان وقراراً مدخلاً يدوياً؛ لا يغيّر سجل الحضور أو الأجر ولا ينشئ اعتماداً إلكترونياً.',
    reviewNotesEn:'This records a permission request and a manually entered decision; it does not change attendance or wages or create an electronic approval.',
    content:[
      section('بيانات الموظف الأساسية','Employee Basic Information',employeeRows),
      section('تفاصيل الاستئذان وتوقيته','Permission Details & Timing',[
        '| تاريخ الطلب | {{input.request_date}} | Request Date |',
        '| تاريخ الاستئذان | {{input.permission_date}} | Permission Date |',
        '| فترة الاستئذان | {{input.permission_period}} | Morning / Evening |',
        '| من الساعة | {{input.from_time}} | From |',
        '| إلى الساعة | {{input.to_time}} | To |',
      ]),
      '## سبب الاستئذان / Permission Type',
      '{{input.reason}}',
      '## الإقرار والتعهد / Acknowledgment & Undertaking',
      '{{input.undertaking}}',
      section('الاعتمادات الإدارية','Administrative Approvals',[
        '| موافق / غير موافق | {{input.administrative_decision}} | Approved / Rejected |',
      ]),
      blankSignatureRows(['توقيع الموظف مقدم الطلب / Employee Applicant','المدير المباشر أو المسؤول / Direct Manager or Supervisor','إدارة الموارد البشرية / HR Manager']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.violation_notice',
    nameAr:'المخالفات والعقوبات',
    nameEn:'Violations & Disciplinary Actions',
    sourceFile:'مخالفة.docx',
    sourceHash:'55e6939a0c7c784f16e72b0cd17733a4ada3ba7f6143991f873d5f1aa3bafe7a',
    category:'disciplinary_notice',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,salaryReference,
      input('violation_date','تاريخ المخالفة','Date of violation','date',{required:true}),
      input('preparation_date','تاريخ إعداد النموذج','Form preparation date','date',{required:true}),
      input('violation_details','تفاصيل المخالفة','Violation details','textarea',{required:true,maxLength:2500}),
      input('violation_type','نوع المخالفة كما راجعته الموارد البشرية','Type of violation reviewed by HR','textarea',{required:true,maxLength:1000}),
      input('regulation_reference','مرجع اللائحة الداخلية المعتمدة','Approved internal regulation reference','text',{required:true,maxLength:500}),
      input('approved_penalty','الجزاء المدخل بعد المراجعة','Penalty entered after review','textarea',{required:true,classification:'salary',maxLength:1000}),
    ],
    reviewNotesAr:'جدول 50% ويوم ويومين وثلاثة أيام منقول من النموذج المقدم للمراجعة فقط. يلزم التحقق من اللائحة والواقعة والإجراءات والجزاء المحدد قبل اعتماد الصياغة. هذا النموذج لا يقر لائحة ولا ينشئ حسماً أو مديونية أو قراراً آلياً.',
    reviewNotesEn:'The 50%, one-day, two-day and three-day progression is retained from the supplied draft for review. Verify the applicable internal regulation, incident, procedure and chosen action before approving the wording. This template approves no policy and posts no deduction, debt or automatic decision.',
    content:[
      section('بيانات الموظف','Employee Data',[
        ...employeeRows,
        '| تاريخ المخالفة | {{input.violation_date}} | Date of Violation |',
        '| تاريخ إعداد النموذج | {{input.preparation_date}} | Form Preparation Date |',
      ]),
      '## تفاصيل المخالفة / Violation Details',
      '{{input.violation_details}}',
      '## الموارد البشرية — نوع المخالفة / Human Resources — Type of Violation',
      '{{input.violation_type}}',
      'واستناداً الى لائحة العمل والجزاءات الداخلية المعتمدة لدى شركة أبو مهل تقرر اتخاذ الإجراء التالي وتنفيذه',
      section('مرجع اللائحة الداخلية','Internal Regulation Reference',[
        '| مرجع اللائحة المعتمدة | {{input.regulation_reference}} | Approved Regulation Reference |',
      ]),
      table([
        '| الجزاء للمرة 1 | الجزاء للمرة 2 | الجزاء للمرة 3 | الجزاء للمرة 4 |',
        '| 50% | خصم يوم 1 | خصم يومان 2 | 3 خصم أيام |',
      ]),
      '## الجزاء المعتمد / Approved Penalty',
      '{{input.approved_penalty}}',
      blankSignatureRows(['توقيع الموظف / Employee','توقيع المدير المباشر / Direct Manager','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.job_tasks',
    nameAr:'المهام الوظيفية',
    nameEn:'Job Tasks',
    sourceFile:'مهام_وظيفية.docx',
    sourceHash:'fa3c96bd6a7c3b341fe7afe54a90483a3735de072378951dc31ea8e5278c0f14',
    category:'job_tasks',
    inputFields:[
      ...employeeReferences,salaryReference,
      input('job_objective','الهدف الوظيفي','Job objective','textarea',{required:true,maxLength:2000}),
      input('responsibilities','المهام والمسؤوليات','Tasks and responsibilities','textarea',{required:true,maxLength:6000}),
    ],
    reviewNotesAr:'راجع الهدف والمهام والمسؤوليات والراتب المرجعي مع وصف الوظيفة المعتمد قبل الإصدار. التوقيعات مساحات للاعتماد اليدوي.',
    reviewNotesEn:'Review the objective, responsibilities and salary reference against the approved job description before issue. Signature spaces are for manual execution.',
    content:[
      section('بيانات الموظف','Employee Data',[
        ...employeeRows,
        '| تاريخ المباشرة | {{employee.join_date}} | Joining Date |',
      ]),
      '## الهدف الوظيفي / Job Objective',
      '{{input.job_objective}}',
      '## المهام والمسؤوليات / Tasks and Responsibilities',
      '{{input.responsibilities}}',
      blankSignatureRows(['توقيع الموظف بالعلم / Employee Acknowledgment','إدارة الموارد البشرية / Human Resources']),
    ].join('\n\n'),
  },
];

export const companyTemplateDefinitions=Object.freeze(definitions.map(definition=>{
  const template={
    ...definition,sourceVersion,sourceLetterhead:{...sourceLetterhead},
    language:'ar',layoutProfile:'company_form_v1',status:'draft',requiresReview:true,
    sourceKind:'owner_supplied_blank_docx',manualExecution:true,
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
