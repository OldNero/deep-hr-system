import {createHash} from 'node:crypto';

// Company forms supplied by the owner as Word/PDF files. Each definition is a
// faithful transcription of the supplied document: the Arabic and English
// wording is copied as-is, and the fields that carried a real employee's details
// in the sample are replaced by variables so issuing the form fills them.
// These definitions are content, not payroll policies, approvals or decisions.
const sourceVersion='2026-11-11.1';
// The letterhead printed on these forms is the company's own: the same name,
// registration, address, email and logo that appear on the supplied documents.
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

// The two references every form needs: the wording of the row lives in the
// document, the value comes from the employee or from a one-off entry.
const employeeReferences=[
  input('job_title_reference','المسمى الوظيفي في النموذج','Job title for this form','text',{defaultVariable:'employee.job_title',maxLength:200}),
  input('department_reference','القسم / الإدارة في النموذج','Department for this form','text',{defaultVariable:'employee.department',maxLength:200}),
];
const requestDate=input('request_date','تاريخ الطلب','Request date','date',{required:true});

const definitions=[
  {
    builtinKey:'abu_mahal.leave_request',
    nameAr:'نموذج الإجازات',
    nameEn:'Leave Form',
    category:'leave_request',
    sourceFile:'نموذج الاجازات شركة ابو مهل.docx',
    sourceHash:'81791200074aed393f5d738b9a5b71e971019b204e958114ee0190ad6f90ccb9',
    sourceDownload:'/forms/leave-form.docx',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,requestDate,
      input('leave_type','نوع الإجازة','Leave type','dropdown',{required:true,options:[
        {value:'annual',labelAr:'سنوية / Annual',labelEn:'Annual / سنوية'},
        {value:'sick',labelAr:'مرضية / Sick leave',labelEn:'Sick leave / مرضية'},
        {value:'unpaid',labelAr:'بدون راتب / Unpaid vacation',labelEn:'Unpaid vacation / بدون راتب'},
        {value:'other',labelAr:'أخرى / Others',labelEn:'Other / أخرى'},
      ]}),
      input('duration_days','مدة الإجازة (Duration)','Leave duration in days','number',{required:true,min:1,max:366}),
      input('start_date','تاريخ بداية الإجازة (Stating from)','Leave starting date','date',{required:true}),
      input('covering_decision','موافقة الموظف البديل على التغطية','Covering employee response','dropdown',{options:[
        {value:'agree',labelAr:'موافق على تغطية أعمال الموظف لحين عودته',labelEn:'Agree to cover duties until return'},
        {value:'reject',labelAr:'غير موافق',labelEn:'Disagree / Reject'},
      ]}),
      input('covering_signature','توقيع الموظف البديل','Covering employee signature','text',{maxLength:200}),
      input('current_balance_days','رصيد الموظف حالياً (يوم)','Current accrued annual leave balance (days)','number',{min:0}),
      input('balance_after_days','رصيد الموظف بعد الطلب (يوم)','Employee balance after request (days)','number',{min:0}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. تعبئة نوع الإجازة والأرصدة لا تعتمد الطلب ولا تغيّر رصيد الموظف، والتوقيعات مساحات للاعتماد اليدوي.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. Selecting a leave type or entering balances neither approves the request nor changes the employee ledger; signature spaces are for manual execution.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{employee.display_name}} | Employee Name |',
        '| الرقم الهوية | {{employee.iqama_number}} | ID number |',
        '| المسمى الوظيفي | {{input.job_title_reference}} | Job title |',
        '| القسم | {{input.department_reference}} | Department |',
        '| تاريخ الطلب | {{input.request_date}} | Date of Request |',
      ]),
      section('بيانات الاجازة','Vacation',[
        '| سنوية / Annual — مرضية / sick leave — بدون راتب / unpaid vacation — أخرى / others | {{input.leave_type}} | Annual — Sick leave — Unpaid vacation — Others |',
        '| مدة الاجازة (Duration) | {{input.duration_days}} | Duration (days) |',
        '| تاريخ بداية الاجازة (Stating from) | {{input.start_date}} | Stating from |',
      ]),
      section('الموظف البديل','Alternative Employee',[
        '| موافق على تغطية أعمال الموظف لحين عودته — غير موافق | {{input.covering_decision}} | Agree to cover duties until return — Disagree / Reject |',
        '| توقيع الموظف البديل | {{input.covering_signature}} | Covering Employee Signature |',
      ]),
      blankSignatureRows(['الموظف طالب الاجازة / (Employee)','المدير المباشر (الموافقة او الرفض) / supervisor']),
      section('رصيد الموظف السنوي','Employee’s annual balance',[
        '| رصيد الموظف حاليا | {{input.current_balance_days}} | Current accrued annual leave balance |',
        '| رصيد الموظف بعد الطلب | {{input.balance_after_days}} | Employee balance after request |',
      ]),
      blankSignatureRows(['إدارة الموارد البشرية / HR Manger','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.permission_request',
    nameAr:'نموذج طلب استئذان رسمي',
    nameEn:'Official Permission Request Form',
    category:'permission_request',
    sourceFile:'النموذج استئذان شركة ابو  مهل.docx',
    sourceHash:'10f1508c35c0ea7cee1f5ce024089ee3ca0c6eefbcbc72d200bcf77aaf83f1ca',
    sourceDownload:'/forms/permission-request.docx',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,requestDate,
      input('permission_date','تاريخ الاستئذان','Permission date','date',{required:true}),
      input('permission_period','فترة الاستئذان','Permission period','dropdown',{required:true,options:[
        {value:'morning',labelAr:'صباحاً / Morning',labelEn:'Morning / صباحاً'},
        {value:'evening',labelAr:'مساءً / Evening',labelEn:'Evening / مساءً'},
      ]}),
      input('from_time','من الساعة','From time','time',{required:true}),
      input('to_time','إلى الساعة','To time','time',{required:true}),
      input('permission_reason','سبب الاستئذان','Reason for permission','dropdown',{required:true,options:[
        {value:'family',labelAr:'ظروف عائلية',labelEn:'Family circumstances'},
        {value:'other',labelAr:'أخرى',labelEn:'Other'},
      ]}),
      input('approval_decision','القرار الإداري المسجل','Recorded administrative decision','dropdown',{options:[
        {value:'approved',labelAr:'موافق / Approved',labelEn:'Approved / موافق'},
        {value:'rejected',labelAr:'غير موافق / Rejected',labelEn:'Rejected / غير موافق'},
      ]}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. يُسجّل الطلب وقراراً مدخلاً يدوياً، ولا يغيّر سجل الحضور أو الأجر ولا ينشئ اعتماداً إلكترونياً.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. It records a request and a manually entered decision; it does not change attendance or wages and creates no electronic approval.',
    content:[
      section('بيانات الموظف الأساسية','Employee Basic Information',[
        '| اسم الموظف | {{employee.display_name}} | Employee Name |',
        '| المسمى الوظيفي | {{input.job_title_reference}} | Job Title |',
        '| الرقم الوظيفي | {{employee.number}} | Employee ID |',
        '| القسم / الإدارة | {{input.department_reference}} | Department / Section |',
      ]),
      section('تفاصيل الاستئذان وتوقيته','Permission Details & Timing',[
        '| تاريخ الطلب | {{input.request_date}} | Request Date |',
        '| تاريخ الاستئذان | {{input.permission_date}} | Permission Date |',
        '| فترة الاستئذان | {{input.permission_period}} | Morning / Evening |',
        '| الوقت — من الساعة | {{input.from_time}} | From |',
        '| الوقت — الى الساعة | {{input.to_time}} | To |',
      ]),
      section('سبب الاستئذان','Permission Type',[
        '| ظروف عائلية / أخرى | {{input.permission_reason}} | Family circumstances / Other |',
      ]),
      '## الإقرار والتعهد / Acknowledgment & Undertaking',
      'أتعهد بالالتزام بأوقات المغادرة والعودة المحددة أعلاه، ويتم تطبيق أحكام لائحة تنظيم العمل في حال التأخير، وأقر بأن المدير المباشر هو المسؤول عن متابعة خروجي والتحقق من مبرراته.\nI undertake to adhere to the departure and return times specified above. The internal work regulation bylaws shall apply in case of delay, and I acknowledge that the direct manager is responsible for overseeing my departure and verifying its justification.',
      section('الاعتمادات الإدارية','Administrative Approvals',[
        '| موافق / Approved — غير موافق / Rejected | {{input.approval_decision}} | Approved / Rejected |',
      ]),
      blankSignatureRows(['توقيع الموظف مقدم الطلب / Employee / Applicant Signature','المدير المباشر او المسؤول / Direct Manager or Supervisor','إدارة الموارد البشرية / Hr manager']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.violation_notice',
    nameAr:'المخالفات والعقوبات',
    nameEn:'Violations & Disciplinary Actions',
    category:'disciplinary_notice',
    sourceFile:'نموذج المخالفات شركة ابو  مهل.docx',
    sourceHash:'6ea41613127abad8cd8b1626c3981f0685e3bd65e885565222f29c1fe068848b',
    sourceDownload:'/forms/violation-notice.docx',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,
      input('violation_date','تاريخ المخالفة','Date of violation','date',{required:true}),
      input('notice_date','تاريخ تحرير المخالفة واشعار الموظف','Date of Violation Enforcement and Notification','date',{required:true}),
      input('violation_details','تفاصيل المخالفة','Violation details','textarea',{required:true,maxLength:2500}),
      input('violation_type','نوع المخالفة (الموارد البشرية)','Type of violation (Human Resources)','textarea',{required:true,maxLength:1000}),
      input('approved_penalty','الجزاء المدخل بعد المراجعة','Penalty entered after review','textarea',{classification:'salary',maxLength:1000}),
    ],
    reviewNotesAr:'جدول الجزاءات (50%، يوم، يومان، ثلاثة أيام) منقول من نموذج الشركة المقدم للمراجعة فقط. التحقق من الواقعة واللائحة والإجراء والجزاء المحدد يبقى على عاتق الشركة. هذا النموذج لا يقر لائحة ولا ينشئ حسماً أو مديونية أو قراراً آلياً.',
    reviewNotesEn:'The 50%, one-day, two-day and three-day escalation is retained from the company form supplied for review. Verifying the incident, the regulation, the procedure and the chosen action remains the company’s responsibility. This template approves no policy and posts no deduction, debt or automatic decision.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{employee.display_name}} | Employee name |',
        '| رقم الهوية / الرقم الوظيفي | {{employee.iqama_number}} / {{employee.number}} | ID number |',
        '| الإدارة أو القسم | {{input.department_reference}} | department |',
        '| تاريخ المخالفة | {{input.violation_date}} | Date of violation |',
        '| تاريخ تحرير المخالفة واشعار الموظف | {{input.notice_date}} | Date of Violation Enforcement and Notification |',
      ]),
      '## تفاصيل المخالفة / Violation details',
      '{{input.violation_details}}',
      '## الموارد البشرية — نوع المخالفة / Human Recourses — Type of Violation',
      '{{input.violation_type}}',
      'واستناداً الى لائحة العمل والجزاءات الداخلية المعتمدة لدى {{company.name_ar}} تقرر اتخاذ الإجراء التالي وتنفيذه.',
      table([
        '| الجزاء للمرة 1 / First | الجزاء للمرة 2 / Second | الجزاء للمرة 3 / Third | الجزاء للمرة 4 / Fourth |',
        '| 50% | يوم / 1 Day | يومان / 2 Days | 3 أيام / 3 Days |',
      ]),
      '## الجزاء المعتمد / Approved penalty',
      '{{input.approved_penalty}}',
      blankSignatureRows(['توقيع الموظف / Employee','توقيع المدير المباشر / direct manager','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.job_tasks',
    nameAr:'المهام الوظيفية',
    nameEn:'Job Tasks',
    category:'job_tasks',
    sourceFile:'نموذج المهام الوظيفية.docx',
    sourceHash:'c3cad28955c9c308304e3fb8051a0991e30935a0363e8b62f94fcdf4b61a83f8',
    sourceDownload:'/forms/job-tasks.docx',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,
      input('job_objective','الهدف الوظيفي','Job objective','textarea',{required:true,maxLength:2000}),
      input('responsibilities','المهام والمسؤوليات','Tasks and responsibilities','textarea',{required:true,maxLength:6000}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم بعد إزالة بيانات الموظف المذكور فيه. راجع الهدف والمهام مع وصف الوظيفة المعتمد قبل الإصدار، والتوقيعات مساحات للاعتماد اليدوي.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner with the named employee’s details removed. Review the objective and duties against the approved job description before issue; signature spaces are for manual execution.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{employee.display_name}} | Employee name |',
        '| رقم الهوية / الرقم الوظيفي | {{employee.iqama_number}} / {{employee.number}} | ID number |',
        '| المسمى الوظيفي | {{input.job_title_reference}} | Job title |',
        '| الإدارة أو القسم | {{input.department_reference}} | department |',
        '| تاريخ المباشرة | {{employee.join_date}} | Date of violation |',
      ]),
      '## الهدف الوظيفي / Job objective',
      '{{input.job_objective}}',
      '## المهام والمسؤوليات / Tasks and responsibilities',
      '{{input.responsibilities}}',
      blankSignatureRows(['توقيع الموظف بالعلم / Employee Acknowledgment','إدارة الموارد البشرية / Human Resources']),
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
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,requestDate,
      input('amount_text','مبلغ السلفة رقماً وكتابةً','Requested advance amount in figures and words','text',{required:true,maxLength:300}),
      input('reason','السبب','Reason','textarea',{required:true,maxLength:1000}),
      input('repayment_plan','آلية السداد','Proposed repayment schedule','textarea',{required:true,maxLength:1000}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. توقيع هذا الطلب لا يصرف سلفة ولا ينشئ قيداً مالياً؛ الصرف والسداد لهما إجراءات منفصلة في النظام.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. Signing this request neither disburses an advance nor posts a financial entry; disbursement and repayment have separate workflows in the system.',
    content:[
      section('بيانات الموظف','Employee Information',[
        '| اسم الموظف | {{employee.display_name}} | Employee Name |',
        '| رقم الهوية / الرقم الوظيفي | {{employee.iqama_number}} / {{employee.number}} | Employee ID |',
        '| المسمى الوظيفي | {{input.job_title_reference}} | Job Title |',
        '| القسم او الإدارة | {{input.department_reference}} | Department |',
        '| تاريخ طلب السلفة | {{input.request_date}} | Receipt Date |',
      ]),
      section('تفاصيل السلفة','Advance Details',[
        '| مبلغ السلفة رقماً وكتابةً | {{input.amount_text}} | Requested Advance Amount |',
        '| السبب | {{input.reason}} | Reason |',
        '| آلية السداد | {{input.repayment_plan}} | Proposed Repayment Schedule |',
      ]),
      '## الإقرار والتعهد',
      'أقر أنا الموظف المذكور أعلاه بكامل أهليتي المعتبرة شرعاً وقانوناً، باستلامي مبلغ السلفة المشار إليه حال الموافقة عليه، و الالتزام بالسداد كامل او أجزاء من السلفة في المواعيد المحتسبة عبر الاقتطاع الشهري المباشر من راتبي الإجمالي وفق سياسة الشركة المتبعة في حال انتهاء أو إنهاء خدمتي لأي سبب من الأسباب قبل استيفاء كامل مبلغ السلفة، فإنني لا اعترض عن خصم واقتطاع باقي رصيد السلفة أي مبالغ أو مستحقات مالية قائمة لي لدى الشركة (بما فيها: راتب الخدمة الأخير، بدل الإجازات، مكافأة نهاية الخدمة، أو أي مكافآت وتعويضات أخرى، عمولات) في حال عدم كفاية المستحقات لتغطية المتبقي من السلفة، ألتزم بدفع الفارق فوراً وبدون أي تأخير، وللشركة الحق في اتخاذ الإجراءات النظامية والقانونية المكفولة لإلزامي بالسداد.',
      'I, the undersigned, being of full legal capacity, hereby acknowledge that upon approval, I shall receive the designated loan amount and commit to fully or partially repaying it on the scheduled due dates via direct monthly deductions from my total salary, in accordance with the established company policy. In the event of the termination or expiration of my service for any reason whatsoever prior to the full settlement of the loan, I irrevocably consent to the deduction and set-off of the remaining loan balance from any funds or financial entitlements due to me from the Company (including, but not limited to, the final salary, leave encashment, end-of-service gratuity, commissions, or any other bonuses and compensations). Should my financial entitlements be insufficient to cover the outstanding balance, I undertake to pay the remaining difference immediately and without delay, and the Company reserves the right to pursue all guaranteed legal and regulatory measures to enforce full payment.',
      blankSignatureRows(['توقيع الموظف / Employee Signature','الإدارة المالية / Financial Administration','الإدارة العليا / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.absence_notice',
    nameAr:'اشعار تغيب عن العمل',
    nameEn:'Absence Notice',
    category:'absence_notice',
    sourceFile:'اشعار التغيب.docx',
    sourceHash:'4ec4823c4f842a0ea5793f8f4e9129ad013236eb7e1034f37960ece6b53e6505',
    sourceDownload:'/forms/absence-notice.docx',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,
      input('absence_from','تاريخ بداية التغيب','Absence from','date',{required:true}),
      input('absence_to','تاريخ نهاية التغيب','Absence to','date',{required:true}),
      input('notice_date','تاريخ اشعار الموظف','Date of notification','date',{required:true}),
    ],
    reviewNotesAr:'النموذج منقول من ملف الشركة المقدم. تسجيل التغيب لا ينشئ جزاءً ولا حسمياً تلقائياً؛ الإجراء المناسب يبقى قراراً بشرياً بعد سماع الإيضاح.',
    reviewNotesEn:'Transcribed from the company file supplied by the owner. Recording an absence creates no automatic penalty or deduction; the appropriate action remains a human decision after the employee’s explanation.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{employee.display_name}} | Employee name |',
        '| رقم الهوية / الرقم الوظيفي | {{employee.iqama_number}} / {{employee.number}} | ID number |',
        '| الإدارة أو القسم | {{input.department_reference}} | department |',
        '| تاريخ التغيب | {{input.absence_from}} — {{input.absence_to}} | Date of violation |',
        '| تاريخ اشعار الموظف | {{input.notice_date}} | Date of Violation Enforcement and Notification |',
      ]),
      '## اشعار تغيب عن العمل',
      'نفيدكم بأنه تم رصد تغيبكم عن العمل من تاريخ {{input.absence_from}} حتى تاريخ {{input.absence_to}} ، دون إشعار مسبق أو تقديم عذر مقبول، وذلك خلال فترة التجربة. وعليه، نأمل منكم مراجعة إفادة الموارد البشرية وتقديم ما لديكم من إيضاحات أو مستندات تثبت سبب الغياب، خلال مدة أقصاها (24 ساعة) من تاريخ استلام هذا الإشعار. وفي حال عدم تقديم عذر مقبول، فسيتم اتخاذ الإجراء المناسب وفقًا لنظام العمل السعودي ولائحة تنظيم العمل المعتمدة لدى الشركة، مع مراعاة الأحكام النظامية المتعلقة بفترة التجربة.',
      blankSignatureRows(['توقيع الموظف / Employee','توقيع المدير المباشر / direct manager','إدارة الموارد البشرية / HR Manager','المدير التنفيذي / CEO']),
    ].join('\n\n'),
  },
  {
    builtinKey:'abu_mahal.work_commencement',
    nameAr:'مباشرة عمل',
    nameEn:'Effective Date Notice',
    category:'work_commencement',
    sourceFile:'work-commencement.pdf',
    sourceHash:'778bf1aa3db5606cdd8111011d1bcbfed00c2b8be30fba48b3395d9af11ade16',
    financialEffect:'none',
    inputFields:[
      ...employeeReferences,
      input('national_address','العنوان الوطني المختصر','National address','text',{maxLength:300}),
      input('bank_account','رقم الحساب البنكي','Bank account number','text',{classification:'bank',maxLength:64}),
      input('commencement_type','بيانات مباشرة العمل','Work commencement details','dropdown',{required:true,options:[
        {value:'new',labelAr:'تعيين جديد / new Employee',labelEn:'New employee / تعيين جديد'},
        {value:'vacation',labelAr:'العودة من الاجازة / Joining After Vacation',labelEn:'Joining after vacation / العودة من الاجازة'},
      ]}),
    ],
    reviewNotesAr:'النموذج منقول من ملف PDF مقدم من الشركة بعد إزالة بيانات الموظف المذكور فيه. لا يحفظ الملف الأصلي الموقّع، والاعتماد يبقى يدوياً.',
    reviewNotesEn:'Transcribed from the PDF supplied by the company with the named employee’s details removed. The original signed file is not stored, and approval remains manual.',
    content:[
      section('بيانات الموظف','Employee Data',[
        '| اسم الموظف | {{employee.display_name}} | Employee Name |',
        '| رقم الهوية | {{employee.iqama_number}} | ID Number |',
        '| المسمى الوظيفي | {{input.job_title_reference}} | Job Title |',
        '| الرقم الوظيفي | {{employee.number}} | ID Number |',
        '| تاريخ المباشرة | {{employee.join_date}} | Joining date |',
        '| رقم الجوال | {{employee.phone}} | Phone number |',
        '| البريد الالكتروني | {{employee.email}} | E-mail |',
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

// Brings an installation that already holds an earlier transcription of these
// forms up to the current definitions. Only a draft that has never been issued,
// approved or archived is refreshed; anything the owner has moved forward is
// left alone. The previous content stays in the template's version history.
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
