import {createHash} from 'node:crypto';

// The single company form used by this installation: مباشرة موظف جديد.
// The wording is transcribed from the document the owner supplied, and the
// values that carried a real employee's details in the sample are variables so
// issuing the form fills them. It is bilingual row by row: English label, the
// entered value, then the Arabic label.
const sourceVersion='2026-11-25.1';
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
    wordTemplate:'forms/word/work-commencement.docx',
    financialEffect:'none',
    inputFields:[
      // The choice comes first: a new hire is typed onto a blank form, while a
      // return from vacation is picked from the existing register.
      input('commencement_type','بيانات مباشرة العمل','Work commencement details','dropdown',{required:true,options:[
        {value:'new',labelAr:'تعيين جديد / new Employee',labelEn:'New employee / تعيين جديد'},
        {value:'vacation',labelAr:'العودة من الاجازة / Joining After Vacation',labelEn:'Joining after vacation / العودة من الاجازة'},
      ]}),
      input('employee_name','اسم الموظف','Employee Name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:40}),
      input('job_title','المسمى الوظيفي','Job Title','text',{maxLength:200}),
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
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job Title |',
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
  {
    builtinKey:'abu_mahal.advance_request',
    nameAr:'نموذج طلب سلفة',
    nameEn:'Requested Advance',
    category:'advance_request',
    sourceFile:'نموذج سلفة شركة ابو مهل.docx',
    sourceHash:'2a517f1d1d2462f8580ab075f5789e88ab09fbe8d0ca7a266938f13f09a7f187',
    sourceDownload:'/forms/advance-request.docx',
    wordTemplate:'forms/word/advance-request.docx',
    financialEffect:'none',
    inputFields:[
      input('employee_name','اسم الموظف','Employee Name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('job_title','المسمى الوظيفي','Job Title','text',{maxLength:200}),
      input('department','القسم او الإدارة','Department','text',{maxLength:200,source:'branches'}),
      input('request_date','تاريخ طلب السلفة','Receipt Date','date',{required:true}),
      input('amount_text','مبلغ السلفة رقماً وكتابةً','Requested Advance Amount','text',{required:true,maxLength:300}),
      input('reason','السبب','Reason','textarea',{required:true,maxLength:1000}),
      input('repayment_plan','آلية السداد','Proposed Repayment Schedule','textarea',{required:true,maxLength:1000}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. توقيع الطلب لا يصرف سلفة ولا ينشئ قيداً مالياً؛ الصرف والسداد لهما إجراءات منفصلة في النظام.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. Signing the request neither disburses an advance nor posts a financial entry; disbursement and repayment have separate workflows.',
    content:[
      section('بيانات الموظف','Employee Information',[
        '| اسم الموظف | {{input.employee_name}} | Employee Name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job Title |',
        '| القسم او الإدارة | {{input.department}} | Department |',
        '| تاريخ طلب السلفة | {{input.request_date}} | Receipt Date |',
      ]),
      section('تفاصيل السلفة','Advance Details',[
        '| مبلغ السلفة رقماً وكتابةً | {{input.amount_text}} | Requested Advance Amount |',
        '| السبب | {{input.reason}} | Reason |',
        '| آلية السداد | {{input.repayment_plan}} | Proposed Repayment Schedule |',
      ]),
      '## الإقرار والتعهد',
      'أقر أنا الموظف المذكور أعلاه بكامل أهليتي المعتبرة شرعاً وقانوناً، باستلامي مبلغ السلفة المشار إليه حال الموافقة عليه، و الالتزام بالسداد كامل او أجزاء من السلفة في المواعيد المحتسبة عبر الاقتطاع الشهري المباشر من راتبي الإجمالي وفق سياسة الشركة المتبعة في حال انتهاء أو إنهاء خدمتي لأي سبب من الأسباب قبل استيفاء كامل مبلغ السلفة، فإنني لا اعترض عن خصم واقتطاع باقي رصيد السلفة أي مبالغ أو مستحقات مالية قائمة لي لدى الشركة (بما فيها: راتب الخدمة الأخير، بدل الإجازات، مكافأة نهاية الخدمة، أو أي مكافآت وتعويضات أخرى، عمولات)\nفي حال عدم كفاية المستحقات لتغطية المتبقي من السلفة، ألتزم بدفع الفارق فوراً وبدون أي تأخير، وللشركة الحق في اتخاذ الإجراءات النظامية والقانونية المكفولة لإلزامي بالسداد.',
      'I, the undersigned, being of full legal capacity, hereby acknowledge that upon approval, I shall receive the designated loan amount and commit to fully or partially repaying it on the scheduled due dates via direct monthly deductions from my total salary, in accordance with the established company policy. In the event of the termination or expiration of my service for any reason whatsoever prior to the full settlement of the loan, I irrevocably consent to the deduction and set-off of the remaining loan balance from any funds or financial entitlements due to me from the Company (including, but not limited to, the final salary, leave encashment, end-of-service gratuity, commissions, or any other bonuses and compensations). Should my financial entitlements be insufficient to cover the outstanding balance, I undertake to pay the remaining difference immediately and without delay, and the Company reserves the right to pursue all guaranteed legal and regulatory measures to enforce full payment.',
      blankSignatureRows(['توقيع الموظف / Employee Signature','الإدارة المالية / Financial Administration','الإدارة العليا / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.violation_notice',
    nameAr:'المخالفات والعقوبات',
    nameEn:'Violations & Disciplinary Actions',
    category:'disciplinary_notice',
    sourceFile:'مخالفة.docx',
    sourceHash:'0000000000000000000000000000000000000000000000000000000000000000',
    wordTemplate:'forms/word/violation-notice.docx',
    financialEffect:'deduction',
    postsTo:'deductions',
    // The month and the legal basis of the deduction are derived from the form
    // (violation date and the schedule row), so they are no longer typed in.
    postMapping:{amountHalala:'input.deduction_amount',category:'literal:disciplinary',reason:'input.violation_details'},
    inputFields:[
      input('employee_name','اسم الموظف','Employee name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('department','الإدارة أو القسم','Department','text',{maxLength:200,source:'branches'}),
      input('job_title','المسمى الوظيفي','Job title','text',{maxLength:200}),
      input('violation_date','تاريخ المخالفة','Date of violation','date',{required:true}),
      input('preparation_date','تاريخ إعداد النموذج','Form preparation date','date',{required:true}),
      input('violation_type','نوع المخالفة','Type of violation','textarea',{required:true,maxLength:1500}),
      input('violation_details','تفاصيل المخالفة','Violation details','textarea',{required:true,maxLength:2500}),
      // The schedule row and the repetition are chosen with the picker above the
      // form; they are kept as hidden inputs so the server can compute the
      // penalties from the employee's salary rather than trusting typed text.
      input('violation_row','بند الجدول','Schedule row','text',{maxLength:40,hidden:true}),
      input('violation_repeat','مرة التكرار','Repetition','text',{maxLength:2,hidden:true}),
      input('penalty_1','جزاء أول مرة','First repetition penalty','text',{maxLength:200,readOnly:true,derived:'violation_penalty'}),
      input('penalty_2','جزاء ثاني مرة','Second repetition penalty','text',{maxLength:200,readOnly:true,derived:'violation_penalty'}),
      input('penalty_3','جزاء ثالث مرة','Third repetition penalty','text',{maxLength:200,readOnly:true,derived:'violation_penalty'}),
      input('penalty_4','جزاء رابع مرة','Fourth repetition penalty','text',{maxLength:200,readOnly:true,derived:'violation_penalty'}),
      input('deduction_amount','إجمالي الحسم','Deduction total','text',{classification:'salary',maxLength:120,readOnly:true,derived:'violation_penalty_amount'}),
    ],
    reviewNotesAr:'الجدول منسوخ من ملف الشركة «جدول المخالفات و العقوبات المحدث 2026». اختر المخالفة ورقم التكرار: يُحسب الجزاء تلقائياً من الأجر الأساسي (الأجر اليومي = الأساسي ÷ 30). في مخالفات الغياب يُضاف أجر أيام الغياب المنصوص عليها في الجدول إلى الجزاء. عند الإصدار يُسجل حسم معتمد بشهر تاريخ المخالفة ويظهر على مسير الرواتب.',
    reviewNotesEn:'The schedule is transcribed from the company file. Choosing a violation and its repetition computes the penalty from the basic wage (daily wage = basic ÷ 30). For absence violations, the unpaid day(s) required by the schedule are added to the penalty. Issuing the form records an approved deduction in the month of the violation date, and it appears on the payroll.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{input.employee_name}} | Employee name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| الإدارة أو القسم | {{input.department}} | department |',
        '| المسمى الوظيفي | {{input.job_title}} | Job Title |',
        '| تاريخ المخالفة | {{input.violation_date}} | Date of violation |',
        '| تاريخ إعداد النموذج | {{input.preparation_date}} | Form Preparation Date |',
      ]),
      '## تفاصيل المخالفة / Violation details',
      '{{input.violation_details}}',
      '## الموارد البشرية / نوع المخالفة / Type of Violation',
      '{{input.violation_type}}',
      'واستناداً الى لائحة العمل والجزاءات الداخلية المعتمدة لدى {{company.name_ar}} تقرر اتخاذ الإجراء التالي وتنفيذه.',
      table([
        '| الجزاء للمرة 1 | الجزاء للمرة 2 | الجزاء للمرة 3 | الجزاء للمرة 4 |',
        '| {{input.penalty_1}} | {{input.penalty_2}} | {{input.penalty_3}} | {{input.penalty_4}} |',
      ]),
      blankSignatureRows(['توقيع الموظف / Employee','توقيع المدير المباشر / direct manager','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.leave_request',
    nameAr:'نموذج طلب إجازة',
    nameEn:'Vacation Request',
    category:'leave_request',
    sourceFile:'اجازة.docx',
    sourceHash:'5c4496de88d779dfbb8950ccad4d066dc586ce4af6017c320ca7556a6356c182',
    wordTemplate:'forms/word/leave-request.docx',
    financialEffect:'none',
    inputFields:[
      input('employee_name','اسم الموظف','Employee Name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('job_title','المسمى الوظيفي','Job title','text',{maxLength:200}),
      input('department','القسم','Department','text',{maxLength:200,source:'branches'}),
      input('request_date','تاريخ الطلب','Date of Request','date',{required:true}),
      input('leave_type','نوع الاجازة','Leave type','dropdown',{required:true,options:[
        {value:'annual',labelAr:'سنوية / Annual',labelEn:'Annual / سنوية'},
        {value:'sick',labelAr:'مرضية / Sick leave',labelEn:'Sick leave / مرضية'},
        {value:'unpaid',labelAr:'بدون راتب / unpaid vacation',labelEn:'Unpaid vacation / بدون راتب'},
        {value:'other',labelAr:'أخرى / others',labelEn:'Others / أخرى'},
      ]}),
      input('leave_duration','مدة الإجازة','Duration','text',{required:true,maxLength:120}),
      input('leave_start_date','تاريخ بداية الإجازة','Starting from','date',{required:true}),
      input('annual_balance_current','رصيد الموظف حاليا','Current accrued annual leave balance','text',{maxLength:60,readOnly:true,derived:'leave_balance_current'}),
      input('annual_balance_after','رصيد الموظف بعد الطلب','Employee balance after request','text',{maxLength:60,readOnly:true,derived:'leave_balance_after'}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. اعتماد الطلب لا يخصم من الرصيد ولا ينشئ إجازة مسجلة؛ التسجيل والاعتماد لهما إجراءات منفصلة في النظام.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. Approving the request neither deducts from the balance nor creates a recorded leave; recording and approval have separate workflows.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{input.employee_name}} | Employee Name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job title |',
        '| القسم | {{input.department}} | Department |',
        '| تاريخ الطلب | {{input.request_date}} | Date of Request |',
      ]),
      section('بيانات الاجازة','Vacation',[
        '| نوع الاجازة | {{input.leave_type__annual}} سنوية / Annual | {{input.leave_type__sick}} مرضية / sick leave | {{input.leave_type__unpaid}} بدون راتب / unpaid vacation | {{input.leave_type__other}} أخرى / others |',
        '| مدة الإجازة | {{input.leave_duration}} | Duration |',
        '| تاريخ بداية الإجازة | {{input.leave_start_date}} | Starting from |',
      ]),
      section('الموظف البديل','Alternative Employee',[
        '| تغطية أعمال الموظف لحين عودته | ______ | Cover duties until return |',
        '| غير موافق | ______ | Disagree / Reject |',
        '| توقيع الموظف البديل | ______ | Covering Employee Signature |',
      ]),
      section('رصيد الموظف السنوي',"Employee's annual balance",[
        '| رصيد الموظف حاليا | {{input.annual_balance_current}} | Current accrued annual leave balance |',
        '| رصيد الموظف بعد الطلب | {{input.annual_balance_after}} | Employee balance after request |',
      ]),
      '## الاعتماد الإداري / Administrative Approval',
      blankSignatureRows(['الموظف طالب الاجازة / Employee','المدير المباشر / supervisor','إدارة الموارد البشرية / HR Manger','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.permission_request',
    nameAr:'نموذج طلب استئذان',
    nameEn:'Official Permission Request',
    category:'permission_request',
    sourceFile:'استئذان.docx',
    sourceHash:'c0292b6b8427abf19d4aa01cc5bbba377b33dd1a498f65f461ebc5e5441cc6a9',
    wordTemplate:'forms/word/permission-request.docx',
    financialEffect:'none',
    inputFields:[
      input('employee_name','اسم الموظف','Employee Name','text',{required:true,maxLength:200}),
      input('job_title','المسمى الوظيفي','Job Title','text',{maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('department','القسم / الإدارة','Department / Section','text',{maxLength:200,source:'branches'}),
      input('request_date','تاريخ الطلب','Request Date','date',{required:true}),
      input('permission_date','تاريخ الاستئذان','Permission Date','date',{required:true}),
      input('permission_period','فترة الاستئذان','Permission Duration','dropdown',{required:true,options:[
        {value:'morning',labelAr:'صباحاً / Morning',labelEn:'Morning / صباحاً'},
        {value:'evening',labelAr:'مساءً / Evening',labelEn:'Evening / مساءً'},
      ]}),
      input('time_from','من الساعة','From','text',{maxLength:40}),
      input('time_to','الى الساعة','To','text',{maxLength:40}),
      input('reason','سبب الاستئذان','Permission Type','textarea',{required:true,maxLength:1000}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. تسجيل الاستئذان وربطه بالحضور إجراء منفصل في النظام.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. Recording the permission and linking it to attendance is a separate workflow.',
    content:[
      section('بيانات الموظف الأساسية','Employee Basic Information',[
        '| اسم الموظف | {{input.employee_name}} | Employee Name |',
        '| المسمى الوظيفي | {{input.job_title}} | Job Title |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| القسم / الإدارة | {{input.department}} | Department / Section |',
      ]),
      section('تفاصيل الاستئذان وتوقيته','Permission Details & Timing',[
        '| تاريخ الطلب | {{input.request_date}} | Request Date |',
        '| تاريخ الاستئذان | {{input.permission_date}} | Permission Date |',
        '| فترة الاستئذان | {{input.permission_period__morning}} صباحاً / Morning | {{input.permission_period__evening}} مساءً / Evening |',
        '| من الساعة | {{input.time_from}} | From |',
        '| الى الساعة | {{input.time_to}} | To |',
      ]),
      '## سبب الاستئذان / Permission Type',
      '{{input.reason}}',
      '## الإقرار والتعهد (Acknowledgment & Undertaking)',
      '',
      '',
      '**موافق / Approved** ☐        **غير موافق / Rejected** ☐',
      '## الاعتمادات الإدارية / Administrative Approvals',
      blankSignatureRows(['توقيع الموظف مقدم الطلب / Employee / Applicant','المدير المباشر او المسؤول / Direct Manager or Supervisor','إدارة الموارد البشرية / HR manager']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.absence_notice',
    nameAr:'اشعار تغيب عن العمل',
    nameEn:'Absence Notice',
    category:'disciplinary_notice',
    sourceFile:'اشعار-التغيب.docx',
    sourceHash:'0000000000000000000000000000000000000000000000000000000000000000',
    wordTemplate:'forms/word/absence-notice.docx',
    financialEffect:'none',
    inputFields:[
      input('employee_name','اسم الموظف','Employee name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('department','الإدارة أو القسم','Department','text',{maxLength:200,source:'branches'}),
      input('absence_from','تاريخ التغيب','Date of violation','date',{required:true}),
      input('notice_date','تاريخ اشعار الموظف','Notice date','date',{required:true}),
    ],
    reviewNotesAr:'اشعار تغيب ليوم واحد. لا ينشئ جزاءً ولا حسمياً تلقائياً.',
    reviewNotesEn:'Absence notice for a single day. It approves no penalty and posts no deduction.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{input.employee_name}} | Employee name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| الإدارة أو القسم | {{input.department}} | Department |',
        '| تاريخ التغيب | {{input.absence_from}} | Date of violation |',
        '| تاريخ اشعار الموظف | {{input.notice_date}} | Notice date |',
      ]),
      '## نص الإشعار / Notice',
      'نفيدكم بأنه تم رصد تغيبكم عن العمل تاريخ {{input.absence_from}}، دون إشعار مسبق أو تقديم عذر مقبول.',
      'وعليه، نأمل منكم مراجعة إفادة الموارد البشرية وتقديم ما لديكم من إيضاحات أو مستندات تثبت سبب الغياب، خلال مدة أقصاها (24 ساعة) من تاريخ استلام هذا الإشعار.',
      'وفي حال عدم تقديم عذر مقبول، فسيتم اتخاذ الإجراء المناسب وفقًا لنظام العمل السعودي ولائحة تنظيم العمل المعتمدة لدى الشركة.',
      '## التوقيعات / Signatures',
      blankSignatureRows(['توقيع الموظف / Employee','توقيع المدير المباشر / direct manager','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.absence_continuous',
    nameAr:'اشعار تغيب عن العمل (مستمر)',
    nameEn:'Continuous Absence Notice',
    category:'disciplinary_notice',
    sourceFile:'اشعار-التغيب-المستمر.docx',
    sourceHash:'0000000000000000000000000000000000000000000000000000000000000000',
    wordTemplate:'forms/word/absence-continuous.docx',
    financialEffect:'none',
    inputFields:[
      input('employee_name','اسم الموظف','Employee name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('department','الإدارة أو القسم','Department','text',{maxLength:200,source:'branches'}),
      input('absence_from','تاريخ التغيب من','Absent from','date',{required:true}),
      input('absence_to','تاريخ التغيب إلى','Absent to','date',{required:true}),
      input('notice_date','تاريخ اشعار الموظف','Notice date','date',{required:true}),
    ],
    reviewNotesAr:'نموذج التغيب المستمر: يوثّق فترة تغيب ممتدة بين تاريخين. لا ينشئ جزاءً ولا حسمياً تلقائياً.',
    reviewNotesEn:'Continuous absence notice: records an extended absence between two dates. It approves no penalty and posts no deduction.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{input.employee_name}} | Employee name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| الإدارة أو القسم | {{input.department}} | Department |',
        '| تاريخ التغيب | {{input.absence_from}} — {{input.absence_to}} | Absence period |',
        '| تاريخ اشعار الموظف | {{input.notice_date}} | Notice date |',
      ]),
      '## نص الإشعار / Notice',
      'نفيدكم بأنه تم رصد تغيبكم عن العمل من تاريخ {{input.absence_from}} إلى تاريخ {{input.absence_to}}، دون إشعار مسبق أو تقديم عذر مقبول.',
      'وعليه، نأمل منكم مراجعة إفادة الموارد البشرية وتقديم ما لديكم من إيضاحات أو مستندات تثبت سبب الغياب، خلال مدة أقصاها (24 ساعة) من تاريخ استلام هذا الإشعار.',
      'وفي حال عدم تقديم عذر مقبول، فسيتم اتخاذ الإجراء المناسب وفقًا لنظام العمل السعودي ولائحة تنظيم العمل المعتمدة لدى الشركة.',
      '## التوقيعات / Signatures',
      blankSignatureRows(['توقيع الموظف / Employee','توقيع المدير المباشر / direct manager','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.job_duties',
    nameAr:'المهام الوظيفية',
    nameEn:'Job Tasks',
    category:'job_description',
    sourceFile:'مهام_وظيفية.docx',
    sourceHash:'0000000000000000000000000000000000000000000000000000000000000000',
    wordTemplate:'forms/word/job-duties.docx',
    financialEffect:'none',
    inputFields:[
      input('employee_name','اسم الموظف','Employee name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('job_title','المسمى الوظيفي','Job title','text',{maxLength:200}),
      input('department','الإدارة أو القسم','Department','text',{maxLength:200,source:'branches'}),
      input('job_description','الهدف الوظيفي','Job objective','textarea',{maxLength:1500}),
      input('job_responsibilities','المهام والمسؤوليات','Tasks and responsibilities','textarea',{maxLength:4000}),
    ],
    reviewNotesAr:'نموذج المهام الوظيفية: يعرّف الموظف بوظيفته ومسؤولياته. لا يرتب أثراً مالياً.',
    reviewNotesEn:'Job tasks form: describes the role and its responsibilities to the employee. It has no financial effect.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{input.employee_name}} | Employee name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job title |',
        '| الإدارة أو القسم | {{input.department}} | Department |',
      ]),
      '## الهدف الوظيفي / Job objective',
      '{{input.job_description}}',
      '## المهام والمسؤوليات / Tasks and responsibilities',
      '{{input.job_responsibilities}}',
      '## التوقيعات / Signatures',
      blankSignatureRows(['توقيع الموظف بالعلم / Employee','إدارة الموارد البشرية / HR Manager']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.notice',
    nameAr:'إشعار',
    nameEn:'Notice',
    category:'notice',
    sourceFile:'إشعار.docx',
    sourceHash:'d5255e2ce9081d1d37a2e804dc9ba8906130d5f28e6b484d90f076a85606ad7c',
    wordTemplate:'forms/word/notice.docx',
    financialEffect:'none',
    inputFields:[
      input('notice_date','التاريخ','Date','date',{required:true}),
      input('subject','الموضوع','Subject','text',{required:true,maxLength:200}),
      input('employee_name','اسم الموظف','Employee name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('job_title','المسمى الوظيفي','Job title','text',{maxLength:200}),
      input('message','نص الإشعار','Notice text','textarea',{required:true,maxLength:4000}),
    ],
    reviewNotesAr:'نموذج إشعار عام: يوثّق رسالة موجهة للموظف. النص يكتبه منشئ الإشعار ولا ينشئ أثراً مالياً أو جزاءً تلقائياً.',
    reviewNotesEn:'General notice: records a written message addressed to one employee. The sender writes the text; the form posts no penalty and has no financial effect.',
    content:[
      '## إشعار / Notice',
      section('بيانات الإشعار','Notice details',[
        '| التاريخ | {{input.notice_date}} | Date |',
        '| الموضوع | {{input.subject}} | Subject |',
        '| اسم الموظف | {{input.employee_name}} | Employee name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job title |',
      ]),
      '## نص الإشعار / Notice text',
      'الأستاذ/ {{input.employee_name}}',
      'السلام عليكم ورحمة الله وبركاته،،،',
      '{{input.message}}',
      'وتفضلوا بقبول فائق الاحترام و التقدير،،،',
      '## التوقيعات / Signatures',
      blankSignatureRows(['توقيع الموظف بالعلم و الإحاطة / Employee','إدارة الموارد البشرية / HR Manager']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.salary_adjustment',
    nameAr:'إشعار تعديل راتب',
    nameEn:'Salary adjustment',
    category:'notice',
    sourceFile:'نموذج تعديل راتب.docx',
    wordTemplate:'forms/word/salary-adjustment.docx',
    financialEffect:'none',
    inputFields:[
      input('effective_date','تاريخ سريان القرار','Effective date','date',{required:true}),
      input('employee_name','اسم الموظف','Employee name','text',{required:true,maxLength:200}),
      input('identity_number','رقم الهوية / الإقامة','ID / Iqama number','text',{required:true,classification:'identity',maxLength:60}),
      input('job_title','المسمى الوظيفي','Job title','text',{maxLength:200}),
      input('department','الإدارة أو القسم','Department','text',{maxLength:200}),
      input('basic_salary','الراتب الأساسي قبل التعديل','Basic salary before','money',{readOnly:true}),
      input('housing_allowance','بدل السكن قبل التعديل','Housing allowance before','money',{readOnly:true}),
      input('transport_allowance','بدل النقل قبل التعديل','Transport allowance before','money',{readOnly:true}),
      input('total_salary','الإجمالي قبل التعديل','Total before','money',{readOnly:true}),
      input('new_basic_salary','الراتب الأساسي بعد التعديل','New basic salary','money',{required:true}),
      input('new_housing_allowance','بدل السكن بعد التعديل','New housing allowance','money',{}),
      input('new_transport_allowance','بدل النقل بعد التعديل','New transport allowance','money',{}),
      input('new_total_salary','الإجمالي بعد التعديل','New total','money',{required:true}),
    ],
    reviewNotesAr:'نموذج إشعار تعديل راتب: تملأ أرقام «قبل التعديل» تلقائياً من راتب الموظف المسجل، ويكتب المسؤول أرقام «بعد التعديل» ويراجعها قبل الإصدار. النموذج يوثّق القرار ولا يغيّر راتب الموظف في النظام.',
    reviewNotesEn:'Salary-adjustment notice: the “before” figures fill from the employee’s recorded salary and the operator types the “after” figures. The form records the decision; it does not change the employee’s salary in the system.',
    content:[
      '## إشعار تعديل راتب / Salary adjustment',
      'بناء على قرار الإدارة العليا و تحفيز العاملين فقد تقرر تعديل راتب الموظف وفقا لما يلي:',
      section('بيانات الموظف','Employee data',[
        '| اسم الموظف | {{input.employee_name}} | Employee name |',
        '| رقم الهوية / الإقامة | {{input.identity_number}} | ID / Iqama number |',
        '| المسمى الوظيفي | {{input.job_title}} | Job title |',
        '| الإدارة أو القسم | {{input.department}} | Department |',
      ]),
      section('الراتب قبل التعديل','Salary before adjustment',[
        '| الأساسي / Basic | {{input.basic_salary}} | بدل السكن / Housing | {{input.housing_allowance}} |',
        '| بدل النقل / Transport | {{input.transport_allowance}} | الإجمالي / Total | {{input.total_salary}} |',
      ]),
      section('الراتب بعد التعديل','Salary after adjustment',[
        '| الأساسي / Basic | {{input.new_basic_salary}} | بدل السكن / Housing | {{input.new_housing_allowance}} |',
        '| بدل النقل / Transport | {{input.new_transport_allowance}} | الإجمالي / Total | {{input.new_total_salary}} |',
      ]),
      'يبدأ سريان هذا القرار من تاريخ {{input.effective_date}}',
      '## التوقيعات / Signatures',
      blankSignatureRows(['توقيع الموظف / Employee','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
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
