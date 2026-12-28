import {attendanceImport} from './attendance-import.mjs';
import {advanceOpeningImport} from './advance-import.mjs';
import {installAttendanceShifts,manualAttendance,manualOverride} from './attendance-methods.mjs';
import {occupationByCode,occupationSource,occupationRetrievedAt} from './occupations.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillDocx } from './docx-fill.mjs';
import { docxFillValues } from './docx-values.mjs';
import { docxToPdf } from './word-pdf.mjs';
import { storeIssuedSheet } from './issued-sheet.mjs';
import { attendanceSummary, dailyLeaveAccrual, sickPayBands, validateDeductions, normalizeSaudiIban, moneyToHalalas } from './calculations.mjs';
import { holidayForDate, isRamadanDate, resolveHolidayDates, workingTimePolicy, overtimePolicy, normalizeLateTreatment, LATE_FULL_AFTER_GRACE, LATE_TREATMENTS, OVERTIME_DAILY_CAP_MINUTES } from './attendance-policy.mjs';
import { initZkteco } from './zkteco-client.mjs';
import { installCompanyTemplates, syncCompanyTemplates } from './company-templates.mjs';
import { getSetting, setSetting } from './db.mjs';
import { escapeTemplateValue } from './template-layout.mjs';
import { bankFileForPayroll, bankFileText } from './bank-file.mjs';
import { isTrashed, moveToTrash } from './trash.mjs';
import { violationFill, dailyWageHalala } from './penalty-schedule.mjs';
import { handleViolations } from './violations.mjs';
import { handleEosb, initializeEosbSchema } from './eosb.mjs';
import { handlePayslips, handlePayrollPayslips } from './payslips.mjs';
import { isManager, isEmployee } from './security.mjs';

export const collections = Object.freeze({branches:'branches',departments:'departments',jobs:'jobs',employees:'employees',customFields:'custom_fields',contracts:'contracts',documents:'documents',shifts:'shifts',shiftAssignments:'shift_assignments',attendance:'attendance',leave:'leave_records',leaveSettlements:'leave_settlements',advances:'advances',deductions:'deductions',shortages:'shortages',payroll:'payroll',templates:'templates',issued:'issued_documents',notifications:'notifications',policies:'policies',reminderRules:'reminder_rules',candidates:'candidates',candidateDocuments:'candidate_documents',vacancies:'vacancies',applications:'applications',applicationEvents:'application_events',interviews:'interviews',offers:'offers',holidays:'holidays',overtimeRequests:'overtime_requests',assets:'assets'});
const employeeCollections=new Set(['contracts','attendance','shiftAssignments','leave','leaveSettlements','advances','deductions','issued','overtimeRequests']);
const hasEmployee=new Set([...employeeCollections,'documents','notifications','assets']);
const protectedCollections=new Set(['issued','notifications','imports']);
const financial=new Set(['advances','deductions','shortages','payroll','leaveSettlements']);
// Applicant records are the only rows with a hard deletion clock. The owner keeps
// candidate files for 90 days and no longer, so the cutoff is stamped on create
// and a later purge job can select on it without parsing JSON.
const candidateRetentionDays=90;
const applicationStages=['applied','screening','shortlisted','interview','offer','hired','rejected','withdrawn'];
const applicationDecisions=['pending','advance','reject','hold','hire'];
const interviewResults=['pending','passed','failed','no_show','cancelled'];
const offerStatuses=['draft','sent','accepted','declined','withdrawn','hired','expired'];
const lookupColumns={candidateDocuments:[['candidate_id','candidateId'],['kind','kind'],['sha256','sha256'],['page_count','pageCount'],['parse_status','parseStatus']],applications:[['candidate_id','candidateId'],['vacancy_id','vacancyId'],['stage','stage'],['decision','decision'],['score','score']],applicationEvents:[['application_id','applicationId'],['kind','kind'],['at','at']],interviews:[['application_id','applicationId'],['scheduled_at','scheduledAt'],['result','result']],offers:[['application_id','applicationId']]};
const isAdmin=user=>['admin','administrator','Administrator'].includes(user.role);
const moneyKeys=['basicSalaryHalala','allowancesHalala','amountHalala','expectedHalala','countedHalala','disbursedHalala','repaidHalala','outstandingHalala','installmentHalala','purchasePriceHalala'];
export function fail(message,status=400,code='VALIDATION'){throw Object.assign(new Error(message),{status,code});}
const stamp=()=>new Date().toISOString();
const dateOnly=(value=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
const asDate=s=>new Date(`${s}T00:00:00Z`);
const daysBetween=(a,b)=>Math.round((asDate(b)-asDate(a))/86400000);
const addDays=(date,days)=>new Date(+asDate(date)+days*86400000).toISOString().slice(0,10);
export function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(+asDate(value))&&asDate(value).toISOString().slice(0,10)===value;}
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function unpack(row){if(!row)return null;return {...JSON.parse(row.data),id:row.id,version:row.version,createdAt:row.created_at,updatedAt:row.updated_at};}
export function listRecords(db,collection){const table=collections[collection];if(!table)fail('Unknown collection',404);return db.prepare(`SELECT r.* FROM ${table} r WHERE NOT EXISTS(SELECT 1 FROM trash_items t WHERE t.collection=? AND t.record_id=r.id) ORDER BY r.created_at DESC,r.id`).all(collection).map(unpack);}
export function getRecord(db,collection,id){const table=collections[collection];if(!table)fail('Unknown collection',404);if(typeof id!=='string'||!id||isTrashed(db,collection,id))return null;return unpack(db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id));}
const required=(value,label)=>{if(value===undefined||value===null||String(value).trim()==='')fail(`${label} مطلوب / is required`);};
const keyValue=(db,key,fallback=null)=>{const row=db.prepare('SELECT value FROM settings WHERE key=?').get(key);try{return row?JSON.parse(row.value):fallback;}catch{return fallback;}};
function aliases(data){const d={...data};for(const k of moneyKeys){const plural=`${k}s`;if(d[k]===undefined&&d[plural]!==undefined)d[k]=d[plural];}if(d.content===undefined&&d.body!==undefined)d.content=d.body;return d;}
function auditEvent(audit,action,entity,recordId,before,after,reason){if(audit)audit({action,entity,recordId,before,after,reason});}
function scopeAllowed(user,record,db){if(record.recipientId&&record.recipientId!==user.id&&user.id!=='system')return false;if(isAdmin(user))return true;if(isEmployee(user))return record.employeeId===user.employeeId||record.id===user.employeeId;const branches=user.branches||[];if(!branches.length)return true;let branchId=record.branchId;if(!branchId&&record.employeeId)branchId=getRecord(db,'employees',record.employeeId)?.branchId;return !branchId||branches.includes(branchId);}
function employeeRequired(db,data){required(data.employeeId,'الموظف / Employee');if(!getRecord(db,'employees',data.employeeId))fail('الموظف غير موجود / Employee does not exist',404);}
function safeMoney(data){for(const k of moneyKeys)if(data[k]!==undefined&&data[k]!==null){if(typeof data[k]==='string'&&/^\d+$/.test(data[k]))data[k]=Number(data[k]);if(!Number.isSafeInteger(data[k])||data[k]<0||data[k]>100_000_000_000)fail(`${k}: يجب استخدام هللات صحيحة موجبة / must be nonnegative integer halalas`);}}
function validatedAttendanceSummary(input){try{return attendanceSummary(input);}catch(error){fail(`بيانات حضور غير صالحة / Invalid attendance: ${error.message}`);}}
const templateInputTypes=new Set(['text','textarea','date','time','number','money','boolean','dropdown']);
const templateInputClassifications=new Set(['general','salary','identity','bank','medical','attachments']);
function templateInputFields(fields=[]){
  if(!Array.isArray(fields)||fields.length>60)fail('Template input fields must be an array of at most 60 fields');
  const keys=new Set();return fields.map(field=>{
    if(!field||typeof field!=='object'||Array.isArray(field))fail('Invalid template input field');
    const {key,type}=field;if(typeof key!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(key)||keys.has(key))fail('Template input keys must be unique lowercase letters, digits and underscore');keys.add(key);
    if(!templateInputTypes.has(type))fail('Unsupported template input type');
    const classification=field.classification==='health'?'medical':field.classification||'general';if(!templateInputClassifications.has(classification))fail('Invalid template input classification');
    const labelAr=field.labelAr==null?'':field.labelAr,labelEn=field.labelEn==null?'':field.labelEn;if([labelAr,labelEn].some(label=>typeof label!=='string'||label.length>200)||!String(labelAr||labelEn).trim())fail('Template inputs need a label of at most 200 characters');
    if(field.required!==undefined&&typeof field.required!=='boolean')fail('Template input required must be boolean');
    const normalized={key,type,labelAr,labelEn,classification,required:field.required===true};
    // Read-only, derived and hidden fields are computed or filled by the server,
    // so their flags must survive an edit of the wording.
    if(field.readOnly===true)normalized.readOnly=true;
    if(typeof field.derived==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(field.derived))normalized.derived=field.derived;
    if(field.hidden===true)normalized.hidden=true;
    // A branch list is read from live records, so the template only names the source.
    if(field.source==='branches')normalized.source='branches';
    if(field.defaultVariable!==undefined){if(type!=='text'||!['employee.department','employee.job_title','employee.salary'].includes(field.defaultVariable))fail('Only permitted employee department/job/salary text defaults are supported');normalized.defaultVariable=field.defaultVariable;}
    if(['text','textarea'].includes(type)){const maxLength=field.maxLength??(type==='textarea'?5000:500);if(!Number.isInteger(maxLength)||maxLength<1||maxLength>10000)fail('Template input maximum length must be from 1 to 10000');normalized.maxLength=maxLength;}
    if(['number','money'].includes(type)){for(const bound of ['min','max'])if(field[bound]!==undefined){if(typeof field[bound]!=='number'||!Number.isFinite(field[bound])||type==='money'&&!Number.isSafeInteger(field[bound]))fail('Invalid template input numeric bound');normalized[bound]=field[bound];}if(normalized.min!==undefined&&normalized.max!==undefined&&normalized.min>normalized.max)fail('Invalid template input bounds');}
    if(type==='dropdown'){
      if(!Array.isArray(field.options)||!field.options.length||field.options.length>100)fail('Dropdown inputs need from 1 to 100 options');const optionKeys=new Set();normalized.options=field.options.map(option=>{
        if(typeof option==='string')option={value:option,labelAr:option,labelEn:option};
        if(!option||typeof option!=='object'||Array.isArray(option)||typeof option.value!=='string'||!option.value||option.value.length>200||optionKeys.has(option.value))fail('Dropdown option values must be unique nonempty text');
        optionKeys.add(option.value);const ar=option.labelAr??option.value,en=option.labelEn??option.value;if([ar,en].some(label=>typeof label!=='string'||label.length>200))fail('Invalid dropdown option label');return {value:option.value,labelAr:ar,labelEn:en};
      });
    }
    return normalized;
  });
}
function templateLetterhead(value){
  if(!value||typeof value!=='object'||Array.isArray(value))fail('Invalid template letterhead');const allowed=new Set(['nameAr','nameEn','commercialRegistration','addressAr','addressEn','email','logo']);const result={};for(const [key,text]of Object.entries(value)){if(!allowed.has(key)||typeof text!=='string'||text.length>500)fail('Invalid template letterhead field');if(key==='logo'&&text&&!/^\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\.(png|jpe?g|svg|webp)$/.test(text))fail('Template logo must be a local image path');result[key]=text;}return result;
}
export function validateTemplateInputs(template,inputs={},defaults={}){
  if(!inputs||typeof inputs!=='object'||Array.isArray(inputs))fail('Template inputs must be an object');
  const fields=templateInputFields(template.inputFields||[]),keys=new Set(fields.map(field=>field.key));for(const key of Object.keys(inputs))if(!keys.has(key))fail('Unknown template input: '+key);
  const values={},resolvedInputs={},formatted={},missing=[],permissions=new Set();
  for(const field of fields){
    const supplied=Object.hasOwn(inputs,field.key),value=supplied?inputs[field.key]:field.defaultVariable?defaults[field.defaultVariable]:undefined,blank=value===undefined||value===null||typeof value==='string'&&!value.trim();
    if(blank){if(supplied&&value!==undefined)values[field.key]=value;if(field.required)missing.push('input.'+field.key);formatted[field.key]='';continue;}
    const label=field.labelAr||field.labelEn||field.key;let output=value;
    switch(field.type){
      case 'text':case 'textarea':if(typeof value!=='string'||value.length>field.maxLength||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value))fail(`${label}: Enter text up to ${field.maxLength} characters / أدخل نصاً ضمن الحد المسموح`);break;
      case 'date':if(!validDate(value))fail(`${label}: Use YYYY-MM-DD / استخدم تاريخاً ميلادياً صريحاً`);break;
      case 'time':if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))fail(`${label}: Use HH:mm / استخدم وقتاً صحيحاً`);break;
      case 'number':if(typeof value!=='number'||!Number.isFinite(value))fail(`${label}: A finite number is required / يلزم رقم صحيح`);break;
      case 'money':if(!Number.isSafeInteger(value)||Math.abs(value)>100_000_000_000)fail(`${label}: Money must use exact integer halalas / استخدم هللات صحيحة`);output=(value/100).toFixed(2);break;
      case 'boolean':if(typeof value!=='boolean')fail(`${label}: A boolean value is required / يلزم نعم أو لا`);output=template.language==='en'?(value?'Yes':'No'):(value?'نعم':'لا');break;
      case 'dropdown':{const option=field.options.find(option=>option.value===value);if(!option)fail(`${label}: Select a valid option / اختر قيمة معتمدة`);output=template.language==='en'?option.labelEn:option.labelAr;break;}
    }
    if(['number','money'].includes(field.type)&&(field.min!==undefined&&value<field.min||field.max!==undefined&&value>field.max))fail(`${label}: Value is outside the allowed range / القيمة خارج النطاق المسموح`);
    if(supplied)values[field.key]=value;resolvedInputs[field.key]=value;formatted[field.key]=String(output);if(field.classification!=='general')permissions.add(field.classification);
  }
  return {values,resolvedInputs,formatted,missing,permissions:[...permissions],fields};
}
function validateCustomValues(db,data){const values=data.customValues||{};for(const f of listRecords(db,'customFields').filter(x=>x.status!=='archived')){const value=values[f.key];if(f.required&&(value===undefined||value===null||value===''))fail(`${f.labelAr||f.labelEn||f.key}: مطلوب / required`);if(value===undefined||value===null||value==='')continue;switch(f.type){case 'date':if(!validDate(value))fail(`${f.key}: تاريخ غير صالح / Invalid date`);break;case 'number':if(typeof value!=='number'||!Number.isFinite(value))fail(`${f.key}: رقم غير صالح / Invalid number`);break;case 'money':if(!Number.isSafeInteger(value))fail(`${f.key}: هللات صحيحة مطلوبة / Integer halalas required`);break;case 'boolean':case 'yes/no':if(typeof value!=='boolean')fail(`${f.key}: Boolean required`);break;case 'dropdown':if(!(f.options||[]).map(x=>typeof x==='object'?x.value:x).includes(value))fail(`${f.key}: خيار غير صالح / Invalid option`);break;case 'multi-select':if(!Array.isArray(value)||value.some(x=>!(f.options||[]).map(y=>typeof y==='object'?y.value:y).includes(x)))fail(`${f.key}: خيارات غير صالحة / Invalid options`);break;default:if(typeof value!=='string'&&typeof value!=='object')fail(`${f.key}: نص مطلوب / Text required`);}if(f.maxLength&&String(value).length>f.maxLength)fail(`${f.key}: Too long`);}}
 function normalize(db,collection,input,old=null){let d=aliases(input);delete d.id;delete d.version;delete d.createdAt;delete d.updatedAt;safeMoney(d);if(employeeCollections.has(collection))employeeRequired(db,d);if(d.employeeId&&!getRecord(db,'employees',d.employeeId))fail('Employee not found',404);for(const k of ['joinDate','endDate','startDate','workDate','expiryDate','iqamaExpiry','passportExpiry','effectiveDate','effectiveFrom','effectiveTo','dateOfBirth','requestDate'])if(d[k]!==undefined&&d[k]!==null&&d[k]!==''&&!validDate(d[k]))fail(`${k}: استخدم YYYY-MM-DD / Use an explicit Gregorian ISO date`);if(d.startDate&&d.endDate&&d.endDate<d.startDate)fail('تاريخ النهاية قبل البداية / End date precedes start date');if(d.effectiveFrom&&d.effectiveTo&&d.effectiveTo<d.effectiveFrom)fail('تاريخ انتهاء سريان الوردية قبل بدايته / Shift effective end precedes effective start');
switch(collection){
case 'jobs':if(d.occupationCode){const official=occupationByCode(d.occupationCode);if(!official||official.nameAr!==d.nameAr)fail('اختر المسمى المطابق للرمز من دليل الوزارة / Choose the matching official occupation');d.occupationCode=official.code;d.occupationGroup=official.group;d.occupationSource=occupationSource;d.occupationRetrievedAt=occupationRetrievedAt;}case 'branches':case 'departments':required(d.nameAr||d.nameEn,'الاسم / Name');d.status??='active';break;
case 'employees':if(d.number==null||String(d.number).trim()==='')delete d.number;required(d.nameAr||d.nameEn,'اسم الموظف / Employee name');if(d.ramadanReducedHours!==undefined)d.ramadanReducedHours=d.ramadanReducedHours===true;if(d.branchId&&!getRecord(db,'branches',d.branchId))fail('Invalid branch');if(d.departmentId&&!getRecord(db,'departments',d.departmentId))fail('Invalid department');if(d.jobTitleId&&!getRecord(db,'jobs',d.jobTitleId))fail('Invalid job title');if(d.managerId){const manager=getRecord(db,'employees',d.managerId);if(!manager)fail('Invalid manager / مدير غير صالح',404);if(old&&old.id===d.managerId)fail('An employee cannot be their own manager / لا يمكن أن يكون الموظف مديره نفسه');const seen=new Set();let cur=manager;while(cur){if((old&&cur.id===old.id)||seen.has(cur.id))fail('Circular reporting line / تسلسل إداري دائري');seen.add(cur.id);cur=cur.managerId?getRecord(db,'employees',cur.managerId):null;}}d.status??='active';d.customValues??={};validateCustomValues(db,d);if(d.iqamaNumber&&!/^\d{10}$/.test(d.iqamaNumber))fail('رقم الهوية يجب أن يتكون من 10 أرقام / Identity number must contain 10 digits');if(d.iban!=null){d.iban=normalizeSaudiIban(d.iban);if(d.iban&&!/^SA\d{22}$/.test(d.iban))fail('IBAN سعودي غير صالح / Invalid Saudi IBAN');if(!d.iban)delete d.iban;}if(d.workerBadge!==undefined&&!['none','new','branch_supervisor','new_branch_supervisor'].includes(d.workerBadge))fail('شارة الموظف غير صالحة / Invalid employee badge');break;
case 'assets':required(d.name,'اسم الأصل / Asset name');if(d.assetType&&!['laptop','vehicle','equipment','other'].includes(d.assetType))fail('Invalid asset type / نوع الأصل غير صالح');if(d.status&&!['available','assigned','maintenance','disposed'].includes(d.status))fail('Invalid asset status / حالة الأصل غير صالحة');if(d.purchaseDate&&!validDate(d.purchaseDate))fail('purchaseDate: استخدم YYYY-MM-DD / Use YYYY-MM-DD');d.status??='available';break;
case 'customFields':required(d.key,'المفتاح / Key');if(!/^[a-z][a-z0-9_]{1,63}$/.test(d.key))fail('Stable key must use lowercase letters, digits and underscore');required(d.labelAr||d.labelEn,'Field label');if(!['text','multiline','number','money','date','boolean','yes/no','dropdown','multi-select','attachment'].includes(d.type))fail('Unsupported custom field type');if(old&&(d.key!==old.key||d.type!==old.type))fail('لا يمكن تغيير المفتاح أو النوع؛ أنشئ ترحيلاً صريحاً / Stable key/type cannot be changed',409);d.status??='active';d.classification??='general';break;
case 'contracts':required(d.startDate,'تاريخ البداية / Start date');d.type??='fixed';if(d.type!=='indefinite')required(d.endDate,'تاريخ نهاية العقد / Contract end');if(d.noticeDays!==undefined&&d.noticeDays!==null){if(!Number.isInteger(d.noticeDays)||d.noticeDays<0||d.noticeDays>730)fail('Contract notice days must be an explicit integer from 0 to 730');d.noticeBasis='contract_term_requires_review';}d.status??='active';break;
case 'documents':required(d.name||d.nameAr||d.type,'نوع المستند / Document name');d.status??='active';break;
case 'shifts':d.attendanceMethod??='fingerprint';if(!['fingerprint','whatsapp'].includes(d.attendanceMethod))fail('Invalid attendance method');required(d.nameAr||d.nameEn,'اسم الوردية / Shift name');{const windows=shiftWindows(d);d.startTime??=windows[0].start;d.endTime??=windows.at(-1).end;}d.graceMinutes??=0;if(!Number.isInteger(d.graceMinutes)||d.graceMinutes<0||d.graceMinutes>120)fail('Invalid grace period');try{d.lateTreatment=normalizeLateTreatment(d.lateTreatment);}catch(error){fail(error.message);}d.earlyToleranceMinutes??=0;if(!Number.isInteger(d.earlyToleranceMinutes)||d.earlyToleranceMinutes<0||d.earlyToleranceMinutes>120)fail('Invalid early leave tolerance');d.weekendDays??=[5];if(!Array.isArray(d.weekendDays)||d.weekendDays.length>7||d.weekendDays.some(day=>!Number.isInteger(day)||day<0||day>6))fail('Weekend days must be weekday numbers 0–6');d.weekendDays=[...new Set(d.weekendDays)].sort();d.status??='active';break;
case 'shiftAssignments':required(d.shiftId,'الوردية / Shift');if(!getRecord(db,'shifts',d.shiftId))fail('Shift does not exist',404);required(d.startDate,'بداية التكليف / Assignment start');d.weekdays??=[0,1,2,3,4,5,6];if(!Array.isArray(d.weekdays)||!d.weekdays.length||d.weekdays.some(x=>!Number.isInteger(x)||x<0||x>6))fail('Weekdays must contain Sunday=0 through Saturday=6');d.weekdays=[...new Set(d.weekdays)].sort();d.rotationWeeks??=1;d.rotationOffset??=0;if(!Number.isInteger(d.rotationWeeks)||d.rotationWeeks<1||d.rotationWeeks>8||!Number.isInteger(d.rotationOffset)||d.rotationOffset<0||d.rotationOffset>=d.rotationWeeks)fail('Rotation must use a 1–8 week cycle and a valid zero-based offset');d.rotationAnchorDate??=d.startDate;if(!validDate(d.rotationAnchorDate)||d.rotationAnchorDate>d.startDate)fail('Rotation anchor must be a valid date on/before assignment start');d.status??='active';d.shiftSnapshot=old?.shiftId===d.shiftId&&old.shiftSnapshot?old.shiftSnapshot:snapshotShift(getRecord(db,'shifts',d.shiftId));if(old&&['shiftId','startDate','endDate','weekdays','rotationWeeks','rotationOffset'].some(k=>JSON.stringify(d[k])!==JSON.stringify(old[k])))required(d.reason,'سبب تغيير الجدول / Schedule change reason');if(d.status==='active')validateAssignmentConflict(db,d,old?.id);break;
case 'holidays':required(d.nameAr||d.nameEn,'اسم العطلة / Holiday name');{const calendar=d.calendar??'gregorian';const resolved=resolveHolidayDates({startDate:d.startDate,endDate:d.endDate,calendar});Object.assign(d,resolved);}if(d.branchId&&!getRecord(db,'branches',d.branchId))fail('Invalid branch',404);d.paid=d.paid!==false;d.status??='active';break;
case 'overtimeRequests':required(d.workDate,'تاريخ العمل / Work date');{const minutes=Number(d.plannedMinutes);if(!Number.isInteger(minutes)||minutes<1||minutes>720)fail('Planned overtime minutes must be a whole number from 1 to 720 / دقائق العمل الإضافي يجب أن تكون عدداً صحيحاً من 1 إلى 720');d.plannedMinutes=minutes;}d.status??='pending';if(!old&&d.status!=='pending')fail('Use the approval action',409);d.dailyCapMinutes=OVERTIME_DAILY_CAP_MINUTES;break;
case 'reminderRules':required(d.nameAr||d.nameEn,'اسم قاعدة التذكير / Reminder rule name');d.thresholds??=[90,60,30,14,7,1,0];if(!Array.isArray(d.thresholds)||!d.thresholds.length||d.thresholds.length>20||d.thresholds.some(t=>!Number.isInteger(t)||t<0||t>730))fail('Reminder thresholds must be 0–730 whole days');d.thresholds=[...new Set(d.thresholds)].sort((a,b)=>b-a);d.documentTypes??=['contract','contract_notice','iqama','passport','work_permit','health_certificate','document','custom','interview'];if(!Array.isArray(d.documentTypes)||!d.documentTypes.length||d.documentTypes.some(t=>!['contract','contract_notice','iqama','passport','work_permit','health_certificate','document','custom','interview'].includes(t)))fail('Unknown reminder document type');d.customFieldKeys??=[];if(!Array.isArray(d.customFieldKeys)||d.customFieldKeys.some(k=>!listRecords(db,'customFields').some(f=>f.key===k&&f.type==='date'&&f.sourceReferenceOnly!==true)))fail('Reminder keys must refer to operational date fields; source references cannot trigger reminders / الحقول المرجعية لا تنشئ تذكيرات');d.recipientIds??=[];if(!Array.isArray(d.recipientIds)||d.recipientIds.some(id=>typeof id!=='string'||!db.prepare("SELECT id FROM users WHERE id=? AND role='administrator' AND active=1").get(id)))fail('Reminder recipients must be active administrators');d.channels=['inapp'];d.administrativeDefault=true;d.status??='active';break;
case 'attendance':required(d.workDate,'تاريخ العمل / Work date');{const shift=d.shiftId?getRecord(db,'shifts',d.shiftId):null;if(d.shiftId&&!shift)fail('Selected shift not found',404);const method=old?.scheduleSnapshot?.attendanceMethod||shift?.attendanceMethod||'fingerprint';if(d.manualStatus&&!['absent','present','excused'].includes(String(d.manualStatus)))fail('Choose a manual attendance outcome / اختر نتيجة الحضور');d.attendanceMethod=method;d.hasConfirmedPresence=false;d.medicalReportAccepted=false;if(d.manualLateMinutes!==undefined&&d.manualLateMinutes!==null&&d.manualLateMinutes!==''){const late=Number(d.manualLateMinutes);if(!Number.isInteger(late)||late<0||late>1440)fail('أدخل دقائق تأخير صحيحة بين 0 و1440 / Enter whole late minutes from 0 to 1440');d.manualLateMinutes=late;}if(d.medicalReportNumber&&d.manualStatus!=='excused'&&d.medicalExcuse!==true)fail('رقم تقرير صحتي يتطلب عذراً طبياً / A Sehaty report number requires a medical excuse');if(d.medicalReportPending===true&&d.manualStatus!=='excused'&&d.medicalExcuse!==true)fail('تعليق تقرير صحتي يتطلب عذراً طبياً / A pending Sehaty report requires a medical excuse');if(d.manualStatus==='excused'||d.medicalExcuse===true){const reportNumber=String(d.medicalReportNumber||'').trim();if(reportNumber){if(!/^[A-Za-z0-9-]{4,40}$/.test(reportNumber))fail('أدخل رقم تقرير صحتي صحيحاً / Enter a valid Sehaty report number');d.medicalReportNumber=reportNumber;d.medicalReportProvider='sehaty';d.medicalReportDate=d.workDate;d.medicalReportReviewed=true;d.medicalReportAccepted=true;d.medicalEvidenceType='sehaty_reference';d.medicalReportPending=false;}else if(d.medicalReportPending===true){d.medicalReportAccepted=false;d.medicalReportProvider='sehaty';d.medicalEvidenceType='pending';}else{const medical=db.prepare('SELECT employee_id,mime,classification FROM files WHERE id=?').get(d.medicalReportFileId||'');if(!medical||isTrashed(db,'files',d.medicalReportFileId)||medical.employee_id!==d.employeeId||medical.mime!=='application/pdf'||medical.classification!=='medical')fail('أرفق تقرير صحتي بصيغة PDF خاصاً بهذا الموظف / Attach this employee’s private Sehaty PDF');if(d.medicalReportReviewed!==true||d.medicalReportProvider!=='sehaty'||d.medicalReportDate!==d.workDate)fail('راجع تقرير صحتي وتغطية يوم الغياب قبل قبول العذر / Review the Sehaty report and confirm coverage of the absence date');d.medicalReportAccepted=true;d.medicalEvidenceType='pdf';d.medicalReportPending=false;}}const sourceSegments=d.segments||shift?.segments;if(sourceSegments!=null&&(!Array.isArray(sourceSegments)||sourceSegments.some(s=>!s||typeof s!=='object'||Array.isArray(s))))fail('Attendance segments must be an array of scheduled time segments');if(!sourceSegments?.length&&(!(d.scheduledStart||shift?.startTime)||!(d.scheduledEnd||shift?.endTime)))fail('اختر وردية أو أدخل وقت بداية ونهاية الجزء / Select a shift or enter scheduled segment start and end times');const summary=validatedAttendanceSummary({...d,scheduledStart:d.scheduledStart||shift?.startTime,scheduledEnd:d.scheduledEnd||shift?.endTime,segments:sourceSegments,graceMinutes:d.graceMinutes??shift?.graceMinutes??0,lateTreatment:d.lateTreatment??shift?.lateTreatment??old?.scheduleSnapshot?.lateTreatment});const {segments:segmentSummaries,...totals}=summary;d={...d,...totals,segments:sourceSegments,segmentSummaries,scheduleSnapshot:old?.scheduleSnapshot||{shiftId:shift?.id,shiftVersion:shift?.version,attendanceMethod:method,graceMinutes:d.graceMinutes??shift?.graceMinutes??0,lateTreatment:normalizeLateTreatment(d.lateTreatment??shift?.lateTreatment),windows:shiftWindows({segments:sourceSegments,startTime:d.scheduledStart||shift?.startTime,endTime:d.scheduledEnd||shift?.endTime})},scheduledStart:d.scheduledStart||shift?.startTime,scheduledEnd:d.scheduledEnd||shift?.endTime,source:d.source||'manual',originalEvents:old?.originalEvents||{checkIn:d.checkIn,checkOut:d.checkOut,segments:sourceSegments,recordedAt:stamp()},corrections:old?.corrections||[]};Object.assign(d,manualAttendance(d)||{});Object.assign(d,manualOverride(d)||{});if(d.medicalReportAccepted)d.status='excused';if(old&&!d.deviceSyncRefresh){if(!d.manualStatus)required(d.reason,'سبب التصحيح / Correction reason');d.corrections=[...d.corrections,{before:{checkIn:old.checkIn,checkOut:old.checkOut,segments:old.segments},after:{checkIn:d.checkIn,checkOut:d.checkOut,segments:sourceSegments},reason:d.reason,at:stamp()}];}if(d.deviceSyncRefresh)delete d.deviceSyncRefresh;}break;
case 'leave':required(d.type,'نوع الإجازة / Leave type');required(d.startDate,'بداية الإجازة / Leave start');required(d.endDate,'نهاية الإجازة / Leave end');if(!['annual','sick','other'].includes(d.type))d.type=String(d.type);d.days=daysBetween(d.startDate,d.endDate)+1;if(d.days>366)fail('Leave request exceeds 366 days');d.countingBasis='calendar_days';d.status??='pending';if(!old&&['approved','completed'].includes(d.status))fail('Use the approval action');break;
case 'leaveSettlements':required(d.asOf,'تاريخ التسوية / Settlement date');{const days=Number(d.days);if(!Number.isInteger(days)||days<1||days>366)fail('Settlement days must be a whole number from 1 to 366 / أيام التسوية يجب أن تكون عدداً صحيحاً من 1 إلى 366');if(old&&days!==old.days)fail('Settled days cannot change; reverse and create a new settlement / لا يمكن تغيير الأيام المسوّاة؛ اعكسها وأنشئ تسوية جديدة',409);d.days=days;}d.status??='pending_review';if(!old&&d.status!=='pending_review')fail('Use the settlement workflow / استخدم سير عمل التسوية',409);{const employee=getRecord(db,'employees',d.employeeId);d.dailyWageHalala=dailyWageHalala(employee||{});d.amountHalala=d.days*d.dailyWageHalala;}d.reviewRequired=true;break;
case 'advances':required(d.amountHalala,'قيمة السلفة / Advance amount');if(d.amountHalala<=0)fail('Advance must be positive');d.status??='draft';if(!old){d.disbursedHalala=0;d.repaidHalala=0;d.outstandingHalala=0;d.transactions=[];d.installments=[];d.rescheduleHistory=[];d.scheduleNeedsReview=false;if(d.status!=='draft'&&d.status!=='pending')fail('Use advance approval/disbursement workflow');}break;
case 'deductions':required(d.amountHalala,'قيمة الحسم / Deduction amount');required(d.category,'فئة الحسم / Deduction category');required(d.period,'شهر الرواتب / Payroll month');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.period))fail('Payroll period must be YYYY-MM');d.status??='draft';if(!old&&d.status!=='draft'&&d.status!=='review')fail('Use the approval/posting action');break;
case 'shortages':required(d.businessDate||d.workDate,'تاريخ العمل / Business date');if(!validDate(d.businessDate||d.workDate))fail('Invalid business date');required(d.expectedHalala,'المبلغ المتوقع / Expected cash');required(d.countedHalala,'المبلغ المعدود / Counted cash');d.varianceHalala=d.countedHalala-d.expectedHalala;d.shortageHalala=Math.max(0,-d.varianceHalala);d.overageHalala=Math.max(0,d.varianceHalala);d.status??='reported';d.employeeIds??=[];for(const id of d.employeeIds)if(!getRecord(db,'employees',id))fail('Invalid allocated employee');if(!old&&d.status!=='reported')fail('New cash case must be reported');d.employeeLiabilityHalala=old?.employeeLiabilityHalala||0;break;
case 'payroll':required(d.period,'شهر الرواتب / Payroll month');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.period))fail('Payroll period must be YYYY-MM');d.status??='draft';if(!old&&d.status!=='draft')fail('New payroll must be draft');if(!old&&['lines','totals','snapshot','financialRulesVerified','calculatedAt','warnings'].some(k=>d[k]!==undefined))fail('Payroll calculated fields must be produced by the server calculation workflow',409);break;
case 'templates':required(d.nameAr||d.nameEn,'اسم النموذج / Template name');required(d.content,'محتوى النموذج / Template content');if(String(d.content).length>100000)fail('Template too large');d.inputFields=templateInputFields(d.inputFields||[]);if(d.layoutProfile!=null&&!['default','company_form_v1'].includes(d.layoutProfile))fail('Unsupported template layout profile');if(d.sourceLetterhead!==undefined)d.sourceLetterhead=templateLetterhead(d.sourceLetterhead);d.status??='draft';if(!old&&d.status!=='draft')fail('Create draft wording, then approve it through the review action',409);if(old&&['content','inputFields','layoutProfile','sourceLetterhead','language','nameAr','nameEn'].some(key=>JSON.stringify(d[key])!==JSON.stringify(old[key]))){d.status='draft';d.requiresReview=true;}if(d.printSource!=null&&!['word','content'].includes(d.printSource))fail('Unsupported print source');d.printSource=['word','content'].includes(d.printSource)?d.printSource:(old?.printSource||(d.wordTemplate?'word':'content'));d.language??='ar';d.templateVersion=(old?.templateVersion||0)+1;break;
case 'policies':required(d.nameAr||d.nameEn,'اسم السياسة / Policy name');required(d.effectiveDate,'تاريخ السريان / Effective date');d.financialRulesVerified=false;d.reviewStatus='requires_qualified_review';d.status??='draft';break;
case 'candidates':required(d.nameAr||d.nameEn,'اسم المرشح / Candidate name');if(d.email){const email=String(d.email).trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))fail('بريد إلكتروني غير صالح / Invalid email address');d.email=email;}if(d.phone)d.phone=String(d.phone).replace(/[\s()\-.]/g,'');if(d.totalYears!==undefined&&d.totalYears!==null&&d.totalYears!==''){const years=Number(d.totalYears);if(!Number.isFinite(years)||years<0||years>60)fail('سنوات الخبرة يجب أن تكون رقماً بين 0 و60 / Total experience must be a number from 0 to 60');d.totalYears=years;}else delete d.totalYears;d.status??='active';d.retentionDays=candidateRetentionDays;d.purgeAfter=old?.purgeAfter||addDays(dateOnly(),candidateRetentionDays);break;
case 'vacancies':required(d.titleAr||d.titleEn,'المسمى المطلوب / Vacancy title');if(d.jobId&&!getRecord(db,'jobs',d.jobId))fail('المسمى الوظيفي غير موجود / Job title not found',404);if(d.branchId&&!getRecord(db,'branches',d.branchId))fail('الفرع غير موجود / Branch not found',404);if(d.departmentId&&!getRecord(db,'departments',d.departmentId))fail('القسم غير موجود / Department not found',404);for(const key of ['mustHave','niceToHave'])d[key]=Array.isArray(d[key])?d[key].map(v=>String(v).trim()).filter(Boolean).slice(0,50):[];if(d.minYears!==undefined&&d.minYears!==null&&d.minYears!==''){if(!Number.isInteger(Number(d.minYears))||Number(d.minYears)<0||Number(d.minYears)>50)fail('الحد الأدنى للخبرة يجب أن يكون رقماً صحيحاً من 0 إلى 50 / Minimum years must be a whole number from 0 to 50');d.minYears=Number(d.minYears);}else delete d.minYears;if(d.openings!==undefined&&d.openings!==null&&d.openings!==''){if(!Number.isInteger(Number(d.openings))||Number(d.openings)<1||Number(d.openings)>999)fail('عدد الشواغر يجب أن يكون من 1 إلى 999 / Openings must be a whole number from 1 to 999');d.openings=Number(d.openings);}else d.openings=1;d.status??='open';break;
case 'applications':required(d.candidateId,'المرشح / Candidate');required(d.vacancyId,'الوظيفة / Vacancy');if(!getRecord(db,'candidates',d.candidateId))fail('المرشح غير موجود / Candidate not found',404);if(!getRecord(db,'vacancies',d.vacancyId))fail('الوظيفة غير موجودة / Vacancy not found',404);d.stage??='applied';if(!applicationStages.includes(d.stage))fail('مرحلة غير صالحة / Invalid pipeline stage');d.decision??='pending';if(!applicationDecisions.includes(d.decision))fail('قرار غير صالح / Invalid decision');if(d.score!==undefined&&d.score!==null&&d.score!==''){const score=Number(d.score);if(!Number.isInteger(score)||score<0||score>100)fail('الدرجة يجب أن تكون رقماً صحيحاً من 0 إلى 100 / Score must be a whole number from 0 to 100');d.score=score;}else d.score=null;if(!old){const existing=db.prepare('SELECT id FROM applications WHERE candidate_id=? AND vacancy_id=?').get(d.candidateId,d.vacancyId);if(existing)fail('هذا المرشح مقدّم على هذه الوظيفة بالفعل / This candidate already applied for this vacancy',409);}d.status??='active';break;
case 'candidateDocuments':required(d.candidateId,'المرشح / Candidate');if(!getRecord(db,'candidates',d.candidateId))fail('المرشح غير موجود / Candidate not found',404);d.kind??='resume';d.parseStatus??='pending';if(!['pending','parsed','ocr','failed','unsupported'].includes(d.parseStatus))fail('حالة تحليل غير صالحة / Invalid parse status');if(d.pageCount!==undefined&&d.pageCount!==null&&d.pageCount!==''){if(!Number.isInteger(Number(d.pageCount))||Number(d.pageCount)<1)fail('عدد الصفحات غير صالح / Invalid page count');d.pageCount=Number(d.pageCount);}else delete d.pageCount;d.status??='active';break;
case 'applicationEvents':required(d.applicationId,'الطلب / Application');if(!getRecord(db,'applications',d.applicationId))fail('الطلب غير موجود / Application not found',404);d.kind??='note';d.at??=stamp();d.status??='active';break;
case 'interviews':{required(d.applicationId,'الطلب / Application');if(!getRecord(db,'applications',d.applicationId))fail('الطلب غير موجود / Application not found',404);if(d.scheduledAt!==undefined&&d.scheduledAt!==''){const raw=String(d.scheduledAt).trim();if(!Number.isFinite(Date.parse(raw)))fail('موعد المقابلة غير صالح / Invalid interview time');d.scheduledAt=raw;}else delete d.scheduledAt;if(d.durationMinutes!==undefined&&d.durationMinutes!==null&&d.durationMinutes!==''){const minutes=Number(d.durationMinutes);if(!Number.isInteger(minutes)||minutes<15||minutes>480)fail('مدة المقابلة يجب أن تكون بين 15 و480 دقيقة / Interview duration must be 15–480 minutes');d.durationMinutes=minutes;}else delete d.durationMinutes;d.mode??='in_person';if(!['in_person','phone','video'].includes(d.mode))fail('طريقة مقابلة غير صالحة / Invalid interview mode');d.result??='pending';if(!interviewResults.includes(d.result))fail('نتيجة مقابلة غير صالحة / Invalid interview result');d.status??='scheduled';if(!['scheduled','completed','cancelled'].includes(d.status))fail('حالة مقابلة غير صالحة / Invalid interview status');break;}
case 'offers':{required(d.applicationId,'الطلب / Application');const application=getRecord(db,'applications',d.applicationId);if(!application)fail('الطلب غير موجود / Application not found',404);d.candidateId=application.candidateId;d.vacancyId=application.vacancyId;d.status??='draft';if(!offerStatuses.includes(d.status))fail('حالة عرض غير صالحة / Invalid offer status');if(d.salaryHalala!==undefined&&d.salaryHalala!==null&&d.salaryHalala!==''){const salary=Number(d.salaryHalala);if(!Number.isSafeInteger(salary)||salary<0)fail('الراتب يجب أن يكون بالهللات / Salary must be whole halalas');d.salaryHalala=salary;}else delete d.salaryHalala;if(d.startDate!==undefined&&d.startDate!==''){if(!validDate(d.startDate))fail('تاريخ مباشرة غير صالح / Invalid start date');}else delete d.startDate;if(d.expiryDate!==undefined&&d.expiryDate!==''){if(!validDate(d.expiryDate))fail('تاريخ انتهاء عرض غير صالح / Invalid offer expiry date');}else delete d.expiryDate;if(d.startDate&&d.expiryDate&&d.expiryDate<d.startDate)fail('انتهاء العرض قبل تاريخ المباشرة / Offer expires before its start date');if(!d.title&&d.vacancyId){const vacancy=getRecord(db,'vacancies',d.vacancyId);d.title=vacancy?.titleAr||vacancy?.titleEn||'عرض عمل';}break;}
}return d;}
function store(db,collection,data,id,version,createdAt){const table=collections[collection],updated=stamp(),cols=['id','data','version','created_at','updated_at'],values=[id,JSON.stringify(data),version,createdAt||updated,updated];if(collection==='employees'){cols.push('branch_id');values.push(data.branchId||null);}if(hasEmployee.has(collection)){cols.push('employee_id');values.push(data.employeeId||null);}if(collection==='shiftAssignments'){cols.push('shift_id');values.push(data.shiftId);}for(const [column,key] of lookupColumns[collection]||[]){if(data[key]===undefined)continue;cols.push(column);values.push(data[key]===null?null:data[key]);}if(collection==='candidates'){cols.push('purge_after');values.push(data.purgeAfter||null);}if(version>1){const prior=getRecord(db,collection,id);if(prior)db.prepare('INSERT OR IGNORE INTO record_versions(entity,record_id,version,data,created_at) VALUES(?,?,?,?,?)').run(collection,id,prior.version,JSON.stringify(prior),prior.updatedAt);}if(version===1)db.prepare(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`).run(...values);else{const updates=cols.filter(c=>c!=='id'&&c!=='created_at');db.prepare(`UPDATE ${table} SET ${updates.map(c=>`${c}=?`).join(',')} WHERE id=?`).run(...updates.map(c=>values[cols.indexOf(c)]),id);}const current=getRecord(db,collection,id);db.prepare('INSERT OR IGNORE INTO record_versions(entity,record_id,version,data,created_at) VALUES(?,?,?,?,?)').run(collection,id,version,JSON.stringify(current),updated);return current;}
function history(db,record,old){const now=stamp(),effective=record.effectiveDate||record.joinDate||dateOnly();if(!old||record.basicSalaryHalala!==old.basicSalaryHalala||record.allowancesHalala!==old.allowancesHalala){db.prepare('INSERT INTO salary_history(id,employee_id,effective_date,data,created_at) VALUES(?,?,?,?,?)').run(randomUUID(),record.id,effective,JSON.stringify({basicSalaryHalala:record.basicSalaryHalala||0,allowancesHalala:record.allowancesHalala||0,components:record.salaryComponents||[],sourceVersion:record.version}),now);}if(!old||record.branchId!==old.branchId||record.departmentId!==old.departmentId||record.jobTitleId!==old.jobTitleId||record.status!==old.status){db.prepare('INSERT INTO employment_history(id,employee_id,effective_date,data,created_at) VALUES(?,?,?,?,?)').run(randomUUID(),record.id,effective,JSON.stringify({branchId:record.branchId,departmentId:record.departmentId,jobTitleId:record.jobTitleId,status:record.status,sourceVersion:record.version}),now);}}
// The salary columns are fixed shares of the total: basic 65%, housing 25%,
// transport the remainder. Payroll keeps reading basic + allowances.
function splitEmployeeSalary(collection,data){
  if(collection!=='employees'||!data)return data;
  for(const key of ['totalSalaryHalala','basicSalaryHalala','housingAllowanceHalala','transportAllowanceHalala']){
    if(data[key]===undefined||data[key]===null||data[key]==='')data[key]=0;
    else data[key]=Math.round(Number(data[key])||0);
  }
  // Stored exactly as supplied; an empty salary cell is a zero, never a guess.
  data.allowancesHalala=(data.housingAllowanceHalala||0)+(data.transportAllowanceHalala||0);
  return data;
}
// An issued form may also create the business record it documents. The template
// declares the target collection and a mapping of record fields to form inputs,
// so an advance-request form can post an advances row in the same transaction.
// Reads an amount from a free-text form field: strips currency words, accepts
// Arabic-Indic digits and thousands separators, and returns null when the text
// holds no usable number so the caller can answer with a clear 400.
function parseFormAmount(value){
  const text=String(value??'').replace(/[\u0660-\u0669]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\u06F0-\u06F9]/g,c=>String(c.charCodeAt(0)-1776)).replace(/\u066B/g,'.').replace(/\u066C/g,',');
  const match=text.match(/-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/);
  if(!match)return null;
  try{const amount=moneyToHalalas(match[0]);return Number.isSafeInteger(amount)?amount:null}catch{return null}
}
// The sheet the operator saw is captured once, at issuance, from the answers that
// were frozen into the record. A missing engine or a broken file never blocks the
// issuance itself: the document exists, only its frozen copy is missing.
async function captureIssuedSheet(db,issued,template,preview,audit){
  if(!template?.wordTemplate||template.printSource==='content')return null;
  try{
    const templatePath=path.resolve(path.resolve(fileURLToPath(new URL('..',import.meta.url))),String(template.wordTemplate));
    if(!existsSync(templatePath))return null;
    const filled=await fillDocx(readFileSync(templatePath),docxFillValues(template,preview));
    const pdf=await docxToPdf(filled);
    const row=storeIssuedSheet(db,{issued,pdf});
    if(row)audit({action:'document.sheet-captured',entity:'issued',recordId:issued.id,details:{bytes:pdf.length}});
    return row;
  }catch(error){
    console.error('Issued sheet capture failed:',error.status||error.message);
    return null;
  }
}
function postIssuedRecord(db,template,preview,employee,audit,user){
  const collection=String(template.postsTo||'');
  if(!collection)return null;
  if(!collections[collection]||['issued','imports','notifications','templates','payroll'].includes(collection))fail('Unsupported record target for this form');
  const inputs=preview?.inputs||{},draft={employeeId:employee.id};
  const resolve=source=>{const text=String(source||'');if(text.startsWith('literal:'))return text.slice(8);if(text.startsWith('employee.'))return employee[text.slice(9)];if(text.startsWith('input.'))return inputs[text.slice(6)];return undefined};
  for(const [key,source] of Object.entries(template.postMapping&&typeof template.postMapping==='object'?template.postMapping:{})){
    const value=resolve(source);
    if(value===undefined||value===null||String(value).trim()==='')continue;
    if(/Halala$/.test(key)){
      const amount=parseFormAmount(value);
      if(amount===null)fail(`قيمة المبلغ في النموذج يجب أن تكون رقماً واضحاً / The amount on the form must be a clear number, e.g. 5000 or 5,000 (got "${String(value).slice(0,40)}")`,400);
      draft[key]=amount;
    }else draft[key]=value;
  }
  // A posted record must carry a real amount: a zero or blank deduction or
  // advance would silently create a meaningless row. A violation that carries a
  // written warning or a termination has no money to post at all.
  for(const key of Object.keys(draft))if(/Halala$/.test(key)){
    const amount=draft[key];
    if(collection==='deductions'&&template.builtinKey==='abu_mahal.violation_notice'&&(!amount||amount<=0))return null;
    if(!Number.isSafeInteger(amount)||amount<=0)fail(`${key} must be stated on the form and be greater than zero`,400);
  }
  // A posted deduction takes its month and legal basis from the form itself:
  // the month is the month of the violation and the basis is the schedule row,
  // so neither is a field the user has to type.
  if(collection==='deductions'){
    if(!draft.period)draft.period=String(inputs.violation_date||'').slice(0,7)||dateOnly().slice(0,7);
    if(!draft.legalBasis)draft.legalBasis=String(inputs.violation_type||'').trim().slice(0,900)||'جدول المخالفات والجزاءات المعتمد';
  }
  if(collection==='deductions'&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(draft.period||'')))fail('The deduction month must be entered as YYYY-MM',400);
  const violation=draft.category==='disciplinary';
  const violationFillData=violation?violationFill({employee,violationRow:inputs.violation_row,violationRepeat:inputs.violation_repeat,lang:'ar'}):null;
  if(violationFillData){
    draft.absenceDays=violationFillData.absenceDays;
    draft.penaltyHalala=violationFillData.penaltyHalala;
    draft.absenceComponentHalala=violationFillData.absenceHalala;
    draft.violationCode=String(inputs.violation_row||'');
    draft.violationRepeat=String(inputs.violation_repeat||'');
  }
  const created=createRecord(db,collection,draft,{audit});
  if(violation&&created.amountHalala>0){
    const approved=updateRecord(db,'deductions',created.id,{status:'approved',approvedBy:user?.id||null,approvedAt:stamp()},{audit,internal:true});
    audit({action:'deduction.approved',entity:'deductions',recordId:created.id,details:{source:'violation_form',amountHalala:created.amountHalala,absenceDays:created.absenceDays||0,penaltyHalala:created.penaltyHalala||0}});
    return approved;
  }
  return created;
}
export function createRecord(db,collection,input,{audit,internal=false}={}){if(protectedCollections.has(collection)&&!internal)fail('Use the dedicated workflow',403);const data=splitEmployeeSalary(collection,normalize(db,collection,input)),id=randomUUID();const record=store(db,collection,data,id,1);if(collection==='employees')history(db,record,null);auditEvent(audit,'create',collection,id,null,record,input.reason);return record;}
export function updateRecord(db,collection,id,input,{audit,internal=false}={}){
const old=getRecord(db,collection,id);if(!old)fail('السجل غير موجود / Record not found',404);
if(!internal&&protectedCollections.has(collection))fail('Immutable record; use dedicated workflow',403);
if(!internal&&Number(input.version)!==old.version)fail('تم تعديل السجل من مستخدم آخر؛ أعد تحميله / Record changed; refresh and retry',409,'VERSION_CONFLICT');
if(!internal&&(old.status==='locked'||old.status==='settled'||old.status==='paid'||old.status==='posted'||old.status==='issued'||(financial.has(collection)&&['disbursed','partially_repaid','repaid','reversed'].includes(old.status))||(collection==='leave'&&['approved','completed','cancelled'].includes(old.status))))fail('السجل مقفل؛ استخدم الإجراء أو القيد العكسي / Record is protected; use a dedicated correction action',409);
if(!internal&&input.status!==undefined&&input.status!==old.status&&['approved','disbursed','posted','locked','settled','paid','repaid','reversed','completed','cancelled'].includes(input.status))fail('Use the dedicated status transition',409);
if(!internal&&collection==='employees'&&['basicSalaryHalala','allowancesHalala','branchId','departmentId','jobTitleId'].some(k=>input[k]!==undefined&&input[k]!==old[k])){required(input.effectiveDate,'تاريخ سريان التغيير / Change effective date');if(!validDate(input.effectiveDate))fail('Invalid effective date');if(payrollLocked(db,input.effectiveDate))fail('Changes affecting a locked payroll period require linked correction',409);}
if(!internal&&financial.has(collection)){const controlled=['disbursedHalala','repaidHalala','outstandingHalala','transactions','postingReference','postedAt','snapshot','lines','totals','employeeLiabilityHalala','installments','rescheduleHistory'];if(controlled.some(k=>input[k]!==undefined&&JSON.stringify(input[k])!==JSON.stringify(old[k])))fail('Financial calculated and posting fields can only change through the dedicated workflow',409);}
const data=splitEmployeeSalary(collection,internal?{...old,...aliases(input)}:normalize(db,collection,{...old,...input},old));delete data.id;delete data.version;delete data.createdAt;delete data.updatedAt;const record=store(db,collection,data,id,old.version+1,old.createdAt);if(collection==='employees')history(db,record,old);auditEvent(audit,'update',collection,id,old,record,input.reason);return record;
}
export function inTransaction(db,operation){db.exec('BEGIN IMMEDIATE');try{const result=operation();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');if(error.code?.startsWith('SQLITE_CONSTRAINT')||/UNIQUE constraint failed|FOREIGN KEY constraint failed/.test(error.message))fail('قيمة مكررة أو مرجع غير صالح / Duplicate value or invalid reference',409);throw error;}}
export function ledger(db,{employeeId,entity,recordId,kind,amountHalala,reference,data={}}){const existing=db.prepare('SELECT * FROM finance_ledger WHERE reference=?').get(reference);if(existing)return {duplicate:true,...existing};const id=randomUUID();db.prepare('INSERT INTO finance_ledger(id,employee_id,entity,record_id,kind,amount_halala,reference,data,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,employeeId||null,entity,recordId,kind,amountHalala,reference,JSON.stringify(data),stamp());return {id};}
function leaveLedger(db,{employeeId,leaveId,kind,daysMilli,reference,data={}}){db.prepare('INSERT OR IGNORE INTO leave_ledger(id,employee_id,leave_id,kind,days_milli,reference,data,created_at) VALUES(?,?,?,?,?,?,?,?)').run(randomUUID(),employeeId,leaveId||null,kind,daysMilli,reference,JSON.stringify(data),stamp());}
function openingRequestShape(row){return {id:row.id,employeeId:row.employee_id,daysMilli:row.days_milli,asOf:row.as_of,reason:row.reason,status:row.status,requestedBy:row.requested_by,requestedAt:row.requested_at,decidedBy:row.decided_by,decidedAt:row.decided_at,decisionNote:row.decision_note};}
function openingRequests(db,employeeId){return db.prepare('SELECT * FROM leave_opening_requests WHERE employee_id=? ORDER BY requested_at DESC,rowid DESC').all(employeeId).map(openingRequestShape);}
function openingRequest(db,requestId){const row=db.prepare('SELECT * FROM leave_opening_requests WHERE id=?').get(String(requestId||''));if(!row)fail('طلب تصحيح الرصيد الافتتاحي غير موجود / Opening balance request not found',404);return openingRequestShape(row);}
function openingBalanceEntry(db,employeeId){const row=db.prepare("SELECT rowid AS sequence,* FROM leave_ledger WHERE employee_id=? AND kind='opening' ORDER BY rowid DESC").get(employeeId);if(!row)return null;return {daysMilli:row.days_milli,asOf:JSON.parse(row.data).asOf};}
function assertOpeningDateClear(db,employeeId,asOf){if(listRecords(db,'leave').some(l=>l.employeeId===employeeId&&l.status==='approved'&&l.startDate<=asOf&&l.endDate>asOf))fail('Opening date intersects approved leave; reconcile the split explicitly',409);}
function validateOpeningRequest(body){requireReason(body);if(!validDate(body.asOf))fail('يحتاج تصحيح الرصيد الافتتاحي إلى تاريخ صريح / The corrected opening balance needs an explicit as-of date');if(!Number.isInteger(body.daysMilli)||Math.abs(body.daysMilli)>366000)fail('يجب أن يكون الرصيد الافتتاحي بأجزاء من الألف من اليوم / Opening balance must be integer thousandths of days');}
function leaveServiceStart(db,employee){const contract=db.prepare('SELECT data FROM contracts WHERE employee_id=? ORDER BY created_at ASC,rowid ASC').all(employee.id).map(row=>JSON.parse(row.data)).filter(row=>validDate(row.startDate)).sort((a,b)=>a.startDate.localeCompare(b.startDate))[0];if(contract)return {date:contract.startDate,basis:'contract'};if(validDate(employee.joinDate))return {date:employee.joinDate,basis:'joining'};return {date:null,basis:'missing'};}
function earnedLeave(db,serviceStart,asOf,startDate=serviceStart){if(!serviceStart||!startDate||startDate>asOf)return 0;const value=dailyLeaveAccrual(serviceStart,startDate,asOf);if(!Number.isSafeInteger(value.milliDays))fail('Exact leave accrual unavailable',409);return value.milliDays;}
export function leaveBalance(db,employee,asOf=dateOnly()){
const ledgerRows=db.prepare('SELECT rowid AS sequence,* FROM leave_ledger WHERE employee_id=? ORDER BY rowid').all(employee.id).map(r=>({...r,data:JSON.parse(r.data)}));
const opening=ledgerRows.filter(r=>r.kind==='opening'&&r.data.asOf<=asOf).sort((a,b)=>b.sequence-a.sequence)[0];
const afterOpening=r=>!opening||r.id===opening.id||r.sequence>opening.sequence||(r.leave_id&&getRecord(db,'leave',r.leave_id)?.startDate>opening.data.asOf);
const service=leaveServiceStart(db,employee),activeRows=ledgerRows.filter(afterOpening),start=opening?addDays(opening.data.asOf,1):service.date;
const earnedMilli=earnedLeave(db,service.date,asOf,start),net=activeRows.reduce((sum,row)=>sum+row.days_milli,0),used=Math.max(0,-activeRows.filter(x=>x.kind==='usage'||x.kind==='reversal').reduce((s,x)=>s+x.days_milli,0));
return {earnedDays:earnedMilli/1000,availableDays:(earnedMilli+net)/1000,usedDays:used/1000,reservedDays:0,openingDays:opening?opening.days_milli/1000:0,openingAsOf:opening?.data.asOf,asOf,accrualStartDate:service.date,accrualStartBasis:service.basis,countingBasis:'calendar_days',accrualConvention:'21-days-yearly-accrued-daily-30-after-five-years',reviewRequired:false,ledger:ledgerRows};
}
export function initBusiness(db){db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));db.prepare("DELETE FROM notifications WHERE json_extract(data,'$.kind')='violation'").run();initializeEosbSchema(db);if(!listRecords(db,'reminderRules').length)createRecord(db,'reminderRules',{nameAr:'تذكيرات انتهاء المستندات',nameEn:'Document expiry reminders',documentTypes:['contract','contract_notice','iqama','passport','work_permit','health_certificate','document','custom'],thresholds:[90,60,30,14,7,1,0],status:'active'},{internal:true});if(!listRecords(db,'reminderRules').some(r=>(r.documentTypes||[]).includes('interview')))createRecord(db,'reminderRules',{nameAr:'تذكيرات المقابلات',nameEn:'Interview reminders',documentTypes:['interview'],thresholds:[7,1,0],status:'active'},{internal:true});installCompanyTemplates(db,{createRecord,listRecords});syncCompanyTemplates(db,{updateRecord,listRecords});installAttendanceShifts(db,{createRecord,listRecords,updateRecord});initZkteco(db);}
function payrollPeriodIsLocked(db,period){return listRecords(db,'payroll').some(p=>['locked','settled','paid'].includes(p.status)&&p.period===String(period));}
function payrollLocked(db,workDate){if(!workDate)return false;return payrollPeriodIsLocked(db,payrollPeriodForDate(workDate,payrollRules(db).periodStartDay));}
function payrollRangeLocked(db,startDate,endDate){const startDay=payrollRules(db).periodStartDay,startPeriod=payrollPeriodForDate(startDate,startDay),endPeriod=payrollPeriodForDate(endDate,startDay);return listRecords(db,'payroll').some(p=>['locked','settled','paid'].includes(p.status)&&p.period>=startPeriod&&p.period<=endPeriod);}
function approvedOverlap(db,record){return listRecords(db,'leave').find(x=>x.id!==record.id&&x.employeeId===record.employeeId&&['approved','completed'].includes(x.status)&&x.startDate<=record.endDate&&x.endDate>=record.startDate);}
function nextYear(date){const [year,month,day]=date.split('-').map(Number),last=new Date(Date.UTC(year+1,month,0)).getUTCDate();return `${year+1}-${String(month).padStart(2,'0')}-${String(Math.min(day,last)).padStart(2,'0')}`;}
function sickLeaveBreakdown(db,record){
const earlier=listRecords(db,'leave').filter(l=>l.id!==record.id&&l.employeeId===record.employeeId&&l.type==='sick'&&['approved','completed'].includes(l.status)).sort((a,b)=>a.startDate.localeCompare(b.startDate));
if(earlier.some(l=>l.startDate>record.startDate))fail('Backdated sick leave affects later approved pay bands; a linked reviewed correction is required',409);
let anchor=null,yearEnd=null,prior=0;const bands={fullDays:0,threeQuarterDays:0,unpaidDays:0,excessDays:0},segments=[];
for(const leave of [...earlier,record])for(let date=leave.startDate;date<=leave.endDate;date=addDays(date,1)){
if(!anchor||date>=yearEnd){anchor=date;yearEnd=nextYear(anchor);prior=0;}
if(leave.id===record.id){let segment=segments.at(-1);if(!segment||segment.yearStart!==anchor){segment={yearStart:anchor,yearEndExclusive:yearEnd,startDate:date,endDate:date,priorDays:prior,fullDays:0,threeQuarterDays:0,unpaidDays:0,excessDays:0};segments.push(segment);}const dayBands=sickPayBands(prior,1);for(const key of Object.keys(bands)){bands[key]+=dayBands[key];segment[key]+=dayBands[key];}segment.endDate=date;}
prior++;
}
return {...bands,yearStart:segments[0]?.yearStart,yearSegments:segments,newDays:record.days,financialReviewRequired:true};
}
function requireReason(body){required(body.reason,'السبب / Reason');}
function requireVersion(record,body){if(body.version!==undefined&&Number(body.version)!==record.version)fail('Record changed; refresh and retry',409,'VERSION_CONFLICT');}
function exactMoney(value,label){if(!Number.isSafeInteger(value)||value<0||value>100_000_000_000)fail(`${label} must be nonnegative integer halalas`);return value;}
function moneySum(values){const total=values.reduce((s,v)=>s+BigInt(v),0n);if(total>BigInt(Number.MAX_SAFE_INTEGER)||total<BigInt(Number.MIN_SAFE_INTEGER))fail('Money total exceeds supported precision');return Number(total);}
export function advanceStatement(db,advance){
const deductions=listRecords(db,'deductions').filter(d=>d.advanceId===advance.id),ids=new Set(deductions.map(d=>d.id));
const entries=db.prepare('SELECT * FROM finance_ledger WHERE employee_id=? ORDER BY created_at,id').all(advance.employeeId).filter(r=>r.entity==='advances'&&r.record_id===advance.id||r.entity==='deductions'&&ids.has(r.record_id)).map(r=>({...r,data:JSON.parse(r.data),effectOnOutstandingHalala:r.entity==='deductions'?-r.amount_halala:r.amount_halala}));
const ledgerOutstandingHalala=moneySum(entries.map(r=>r.effectOnOutstandingHalala));
return {advanceId:advance.id,employeeId:advance.employeeId,principalDisbursedHalala:advance.disbursedHalala||0,repaidHalala:advance.repaidHalala||0,outstandingHalala:advance.outstandingHalala||0,ledgerOutstandingHalala,reconciled:ledgerOutstandingHalala===(advance.outstandingHalala||0),installments:advance.installments||[],scheduleNeedsReview:!!advance.installments?.length&&moneySum(advance.installments.map(i=>i.amountHalala))!==(advance.outstandingHalala||0),entries,preparedAt:stamp()};
}
function advanceReschedule(db,advance,body,user,audit){
requireReason(body);if(Number(body.version)!==advance.version)fail('Record changed; refresh and retry',409);if(!['disbursed','partially_repaid'].includes(advance.status)||advance.outstandingHalala<=0)fail('Only an outstanding disbursed advance may be rescheduled',409);if(!Array.isArray(body.installments)||!body.installments.length||body.installments.length>120)fail('Provide one to 120 installments');const dates=new Set();const installments=body.installments.map(i=>{if(!validDate(i.dueDate))fail('Each installment requires an explicit Gregorian due date');if(dates.has(i.dueDate))fail('Installment due dates must be unique');dates.add(i.dueDate);exactMoney(i.amountHalala,'Installment amount');if(!i.amountHalala)fail('Installments must be positive');return {id:randomUUID(),dueDate:i.dueDate,amountHalala:i.amountHalala,status:'scheduled'};}).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));if(moneySum(installments.map(i=>i.amountHalala))!==advance.outstandingHalala)fail('Installments must equal the actual outstanding balance exactly',409);return updateRecord(db,'advances',advance.id,{installments,scheduleNeedsReview:false,rescheduleHistory:[...(advance.rescheduleHistory||[]),{at:stamp(),actor:user.id,reason:body.reason,previousInstallments:advance.installments||[],outstandingHalala:advance.outstandingHalala}],scheduleNote:'Administrative repayment plan only; no recovery is posted by scheduling.',reason:body.reason},{audit,internal:true});
}
function reverseDirectRepayment(db,advance,body,user,audit){
requireReason(body);required(body.reference,'Original repayment reference');required(body.reversalReference,'Unique reversal reference');const original=db.prepare("SELECT * FROM finance_ledger WHERE entity='advances' AND record_id=? AND kind='direct_repayment' AND reference=?").get(advance.id,`advance:${advance.id}:repay:${body.reference}`);if(!original)fail('Original direct repayment not found',404);const details=JSON.parse(original.data),reference=`advance:${advance.id}:repay-reversal:${body.reversalReference}`,prior=db.prepare('SELECT * FROM finance_ledger WHERE reference=?').get(reference),alreadyReversed=db.prepare("SELECT COALESCE(sum(amount_halala),0) amount FROM finance_ledger WHERE kind='direct_repayment_reversal' AND json_extract(data,'$.reversesLedgerId')=?").get(original.id).amount,remaining=-original.amount_halala-alreadyReversed,amount=body.amountHalala??(prior?prior.amount_halala:remaining);exactMoney(amount,'Reversal amount');if(prior){if(prior.amount_halala!==amount||JSON.parse(prior.data).reversesLedgerId!==original.id)fail('Reversal reference was used for different data',409);return advance;}if(amount<=0||amount>remaining||amount>advance.repaidHalala)fail('Reversal exceeds the un-reversed original repayment',409);if(details.period&&payrollPeriodIsLocked(db,details.period))fail('A payroll-linked repayment in a locked period needs a reviewed correction in an open period',409);ledger(db,{employeeId:advance.employeeId,entity:'advances',recordId:advance.id,kind:'direct_repayment_reversal',amountHalala:amount,reference,data:{reversesLedgerId:original.id,originalReference:body.reference,reversalReference:body.reversalReference,reason:body.reason,actor:user.id}});const outstanding=advance.outstandingHalala+amount;return updateRecord(db,'advances',advance.id,{outstandingHalala:outstanding,repaidHalala:advance.repaidHalala-amount,status:outstanding===advance.disbursedHalala?'disbursed':'partially_repaid',scheduleNeedsReview:!!advance.installments?.length,transactions:[...(advance.transactions||[]),{id:randomUUID(),type:'direct_repayment_reversal',amountHalala:amount,originalReference:body.reference,reference:body.reversalReference,reason:body.reason,at:stamp()}]},{audit,internal:true});
}
function ruleVerification(){return process.env.HR_FINANCIAL_RULES_REVIEWED==='true';}
function salaryAsOf(db,employee,effectiveDate){const row=db.prepare('SELECT data FROM salary_history WHERE employee_id=? AND effective_date<=? ORDER BY effective_date DESC,created_at DESC,rowid DESC LIMIT 1').get(employee.id,effectiveDate);return row?JSON.parse(row.data):null;}
function wageFor(db,employee,period,effectiveDate=null){const bounds=periodBounds(period,payrollRules(db).periodStartDay);const salary=salaryAsOf(db,employee,effectiveDate||bounds.end)||employee;return {basicSalaryHalala:salary.basicSalaryHalala||0,allowancesHalala:salary.allowancesHalala||0,grossHalala:(salary.basicSalaryHalala||0)+(salary.allowancesHalala||0)};}
function deductionRecords(db,employeeId,period,extra=null){const rows=listRecords(db,'deductions').filter(d=>d.employeeId===employeeId&&d.period===period&&['approved','posted'].includes(d.status)&&d.id!==extra?.id);if(extra)rows.push(extra);return rows.sort((a,b)=>a.id.localeCompare(b.id));}
function wageFingerprint(db,employee,salary,deductions,period){
  // A reviewed earnings basis must be reconsidered after its time or leave sources change.
  const bounds=periodBounds(period,payrollRules(db).periodStartDay);
  const attendance=listRecords(db,'attendance').filter(a=>a.employeeId===employee.id&&a.workDate>=bounds.start&&a.workDate<=bounds.end).map(a=>({id:a.id,version:a.version})).sort((a,b)=>a.id.localeCompare(b.id));
  const leave=listRecords(db,'leave').filter(l=>l.employeeId===employee.id&&['approved','completed'].includes(l.status)&&l.startDate<=bounds.end&&l.endDate>=bounds.start).map(l=>({id:l.id,version:l.version})).sort((a,b)=>a.id.localeCompare(b.id));
  return createHash('sha256').update(JSON.stringify({period,employeeId:employee.id,joinDate:employee.joinDate,endDate:employee.endDate,branchId:employee.branchId,status:employee.status,salary,attendance,leave,deductions:deductions.map(d=>({id:d.id,category:d.category,amountHalala:d.amountHalala,legalBasis:d.legalBasis,advanceId:d.advanceId}))})).digest('hex');
}
function validateEmployeeDeductions(db,employeeId,period,extra=null,wagesOverride){
  const employee=getRecord(db,'employees',employeeId),wage=wageFor(db,employee,period),deductions=deductionRecords(db,employeeId,period,extra),fingerprint=wageFingerprint(db,employee,wage,deductions,period);
  let wagesDueHalala=wagesOverride,reviewedBasis=null;
  if(wagesDueHalala===undefined){for(const payroll of listRecords(db,'payroll').filter(p=>p.period===period)){const line=payroll.lines?.find(l=>l.employeeId===employeeId&&l.calculationStatus==='complete'&&l.sourceFingerprint===fingerprint);if(line){const policy=getRecord(db,'policies',line.reviewedInput?.policyId);if(policy?.version===line.reviewedInput?.policyVersion){wagesDueHalala=line.wagesDueHalala;reviewedBasis={payrollId:payroll.id,policyId:policy.id,policyVersion:policy.version,evidenceReference:line.reviewedInput.evidenceReference};break;}}}}
  const needsReviewedBasis=wagesDueHalala===undefined;wagesDueHalala??=wage.grossHalala;
  const sum=category=>moneySum(deductions.filter(x=>x.category===category).map(x=>x.amountHalala)),damageBases=[...new Set(deductions.filter(d=>d.category==='damage').map(d=>d.verifiedDamageDailyWageHalala).filter(Number.isSafeInteger))];
  const result=validateDeductions({wagesHalalas:wagesDueHalala,loanHalalas:sum('employer_loan'),damageHalalas:sum('damage'),otherHalalas:moneySum(deductions.filter(x=>!['employer_loan','damage'].includes(x.category)).map(x=>x.amountHalala)),damageDailyWageHalalas:damageBases.length===1?damageBases[0]:0,verified:ruleVerification()});
  if(ruleVerification()&&needsReviewedBasis&&deductions.length){result.allowed=false;result.errors.push('A current reviewed wages-due basis is required before deduction posting');}
  if(damageBases.length>1){result.allowed=false;result.errors.push('Damage recovery wage bases conflict and require review');}
  return {...result,wage,wagesDueHalala,reviewedBasis,provisionalBasis:needsReviewedBasis};
}
function reviewedLine(db,line,input){
  const wagesDueHalala=moneySum([input.earningsDueHalala,input.additionsHalala,-input.unpaidTimeHalala,-input.sickPayAdjustmentHalala]);if(wagesDueHalala<0)fail('Reviewed adjustments exceed earnings and additions',409);
  return {...line,reviewedInput:input,earningsDueHalala:input.earningsDueHalala,additionsHalala:input.additionsHalala,unpaidTimeHalala:input.unpaidTimeHalala,sickPayAdjustmentHalala:input.sickPayAdjustmentHalala,employerCostHalala:input.employerCostHalala,wagesDueHalala,grossHalala:wagesDueHalala,netHalala:wagesDueHalala-line.deductionHalala,validation:validateEmployeeDeductions(db,line.employeeId,input.period,null,wagesDueHalala),calculationStatus:'complete',explanation:''};
}
function payrollTotals(lines){return lines.reduce((t,l)=>({grossHalala:moneySum([t.grossHalala,l.grossHalala]),additionsHalala:moneySum([t.additionsHalala,l.additionsHalala||0]),deductionHalala:moneySum([t.deductionHalala,l.deductionHalala]),totalDeductionHalala:moneySum([t.totalDeductionHalala,(l.deductions?.totalHalala??l.deductionHalala)||0]),netHalala:moneySum([t.netHalala,l.netHalala]),employerCostHalala:moneySum([t.employerCostHalala,l.employerCostHalala||0])}),{grossHalala:0,additionsHalala:0,deductionHalala:0,totalDeductionHalala:0,netHalala:0,employerCostHalala:0});}
// --- Automatic payroll basis --------------------------------------------------
// Every line is derived from recorded facts (salary, shifts, attendance, leave,
// advances, GOSI) so the owner only reviews and applies. The rule set lives in
// settings.payrollRules and is echoed into each line's basis for audit.
const PAYROLL_RULES_KEY='payrollRules';
const defaultPayrollRules=Object.freeze({dayBasis:30,hoursPerDay:8,gosi:true,gosiEmployeeRate:9.75,gosiEmployerRate:11.75,hazardRate:2,overtime:false,overtimeMultiplier:1.5,sickThreeQuarterRate:0.75,periodStartDay:1});
export function payrollRules(db){
  const stored=getSetting(db,PAYROLL_RULES_KEY,{})||{},next={...defaultPayrollRules};
  for(const [key,value] of Object.entries(stored)){
    if(value===undefined||value===null||value==='')continue;
    if(key==='gosi'||key==='overtime')next[key]=value!==false&&value!=='false';
    else if(Number.isFinite(Number(value)))next[key]=Number(value);
  }
  return next;
}
const halalasToText=value=>((Number(value)||0)/100).toFixed(2);
function clampStartDay(value){const day=Math.round(Number(value));return Number.isFinite(day)&&day>=1&&day<=28?day:1;}
// A payroll period carries the name of its closing month. With a cycle start day
// of 21 the November payroll covers 21 October through 20 November, so the
// attendance, leave and salary bases follow the pay cycle, not the calendar month.
function periodBounds(period,startDayRaw){
  const startDay=clampStartDay(startDayRaw),[year,month]=String(period).split('-').map(Number);
  if(!Number.isFinite(year)||!Number.isFinite(month)||month<1||month>12)return {start:String(period)+'-01',end:String(period)+'-01',days:1,startDay,period};
  if(startDay===1){const days=new Date(Date.UTC(year,month,0)).getUTCDate();return {start:String(period)+'-01',end:String(period)+'-'+String(days).padStart(2,'0'),days,startDay,period};}
  const iso=(y,monthIndex,day)=>new Date(Date.UTC(y,monthIndex,day)).toISOString().slice(0,10);
  const start=iso(year,month-2,startDay),end=iso(year,month-1,startDay-1);
  return {start,end,days:dayCount(start,end),startDay,period};
}
// The inverse mapping: which labelled payroll period contains a given work date.
function payrollPeriodForDate(date,startDayRaw){
  const text=String(date||'').slice(0,10),startDay=clampStartDay(startDayRaw),[year,month,day]=text.split('-').map(Number);
  if(!Number.isFinite(year)||!Number.isFinite(month)||!Number.isFinite(day))return text.slice(0,7);
  if(startDay===1)return text.slice(0,7);
  let nextYear=year,nextMonth=month;
  if(day>=startDay){nextMonth+=1;if(nextMonth>12){nextMonth=1;nextYear+=1;}}
  return nextYear+'-'+String(nextMonth).padStart(2,'0');
}
function dayCount(from,to){return Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000)+1;}
function payrollAttendance(db,employee,period,throughDate=null){
  const bounds=periodBounds(period,payrollRules(db).periodStartDay);
  const start=bounds.start,end=throughDate&&throughDate<bounds.end?throughDate:bounds.end;
  const assignments=listRecords(db,'shiftAssignments').filter(a=>a.employeeId===employee.id);
  const shifts=new Map(listRecords(db,'shifts').map(s=>[s.id,s]));
  const attendance=listRecords(db,'attendance').filter(a=>a.employeeId===employee.id&&String(a.workDate||'')>=start&&String(a.workDate||'')<=end);
  const leaves=listRecords(db,'leave').filter(l=>l.employeeId===employee.id&&['approved','completed'].includes(l.status)&&l.startDate<=end&&l.endDate>=start);
  const scheduled=[];
  for(const assignment of assignments)for(let day=start;day<=end;day=addDays(day,1))if(assignmentActive(assignment,day)&&shiftEffectiveOn(shifts.get(assignment.shiftId),day)&&!scheduled.includes(day))scheduled.push(day);
  scheduled.sort();
  const summary={scheduledDays:scheduled.length,absentDays:0,unpaidLeaveDays:0,sickDays:0,paidLeaveDays:0,lateMinutes:0,overtimeMinutes:0,presentDays:0,days:[]};
  for(const day of scheduled){
    const leave=leaves.find(l=>l.startDate<=day&&l.endDate>=day),record=attendance.find(a=>a.workDate===day);
    if(leave){
      const type=String(leave.type||'');
      if(/sick/.test(type))summary.sickDays+=1;
      else if(/unpaid|without/.test(type))summary.unpaidLeaveDays+=1;
      else summary.paidLeaveDays+=1;
      summary.days.push({date:day,state:'leave',type,leaveId:leave.id});continue;
    }
    if(!record){summary.absentDays+=1;summary.days.push({date:day,state:'absent',reason:'no attendance record'});continue;}
    const status=String(record.status||'');
    if(status==='excused'||record.medicalReportAccepted){summary.paidLeaveDays+=1;summary.days.push({date:day,state:'excused'});continue;}
    if(status==='on_leave'){summary.paidLeaveDays+=1;summary.days.push({date:day,state:'leave'});continue;}
    if(status==='absent'||status==='unpaid'){summary.absentDays+=1;summary.days.push({date:day,state:'absent',attendanceId:record.id,status});continue;}
    const late=Math.max(0,Number(record.policyLateMinutes??record.lateMinutes??0)||0);
    summary.presentDays+=1;summary.lateMinutes+=late;
    if(Number.isFinite(record.workedMinutes)&&Number.isFinite(record.scheduledMinutes))summary.overtimeMinutes+=Math.max(0,record.workedMinutes-record.scheduledMinutes);
    summary.days.push({date:day,state:'worked',lateMinutes:late,attendanceId:record.id});
  }
  return summary;
}
function sickDaysBefore(db,employee,period){
  const year=String(period).slice(0,4);
  const start=periodBounds(period,payrollRules(db).periodStartDay).start;
  return listRecords(db,'leave').filter(l=>l.employeeId===employee.id&&/sick/.test(String(l.type||''))&&['approved','completed'].includes(l.status)&&l.startDate>=''&&l.startDate<start&&l.endDate>=year+'-01-01').reduce((days,l)=>days+Math.max(0,Number(l.days)||0),0);
}
function payrollMinutesText(minutes){const total=Math.max(0,Math.round(Number(minutes)||0)),hours=Math.floor(total/60),rest=total%60;return hours?(rest?hours+'h '+rest+'m':hours+'h'):rest+'m';}
function autoPayrollLine(db,employee,period,salary,withheld,rules,adjustment={},options={}){
  const bounds=periodBounds(period,payrollRules(db).periodStartDay),throughDate=options.throughDate&&options.throughDate<bounds.end?options.throughDate:bounds.end;
  const attendance=payrollAttendance(db,employee,period,throughDate);
  const parts=wageFor(db,employee,period,throughDate),totalHalala=Math.max(0,Number(salary?.totalSalaryHalala??employee.totalSalaryHalala??0)||0);
  const partGross=parts.basicSalaryHalala+parts.allowancesHalala,grossHalala=partGross>0?partGross:totalHalala;
  const from=employee.joinDate&&employee.joinDate>bounds.start?employee.joinDate:bounds.start;
  const endDate=employee.endDate&&employee.endDate<bounds.end?employee.endDate:bounds.end;
  const to=throughDate<endDate?throughDate:endDate;
  const employedDays=to>=from?Math.min(bounds.days,dayCount(from,to)):0;
  const dailyRate=Math.floor(grossHalala/bounds.days);
  const earningsHalala=Math.round(grossHalala*employedDays/bounds.days);
  const perMinute=dailyRate/(rules.hoursPerDay*60);
  // A disciplinary deduction for absence already carries the unpaid day(s). Do
  // not deduct the same attendance day a second time on the payroll line.
  const violationAbsenceDays=Math.min(attendance.absentDays,withheld.filter(d=>d.category==='disciplinary'&&Number.isInteger(d.absenceDays)&&d.absenceDays>0).reduce((sum,d)=>sum+d.absenceDays,0));
  const absenceDays=Math.max(0,attendance.absentDays-violationAbsenceDays);
  const absenceHalala=dailyRate*absenceDays;
  const unpaidLeaveHalala=dailyRate*attendance.unpaidLeaveDays;
  const latenessHalala=Math.round(perMinute*attendance.lateMinutes);
  const bands=sickPayBands(sickDaysBefore(db,employee,period),attendance.sickDays);
  const sickHalala=Math.round(dailyRate*(1-rules.sickThreeQuarterRate))*bands.threeQuarterDays+dailyRate*(bands.unpaidDays+bands.excessDays);
  const overtimeHalala=rules.overtime?Math.round(perMinute*attendance.overtimeMinutes*rules.overtimeMultiplier):0;
  const bonusHalala=Math.max(0,Math.round(Number(adjustment?.additionsHalala)||0));
  const additionsHalala=overtimeHalala+bonusHalala;
  const unpaidTimeHalala=absenceHalala+unpaidLeaveHalala+latenessHalala;
  const wagesDueHalala=Math.max(0,earningsHalala+additionsHalala-unpaidTimeHalala-sickHalala);
  const saudi=/السعودية|saudi/i.test(String(employee.nationality||''));
  const housingHalala=Math.max(0,Number(salary?.housingAllowanceHalala??employee.housingAllowanceHalala??0)||0);
  const gosiBaseHalala=parts.basicSalaryHalala>0?parts.basicSalaryHalala+Math.min(housingHalala||parts.allowancesHalala,parts.allowancesHalala):grossHalala;
  const gosiEmployeeHalala=rules.gosi&&saudi?Math.round(gosiBaseHalala*rules.gosiEmployeeRate/100):0;
  const gosiEmployerHalala=rules.gosi?(saudi?Math.round(gosiBaseHalala*rules.gosiEmployerRate/100):0)+Math.round(gosiBaseHalala*rules.hazardRate/100):0;
  const repaid=new Set(withheld.map(d=>d.advanceId).filter(Boolean));
  const advances=listRecords(db,'advances').filter(a=>a.employeeId===employee.id&&['disbursed','partially_repaid'].includes(a.status)&&(a.outstandingHalala||0)>0&&!repaid.has(a.id));
  const existingLoan=moneySum(withheld.filter(d=>d.category==='employer_loan').map(d=>d.amountHalala));
  const loanRoom=Math.max(0,Math.floor(wagesDueHalala/10)-existingLoan);
  const advanceHalala=Math.min(loanRoom,advances.reduce((sum,a)=>{const due=Number(a.installmentHalala||0)>0?Number(a.installmentHalala):Math.floor(wagesDueHalala/10);return sum+Math.min(a.outstandingHalala||0,due);},0));
  const authorisedHalala=moneySum(withheld.map(d=>d.amountHalala));
  const statutoryHalala=gosiEmployeeHalala;
  const violationsHalala=moneySum(withheld.filter(d=>d.category==='disciplinary').map(d=>d.amountHalala));
  const otherDeductionHalala=authorisedHalala-violationsHalala;
  const deductionHalala=authorisedHalala+statutoryHalala+advanceHalala;
  const totalDeductionHalala=unpaidTimeHalala+sickHalala+deductionHalala;
  const netHalala=wagesDueHalala-deductionHalala;
  const categorySum=category=>moneySum(withheld.filter(d=>d.category===category).map(d=>d.amountHalala));
  const limits=validateDeductions({wagesHalalas:wagesDueHalala,loanHalalas:categorySum('employer_loan')+advanceHalala,damageHalalas:categorySum('damage'),otherHalalas:moneySum(withheld.filter(d=>!['employer_loan','damage'].includes(d.category)).map(d=>d.amountHalala)),statutoryHalalas:statutoryHalala,verified:true});
  const validation={...limits,wage:{basicSalaryHalala:parts.basicSalaryHalala,allowancesHalala:parts.allowancesHalala,grossHalala},wagesDueHalala,provisionalBasis:false};
  if(netHalala<0){validation.allowed=false;validation.errors=[...validation.errors,'Deductions exceed the wages due in this period'];}
  const sources=[
    ...withheld.map(d=>({id:d.id,category:d.category,amountHalala:d.amountHalala,status:d.status,postingReference:d.postingReference,source:'deduction record'})),
    ...(statutoryHalala>0?[{id:null,category:'gosi',amountHalala:statutoryHalala,status:'derived',source:'GOSI employee share'}]:[]),
    ...(advanceHalala>0?[{id:null,category:'employer_loan',amountHalala:advanceHalala,status:'derived',source:'advance instalment'}]:[])
  ];
  const figures=[];
  if(attendance.absentDays)figures.push('absence '+attendance.absentDays+'d');
  if(attendance.unpaidLeaveDays)figures.push('unpaid leave '+attendance.unpaidLeaveDays+'d');
  if(attendance.sickDays)figures.push('sick '+attendance.sickDays+'d');
  if(attendance.lateMinutes)figures.push('late '+payrollMinutesText(attendance.lateMinutes));
  if(rules.overtime&&attendance.overtimeMinutes)figures.push('overtime '+attendance.overtimeMinutes+'m');
  if(bonusHalala)figures.push('bonus '+halalasToText(bonusHalala));
  if(violationsHalala)figures.push('violation '+halalasToText(violationsHalala));
  if(statutoryHalala)figures.push('GOSI '+halalasToText(statutoryHalala));
  if(advanceHalala)figures.push('advance '+halalasToText(advanceHalala));
  const line={employeeId:employee.id,nameAr:employee.nameAr,nameEn:employee.nameEn,branchId:employee.branchId,
    basicSalaryHalala:parts.basicSalaryHalala,allowancesHalala:parts.allowancesHalala,grossHalala,
    earningsDueHalala:earningsHalala,additionsHalala,unpaidTimeHalala,sickPayAdjustmentHalala:sickHalala,
    wagesDueHalala,deductionHalala,netHalala,employerCostHalala:gosiEmployerHalala,
    additions:{overtimeHalala,bonusHalala,totalHalala:additionsHalala},
    deductions:{absenceHalala,unpaidLeaveHalala,lateHalala:latenessHalala,sickHalala,violationsHalala,otherHalala:otherDeductionHalala,advanceHalala,gosiHalala:statutoryHalala,totalHalala:totalDeductionHalala},
    lateText:payrollMinutesText(attendance.lateMinutes),overtimeText:payrollMinutesText(attendance.overtimeMinutes),
    autoCalculated:true,calculationStatus:'complete',
    explanation:figures.length?figures.join(' · '):'full month, no unpaid time',
    basis:{periodDays:bounds.days,employedDays,salarySource:partGross>0?'components':'totalSalaryHalala',dailyRateHalala:dailyRate,perMinuteHalala:perMinute,
      attendance:{scheduledDays:attendance.scheduledDays,presentDays:attendance.presentDays,absentDays:attendance.absentDays,violationAbsenceDays,payableAbsenceDays:absenceDays,unpaidLeaveDays:attendance.unpaidLeaveDays,sickDays:attendance.sickDays,paidLeaveDays:attendance.paidLeaveDays,lateMinutes:attendance.lateMinutes,overtimeMinutes:attendance.overtimeMinutes,days:attendance.days},
      amounts:{earningsHalala,overtimeHalala,bonusHalala,absenceHalala,unpaidLeaveHalala,latenessHalala,sickHalala,violationsHalala,otherHalala:otherDeductionHalala,statutoryHalala,advanceHalala,authorisedHalala,totalDeductionHalala},
      adjustment:{additionsHalala:bonusHalala,reason:adjustment?.reason||'',updatedAt:adjustment?.updatedAt||null},
      sickBands:bands,gosi:{applicable:rules.gosi,saudi,baseHalala:gosiBaseHalala,employeeHalala:gosiEmployeeHalala,employerHalala:gosiEmployerHalala},
      rules:{...rules}},
    sources,validation};
  if(grossHalala<=0){line.calculationStatus='review_required';line.explanation='No salary is recorded for this employee in '+period+' — enter the reviewed earnings basis before finalising.';line.basis.blocker='salary-missing';}
  return line;
}
function payrollCalculate(db,record){
  const rules=payrollRules(db),bounds=periodBounds(record.period,rules.periodStartDay);
  const employees=listRecords(db,'employees').filter(e=>(e.status==='active'||(e.endDate&&e.endDate>=bounds.start&&e.endDate<=bounds.end))&&(!record.branchId||e.branchId===record.branchId)&&(!e.joinDate||e.joinDate<=bounds.end));
  const lines=employees.map(employee=>{
    const salary=wageFor(db,employee,record.period),withheld=deductionRecords(db,employee.id,record.period),sourceFingerprint=wageFingerprint(db,employee,salary,withheld,record.period),salaryRecord=salaryAsOf(db,employee,bounds.end)||employee;
    let line=autoPayrollLine(db,employee,record.period,salaryRecord,withheld,rules,record.adjustments?.[employee.id]);
    line.sourceFingerprint=sourceFingerprint;
    const old=record.lines?.find(l=>l.employeeId===employee.id&&l.sourceFingerprint===sourceFingerprint&&l.calculationStatus==='complete'&&l.reviewedInput),policy=old?.reviewedInput?getRecord(db,'policies',old.reviewedInput.policyId):null;
    if(old&&policy?.version===old.reviewedInput.policyVersion)line=reviewedLine(db,line,old.reviewedInput);
    return line;
  });
  return {...record,periodStart:bounds.start,periodEnd:bounds.end,lines,totals:payrollTotals(lines),calculatedAt:stamp(),ruleVersion:'simple-2026-11',financialRulesVerified:true,warnings:lines.filter(l=>l.calculationStatus!=='complete').map(l=>(l.nameAr||l.employeeId)+': salary is missing')};
}
// A settlement that closes an employee inside a pay period uses the same facts
// as that period's payroll: effective-dated salary, attendance, and withheld
// deductions. The stored line is preferred when the payroll was already
// calculated, so the settlement and the payroll never show two different wages.
function eosbPayrollContext(db,employeeId,workDate){
  const employee=getRecord(db,'employees',employeeId);
  if(!employee)fail('الموظف غير موجود / Employee does not exist',404);
  const rules=payrollRules(db),date=String(workDate||dateOnly()).slice(0,10);
  const period=payrollPeriodForDate(date,rules.periodStartDay),bounds=periodBounds(period,rules.periodStartDay);
  const throughDate=date<bounds.start?bounds.start:(date>bounds.end?bounds.end:date);
  const salaryRecord=salaryAsOf(db,employee,throughDate)||employee,parts=wageFor(db,employee,period,throughDate);
  const totalHalala=Math.max(0,Number(salaryRecord?.totalSalaryHalala??employee.totalSalaryHalala??0)||0);
  const partGross=parts.basicSalaryHalala+parts.allowancesHalala,grossHalala=partGross>0?partGross:totalHalala;
  const salary={
    basicHalala:Math.round(Number(salaryRecord?.basicSalaryHalala)||0),
    housingHalala:Math.round(Number(salaryRecord?.housingAllowanceHalala)||0),
    transportHalala:Math.round(Number(salaryRecord?.transportAllowanceHalala)||0),
    allowancesHalala:parts.allowancesHalala,
    grossHalala,
    totalHalala,
    dailyRateHalala:Math.round(grossHalala/30),
  };
  const payroll=listRecords(db,'payroll').find(p=>p.period===period)||null;
  let line=throughDate>=bounds.end?payroll?.lines?.find(l=>l.employeeId===employeeId&&l.calculationStatus==='complete'):null;
  let source='calculated';
  if(!line){
    line=autoPayrollLine(db,employee,period,salaryRecord,deductionRecords(db,employeeId,period),rules,payroll?.adjustments?.[employeeId],{throughDate});
  }
  if(line)source=throughDate>=bounds.end&&payroll?.lines?.some(l=>l.employeeId===employeeId&&l.calculationStatus==='complete')?'payroll':'calculated';
  const deductions=line.deductions||{};
  const violationsHalala=Math.round(Number(deductions.violationsHalala)||0);
  const otherHalala=Math.round(Number(deductions.otherHalala)||0);
  const advanceHalala=Math.round(Number(deductions.advanceHalala)||0);
  return {
    employeeId:employee.id,
    period,periodStart:bounds.start,periodEnd:bounds.end,throughDate,
    source,
    payroll:payroll?{id:payroll.id,status:payroll.status,period:payroll.period}:null,
    salary,
    salaryDueHalala:Math.round(Number(line.wagesDueHalala??line.earningsDueHalala)||0),
    penaltyTotalHalala:violationsHalala+otherHalala,
    advanceHalala,
    line:{
      grossHalala:line.grossHalala,
      earningsDueHalala:line.earningsDueHalala,
      additionsHalala:line.additionsHalala,
      unpaidTimeHalala:line.unpaidTimeHalala,
      wagesDueHalala:line.wagesDueHalala,
      deductionHalala:line.deductionHalala,
      netHalala:line.netHalala,
      additions:line.additions||{},
      deductions,
      calculationStatus:line.calculationStatus,
      explanation:line.explanation,
    },
  };
}
function reviewPayrollLine(db,record,body,user,audit){
  requireReason(body);if(Number(body.version)!==record.version)fail('Payroll changed; refresh and retry',409);if(!['draft','validated'].includes(record.status))fail('Only an open payroll can accept reviewed inputs',409);required(body.employeeId,'Employee');required(body.earningsDueHalala,'Explicit reviewed earnings amount (zero must be entered)');required(body.policyId,'Effective policy');required(body.ruleReference,'Rule reference');required(body.evidenceReference,'Evidence reference');const policy=getRecord(db,'policies',body.policyId);if(!policy||policy.status==='archived'||policy.effectiveDate>periodBounds(record.period,payrollRules(db).periodStartDay).end)fail('Choose an applicable effective policy',409);const calculated=payrollCalculate(db,record),index=calculated.lines.findIndex(l=>l.employeeId===body.employeeId);if(index<0)fail('Employee is not in this payroll period',404);const input={employeeId:body.employeeId,period:record.period,policyId:policy.id,policyVersion:policy.version,policySnapshot:policy,ruleReference:String(body.ruleReference),evidenceReference:String(body.evidenceReference),reason:String(body.reason),reviewedBy:user.id,reviewedAt:stamp()};for(const key of ['earningsDueHalala','additionsHalala','unpaidTimeHalala','sickPayAdjustmentHalala','employerCostHalala'])input[key]=exactMoney(body[key]??0,key);calculated.lines[index]=reviewedLine(db,calculated.lines[index],input);calculated.totals=payrollTotals(calculated.lines);calculated.status='draft';calculated.warnings=calculated.lines.some(l=>l.calculationStatus!=='complete')?['Some employee lines still require reviewed earnings inputs.']:[];return updateRecord(db,'payroll',record.id,calculated,{audit,internal:true});
}
function reviewPayrollLines(db,record,body,user,audit){
  requireReason(body);
  if(Number(body.version)!==record.version)fail('Payroll changed; refresh and retry',409);
  if(!['draft','validated'].includes(record.status))fail('Only an open payroll can accept reviewed inputs',409);
  required(body.policyId,'Effective policy');const policy=getRecord(db,'policies',body.policyId);
  if(!policy||policy.status==='archived'||policy.effectiveDate>periodBounds(record.period,payrollRules(db).periodStartDay).end)fail('Choose an applicable effective policy',409);
  required(body.ruleReference,'Rule reference');required(body.evidenceReference,'Evidence reference');
  const inputs=Array.isArray(body.lines)?body.lines:[];
  if(!inputs.length)fail('احسب المسير ثم أرسل البنود للمراجعة / Calculate the payroll first, then send the lines to review',400);
  const calculated=payrollCalculate(db,record),seen=new Set();
  for(const item of inputs){
    const index=calculated.lines.findIndex(l=>l.employeeId===item.employeeId);
    if(index<0)fail('Employee is not in this payroll period',404);
    if(seen.has(item.employeeId))fail('A reviewed line appears twice',400);
    seen.add(item.employeeId);
    const input={employeeId:item.employeeId,period:record.period,policyId:policy.id,policyVersion:policy.version,policySnapshot:policy,ruleReference:String(body.ruleReference),evidenceReference:String(body.evidenceReference),reason:String(body.reason),reviewedBy:user.id,reviewedAt:stamp()};
    for(const key of ['earningsDueHalala','additionsHalala','unpaidTimeHalala','sickPayAdjustmentHalala','employerCostHalala'])input[key]=exactMoney(item[key]??0,key);
    calculated.lines[index]=reviewedLine(db,calculated.lines[index],input);
  }
  calculated.totals=payrollTotals(calculated.lines);
  calculated.status='draft';
  calculated.warnings=calculated.lines.some(l=>l.calculationStatus!=='complete')?['Some employee lines still require reviewed earnings inputs.']:[];
  return updateRecord(db,'payroll',record.id,calculated,{audit,internal:true});
}
function variables(db,employee,event,body,user){employee=employee||{};
  const company=keyValue(db,'company',{}),contract=employee.id?listRecords(db,'contracts').filter(c=>c.employeeId===employee.id&&c.status==='active').sort((a,b)=>b.startDate.localeCompare(a.startDate))[0]:undefined,branch=employee.branchId?getRecord(db,'branches',employee.branchId):undefined,job=employee.jobTitleId?getRecord(db,'jobs',employee.jobTitleId):undefined,department=employee.departmentId?getRecord(db,'departments',employee.departmentId):undefined,salary=employee.id?salaryAsOf(db,employee,dateOnly()):null;
  const map={'employee.name_ar':employee.nameAr,'employee.name_en':employee.nameEn,'employee.display_name':employee.nameAr||employee.nameEn,'employee.iqama_number':employee.iqamaNumber,'employee.job_title_ar':job?.nameAr||employee.jobTitle,'employee.job_title':job?.nameAr||job?.nameEn||employee.jobTitle,'employee.department':department?.nameAr||department?.nameEn,'employee.branch_name_ar':branch?.nameAr,'employee.join_date':employee.joinDate,'employee.salary':salary?(salary.basicSalaryHalala/100).toFixed(2):undefined,'employee.phone':employee.phone,'employee.email':employee.email,'salary.basic':salary?(salary.basicSalaryHalala/100).toFixed(2):undefined,'salary.gross':salary?((salary.basicSalaryHalala||0)+(salary.allowancesHalala||0))/100:undefined,'contract.end_date':contract?.endDate,'company.name_ar':company.nameAr||'شركة تجريبية','company.name_en':company.nameEn||'Sample Company','document.issue_date':dateOnly()};
  if(map['salary.gross']!==undefined)map['salary.gross']=map['salary.gross'].toFixed(2);
  let sourceJobPermission=null;
  if(!map['employee.job_title']){const sourceValue=employee.customValues?.company_source_job_title,field=listRecords(db,'customFields').find(field=>field.key==='company_source_job_title'&&field.status!=='archived');let classification=field?.classification==='health'?'medical':field?.classification||'general';if(field&&typeof sourceValue==='string'&&sourceValue.trim()&&templateInputClassifications.has(classification)&&(classification==='general'||isAdmin(user)||user.permissions?.[classification])){map['employee.job_title']=sourceValue;if(classification!=='general')sourceJobPermission=classification;}}
  for(const [key,value] of Object.entries(employee.customValues||{}))map[`custom.${key}`]=value;
  if(event)for(const [key,value] of Object.entries(event).filter(([field])=>['startDate','endDate','workDate','businessDate','issueDate','expiryDate','name','nameAr','nameEn','days','type','status','amountHalala','expectedHalala','countedHalala','varianceHalala','reason','reference','period','legalBasis'].includes(field))){const name=key.replace(/[A-Z]/g,char=>'_'+char.toLowerCase());if(body.eventType)map[`${body.eventType}.${name}`]=value;}
  if(event?.amountHalala!==undefined)map['deduction.amount']=(event.amountHalala/100).toFixed(2);return {map,sourceJobPermission};
}
// A commencement form filled as "new hire" creates the employee it names. The
// identity number is the natural key: if it already belongs to someone, this is
// a return from vacation, not a new hire, and the caller is told so.
function hireFromForm(db,preview,user,audit){
  const values=preview.inputs||{};
  const name=String(values.employee_name||'').trim(),identity=String(values.identity_number||'').trim();
  if(!name||!identity)fail('اسم الموظف ورقم الهوية مطلوبان / Employee name and identity number are required',400);
  const typedJob=String(values.job_title||'').trim();
  const matchedJob=typedJob?listRecords(db,'jobs').find(job=>job.nameAr===typedJob||job.nameEn===typedJob):null;
  const existing=listRecords(db,'employees').find(employee=>employee.iqamaNumber===identity);
  if(existing)fail('رقم الهوية مسجل بالفعل؛ استخدم «العودة من الإجازة» / This identity already belongs to an employee; use “returning from vacation”',409);
  return createRecord(db,'employees',{
    nameAr:name,nameEn:name,iqamaNumber:identity,
    jobTitle:values.job_title||undefined,jobTitleId:matchedJob?.id,
    joinDate:values.commencement_date,phone:values.phone||undefined,email:values.email||undefined,
    nationalAddress:values.national_address||undefined,
    iban:values.bank_account||undefined,status:'active',
  },{audit});
}

// Employee variables a form may print as a blank cell. A real register often has
// no phone or e-mail recorded, and a form that refuses to be issued because of
// that is useless. The employee's name and identity number stay mandatory: a
// document that cannot identify the person must not be issued.
const optionalEmployeeVariables=new Set(['employee.phone','employee.email','employee.department','employee.branch_name_ar','employee.job_title','employee.job_title_ar']);
// Computed inputs are produced here, never accepted from the client: the
// violation form's four penalties and its deduction follow from the schedule row
// picked in the form and from the employee's basic wage.
function applyDerivedInputs(template,answers,employee,body,strict){
  const fields=answers.fields||[];
  if(!fields.some(field=>field.derived==='violation_penalty'))return;
  const inputs=body.inputs||{},fill=violationFill({employee,violationRow:inputs.violation_row,violationRepeat:inputs.violation_repeat,lang:template.language==='en'?'en':'ar'});
  // A preview keeps rendering while the operator is still filling the form, so a
  // missing schedule row only blocks the actual issuance.
  if(!fill){if(strict)fail('اختر بند المخالفة ومرة التكرار من الجدول / Choose the violation row and its repetition from the schedule',409);return;}
  fill.penalties.forEach((text,index)=>{
    const key=`penalty_${index+1}`;
    answers.values[key]=text;answers.resolvedInputs[key]=text;answers.formatted[key]=text;
  });
  if(fields.some(field=>field.derived==='violation_penalty_amount')){
    const amountText=fill.amountText||'0.00';
    // The field and the paper name the penalty («خصم أجر 10%»); the figure itself
    // stays on the record and in the ledger, never on the signed sheet.
    const printedText=fill.approvedText||amountText;
    answers.values.deduction_amount=amountText;
    answers.resolvedInputs.deduction_amount=printedText;
    answers.formatted.deduction_amount=printedText;
  }
}
export function previewTemplate(db,template,employee,event,body,user){
const suppliedInputs=body.inputs===undefined?{}:body.inputs,{map,sourceJobPermission}=variables(db,employee,event,body,user),answers=validateTemplateInputs(template,suppliedInputs,map),missing=[...answers.missing],used={},requiredPermissions=new Set(answers.permissions);
applyDerivedInputs(template,answers,employee,body,body.post===true);
// A value the server computed fills the field it belongs to, so it must not be
// reported as a missing answer; a derived field is never the operator's to fill.
for(let index=missing.length-1;index>=0;index--){
  const key=missing[index].slice(6),field=answers.fields.find(entry=>entry.key===key);
  if(field?.derived||String(answers.formatted[key]??'')!=='')missing.splice(index,1);
}
for(const [key,value]of Object.entries(answers.formatted))map[`input.${key}`]=value;
// A ticked option list is printed from the answer itself: {{input.type__annual}}
// renders ☑ when that option is chosen and ☐ when it is not, so the Word file
// needs no drawing and only one option can ever be marked.
for(const field of answers.fields){
 if(field.type==='boolean'){map[`input.${field.key}__tick`]=answers.resolvedInputs[field.key]===true?'\u2611':'\u2610';continue;}
 if(field.type!=='dropdown')continue;
 for(const option of field.options||[])map[`input.${field.key}__${option.value}`]=answers.resolvedInputs[field.key]===option.value?'\u2611':'\u2610';
}
if(sourceJobPermission&&answers.fields.some(field=>field.defaultVariable==='employee.job_title'&&!Object.hasOwn(suppliedInputs,field.key)&&answers.resolvedInputs[field.key]!==undefined))requiredPermissions.add(sourceJobPermission);
for(const permission of answers.permissions)if(!isAdmin(user)&&!user.permissions?.[permission])fail('لا تملك صلاحية بيانات هذا النموذج / Template contains restricted inputs',403);
const content=String(template.content).replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g,(all,key)=>{
let permission;if(/^(salary|deduction|deductions|advance|advances|payroll)\./.test(key))permission='salary';if(key==='employee.iqama_number')permission='identity';if(key==='employee.job_title'&&sourceJobPermission)permission=sourceJobPermission;if(key.startsWith('custom.')){const field=listRecords(db,'customFields').find(f=>f.key===key.slice(7));let classification=field?.classification||'general';if(classification==='health')classification='medical';if(classification!=='general')permission=classification;}if(key.startsWith('input.')){const field=answers.fields.find(field=>field.key===key.slice(6));if(field?.classification&&field.classification!=='general')permission=field.classification;}
const eventPrefix=body.eventType?`${body.eventType}.`:null,valuePermissions=new Set(permission?[permission]:[]);
if(event&&eventPrefix&&key.startsWith(eventPrefix)){const classification=event.classification==='health'?'medical':event.classification;if(classification&&classification!=='general')valuePermissions.add(classification);if((body.eventType==='leave'&&event.type==='sick')||/health|medical|sick/i.test(event.type||''))valuePermissions.add('medical');if(['document','documents'].includes(body.eventType)){if(/iqama|passport|identity|national[_ -]?id/i.test(event.type||''))valuePermissions.add('identity');if(/bank|iban/i.test(event.type||''))valuePermissions.add('bank');}}
for(const requiredPermission of valuePermissions){requiredPermissions.add(requiredPermission);if(!isAdmin(user)&&!user.permissions?.[requiredPermission])fail('لا تملك صلاحية متغيرات هذا النموذج / Template contains restricted variables',403);}
if(key.startsWith('input.')&&answers.fields.some(field=>field.key===key.slice(6)&&!field.required)&&map[key]==='')return '';
if(optionalEmployeeVariables.has(key)&&(map[key]===undefined||map[key]===null||map[key]===''))return '';
// A missing value prints as an empty cell, so a partly filled form can be
// printed like a blank paper form; the missing list still blocks issuance.
if(map[key]===undefined||map[key]===null||map[key]===''){missing.push(key);return '';}used[key]=map[key];return escapeTemplateValue(map[key]);
});return {content,missing:[...new Set(missing)],variables:used,inputs:answers.values,resolvedInputs:answers.resolvedInputs,formatted:answers.formatted,fields:answers.fields,requiredPermissions:[...requiredPermissions],language:template.language||'ar',layoutProfile:template.layoutProfile||'default',templateVersion:template.templateVersion};
}
// Locking writes one payroll_prepared ledger row per line. Undoing or removing a
// locked run must write the mirror image, otherwise a later lock of the same period
// would count the same wages twice in any ledger-based report.
function reversePreparedLedger(db,record,reason){
  if(!record.lockSequence||!Array.isArray(record.snapshot?.lines)||!record.snapshot.lines.length)return;
  for(const line of record.snapshot.lines)ledger(db,{employeeId:line.employeeId,entity:'payroll',recordId:record.id,kind:'payroll_prepared_reversal',amountHalala:-Math.abs(Number(line.netHalala)||0),reference:`payroll:${record.id}:${record.lockSequence}:${line.employeeId}:prepared-reversed`,data:{period:record.period,reason,reversalOf:`payroll:${record.id}:${record.lockSequence}:${line.employeeId}:prepared`,manualEvidenceOnly:true,notAWageTransfer:true}});
}
function payrollAction(db,record,action,body,user,audit){
  if(action==='reopen'){requireReason(body);if(record.status!=='locked')fail('Only locked unpaid payroll can be reopened',409);reversePreparedLedger(db,record,body.reason);return updateRecord(db,'payroll',record.id,{status:'draft',reopenReason:body.reason,reopenedAt:stamp(),reopenedBy:user.id,previousSnapshots:[...(record.previousSnapshots||[]),record.snapshot],snapshot:null},{audit,internal:true});}
  if(action==='discard'){
    requireReason(body);
    if(body.version!==undefined&&Number(body.version)!==record.version)fail('Payroll changed; refresh and retry',409);
    if(['settled','paid'].includes(record.status))fail('A settled payroll cannot be removed',409);
    if(!['draft','calculated','validated','approved','locked'].includes(record.status))fail('This payroll cannot be removed',409);
    reversePreparedLedger(db,record,body.reason);
    // Back to draft before the bin: restoring a removed payroll must not bring
    // back a "locked" run whose prepared rows were already reversed.
    updateRecord(db,'payroll',record.id,{status:'draft',snapshot:null,discardReason:body.reason,discardedAt:stamp(),discardedBy:user.id},{audit,internal:true});
    moveToTrash(db,{collection:'payroll',recordId:record.id,userId:user.id,reason:body.reason,audit,preparationReversed:true});
    return {id:record.id,collection:'payroll',status:'trashed',period:record.period};
  }
  if(action==='unsettle'){
    requireReason(body);
    if(!['settled','paid'].includes(record.status))fail('Only a settled payroll can have its settlement undone',409);
    if(body.version!==undefined&&Number(body.version)!==record.version)fail('Payroll changed; refresh and retry',409);
    for(const line of record.snapshot?.lines||[])ledger(db,{employeeId:line.employeeId,entity:'payroll',recordId:record.id,kind:'payroll_settlement_reversal',amountHalala:-Math.abs(Number(line.netHalala)||0),reference:`payroll:${record.id}:${record.lockSequence}:${line.employeeId}:settlement-reversed`,data:{period:record.period,reason:body.reason,settlementReference:record.settlementReference||null,manualEvidenceOnly:true,notAWageTransfer:true}});
    return updateRecord(db,'payroll',record.id,{status:'locked',settlementReference:null,settledAt:null,previousSettlementReference:record.settlementReference||null,previousSettledAt:record.settledAt||null,settlementReversalReason:body.reason,settlementReversedAt:stamp(),settlementReversedBy:user.id},{audit,internal:true});
  }
  if(action==='settle'){
    if(record.status==='settled'){if(body.reference&&body.reference!==record.settlementReference)fail('This payroll already has a different settlement reference',409);return record;}
    if(record.status!=='locked')fail('Lock payroll before recording settlement',409);required(body.reference,'Manual settlement evidence reference');
    for(const line of record.snapshot?.lines||[])ledger(db,{employeeId:line.employeeId,entity:'payroll',recordId:record.id,kind:'payroll_settlement_recorded',amountHalala:line.netHalala,reference:`payroll:${record.id}:${record.lockSequence}:${line.employeeId}:settled`,data:{reference:body.reference,period:record.period,manualEvidenceOnly:true,notAWageTransfer:true}});
    return updateRecord(db,'payroll',record.id,{status:'settled',settlementReference:body.reference,settledAt:stamp(),settlementNote:'Recorded external settlement evidence; this application did not transfer wages.'},{audit,internal:true});
  }
  if(action==='adjust-lines'){
    if(!['draft','calculated','validated'].includes(record.status))fail('Only an unapproved payroll can be adjusted',409);
    requireReason(body);
    const items=Array.isArray(body.lines)?body.lines:[];
    if(!items.length)fail('Provide at least one payroll line adjustment');
    const current=payrollCalculate(db,record),adjustments={...(record.adjustments||{})};
    for(const item of items){
      const line=current.lines.find(l=>l.employeeId===item.employeeId);
      if(!line)fail('Payroll line not found',404);
      const amount=Number(item.additionsHalala??0);
      if(!Number.isSafeInteger(amount)||amount<0)fail('Additions must be a non-negative whole amount in halalas');
      adjustments[line.employeeId]={additionsHalala:amount,reason:body.reason,updatedBy:user.id,updatedAt:stamp()};
    }
    return updateRecord(db,'payroll',record.id,{...payrollCalculate(db,{...record,adjustments}),adjustments,status:'draft'},{audit,internal:true});
  }
  if(['locked','settled','paid'].includes(record.status)){if(action==='lock'&&record.status==='locked')return record;fail('Payroll is locked',409);}
  const calculated=payrollCalculate(db,record);
  if(action==='calculate')return updateRecord(db,'payroll',record.id,{...calculated,status:'draft'},{audit,internal:true});
  if(action==='validate'){if(calculated.lines.some(l=>l.netHalala<0))fail('Negative payroll net requires correction',409);return updateRecord(db,'payroll',record.id,{...calculated,status:'validated'},{audit,internal:true});}
  if(!calculated.lines.length||calculated.lines.some(line=>line.calculationStatus!=='complete'))fail('Payroll calculations remain incomplete; enter the missing salary basis for every line',409,'PAYROLL_CALCULATION_INCOMPLETE');
  if(calculated.lines.some(line=>line.netHalala<0))fail('Payroll net cannot be negative; correct salary, unpaid time or deductions',409,'DEDUCTION_LIMIT');
  if(action==='approve'){if(record.status!=='validated')fail('Validate payroll first',409);if(!body.reviewConfirmed)fail('Explicit payroll reconciliation review required',409);return updateRecord(db,'payroll',record.id,{...calculated,status:'approved',approvedBy:user.id,approvedAt:stamp()},{audit,internal:true});}
  if(action==='lock'){
    if(record.status!=='approved')fail('Approve payroll first',409);if(calculated.lines.some(l=>l.sources.some(s=>s.source==='deduction record'&&s.status!=='posted')))fail('Post each separately approved lawful deduction before locking this payroll',409);
    const lockSequence=(record.lockSequence||0)+1,snapshot={...calculated,status:'locked',lockSequence,lockedAt:stamp(),lockedBy:user.id};
    for(const line of calculated.lines)ledger(db,{employeeId:line.employeeId,entity:'payroll',recordId:record.id,kind:'payroll_prepared',amountHalala:line.netHalala,reference:`payroll:${record.id}:${lockSequence}:${line.employeeId}:prepared`,data:{period:record.period,sourceFingerprint:line.sourceFingerprint,policyId:line.reviewedInput?.policyId||null,policyVersion:line.reviewedInput?.policyVersion||null,manualEvidenceOnly:true,notAWageTransfer:true}});
    return updateRecord(db,'payroll',record.id,{...calculated,status:'locked',snapshot,lockSequence,lockedAt:snapshot.lockedAt,lockedBy:user.id},{audit,internal:true});
  }
  fail('Unsupported payroll action',404);
}
function clockMinute(value){if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))fail('Shift times must use HH:mm');const [h,m]=value.split(':').map(Number);return h*60+m;}
function shiftWindows(shift){
const segments=shift.segments?.length?shift.segments:[{start:shift.startTime||shift.scheduledStart,end:shift.endTime||shift.scheduledEnd}];
if(!Array.isArray(segments)||segments.length>6)fail('A shift supports one to six scheduled segments');
let previousEnd=null,firstStart=null;
return segments.map(segment=>{const start=segment.start||segment.scheduledStart,end=segment.end||segment.scheduledEnd;let startMinute=clockMinute(start),endMinute=clockMinute(end);if(previousEnd!==null&&(previousEnd>=1440&&startMinute<previousEnd||startMinute<firstStart))startMinute+=1440;if(endMinute<=startMinute)endMinute+=1440;if(previousEnd!==null&&startMinute<previousEnd)fail('Scheduled shift segments overlap');firstStart??=startMinute;if(endMinute<=startMinute||endMinute-firstStart>1440)fail('A designated work-date schedule cannot exceed 24 hours');previousEnd=endMinute;return {start,end,startMinute,endMinute};});
}
function shiftEffectiveOn(shift,date){if(!shift)return true;if(shift.effectiveFrom&&date<shift.effectiveFrom)return false;if(shift.effectiveTo&&date>shift.effectiveTo)return false;return true;}
function assignmentActive(assignment,date){if(assignment.status!=='active'||date<assignment.startDate||(assignment.endDate&&date>assignment.endDate))return false;if(!(assignment.weekdays||[0,1,2,3,4,5,6]).includes(asDate(date).getUTCDay()))return false;const week=Math.floor(daysBetween(assignment.rotationAnchorDate||assignment.startDate,date)/7);return week>=0&&week%(assignment.rotationWeeks||1)===(assignment.rotationOffset||0);}
function assignmentWindows(db,assignment){return assignment.shiftSnapshot?.windows||shiftWindows(getRecord(db,'shifts',assignment.shiftId)||{});}
function validateAssignmentConflict(db,assignment,excludeId){
const currentShift=getRecord(db,'shifts',assignment.shiftId);const windows=assignment.shiftSnapshot?.windows||shiftWindows(currentShift);const others=listRecords(db,'shiftAssignments').filter(a=>a.id!==excludeId&&a.employeeId===assignment.employeeId&&a.status==='active');
for(const other of others){const start=[assignment.startDate,addDays(other.startDate,-1)].sort().at(-1),finiteEnds=[assignment.endDate,other.endDate?addDays(other.endDate,1):null].filter(Boolean);const end=finiteEnds.length?finiteEnds.sort()[0]:addDays(start,392);if(end<start)continue;const stop=end<addDays(start,392)?end:addDays(start,392),otherShift=getRecord(db,'shifts',other.shiftId),otherWindows=assignmentWindows(db,other);for(let day=start;day<=stop;day=addDays(day,1)){if(!assignmentActive(assignment,day)||!shiftEffectiveOn(currentShift,day))continue;for(const offset of [-1,0,1]){const otherDay=addDays(day,offset);if(!assignmentActive(other,otherDay)||!shiftEffectiveOn(otherShift,otherDay))continue;for(const a of windows)for(const b of otherWindows)if(a.startMinute<b.endMinute+offset*1440&&a.endMinute>b.startMinute+offset*1440)fail('تكليفات الورديات متداخلة / Assigned shift times overlap',409);}}}
}
function snapshotShift(shift){return {shiftId:shift.id,shiftVersion:shift.version,nameAr:shift.nameAr,nameEn:shift.nameEn,attendanceMethod:shift.attendanceMethod||'fingerprint',graceMinutes:shift.graceMinutes||0,lateTreatment:normalizeLateTreatment(shift.lateTreatment),windows:shiftWindows(shift)};}
export function schedulesForDate(db,workDate){
if(!validDate(workDate))fail('A work date in YYYY-MM-DD is required');const employees=new Map(listRecords(db,'employees').map(e=>[e.id,e])),approved=listRecords(db,'leave').filter(l=>['approved','completed'].includes(l.status)&&l.startDate<=workDate&&l.endDate>=workDate),holidays=listRecords(db,'holidays'),overtime=listRecords(db,'overtimeRequests').filter(o=>o.status==='approved'),ramadanDay=isRamadanDate(workDate);const rows=[];
for(const assignment of listRecords(db,'shiftAssignments')){if(!assignmentActive(assignment,workDate))continue;const employee=employees.get(assignment.employeeId);if(!employee||employee.status==='archived'||employee.joinDate&&employee.joinDate>workDate||employee.endDate&&employee.endDate<workDate||employee.status!=='active'&&!employee.endDate)continue;const shift=getRecord(db,'shifts',assignment.shiftId);if(!shift||!shiftEffectiveOn(shift,workDate))continue;const snapshot=assignment.shiftSnapshot||snapshotShift(shift),leave=approved.find(l=>l.employeeId===employee.id),branchId=assignment.branchId||employee.branchId||null,holiday=holidayForDate(holidays,workDate,branchId),approvedOvertimeMinutes=overtime.filter(o=>o.employeeId===employee.id&&o.workDate===workDate).reduce((sum,o)=>sum+(Number(o.plannedMinutes)||0),0);rows.push({employeeId:employee.id,branchId,shiftId:assignment.shiftId,assignmentId:assignment.id,assignmentVersion:assignment.version,workDate,attendanceMethod:snapshot.attendanceMethod||'fingerprint',scheduledStart:snapshot.windows[0].start,scheduledEnd:snapshot.windows.at(-1).end,segments:snapshot.windows.map(w=>({scheduledStart:w.start,scheduledEnd:w.end})),graceMinutes:snapshot.graceMinutes,lateTreatment:snapshot.lateTreatment||LATE_FULL_AFTER_GRACE,scheduleSnapshot:snapshot,approvedLeave:!!leave,leaveId:leave?.id,holiday:holiday?{id:holiday.id,nameAr:holiday.nameAr,nameEn:holiday.nameEn,paid:holiday.paid!==false}:null,ramadanApplicable:ramadanDay&&employee.ramadanReducedHours===true,approvedOvertimeMinutes});}return rows;
}
function attendanceCalculation(record,schedule,now=new Date()){
const snapshot=record.scheduleSnapshot||schedule.scheduleSnapshot;const baseWindows=snapshot?.windows||shiftWindows({startTime:record.scheduledStart||schedule.scheduledStart,endTime:record.scheduledEnd||schedule.scheduledEnd,segments:record.segments||schedule.segments});const actualSegments=record.segments?.length?record.segments:null;
const workDate=record.workDate||schedule.workDate,lateTreatment=normalizeLateTreatment(snapshot?.lateTreatment||record.lateTreatment||schedule.lateTreatment);
// Ramadan reduced hours are a calculation-time policy overlay: the frozen shift
// snapshot keeps its original windows while an applicable employee's scheduled
// windows are capped for this work date. Manual segmented records keep their own.
const policy=schedule.ramadanApplicable&&!actualSegments?workingTimePolicy({windows:baseWindows,workDate,ramadanApplicable:true}):null;const windows=policy?policy.windows:baseWindows;
const segments=windows.map((w,i)=>({scheduledStart:w.start,scheduledEnd:w.end,checkIn:actualSegments?.[i]?.checkIn??(windows.length===1?record.checkIn:null),checkOut:actualSegments?.[i]?.checkOut??(windows.length===1?record.checkOut:null)}));const summary=attendanceSummary({workDate,segments,graceMinutes:snapshot?.graceMinutes??record.graceMinutes??schedule.graceMinutes??0,lateTreatment});const {segments:segmentSummaries,...totals}=summary;const hasPunch=segments.some(s=>s.checkIn||s.checkOut),lastEnd=asDate(workDate).getTime()+(baseWindows.at(-1).endMinute-180)*60000,firstStart=asDate(workDate).getTime()+(baseWindows[0].startMinute-180)*60000;
if(schedule.approvedLeave){totals.status=hasPunch?'leave_conflict':'on_leave';totals.exception=hasPunch;}else if(now.getTime()<lastEnd&&totals.status!=='invalid_sequence'){if(!hasPunch){totals.status=now.getTime()<firstStart?'scheduled':'awaiting_punch';totals.exception=false;}else if(totals.missingPunches){totals.status='in_progress';totals.exception=false;}}
// Lateness is final only for a day that has ended; while the shift is still running the record reports
// zero late minutes until the closing punch (or the end of the shift) settles the day.
if(['scheduled','awaiting_punch','in_progress'].includes(totals.status)){totals.lateMinutes=0;totals.policyLateMinutes=0;}
// A company holiday removes the work expectation for the day: no lateness or
// early-departure exceptions, while any punches remain visible as worked time.
if(schedule.holiday&&!schedule.approvedLeave&&!record.manualStatus){totals.status='holiday';totals.exception=false;totals.lateMinutes=0;totals.policyLateMinutes=0;totals.earlyDepartureMinutes=0;}
// On a holiday the scheduled base is zero, so all worked time is overtime.
const overtime=overtimePolicy({workedMinutes:totals.workedMinutes||0,scheduledMinutes:schedule.holiday&&!schedule.approvedLeave?0:totals.scheduledMinutes||0,approvedMinutes:schedule.approvedOvertimeMinutes||0});
return {...totals,...(manualAttendance(record,schedule)||{}),segmentSummaries,segments:windows.length>1?segments:undefined,hasCheckIn:segments.some(s=>s.checkIn),hasCheckOut:segments.some(s=>s.checkOut),...(manualAttendance(record,schedule)||{}),...(record.medicalReportAccepted&&!schedule.approvedLeave?{status:'excused',exception:false}:{}),scheduleSnapshot:snapshot||{windows:baseWindows,graceMinutes:record.graceMinutes||schedule.graceMinutes||0},scheduledStart:windows[0].start,scheduledEnd:windows.at(-1).end,approvedLeave:schedule.approvedLeave||false,leaveId:schedule.leaveId||null,automaticDeductionHalalas:0,lateTreatment,holiday:schedule.holiday||null,ramadanCapped:!!policy?.ramadanCapped,overtimeMinutes:overtime.overtimeMinutes,approvedOvertimeMinutes:overtime.approvedOvertimeMinutes,unapprovedOvertimeMinutes:overtime.unapprovedOvertimeMinutes,overtimeRequestedMinutes:schedule.approvedOvertimeMinutes||0,overtimeReviewRequired:overtime.exceedsDailyCap||overtime.unapprovedOvertimeMinutes>0};
}
export function recalculateAttendance(db,{fromDate=dateOnly(),toDate=fromDate,now=new Date(),audit}={}){
if(!validDate(fromDate)||!validDate(toDate)||toDate<fromDate||daysBetween(fromDate,toDate)>92)fail('Attendance recalculation requires an explicit range of at most 93 days');const outcome={created:0,updated:0,unchanged:0,skippedLocked:[],skippedTrashed:0,fromDate,toDate};
return inTransaction(db,()=>{for(let date=fromDate;date<=toDate;date=addDays(date,1)){if(payrollLocked(db,date)){outcome.skippedLocked.push(date);continue;}const schedules=schedulesForDate(db,date),allExisting=listRecords(db,'attendance').filter(a=>a.workDate===date),existing=allExisting.filter(a=>!a.manualOverride),protectedRecords=allExisting.filter(a=>a.manualOverride),seen=new Set();const trashedForDate=db.prepare("SELECT a.data FROM attendance a JOIN trash_items t ON t.collection='attendance' AND t.record_id=a.id WHERE json_extract(a.data,'$.workDate')=?").all(date).map(r=>JSON.parse(r.data));for(const schedule of schedules){const daySchedules=schedules.filter(s=>s.employeeId===schedule.employeeId);let record=existing.find(a=>a.employeeId===schedule.employeeId&&a.shiftId===schedule.shiftId)||protectedRecords.find(a=>a.employeeId===schedule.employeeId&&a.shiftId===schedule.shiftId);if(!record&&daySchedules.length===1)record=existing.find(a=>a.employeeId===schedule.employeeId&&!a.shiftId)||protectedRecords.find(a=>a.employeeId===schedule.employeeId&&!a.shiftId);const sourceReference=`schedule:${schedule.assignmentId}:${date}`;const trashedMatch=trashedForDate.find(a=>a.employeeId===schedule.employeeId&&a.shiftId===schedule.shiftId)||(daySchedules.length===1&&trashedForDate.find(a=>a.employeeId===schedule.employeeId&&!a.shiftId))||trashedForDate.find(a=>a.sourceReference===sourceReference);const source=record||{employeeId:schedule.employeeId,shiftId:schedule.shiftId,workDate:date,source:'schedule',sourceReference,checkIn:null,checkOut:null,originalEvents:{checkIn:null,checkOut:null,recordedAt:stamp()},corrections:[]};const calculated={...attendanceCalculation(source,schedule,now),employeeId:schedule.employeeId,shiftId:schedule.shiftId,assignmentId:schedule.assignmentId,assignmentVersion:record?.assignmentVersion||schedule.assignmentVersion,branchId:schedule.branchId};if(record){seen.add(record.id);if(record.manualOverride){outcome.unchanged++;continue;}const changed=Object.entries(calculated).some(([k,v])=>JSON.stringify(record[k])!==JSON.stringify(v));if(changed){updateRecord(db,'attendance',record.id,{...calculated,lastCalculatedAt:stamp(),calculationReason:'schedule_recalculation'},{audit,internal:true});outcome.updated++;}else outcome.unchanged++;}else if(trashedMatch){outcome.skippedTrashed++;continue;}else{const data={...source,...calculated,status:calculated.status};const id=randomUUID(),created=store(db,'attendance',data,id,1);auditEvent(audit,'attendance.calculated','attendance',id,null,created,'Scheduled attendance summary; no automatic financial posting');outcome.created++;}}
for(const record of existing.filter(r=>!seen.has(r.id)&&!schedules.some(s=>s.employeeId===r.employeeId&&s.shiftId===r.shiftId))){if(!record.scheduledStart&&!record.scheduleSnapshot)continue;const shift=record.shiftId?getRecord(db,'shifts',record.shiftId):null;if(shift&&!shiftEffectiveOn(shift,date))continue;const leave=listRecords(db,'leave').find(l=>l.employeeId===record.employeeId&&['approved','completed'].includes(l.status)&&l.startDate<=date&&l.endDate>=date);const calculated=attendanceCalculation(record,{approvedLeave:!!leave,leaveId:leave?.id},now);if(Object.entries(calculated).some(([k,v])=>JSON.stringify(record[k])!==JSON.stringify(v))){updateRecord(db,'attendance',record.id,{...calculated,lastCalculatedAt:stamp()},{audit,internal:true});outcome.updated++;}else outcome.unchanged++;}
}return outcome;});
}
// A work day is final only after it has ended: close the last few finished days so records that never
// received both punches resolve to absent or missing punch instead of staying "in progress" forever.
let lastAttendanceClose='';
export function closeEndedAttendanceDays(db,{now=new Date(),audit}={}){
  const today=dateOnly(now);
  if(lastAttendanceClose===today)return null;
  lastAttendanceClose=today;
  try{return recalculateAttendance(db,{fromDate:addDays(today,-4),toDate:addDays(today,-1),now,audit});}
  catch(error){lastAttendanceClose='';console.error('Attendance day close failed:',error.message);return null;}
}
const REMINDER_LABELS={iqama:{ar:'إقامة',en:'Iqama'},passport:{ar:'جواز سفر',en:'Passport'},work_permit:{ar:'رخصة عمل',en:'Work permit'},health_certificate:{ar:'شهادة صحية',en:'Health certificate'},contract:{ar:'عقد',en:'Contract'},contract_notice:{ar:'مهلة إشعار عقد',en:'Contract notice'},document:{ar:'مستند',en:'Document'},custom:{ar:'موعد',en:'Deadline'},interview:{ar:'مقابلة',en:'Interview'}};
const REMINDER_FEMININE=new Set(['iqama','work_permit','health_certificate']);
function reminderLabel(candidate,lang){
  if(candidate.type==='custom')return lang==='ar'?candidate.labelAr||REMINDER_LABELS.custom.ar:candidate.labelEn||REMINDER_LABELS.custom.en;
  if(candidate.type==='document'&&candidate.documentSubtype&&REMINDER_LABELS[candidate.documentSubtype])return REMINDER_LABELS[candidate.documentSubtype][lang];
  return REMINDER_LABELS[candidate.type]?.[lang]||REMINDER_LABELS.document[lang];
}
function reminderTitle(candidate,days,lang){
  const name=lang==='ar'?candidate.employeeNameAr||candidate.employeeNameEn||'الموظف':candidate.employeeNameEn||candidate.employeeNameAr||'Employee';
  if(candidate.type==='interview'){const when=Math.abs(days);return lang==='ar'?(days<0?`مقابلة ${name} كان موعدها منذ ${when} يوم`:days===0?`مقابلة ${name} اليوم`:`مقابلة ${name} خلال ${days} يوم`):(days<0?`Interview with ${name} was ${when} days ago`:days===0?`Interview with ${name} today`:`Interview with ${name} in ${days===1?'1 day':`${days} days`}`);}
  const label=reminderLabel(candidate,lang),feminine=REMINDER_FEMININE.has(candidate.type)||candidate.type==='contract_notice'||(candidate.type==='document'&&REMINDER_FEMININE.has(candidate.documentSubtype));
  const remaining=Math.abs(days),amount=remaining===1?'1 day':`${remaining} days`;
  if(lang==='ar'){
    if(days<0)return `${label} ${name} ${feminine?'انتهت':'انتهى'} منذ ${remaining} يوم`;
    if(days===0)return `${label} ${name} ${feminine?'تنتهي':'ينتهي'} اليوم`;
    return `${label} ${name} ${feminine?'تنتهي':'ينتهي'} خلال ${days} يوم`;
  }
  if(days<0)return `${label} for ${name} expired ${amount} ago`;
  if(days===0)return `${label} for ${name} expires today`;
  return `${label} for ${name} expires in ${days===1?'1 day':`${days} days`}`;
}
export function runReminders(db,{audit,now=new Date()}={}){
  const runId=randomUUID(),started=stamp(),today=dateOnly(now);
  db.prepare('INSERT INTO job_runs(id,kind,status,started_at,data) VALUES(?,?,?,?,?)').run(runId,'expiry-reminders','running',started,'{}');
  let generated=0,resolved=0,updated=0;
  try{
    inTransaction(db,()=>{
      const rules=listRecords(db,'reminderRules').filter(r=>r.status==='active'),ruleIds=new Map(rules.map(r=>[r.id,r])),candidates=[];
      const selectedCustomKeys=new Set(rules.flatMap(r=>r.customFieldKeys||[]));
      const allCustomFields=listRecords(db,'customFields'),referenceOnlyKeys=new Set(allCustomFields.filter(field=>field.sourceReferenceOnly===true).map(field=>field.key));
      const customFields=allCustomFields.filter(f=>f.sourceReferenceOnly!==true&&f.type==='date'&&f.status!=='archived'&&(f.reminders||selectedCustomKeys.has(f.key)));
      const activeEmployees=listRecords(db,'employees').filter(e=>e.status==='active'),employeesById=new Map(activeEmployees.map(e=>[e.id,e]));
      for(const employee of activeEmployees){
        for(const [field,type] of [['iqamaExpiry','iqama'],['passportExpiry','passport'],['workPermitExpiry','work_permit'],['healthCertificateExpiry','health_certificate']])if(employee[field])candidates.push({employeeId:employee.id,employeeNameAr:employee.nameAr,employeeNameEn:employee.nameEn,branchId:employee.branchId,sourceId:employee.id,sourceVersion:employee.version,field,type,dueDate:employee[field],classification:type==='health_certificate'?'medical':'general'});
        for(const field of customFields)if(employee.customValues?.[field.key])candidates.push({employeeId:employee.id,employeeNameAr:employee.nameAr,employeeNameEn:employee.nameEn,branchId:employee.branchId,sourceId:employee.id,sourceVersion:employee.version,field:field.key,type:'custom',dueDate:employee.customValues[field.key],labelAr:field.labelAr,labelEn:field.labelEn,classification:field.classification==='health'?'medical':field.classification||'general'});
      }
      const activeEmployeeIds=new Set(activeEmployees.map(e=>e.id));
      for(const contract of listRecords(db,'contracts').filter(c=>c.status==='active'&&c.type!=='indefinite'&&validDate(c.endDate)&&activeEmployeeIds.has(c.employeeId))){
        const employee=employeesById.get(contract.employeeId)||{},base={employeeId:contract.employeeId,employeeNameAr:employee.nameAr,employeeNameEn:employee.nameEn,branchId:employee.branchId,sourceId:contract.id,sourceVersion:contract.version,classification:'general'};
        candidates.push({...base,field:'endDate',type:'contract',dueDate:contract.endDate});
        if(Number.isInteger(contract.noticeDays))candidates.push({...base,field:'noticeDeadline',type:'contract_notice',dueDate:addDays(contract.endDate,-contract.noticeDays),contractEndDate:contract.endDate,noticeDays:contract.noticeDays,deadlineBasis:'recorded_contract_term_requires_review'});
      }
      for(const document of listRecords(db,'documents').filter(d=>d.status==='active'&&validDate(d.expiryDate))){const employee=employeesById.get(document.employeeId)||{},type=['iqama','passport','work_permit','health_certificate'].includes(document.type)?document.type:'document';candidates.push({employeeId:document.employeeId,employeeNameAr:employee.nameAr,employeeNameEn:employee.nameEn,branchId:employee.branchId,sourceId:document.id,sourceVersion:document.version,field:'expiryDate',type,documentSubtype:document.type,dueDate:document.expiryDate,classification:document.classification||'general'});}
      for(const interview of listRecords(db,'interviews')){
        if(interview.status!=='scheduled'||interview.result!=='pending'||!interview.scheduledAt)continue;
        const application=getRecord(db,'applications',interview.applicationId);if(!application)continue;
        const dueDate=String(interview.scheduledAt).slice(0,10);
        if(!validDate(dueDate)||daysBetween(today,dueDate)<-7)continue;
        const candidate=getRecord(db,'candidates',application.candidateId)||{};
        candidates.push({employeeId:null,employeeNameAr:candidate.nameAr||candidate.nameEn,employeeNameEn:candidate.nameEn||candidate.nameAr,sourceId:interview.id,sourceVersion:interview.version,field:'scheduledAt',type:'interview',dueDate,classification:'general'});
      }
      const sourceKeys=new Set(candidates.map(c=>`${c.sourceId}:${c.field}:${c.dueDate}`));
      for(const notification of listRecords(db,'notifications').filter(n=>n.kind==='expiry'&&n.status!=='resolved')){
        const rule=ruleIds.get(notification.ruleId);
        if(!sourceKeys.has(notification.sourceKey)||!rule||rule.version!==notification.ruleVersion){updateRecord(db,'notifications',notification.id,{status:'resolved',resolution:!sourceKeys.has(notification.sourceKey)?notification.type==='custom'&&referenceOnlyKeys.has(notification.field)?'source_reference_only':'source_renewed':'rule_replaced_or_archived',resolvedAt:stamp()},{internal:true});resolved++;}
      }
      const admins=db.prepare("SELECT id,branches FROM users WHERE active=1 AND role='administrator'").all();
      for(const rule of rules)for(const candidate of candidates){
        if(!rule.documentTypes.includes(candidate.type)||candidate.type==='custom'&&rule.customFieldKeys.length&&!rule.customFieldKeys.includes(candidate.field))continue;
        const days=daysBetween(today,candidate.dueDate),threshold=days<0?'overdue':[...rule.thresholds].sort((a,b)=>a-b).find(t=>t>=days);
        if(threshold===undefined)continue;
        const recipients=admins.length?admins.filter(a=>!rule.recipientIds?.length||rule.recipientIds.includes(a.id)):[{id:null}];
        for(const recipient of recipients){
          const sourceKey=`${candidate.sourceId}:${candidate.field}:${candidate.dueDate}`,dedupeKey=`${sourceKey}:${rule.id}:${rule.version}:${threshold}:${recipient.id||'company'}:inapp`;
          for(const prior of listRecords(db,'notifications').filter(n=>n.kind==='expiry'&&n.sourceKey===sourceKey&&n.ruleId===rule.id&&n.recipientId===recipient.id&&n.dedupeKey!==dedupeKey&&n.status!=='resolved')){updateRecord(db,'notifications',prior.id,{status:'resolved',resolution:'threshold_superseded',resolvedAt:stamp()},{internal:true});resolved++;}
          const existing=db.prepare("SELECT id FROM notifications WHERE json_extract(data,'$.dedupeKey')=?").get(dedupeKey),urgency=days<0?'overdue':days===0?'due_today':days<=7?'critical':days<=30?'warning':'info',titleAr=reminderTitle(candidate,days,'ar'),titleEn=reminderTitle(candidate,days,'en');
          if(existing){const notification=getRecord(db,'notifications',existing.id),snoozeExpired=notification.status==='snoozed'&&notification.snoozeUntil<=today;if(notification.daysRemaining!==days||snoozeExpired||notification.titleAr!==titleAr||notification.titleEn!==titleEn){updateRecord(db,'notifications',notification.id,{daysRemaining:days,urgency,titleAr,titleEn,...(snoozeExpired?{status:'unread',snoozeUntil:null}:{}),lastCheckedAt:stamp()},{internal:true});updated++;}continue;}
          createRecord(db,'notifications',{...candidate,kind:'expiry',sourceKey,dedupeKey,ruleId:rule.id,ruleVersion:rule.version,recipientId:recipient.id,threshold,daysRemaining:days,status:'unread',urgency,channel:'inapp',titleAr,titleEn},{internal:true});generated++;
        }
      }
    });
    db.prepare('UPDATE job_runs SET status=?,completed_at=?,data=? WHERE id=?').run('succeeded',stamp(),JSON.stringify({generated,resolved,updated,today}),runId);
    return {id:runId,status:'succeeded',generated,resolved,updated,runDate:today};
  }catch(error){db.prepare('UPDATE job_runs SET status=?,completed_at=?,error=? WHERE id=?').run('failed',stamp(),String(error.message).slice(0,500),runId);throw error;}
}
function purgeVersions(db,pairs){
  if(!pairs.length)return 0;
  const locked=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='versions_immutable_delete'").get();
  db.exec('DROP TRIGGER IF EXISTS versions_immutable_delete');
  try{const statement=db.prepare('DELETE FROM record_versions WHERE entity=? AND record_id=?');let removed=0;for(const [entity,id] of pairs)removed+=statement.run(entity,id).changes;return removed;}
  finally{if(locked)db.exec("CREATE TRIGGER versions_immutable_delete BEFORE DELETE ON record_versions BEGIN SELECT RAISE(ABORT,'Historical versions are immutable'); END");}
}
// 90-day retention for applicant data. Blob files are removed before the rows so
// a locked file leaves the candidate due (and the nightly job retries tomorrow)
// instead of silently keeping personal data alive.
export function runRetention(db,{audit,now=new Date()}={}){
  const runId=randomUUID(),started=stamp(),today=dateOnly(now);
  db.prepare('INSERT INTO job_runs(id,kind,status,started_at,data) VALUES(?,?,?,?,?)').run(runId,'retention-purge','running',started,JSON.stringify({today}));
  const summary={runDate:today,candidates:0,documents:0,applications:0,interviews:0,offers:0,events:0,blobs:0,versions:0,failures:[]};
  try{
    const due=db.prepare('SELECT id FROM candidates WHERE purge_after IS NOT NULL AND purge_after<=? ORDER BY purge_after').all(today);
    for(const row of due){
      const candidateId=row.id,candidate=getRecord(db,'candidates',candidateId);
      if(!candidate)continue;
      const documents=listRecords(db,'candidateDocuments').filter(item=>item.candidateId===candidateId);
      const applications=listRecords(db,'applications').filter(item=>item.candidateId===candidateId),applicationIds=applications.map(item=>item.id);
      const interviews=applicationIds.length?listRecords(db,'interviews').filter(item=>applicationIds.includes(item.applicationId)):[];
      const offers=applicationIds.length?listRecords(db,'offers').filter(item=>applicationIds.includes(item.applicationId)):[];
      const events=applicationIds.length?listRecords(db,'applicationEvents').filter(item=>applicationIds.includes(item.applicationId)):[];
      let blobs=0;
      try{
        for(const document of documents){
          const stored=path.resolve(process.env.STORAGE_PATH||'storage',document.storedName||`${document.id}.enc`);
          if(existsSync(stored)){unlinkSync(stored);blobs++;}
        }
      }catch(error){summary.failures.push({candidateId,error:String(error.message||error).slice(0,200)});continue;}
      const sourceIds=[candidateId,...applicationIds,...interviews.map(item=>item.id),...offers.map(item=>item.id)];
      const pairs=[['candidates',candidateId],...documents.map(item=>['candidateDocuments',item.id]),...applicationIds.map(id=>['applications',id]),...events.map(item=>['applicationEvents',item.id]),...interviews.map(item=>['interviews',item.id]),...offers.map(item=>['offers',item.id])];
      let versions=0;
      inTransaction(db,()=>{
        db.prepare(`DELETE FROM notifications WHERE json_extract(data,'$.sourceId') IN (${sourceIds.map(()=>'?').join(',')})`).run(...sourceIds);
        for(const applicationId of applicationIds)db.prepare('DELETE FROM application_events WHERE application_id=?').run(applicationId);
        for(const interview of interviews)db.prepare('DELETE FROM interviews WHERE id=?').run(interview.id);
        for(const offer of offers)db.prepare('DELETE FROM offers WHERE id=?').run(offer.id);
        for(const document of documents)db.prepare('DELETE FROM candidate_documents WHERE id=?').run(document.id);
        for(const applicationId of applicationIds)db.prepare('DELETE FROM applications WHERE id=?').run(applicationId);
        versions=purgeVersions(db,pairs);
        db.prepare('DELETE FROM candidates WHERE id=?').run(candidateId);
        audit?.({action:'candidate.purged',entity:'candidates',recordId:candidateId,after:{documents:documents.length,applications:applicationIds.length,interviews:interviews.length,offers:offers.length,events:events.length,blobs}});
      });
      summary.candidates++;summary.documents+=documents.length;summary.applications+=applicationIds.length;summary.interviews+=interviews.length;summary.offers+=offers.length;summary.events+=events.length;summary.blobs+=blobs;summary.versions+=versions;
    }
    const status=summary.failures.length&&!summary.candidates?'failed':'succeeded';
    db.prepare('UPDATE job_runs SET status=?,completed_at=?,data=? WHERE id=?').run(status,stamp(),JSON.stringify(summary),runId);
    return {id:runId,status,...summary};
  }catch(error){db.prepare('UPDATE job_runs SET status=?,completed_at=?,error=? WHERE id=?').run('failed',stamp(),String(error.message).slice(0,500),runId);throw error;}
}
export function jobHealth(db){const rows=db.prepare('SELECT * FROM job_runs ORDER BY started_at DESC LIMIT 20').all().map(r=>({...r,data:JSON.parse(r.data)}));return {lastRun:rows[0]||null,lastSuccessfulRun:rows.find(r=>r.status==='succeeded')||null,runs:rows,emailConfigured:false,intervalMinutes:1};}
export function computeStats(db,data,now=new Date()){
  const today=dateOnly(now),month=today.slice(0,7),active=data.employees.filter(e=>e.status==='active'),employeeIds=new Set(data.employees.map(e=>e.id));
  const leaveToday=data.leave.filter(l=>['approved','completed'].includes(l.status)&&l.startDate<=today&&l.endDate>=today),leaveEmployees=new Set(leaveToday.map(l=>l.employeeId));
  const schedules=schedulesForDate(db,today).filter(s=>employeeIds.has(s.employeeId)),attendance=data.attendance.filter(a=>a.workDate===today),matched=new Set();
  const effective=schedules.map(schedule=>{let record=attendance.find(a=>a.employeeId===schedule.employeeId&&a.shiftId===schedule.shiftId);if(!record&&schedules.filter(s=>s.employeeId===schedule.employeeId).length===1)record=attendance.find(a=>a.employeeId===schedule.employeeId&&!a.shiftId);if(record)matched.add(record.id);return {...schedule,...record,...attendanceCalculation(record||schedule,schedule,now)};});
  for(const record of attendance.filter(a=>!matched.has(a.id)&&(a.scheduleSnapshot||a.scheduledStart))){effective.push({...record,...attendanceCalculation(record,{approvedLeave:leaveEmployees.has(record.employeeId)},now)});}
  const scheduled=new Set(effective.map(a=>a.employeeId)),eligible=new Set([...scheduled].filter(id=>!leaveEmployees.has(id)&&!effective.filter(a=>a.employeeId===id).every(a=>['pending_manual','excused'].includes(a.status)))),present=new Set(effective.filter(a=>(a.hasConfirmedPresence||a.hasCheckIn||a.checkIn)&&a.status!=='invalid_sequence'&&eligible.has(a.employeeId)).map(a=>a.employeeId)),late=effective.filter(a=>(a.lateMinutes||0)>0),absent=new Set([...eligible].filter(id=>!present.has(id)&&effective.filter(a=>a.employeeId===id).every(a=>a.status==='absent')));
  return {
    activeEmployees:active.length,headcount:active.length,newJoiners:active.filter(e=>e.joinDate?.startsWith(month)).length,departures:data.employees.filter(e=>e.endDate?.startsWith(month)).length,
    pendingManualToday:new Set(effective.filter(a=>a.status==='pending_manual').map(a=>a.employeeId)).size,scheduledToday:scheduled.size,attendanceEligibleToday:eligible.size,presentToday:present.size,leaveToday:leaveEmployees.size,absentToday:absent.size,lateToday:new Set(late.map(a=>a.employeeId)).size,lateIncidents:late.length,lateMinutes:late.reduce((s,a)=>s+(a.lateMinutes||0),0),missingPunches:effective.filter(a=>a.status==='missing_punch').length,attendanceExceptions:effective.filter(a=>a.exception).length,
    attendanceRate:eligible.size?Math.round(present.size/eligible.size*100):null,
    attendanceDefinition:'Unique scheduled employees with valid punches or explicitly confirmed presence / eligible scheduled employees excluding approved leave and days awaiting manual entry, for the Riyadh work date. Schedules come from effective shift assignments and explicit manually recorded schedules. Absence is counted only after all scheduled segments close; approved leave is shown separately.',
    pendingApprovals:data.leave.filter(l=>l.status==='pending').length+data.advances.filter(a=>a.status==='pending').length+data.deductions.filter(d=>d.status==='review').length,
    expiringDocuments:new Set(data.notifications.filter(n=>n.kind==='expiry'&&n.status!=='resolved').map(n=>n.sourceKey)).size,
    outstandingAdvancesHalala:data.advances.reduce((s,a)=>s+(a.outstandingHalala||0),0),disbursedAdvancesHalala:data.advances.reduce((s,a)=>s+(a.disbursedHalala||0),0),repaidAdvancesHalala:data.advances.reduce((s,a)=>s+(a.repaidHalala||0),0),reportedShortagesHalala:data.shortages.reduce((s,a)=>s+(a.shortageHalala||0),0),recoveredShortagesHalala:0,
    approvedDeductionsHalala:data.deductions.filter(d=>['approved','posted'].includes(d.status)).reduce((s,a)=>s+a.amountHalala,0),postedDeductionsHalala:data.deductions.filter(d=>d.status==='posted').reduce((s,a)=>s+a.amountHalala,0),period:month,workDate:today,lastRefresh:stamp(),
    byBranch:data.branches.map(b=>({...b,count:active.filter(e=>e.branchId===b.id).length})),
    attendanceTrend:Array.from({length:7},(_,i)=>{const date=addDays(today,i-6),daySchedules=schedulesForDate(db,date).filter(s=>employeeIds.has(s.employeeId)),rows=data.attendance.filter(a=>a.workDate===date),dayScheduled=new Set([...daySchedules.map(s=>s.employeeId),...rows.filter(a=>a.scheduleSnapshot||a.scheduledStart).map(a=>a.employeeId)]);return {date,scheduled:dayScheduled.size,present:new Set(rows.filter(a=>(a.hasConfirmedPresence||a.hasCheckIn||a.checkIn||a.segments?.some(s=>s.checkIn))&&dayScheduled.has(a.employeeId)).map(a=>a.employeeId)).size,late:rows.filter(a=>(a.lateMinutes||0)>0).length};})
  };
}
function bootstrap(db,user,{audit,now=new Date()}={}){closeEndedAttendanceDays(db,{now,audit});const data={};for(const key of Object.keys(collections))data[key]=listRecords(db,key).filter(r=>scopeAllowed(user,r,db));data.employees=data.employees.map(e=>({...e,leaveBalance:leaveBalance(db,e)}));data.company=keyValue(db,'company',{});data.payrollRules=payrollRules(db);data.notificationSettings={order:keyValue(db,'notificationOrder','due')};data.jobHealth=jobHealth(db);data.stats=computeStats(db,data);data.financialRules={verified:ruleVerification(),status:ruleVerification()?'reviewed':'requires_qualified_review',messageAr:'ترحيل الحسميات يتطلب مراجعة سعودية مختصة',messageEn:'Deduction posting requires qualified Saudi rule review'};return data;}

function hireOffer(db,offer,user,audit){
  if(offer.status!=='accepted')fail('اقبل العرض أولاً قبل التوظيف / Accept the offer before hiring',409);
  const existing=getRecord(db,'applications',offer.applicationId);
  if(!existing)fail('الطلب غير موجود / Application not found',404);
  if(existing.stage==='hired')fail('تم توظيف هذا المرشح بالفعل / This candidate is already hired',409);
  const candidate=getRecord(db,'candidates',existing.candidateId);
  if(!candidate)fail('المرشح غير موجود / Candidate not found',404);
  if(listRecords(db,'employees').some(e=>e.sourceCandidateId===candidate.id))fail('يوجد موظف مرتبط بهذا المرشح بالفعل / An employee already exists for this candidate',409);
  const vacancy=getRecord(db,'vacancies',existing.vacancyId);
  const branchId=vacancy?.branchId||listRecords(db,'branches').find(b=>b.status!=='archived')?.id;
  if(!branchId)fail('لا يوجد فرع لتوظيف المرشح / No branch available for the new employee',409);
  const total=Number(offer.salaryHalala||0),basic=Math.round(total*0.65),housing=Math.round(total*0.25);
  const employee=createRecord(db,'employees',{nameAr:candidate.nameAr||candidate.nameEn,nameEn:candidate.nameEn||candidate.nameAr,email:candidate.email,phone:candidate.phone,branchId,departmentId:vacancy?.departmentId,jobTitleId:vacancy?.jobId,joinDate:offer.startDate||dateOnly(),status:'active',totalSalaryHalala:total,basicSalaryHalala:basic,housingAllowanceHalala:housing,transportAllowanceHalala:total-basic-housing,sourceCandidateId:candidate.id,sourceApplicationId:existing.id,sourceOfferId:offer.id,recruitmentSource:'offer'},{audit,internal:true});
  const updatedOffer=updateRecord(db,'offers',offer.id,{status:'hired',hiredAt:stamp(),employeeId:employee.id},{audit,internal:true});
  const application=updateRecord(db,'applications',existing.id,{stage:'hired',stageChangedAt:stamp()},{audit,internal:true});
  createRecord(db,'applicationEvents',{applicationId:existing.id,kind:'stage_changed',at:stamp(),fromStage:existing.stage,toStage:'hired',note:'offer accepted',actorId:user.id,status:'active'},{audit,internal:true});
  audit({action:'offer.hired',entity:'offers',recordId:offer.id,details:{employeeId:employee.id,candidateId:candidate.id,applicationId:existing.id}});
  return {offer:updatedOffer,employee,application};
}
export async function handleBusiness({db,user,method,path,body={},query,audit,now=new Date()}){const parts=path.replace(/^\/api\/?/,'').split('/').filter(Boolean),[collection,id,action]=parts;if(id&&isTrashed(db,collection,id))fail('Record is in the recycle bin',404);
if(method==='GET'&&collection==='bootstrap')return {data:bootstrap(db,user,{audit,now})};
if(collection==='jobs'&&id==='run'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);const attendance=recalculateAttendance(db,{fromDate:addDays(dateOnly(now),-1),toDate:dateOnly(now),now,audit});return {data:{...runReminders(db,{audit,now}),retention:runRetention(db,{audit,now}),attendance}};}
if(collection==='jobs'&&id==='health'&&method==='GET')return {data:jobHealth(db)};
if(collection==='demo'&&id==='seed'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);return {data:seedDemo(db,audit)};}
if(collection==='violations')return handleViolations({db,user,method,parts,body,query,audit,now,createRecord,updateRecord,listRecords});
if(collection==='payslips')return handlePayslips({db,user,method,path,body,query,audit});
if(collection==='payroll'&&action==='payslips')return handlePayrollPayslips({db,user,method,path,body,audit});
if(collection==='eosb')return handleEosb({db,user,method,path,body,query,audit,now,leaveBalance,payrollContext:eosbPayrollContext,updateEmployee:(database,employeeId,input,options)=>updateRecord(database,'employees',employeeId,input,options)});
if(collection==='attendance'&&id==='import'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);return attendanceImport({db,action,body,user,audit,createRecord,listRecords});}
if(collection==='advances'&&id==='import'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);return advanceOpeningImport({db,action,body,user,audit,createRecord,updateRecord,listRecords,ledger});}
if(collection==='attendance'&&id==='schedule'&&method==='GET'){const workDate=query?.get?.('workDate')||dateOnly(now);return {data:schedulesForDate(db,workDate).filter(r=>scopeAllowed(user,r,db))};}
if(collection==='attendance'&&id==='recalculate'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);return {data:recalculateAttendance(db,{...body,now,audit})};}
if(!collections[collection])return null;
if(method==='GET'&&collection==='advances'&&id&&action==='statement'){const record=getRecord(db,'advances',id);if(!record||!scopeAllowed(user,record,db))fail('Advance not found',404);return {data:advanceStatement(db,record)};}
if(method==='GET'&&id&&action==='history'){const record=getRecord(db,collection,id);if(!record||!scopeAllowed(user,record,db))fail('Record not found',404);return {data:db.prepare('SELECT version,data,created_at FROM record_versions WHERE entity=? AND record_id=? ORDER BY version DESC').all(collection,id).map(r=>({...r,data:JSON.parse(r.data)}))};}
if(method==='GET'&&!action){if(id){const record=getRecord(db,collection,id);if(!record||!scopeAllowed(user,record,db))fail('Record not found',404);if(collection==='employees')return {data:{...record,leaveBalance:leaveBalance(db,record),salaryHistory:db.prepare('SELECT * FROM salary_history WHERE employee_id=? ORDER BY effective_date DESC').all(id).map(r=>({...r,data:JSON.parse(r.data)})),employmentHistory:db.prepare('SELECT * FROM employment_history WHERE employee_id=? ORDER BY effective_date DESC').all(id).map(r=>({...r,data:JSON.parse(r.data)}))}};return {data:record};}return {data:listRecords(db,collection).filter(r=>scopeAllowed(user,r,db))};}
// Write access is role-based: administrators unrestricted, managers limited to
// operational collections inside their branches, employees restricted to filing
// their own leave request. Everything else stays read-only.
const managerWriteCollections=new Set(['attendance','leave','overtimeRequests','documents','shifts','shiftAssignments']);
const gateBypass=(collection==='notifications'&&action==='acknowledge')||(collection==='templates'&&action==='preview');
if(isEmployee(user)){if(!(collection==='leave'&&method==='POST'&&!id&&!action)&&!gateBypass)fail('عرض فقط / Read-only access',403);}
else if(!isAdmin(user)){const managerOk=isManager(user)&&managerWriteCollections.has(collection);if(!managerOk&&!gateBypass)fail('عرض فقط / Read-only access',403);}
// A branch-limited manager can only write records inside their own branches.
if(isManager(user)&&user.branches.length&&!gateBypass){const target=id?getRecord(db,collection,id):null;const employeeId=target?.employeeId||body.employeeId;let branchId=target?.branchId||body.branchId;if(!branchId&&employeeId)branchId=getRecord(db,'employees',employeeId)?.branchId;if(collection==='notifications'){if(target&&target.recipientId&&target.recipientId!==user.id)fail('Branch access denied / الفرع غير مصرح',403);}else if(!branchId||!user.branches.includes(branchId))fail('Branch access denied / الفرع غير مصرح',403);}
if(collection==='employees'&&action==='leave-opening-requests'&&method==='GET'){const employee=getRecord(db,'employees',id);if(!employee||!scopeAllowed(user,employee,db))fail('Record not found',404);return {data:{opening:openingBalanceEntry(db,id),requests:openingRequests(db,id)}};}
if(collection==='notifications'&&id&&method==='POST'&&['acknowledge','snooze','resolve'].includes(action)){const record=getRecord(db,collection,id);if(!record||!scopeAllowed(user,record,db))fail('Notification not found',404);if(action==='snooze'){requireReason(body);if(!validDate(body.until))fail('Explicit snooze date required');}return {data:inTransaction(db,()=>updateRecord(db,collection,id,{status:action==='acknowledge'?'acknowledged':action==='snooze'?'snoozed':'resolved',acknowledgedBy:user.id,acknowledgedAt:stamp(),snoozeUntil:body.until,reason:body.reason},{audit,internal:true}))};}
if(method==='POST'&&id&&action){const old=getRecord(db,collection,id);if(!old||!scopeAllowed(user,old,db))fail('Record not found',404);requireVersion(old,body);
if(collection==='applications'&&action==='stage'){
  const stage=String(body.stage||'');
  if(!applicationStages.includes(stage))fail('مرحلة غير صالحة / Invalid pipeline stage',422);
  if(stage===old.stage)return {data:{application:old,event:null}};
  return {data:inTransaction(db,()=>{
    const application=updateRecord(db,collection,id,{stage,stageChangedAt:stamp()},{audit,internal:true});
    const event=createRecord(db,'applicationEvents',{applicationId:id,kind:'stage_changed',at:stamp(),fromStage:old.stage,toStage:stage,note:typeof body.note==='string'?body.note.trim().slice(0,500):'',actorId:user.id,status:'active'},{audit,internal:true});
    audit({action:'application.stage-changed',entity:'applications',recordId:id,before:{stage:old.stage},after:{stage}});
    return {application,event};
  })};
}
if(collection==='interviews'&&action==='result'){
  const result=String(body.result||'');
  if(!['passed','failed','no_show','cancelled'].includes(result))fail('نتيجة مقابلة غير صالحة / Invalid interview result',422);
  let score=old.score;
  if(body.score!==undefined&&body.score!==null&&body.score!==''){score=Number(body.score);if(!Number.isInteger(score)||score<0||score>100)fail('درجة المقابلة بين 0 و100 / Interview score must be 0–100',422);}
  return {data:inTransaction(db,()=>{
    const interview=updateRecord(db,collection,id,{result,status:result==='cancelled'?'cancelled':'completed',completedAt:stamp(),score,notes:typeof body.notes==='string'?body.notes.trim().slice(0,2000):old.notes},{audit,internal:true});
    audit({action:'interview.result',entity:'interviews',recordId:id,before:{result:old.result,status:old.status},after:{result,status:interview.status}});
    return {interview};
  })};
}
if(collection==='offers'&&['send','accept','decline','withdraw','hire'].includes(action)){
  const transition={send:{from:['draft'],to:'sent',stampField:'sentAt'},accept:{from:['draft','sent'],to:'accepted',stampField:'acceptedAt'},decline:{from:['sent'],to:'declined',stampField:'declinedAt'},withdraw:{from:['draft','sent','accepted'],to:'withdrawn',stampField:'withdrawnAt'}}[action];
  if(action==='decline')requireReason(body);
  return {data:inTransaction(db,()=>{
    if(action==='hire')return hireOffer(db,old,user,audit);
    if(!transition.from.includes(old.status))fail(`لا يمكن تنفيذ الإجراء من الحالة الحالية / Cannot ${action} an offer in status ${old.status}`,409);
    const changes={status:transition.to,[transition.stampField]:stamp()};
    if(action==='decline')changes.declineReason=body.reason;
    const offer=updateRecord(db,collection,id,changes,{audit,internal:true});
    audit({action:`offer.${action}`,entity:'offers',recordId:id,before:{status:old.status},after:{status:offer.status}});
    return {offer};
  })};
}
if(collection==='employees'&&action==='offboard'){
  if(!isAdmin(user))fail('Administrator only / يتطلب صلاحية المدير',403);
  requireReason(body);
  if(!validDate(body.endDate))fail('Leave date is required / تاريخ المغادرة مطلوب',400);
  if(old.joinDate&&body.endDate<old.joinDate)fail('Leave date cannot be before joining date / تاريخ المغادرة قبل تاريخ المباشرة',400);
  if(body.version!==undefined&&Number(body.version)!==old.version)fail('Employee changed; refresh and retry / تغيّر بيانات الموظف، حدّث الصفحة وأعد المحاولة',409);
  if(old.status==='archived')fail('Archived employee cannot be offboarded / لا يمكن تسجيل مغادرة موظف مؤرشف',409);
  if(old.status==='ended'||old.workerStatus==='ended')fail('Employee has already left the company / الموظف مسجل كمغادر بالفعل',409);
  return {data:inTransaction(db,()=>{
    const updated=updateRecord(db,'employees',id,{status:'ended',workerStatus:'ended',endDate:body.endDate,leftReason:String(body.reason).trim(),offboardedAt:stamp(),offboardedBy:user.id},{audit,internal:true});
    audit({action:'employees.offboarded',entity:'employees',recordId:id,details:{endDate:body.endDate,reason:updated.leftReason}});
    return updated;
  })};
}
if(action==='archive'){requireReason(body);if(financial.has(collection)||['issued','attendance','leave'].includes(collection))fail('Use cancellation or reversal workflow',409);return {data:inTransaction(db,()=>updateRecord(db,collection,id,{status:'archived',reason:body.reason},{audit,internal:true}))};}
if(collection==='leave'&&['approve','cancel','reject'].includes(action))return {data:inTransaction(db,()=>{if(action==='approve'){if(old.status==='approved')return old;if(!['pending','draft'].includes(old.status))fail('Leave cannot be approved from this state',409);if(approvedOverlap(db,old))fail('تتداخل الإجازة مع إجازة معتمدة / Overlapping approved leave',409);if(payrollRangeLocked(db,old.startDate,old.endDate))fail('Payroll period is locked',409);const employee=getRecord(db,'employees',old.employeeId);if(old.type==='annual'){const balance=leaveBalance(db,employee,old.startDate);if(balance.availableDays<old.days)fail(`رصيد غير كاف / Insufficient annual balance (${balance.availableDays.toFixed(3)})`,409);leaveLedger(db,{employeeId:old.employeeId,leaveId:old.id,kind:'usage',daysMilli:-old.days*1000,reference:`leave:${old.id}:usage`,data:{rule:'annual-21-30',days:old.days,asOf:old.startDate}});}let sickBreakdown;if(old.type==='sick'){sickBreakdown=sickLeaveBreakdown(db,old);if(sickBreakdown.excessDays>0)fail('Sick leave exceeds the statutory tracked bands; qualified review required',409);}return updateRecord(db,collection,id,{status:'approved',approvedBy:user.id,approvedAt:stamp(),sickBreakdown,ruleVersion:'sa-review-2026-11-07'},{audit,internal:true});}requireReason(body);if(action==='cancel'){if(old.status==='cancelled')return old;if(payrollRangeLocked(db,old.startDate,old.endDate))fail('Payroll period is locked',409);if(old.type==='sick'&&['approved','completed'].includes(old.status)&&listRecords(db,'leave').some(l=>l.id!==old.id&&l.employeeId===old.employeeId&&l.type==='sick'&&['approved','completed'].includes(l.status)&&l.startDate>old.startDate))fail('Cancellation affects later approved sick-pay bands; cancel dependent records first or use a linked reviewed correction',409);if(old.status==='approved'&&old.type==='annual')leaveLedger(db,{employeeId:old.employeeId,leaveId:old.id,kind:'reversal',daysMilli:old.days*1000,reference:`leave:${old.id}:cancel`,data:{reason:body.reason}});return updateRecord(db,collection,id,{status:'cancelled',reason:body.reason,cancelledAt:stamp()},{audit,internal:true});}if(!['pending','draft'].includes(old.status))fail('Only pending leave may be rejected',409);return updateRecord(db,collection,id,{status:'rejected',reason:body.reason},{audit,internal:true});})};
if(collection==='advances'&&['reschedule','reverse-repayment'].includes(action))return {data:inTransaction(db,()=>action==='reschedule'?advanceReschedule(db,old,body,user,audit):reverseDirectRepayment(db,old,body,user,audit))};
if(collection==='advances'&&['approve','disburse','repay','reverse','cancel'].includes(action))return {data:inTransaction(db,()=>{if(action==='approve'){if(old.status==='approved')return old;if(!['draft','pending'].includes(old.status))fail('Advance is not pending approval',409);return updateRecord(db,collection,id,{status:'approved',approvedBy:user.id,approvedAt:stamp()},{audit,internal:true});}if(action==='disburse'){if(old.disbursedHalala>0)return old;if(old.status!=='approved')fail('Approve the advance before disbursement',409);required(body.reference,'مرجع الصرف / Disbursement reference');ledger(db,{employeeId:old.employeeId,entity:collection,recordId:id,kind:'disbursement',amountHalala:old.amountHalala,reference:`advance:${id}:disbursement`,data:{reference:body.reference,method:body.method||'recorded_manual',actor:user.id}});return updateRecord(db,collection,id,{status:'disbursed',disbursedHalala:old.amountHalala,outstandingHalala:old.amountHalala,disbursementDate:body.date||dateOnly(),disbursementReference:body.reference,transactions:[...(old.transactions||[]),{id:randomUUID(),type:'disbursement',amountHalala:old.amountHalala,at:stamp(),reference:body.reference}]},{audit,internal:true});}if(action==='repay'){safeMoney(body);required(body.amountHalala,'مبلغ السداد / Repayment amount');required(body.reference,'مرجع السداد / Repayment reference');const ref=`advance:${id}:repay:${body.reference}`;const existingRepayment=db.prepare('SELECT amount_halala FROM finance_ledger WHERE reference=?').get(ref);if(existingRepayment){if(existingRepayment.amount_halala!==-body.amountHalala)fail('Repayment reference was already used for a different amount',409);return old;}if(!['disbursed','partially_repaid'].includes(old.status))fail('No outstanding disbursed advance',409);if(body.amountHalala<=0||body.amountHalala>old.outstandingHalala)fail('Repayment exceeds outstanding balance',409);ledger(db,{employeeId:old.employeeId,entity:collection,recordId:id,kind:'direct_repayment',amountHalala:-body.amountHalala,reference:ref,data:{reference:body.reference,actor:user.id}});const repaid=old.repaidHalala+body.amountHalala,outstanding=old.disbursedHalala-repaid;return updateRecord(db,collection,id,{status:outstanding?'partially_repaid':'repaid',repaidHalala:repaid,outstandingHalala:outstanding,scheduleNeedsReview:!!old.installments?.length,transactions:[...(old.transactions||[]),{id:randomUUID(),type:'direct_repayment',amountHalala:body.amountHalala,reference:body.reference,at:stamp()}]},{audit,internal:true});}requireReason(body);if(action==='cancel'){if(!['draft','pending','approved'].includes(old.status))fail('Disbursed advance requires reversal',409);return updateRecord(db,collection,id,{status:'cancelled',reason:body.reason},{audit,internal:true});}if(old.status==='reversed')return old;if(!old.disbursedHalala||old.repaidHalala>0)fail('Reversal requires an unrepaid disbursement; use linked settlement correction',409);ledger(db,{employeeId:old.employeeId,entity:collection,recordId:id,kind:'disbursement_reversal',amountHalala:-old.disbursedHalala,reference:`advance:${id}:reverse`,data:{reason:body.reason}});return updateRecord(db,collection,id,{status:'reversed',outstandingHalala:0,reversalReason:body.reason,transactions:[...(old.transactions||[]),{id:randomUUID(),type:'disbursement_reversal',amountHalala:old.disbursedHalala,at:stamp(),reason:body.reason}]},{audit,internal:true});})};
if(collection==='deductions'&&['approve','post','reverse','cancel','dispute'].includes(action))return {data:inTransaction(db,()=>{if(action==='approve'){if(old.status==='approved')return old;if(!['draft','review'].includes(old.status))fail('Deduction not in review',409);required(body.legalBasis||old.legalBasis,'الأساس القانوني / Legal basis');required(body.reason||old.reason,'سبب الحسم / Reason');return updateRecord(db,collection,id,{status:'approved',legalBasis:body.legalBasis||old.legalBasis,reason:body.reason||old.reason,...Object.fromEntries(['investigationReference','noticeReference','writtenConsentReference','verifiedDamageDailyWageHalala'].filter(key=>body[key]!==undefined&&body[key]!=='').map(key=>[key,body[key]])),approvedBy:user.id,approvedAt:stamp()},{audit,internal:true});}if(action==='post'){if(old.status==='posted')return old;if(old.status!=='approved')fail('Deduction must be approved',409);if(payrollLocked(db,`${old.period}-01`))fail('Payroll period locked',409);if(!ruleVerification())fail('الترحيل محظور حتى مراجعة القواعد المالية السعودية / Posting blocked pending qualified Saudi financial-rule review',409,'RULE_REVIEW_REQUIRED');if(!['employer_loan','damage','other_authorized'].includes(old.category))fail('Unverified deduction category',409);if(old.category==='damage'&&(!old.investigationReference||!old.noticeReference||!old.verifiedDamageDailyWageHalala))fail('Damage recovery requires investigation, notice and verified daily wage basis',409);if(old.category==='other_authorized'&&!old.writtenConsentReference)fail('Written authorization evidence required',409);const validation=validateEmployeeDeductions(db,old.employeeId,old.period,old);if(!validation.allowed)fail(`Deduction limit exceeded: ${(validation.errors||[]).join('; ')}`,409);if(old.sourceType==='shortage'){const shortage=getRecord(db,'shortages',old.sourceId);if(!shortage||shortage.status!=='proposed_recovery'||!shortage.lawfulBasis||!shortage.investigationReference)fail('Cash shortage has no separately approved lawful recovery basis',409);}if(old.category==='employer_loan'){const advance=getRecord(db,'advances',old.advanceId);if(!advance||advance.employeeId!==old.employeeId||advance.outstandingHalala<old.amountHalala)fail('Advance recovery exceeds outstanding balance',409);updateRecord(db,'advances',advance.id,{outstandingHalala:advance.outstandingHalala-old.amountHalala,repaidHalala:advance.repaidHalala+old.amountHalala,status:advance.outstandingHalala===old.amountHalala?'repaid':'partially_repaid',transactions:[...(advance.transactions||[]),{type:'payroll_repayment',amountHalala:old.amountHalala,deductionId:id,at:stamp()}]},{audit,internal:true});}ledger(db,{employeeId:old.employeeId,entity:collection,recordId:id,kind:'deduction',amountHalala:old.amountHalala,reference:`deduction:${id}:post`,data:{category:old.category,period:old.period,validation}});return updateRecord(db,collection,id,{status:'posted',postedAt:stamp(),postingReference:`deduction:${id}:post`,validation},{audit,internal:true});}requireReason(body);if(action==='reverse'){if(old.status==='reversed')return old;if(old.status!=='posted')fail('Only posted deductions may be reversed',409);if(payrollLocked(db,`${old.period}-01`))fail('Locked payroll requires a linked correction in an open period',409);ledger(db,{employeeId:old.employeeId,entity:collection,recordId:id,kind:'deduction_reversal',amountHalala:-old.amountHalala,reference:`deduction:${id}:reverse`,data:{reason:body.reason,reverses:old.postingReference}});if(old.category==='employer_loan'){const advance=getRecord(db,'advances',old.advanceId);if(advance)updateRecord(db,'advances',advance.id,{outstandingHalala:advance.outstandingHalala+old.amountHalala,repaidHalala:advance.repaidHalala-old.amountHalala,status:'partially_repaid'},{audit,internal:true});}return updateRecord(db,collection,id,{status:'reversed',reversalReason:body.reason},{audit,internal:true});}if(old.status==='posted')fail('Posted deductions require reversal',409);return updateRecord(db,collection,id,{status:action==='dispute'?'disputed':'cancelled',reason:body.reason},{audit,internal:true});})};
if(collection==='shortages'&&action==='transition')return {data:inTransaction(db,()=>{const transitions={reported:['investigating','under_investigation','reconciled','disputed'],investigating:['reconciled','company_loss','proposed_recovery','disputed'],under_investigation:['reconciled','company_loss','proposed_recovery','disputed'],reconciled:['closed'],company_loss:['closed'],proposed_recovery:['closed','disputed'],disputed:['investigating','under_investigation','company_loss','reconciled']};if(!(transitions[old.status]||[]).includes(body.status))fail('Invalid cash-case transition',409);requireReason(body);if(body.status==='proposed_recovery'){required(body.lawfulBasis,'Lawful basis');required(body.investigationReference,'Investigation reference');required(body.noticeReference,'Notice reference');}return updateRecord(db,collection,id,{status:body.status,reason:body.reason,lawfulBasis:body.lawfulBasis||old.lawfulBasis,investigationReference:body.investigationReference||old.investigationReference,noticeReference:body.noticeReference||old.noticeReference,investigator:user.id,employeeLiabilityHalala:0,history:[...(old.history||[]),{from:old.status,to:body.status,reason:body.reason,actor:user.id,at:stamp()}]},{audit,internal:true});})};
if(collection==='overtimeRequests'&&['approve','reject','cancel'].includes(action))return {data:inTransaction(db,()=>{if(action==='approve'){if(old.status==='approved')return old;if(old.status!=='pending')fail('Only a pending overtime request can be approved / لا يمكن اعتماد طلب العمل الإضافي إلا إذا كان معلقاً',409);if(payrollRangeLocked(db,old.workDate,old.workDate))fail('Payroll period is locked',409);if(old.plannedMinutes>OVERTIME_DAILY_CAP_MINUTES&&body.reviewConfirmed!==true)fail(`Approved overtime above ${OVERTIME_DAILY_CAP_MINUTES} minutes/day requires explicit review confirmation / يتطلب العمل الإضافي الذي يتجاوز ${OVERTIME_DAILY_CAP_MINUTES} دقيقة يومياً تأكيد مراجعة صريح`,409,'OVERTIME_REVIEW_REQUIRED');return updateRecord(db,collection,id,{status:'approved',approvedBy:user.id,approvedAt:stamp()},{audit,internal:true});}requireReason(body);if(action==='cancel'){if(!['pending','approved'].includes(old.status))fail('Only a pending or approved request can be cancelled / لا يمكن إلغاء الطلب إلا إذا كان معلقاً أو معتمداً',409);if(old.status==='approved'&&payrollRangeLocked(db,old.workDate,old.workDate))fail('Payroll period is locked',409);return updateRecord(db,collection,id,{status:'cancelled',reason:body.reason,cancelledAt:stamp(),cancelledBy:user.id},{audit,internal:true});}if(old.status!=='pending')fail('Only a pending overtime request can be rejected / لا يمكن رفض طلب العمل الإضافي إلا إذا كان معلقاً',409);return updateRecord(db,collection,id,{status:'rejected',reason:body.reason,rejectedBy:user.id,rejectedAt:stamp()},{audit,internal:true});})};
if(collection==='payroll'&&action==='review-line')return {data:inTransaction(db,()=>reviewPayrollLine(db,old,body,user,audit))};
if(collection==='payroll'&&action==='review-lines')return {data:inTransaction(db,()=>reviewPayrollLines(db,old,body,user,audit))};
    if(collection==='payroll'&&action==='bank-file'){const file=bankFileForPayroll({payroll:old,employees:listRecords(db,'employees'),options:body});const locked=old.status==='locked';audit({action:'payroll.bank-file',entity:'payroll',recordId:old.id,details:{locked,status:old.status,rows:file.rows.length,totalNetHalala:file.header.totalNetHalala}});return {data:{...file,locked,payrollStatus:old.status,text:locked?bankFileText(file):''}};}
if(collection==='payroll'&&['calculate','validate','approve','lock','settle','unsettle','reopen','discard','adjust-lines'].includes(action))return {data:inTransaction(db,()=>payrollAction(db,old,action,body,user,audit))};if(collection==='templates'&&action==='approve'){requireReason(body);return {data:inTransaction(db,()=>updateRecord(db,collection,id,{status:'approved',requiresReview:false,approvedBy:user.id,approvedAt:stamp(),approvalReason:body.reason},{audit,internal:true}))};}
if(collection==='templates'&&['preview','issue'].includes(action)){const employee=body.employeeId?getRecord(db,'employees',body.employeeId):null;if(body.employeeId&&(!employee||!scopeAllowed(user,employee,db)))fail('Employee not found',404);if(!isAdmin(user)&&user.modules?.length&&!user.modules.includes('employees'))fail('Employee module access is required for this preview',403);const eventCollections={leave:'leave',attendance:'attendance',deduction:'deductions',deductions:'deductions',advance:'advances',advances:'advances',contract:'contracts',contracts:'contracts',shortage:'shortages',shortages:'shortages',document:'documents',documents:'documents'};let event=null;if(body.eventType||body.eventId){const eventCollection=eventCollections[body.eventType];if(!eventCollection||!body.eventId)fail('Choose a supported related event');if(!isAdmin(user)&&user.modules?.length&&!user.modules.includes(eventCollection))fail('Related event module access denied',403);event=getRecord(db,eventCollection,body.eventId);if(!event||!scopeAllowed(user,event,db))fail('Related event not found',404);if(event.employeeId&&event.employeeId!==employee.id)fail('Event belongs to another employee',403);}const preview=previewTemplate(db,old,employee,event,body,user);if(action==='preview')return {data:preview};const leaveType=String(preview.inputs?.leave_type??'annual').split(/[\s/]/)[0]||'annual';const balanceAfter=Number(preview.inputs?.annual_balance_after);if(leaveType==='annual'&&Number.isFinite(balanceAfter)&&balanceAfter<0)fail('المدة المطلوبة تتجاوز رصيد الإجازة المتاح / Requested days exceed the available leave balance',409);if(body.version!==undefined&&Number(body.version)!==old.version)fail('Template changed; refresh and review it again / تغير النموذج؛ أعد المعاينة',409);if(old.status!=='approved')fail('Company must approve template wording before official issuance',409);if(preview.missing.length)fail(`Missing variables: ${preview.missing.join(', ')}`,409);const issued=inTransaction(db,()=>{const newHire=(old.inputFields||[]).some(field=>field.key==='commencement_type')&&preview.inputs?.commencement_type==='new';if(!employee&&!newHire)fail('اختر الموظف الذي يخصه هذا النموذج / Choose the employee this form is for',400);const target=employee||hireFromForm(db,preview,user,audit);const reference=`AM-${dateOnly().replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;const issuedRecord=createRecord(db,'issued',{employeeId:target.id,templateId:old.id,templateVersion:old.templateVersion,nameAr:old.nameAr,nameEn:old.nameEn,content:preview.content,language:old.language,layoutProfile:preview.layoutProfile,sourceLetterhead:old.sourceLetterhead,requiredPermissions:preview.requiredPermissions,reference,status:'issued',issuedAt:stamp(),issuedBy:user.id,snapshot:{employee:target,template:old,event,inputs:preview.inputs,resolvedInputs:preview.resolvedInputs,layoutProfile:preview.layoutProfile,variables:preview.variables,company:keyValue(db,'company',{})},html:`<article dir="${old.language==='en'?'ltr':'rtl'}"><h1>${escapeHtml(old.nameAr||old.nameEn)}</h1><p>${escapeHtml(preview.content).replaceAll('\n','<br>')}</p><p>${escapeHtml(reference)}</p></article>`},{audit,internal:true});if(body.post&&old.builtinKey==='abu_mahal.work_commencement'&&preview.inputs?.commencement_type==='vacation'){const fresh=getRecord(db,'employees',target.id);updateRecord(db,'employees',target.id,{status:'active',workerStatus:'active',version:fresh.version,reason:'Return from vacation recorded by the commencement form'},{audit,internal:true});}if(body.post){const created=postIssuedRecord(db,old,preview,target,audit,user);if(created)return updateRecord(db,'issued',issuedRecord.id,{relatedCollection:old.postsTo,relatedRecordId:created.id,version:issuedRecord.version},{audit,internal:true});}return issuedRecord;});
        await captureIssuedSheet(db,issued,old,preview,audit);
        return {status:201,data:issued};}
if(collection==='employees'&&action==='leave-opening'){requireReason(body);if(!validDate(body.asOf))fail('Opening balance requires an explicit as-of date');if(!Number.isInteger(body.daysMilli)||Math.abs(body.daysMilli)>366000)fail('يجب أن يكون الرصيد الافتتاحي بأجزاء من الألف من اليوم / Opening balance must be integer thousandths of days');required(body.reference,'Opening reference');return {data:inTransaction(db,()=>{const openingReference=`opening:${body.reference}`;const existing=db.prepare('SELECT * FROM leave_ledger WHERE reference=?').get(openingReference);if(existing){const details=JSON.parse(existing.data);if(existing.employee_id!==id||existing.days_milli!==body.daysMilli||details.asOf!==body.asOf)fail('Opening reference was already used for different data',409);return leaveBalance(db,old);}if(db.prepare("SELECT id FROM leave_ledger WHERE employee_id=? AND kind='opening'").get(id))fail('An opening balance is already present; use a separately reviewed adjustment rather than importing it twice',409);if(listRecords(db,'leave').some(l=>l.employeeId===id&&l.status==='approved'&&l.startDate<=body.asOf&&l.endDate>body.asOf))fail('Opening date intersects approved leave; reconcile the split explicitly',409);leaveLedger(db,{employeeId:id,kind:'opening',daysMilli:body.daysMilli,reference:`opening:${body.reference}`,data:{asOf:body.asOf,reason:body.reason}});auditEvent(audit,'leave-opening','employees',id,null,{daysMilli:body.daysMilli,asOf:body.asOf},body.reason);return leaveBalance(db,old);})};}
if(collection==='employees'&&action==='leave-opening-request'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);validateOpeningRequest(body);if(!openingBalanceEntry(db,id))fail('لا يوجد رصيد افتتاحي لتصحيحه؛ سجّل الرصيد الافتتاحي أولاً / There is no opening balance to correct; record the opening balance first',409);return {status:201,data:inTransaction(db,()=>{const requestId=randomUUID();db.prepare("INSERT INTO leave_opening_requests(id,employee_id,days_milli,as_of,reason,status,requested_by,requested_at) VALUES(?,?,?,?,?,'pending',?,?)").run(requestId,id,body.daysMilli,body.asOf,body.reason,user.id,stamp());auditEvent(audit,'leave.opening_requested','employees',id,null,{requestId,daysMilli:body.daysMilli,asOf:body.asOf},body.reason);return openingRequest(db,requestId);})};}
if(collection==='employees'&&action==='leave-opening-request-edit'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);validateOpeningRequest(body);const request=openingRequest(db,body.requestId);if(request.employeeId!==id)fail('طلب تصحيح الرصيد الافتتاحي غير موجود / Opening balance request not found',404);if(request.status!=='pending')fail('لا يمكن تعديل إلا الطلبات المعلّقة / Only a pending request can be edited',409);return {data:inTransaction(db,()=>{db.prepare('UPDATE leave_opening_requests SET days_milli=?,as_of=?,reason=? WHERE id=?').run(body.daysMilli,body.asOf,body.reason,request.id);auditEvent(audit,'leave.opening_request_edited','employees',id,{daysMilli:request.daysMilli,asOf:request.asOf},{daysMilli:body.daysMilli,asOf:body.asOf},body.reason);return openingRequest(db,request.id);})};}
if(collection==='employees'&&action==='leave-opening-request-withdraw'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);const request=openingRequest(db,body.requestId);if(request.employeeId!==id)fail('طلب تصحيح الرصيد الافتتاحي غير موجود / Opening balance request not found',404);if(request.status!=='pending')fail('لا يمكن سحب إلا الطلبات المعلّقة / Only a pending request can be withdrawn',409);return {data:inTransaction(db,()=>{db.prepare("UPDATE leave_opening_requests SET status='withdrawn',decided_by=?,decided_at=?,decision_note=? WHERE id=?").run(user.id,stamp(),String(body.note||'').slice(0,500),request.id);auditEvent(audit,'leave.opening_request_withdrawn','employees',id,{daysMilli:request.daysMilli,asOf:request.asOf},null,body.reason||'');return openingRequest(db,request.id);})};}
if(collection==='employees'&&action==='leave-opening-request-decide'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);const decision=String(body.decision||'');if(!['approve','reject'].includes(decision))fail('اختر اعتماداً أو رفضاً / Choose approve or reject');return {data:inTransaction(db,()=>{const request=openingRequest(db,body.requestId);if(request.employeeId!==id)fail('طلب تصحيح الرصيد الافتتاحي غير موجود / Opening balance request not found',404);if(request.status!=='pending')fail('سبق البتّ في هذا الطلب / This request was already decided',409);const note=String(body.note||'').slice(0,500);if(decision==='reject'){db.prepare("UPDATE leave_opening_requests SET status='rejected',decided_by=?,decided_at=?,decision_note=? WHERE id=?").run(user.id,stamp(),note,request.id);auditEvent(audit,'leave.opening_request_rejected','employees',id,{daysMilli:request.daysMilli,asOf:request.asOf},null,note);return openingRequest(db,request.id);}const opening=db.prepare("SELECT rowid AS sequence,* FROM leave_ledger WHERE employee_id=? AND kind='opening' ORDER BY rowid DESC").get(id);if(!opening)fail('لا يوجد رصيد افتتاحي لتصحيحه؛ سجّل الرصيد الافتتاحي أولاً / There is no opening balance to correct; record the opening balance first',409);assertOpeningDateClear(db,id,request.asOf);const details=JSON.parse(opening.data);const before={daysMilli:opening.days_milli,asOf:details.asOf};leaveLedger(db,{employeeId:id,kind:'opening_reversal',daysMilli:-opening.days_milli,reference:`opening:${opening.reference}:reversal:${request.id}`,data:{asOf:details.asOf,reverses:opening.reference,reason:request.reason,correctedAt:stamp(),correctedBy:user.id,requestId:request.id}});leaveLedger(db,{employeeId:id,kind:'opening',daysMilli:request.daysMilli,reference:`opening:${opening.reference}:corrected:${request.id}`,data:{asOf:request.asOf,reason:request.reason,corrects:opening.reference,correctedAt:stamp(),correctedBy:user.id,requestId:request.id}});db.prepare("UPDATE leave_opening_requests SET status='approved',decided_by=?,decided_at=?,decision_note=? WHERE id=?").run(user.id,stamp(),note,request.id);auditEvent(audit,'leave.opening_corrected','employees',id,before,{daysMilli:request.daysMilli,asOf:request.asOf,requestId:request.id},request.reason);return openingRequest(db,request.id);})};}
if(collection==='employees'&&action==='leave-carryover'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);requireReason(body);if(!validDate(body.asOf))fail('Carryover requires an explicit as-of date / تتطلب الترحيل تاريخاً صريحاً',400);if(!Number.isInteger(body.maxCarryoverDays)||body.maxCarryoverDays<0||body.maxCarryoverDays>366)fail('Maximum carryover days must be a whole number from 0 to 366 / حد الترحيل يجب أن يكون عدداً صحيحاً من 0 إلى 366',400);return {data:inTransaction(db,()=>{const before=leaveBalance(db,old,body.asOf);const availableMilli=Math.round(before.availableDays*1000),capMilli=body.maxCarryoverDays*1000,excessMilli=Math.max(0,availableMilli-capMilli);if(excessMilli<=0)return {carriedDays:before.availableDays,settledDays:0,balance:before,unchanged:true};leaveLedger(db,{employeeId:id,kind:'carryover_cap',daysMilli:-excessMilli,reference:`carryover:${id}:${body.asOf}`,data:{asOf:body.asOf,maxCarryoverDays:body.maxCarryoverDays,settledDays:excessMilli/1000,previousAvailableDays:before.availableDays,reason:body.reason,reviewRequired:true}});auditEvent(audit,'leave.carryover_cap','employees',id,null,{excessMilli,asOf:body.asOf,maxCarryoverDays:body.maxCarryoverDays},body.reason);return {carriedDays:body.maxCarryoverDays,settledDays:excessMilli/1000,balance:leaveBalance(db,old,body.asOf),unchanged:false};})};}
if(collection==='employees'&&action==='leave-settlement'&&method==='POST'){if(!isAdmin(user))fail('Administrator only',403);requireReason(body);if(!validDate(body.asOf))fail('Settlement requires an explicit as-of date / تتطلب التسوية تاريخاً صريحاً',400);const days=Number(body.days);if(!Number.isInteger(days)||days<1||days>366)fail('Settlement days must be a whole number from 1 to 366 / أيام التسوية يجب أن تكون عدداً صحيحاً من 1 إلى 366',400);return {status:201,data:inTransaction(db,()=>{const balance=leaveBalance(db,old,body.asOf);if(balance.availableDays<days)fail('Settlement days exceed the available leave balance / أيام التسوية تتجاوز رصيد الإجازة المتاح',409);if(listRecords(db,'leaveSettlements').some(s=>s.employeeId===id&&s.asOf===body.asOf&&['pending_review','approved'].includes(s.status)))fail('A settlement already exists for this employee and date / توجد تسوية قائمة لهذا الموظف وتاريخه',409);const settlement=createRecord(db,'leaveSettlements',{employeeId:id,asOf:body.asOf,days,reason:body.reason},{audit});leaveLedger(db,{employeeId:id,kind:'settlement',daysMilli:-days*1000,reference:`settlement:${settlement.id}`,data:{asOf:body.asOf,settlementId:settlement.id,reason:body.reason}});auditEvent(audit,'leave.settlement_requested','employees',id,null,{settlementId:settlement.id,days,asOf:body.asOf},body.reason);return settlement;})};}
if(collection==='leaveSettlements'&&['approve','pay','reject'].includes(action))return {data:inTransaction(db,()=>{if(action==='approve'){if(old.status==='approved')return old;if(old.status!=='pending_review')fail('Only a pending settlement can be approved / لا يمكن اعتماد إلا التسوية المعلّقة',409);return updateRecord(db,collection,id,{status:'approved',approvedBy:user.id,approvedAt:stamp()},{audit,internal:true});}requireReason(body);if(action==='reject'){if(old.status!=='pending_review')fail('Only a pending settlement can be rejected / لا يمكن رفض إلا التسوية المعلّقة',409);leaveLedger(db,{employeeId:old.employeeId,kind:'settlement_reversal',daysMilli:old.days*1000,reference:`settlement:${old.id}:reversal`,data:{settlementId:old.id,reason:body.reason}});return updateRecord(db,collection,id,{status:'rejected',reason:body.reason,rejectedBy:user.id,rejectedAt:stamp()},{audit,internal:true});}if(old.status!=='approved')fail('Settlement must be approved before payment / يجب اعتماد التسوية قبل الصرف',409);required(body.paymentReference,'مرجع الدفع / Payment reference');if(payrollLocked(db,old.asOf))fail('Payroll period is locked',409);if(!ruleVerification())fail('الترحيل محظور حتى مراجعة القواعد المالية السعودية / Posting blocked pending qualified Saudi financial-rule review',409,'RULE_REVIEW_REQUIRED');ledger(db,{employeeId:old.employeeId,entity:'leaveSettlements',recordId:old.id,kind:'leave_settlement_payout',amountHalala:old.amountHalala,reference:`settlement:${old.id}:paid`,data:{asOf:old.asOf,days:old.days,paymentReference:body.paymentReference}});return updateRecord(db,collection,id,{status:'paid',paymentReference:body.paymentReference,paidBy:user.id,paidAt:stamp()},{audit,internal:true});})};
return null;
}
if(collection==='attendance'&&['POST','PUT','PATCH'].includes(method)&&!action&&(body.manualStatus==='excused'||body.medicalExcuse===true)){if(body.medicalReportReviewed!==true)fail('Confirm HR review of the Sehaty PDF');body={...body,medicalReportReviewedBy:user.id,medicalReportReviewedAt:stamp()};}
if(method==='POST'&&!id){if(collection==='attendance'&&payrollLocked(db,body.workDate))fail('Payroll period locked',409);const payload=isEmployee(user)?{...body,employeeId:user.employeeId,status:'pending'}:body;return {status:201,data:inTransaction(db,()=>createRecord(db,collection,payload,{audit}))};}
if(['PUT','PATCH'].includes(method)&&id&&!action){if(collection==='attendance'&&(payrollLocked(db,getRecord(db,collection,id)?.workDate)||payrollLocked(db,body.workDate)))fail('Payroll period locked',409);return {data:inTransaction(db,()=>updateRecord(db,collection,id,body,{audit}))};}
if(method==='DELETE'&&id){requireReason(body);if(financial.has(collection)||['issued','attendance','leave','imports','notifications'].includes(collection))fail('Use the dedicated cancellation or reversal workflow',409);return {data:inTransaction(db,()=>updateRecord(db,collection,id,{status:'archived',reason:body.reason,version:body.version},{audit}))};}
return null;
}

export function seedDemo(db,audit){if(listRecords(db,'employees').length)fail('Demo data can only be added before employees exist; use a separate database for real records',409);return inTransaction(db,()=>{db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('datasetMode',JSON.stringify('demo'));db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('company',JSON.stringify({...keyValue(db,'company',{}),demo:true}));const branches=[...listRecords(db,'branches'),...[['فرع الرياض — العليا','Riyadh · Al Olaya'],['فرع الرياض — الملز','Riyadh · Al Malaz'],['فرع جدة — الروضة','Jeddah · Al Rawdah']].map(([nameAr,nameEn])=>createRecord(db,'branches',{nameAr,nameEn,status:'active'},{audit}))],departments=[['العمليات','Operations'],['المطبخ','Kitchen'],['الإدارة','Administration']].map(([nameAr,nameEn])=>createRecord(db,'departments',{nameAr,nameEn},{audit})),jobs=[['أمين صندوق','Cashier'],['طاهي','Chef'],['مشرف فرع','Branch supervisor'],['مقدم طعام','Service crew']].map(([nameAr,nameEn])=>createRecord(db,'jobs',{nameAr,nameEn},{audit}));createRecord(db,'customFields',{key:'uniform_size',labelAr:'مقاس الزي',labelEn:'Uniform size',type:'dropdown',options:['S','M','L','XL'],status:'active',classification:'general'},{audit});createRecord(db,'customFields',{key:'health_certificate_expiry',labelAr:'انتهاء الشهادة الصحية',labelEn:'Health certificate expiry',type:'date',status:'active',classification:'health',reminders:true},{audit});const names=[['أحمد خالد','Ahmed Khalid'],['محمد عبدالرحمن','Mohammed Abdulrahman'],['عمر حسن','Omar Hassan'],['خالد يوسف','Khalid Yousuf'],['عبدالله سالم','Abdullah Salem'],['حسن علي','Hassan Ali'],['فهد إبراهيم','Fahad Ibrahim'],['سلمان ناصر','Salman Nasser'],['يوسف محمود','Yousuf Mahmoud'],['راشد سعيد','Rashid Saeed'],['إبراهيم عمر','Ibrahim Omar'],['فيصل عبدالله','Faisal Abdullah']];const today=dateOnly(),employees=names.map(([nameAr,nameEn],i)=>createRecord(db,'employees',{number:`AM-${String(i+1).padStart(4,'0')}`,nameAr:`${nameAr} (تجريبي)`,nameEn:`${nameEn} (Demo)`,branchId:branches[i%3].id,departmentId:departments[i%3].id,jobTitleId:jobs[i%4].id,joinDate:i===0?addDays(today,-10):`${2020+i%5}-03-15`,status:'active',nationality:i%3===0?'السعودية':'غير محدد',phone:`050000${String(i).padStart(4,'0')}`,email:`employee${i+1}@example.invalid`,basicSalaryHalala:350000+i*15000,allowancesHalala:50000,iqamaNumber:`2${String(i+1).padStart(9,'0')}`,iqamaExpiry:addDays(today,[12,28,65,120,210,300][i%6]),customValues:{uniform_size:['M','L','XL'][i%3],health_certificate_expiry:addDays(today,20+i*12)}},{audit}));const shift=createRecord(db,'shifts',{nameAr:'الوردية الصباحية',nameEn:'Morning shift',startTime:'08:00',endTime:'16:00',graceMinutes:10,status:'active'},{audit});createRecord(db,'shifts',{nameAr:'الوردية المسائية',nameEn:'Evening shift',startTime:'16:00',endTime:'00:00',graceMinutes:10,status:'active'},{audit});for(let i=0;i<10;i++)createRecord(db,'shiftAssignments',{employeeId:employees[i].id,shiftId:shift.id,startDate:addDays(today,-6),weekdays:[0,1,2,3,4,5,6],status:'active'},{audit});for(let day=0;day<7;day++)for(let i=0;i<10;i++)createRecord(db,'attendance',{employeeId:employees[i].id,workDate:addDays(today,-day),shiftId:shift.id,scheduledStart:'08:00',scheduledEnd:'16:00',checkIn:i===7&&day===0?null:i%4===0?'08:18':'07:56',checkOut:i===8&&day===0?null:'16:02',source:'demo'},{audit});for(let i=0;i<5;i++)createRecord(db,'contracts',{employeeId:employees[i].id,type:'fixed',startDate:addDays(today,-300),endDate:addDays(today,18+i*30),noticeDays:30,status:'active'},{audit});createRecord(db,'leave',{employeeId:employees[4].id,type:'annual',startDate:addDays(today,7),endDate:addDays(today,11),reason:'بيانات تجريبية / Fictional sample',status:'pending'},{audit});createRecord(db,'leave',{employeeId:employees[5].id,type:'annual',startDate:addDays(today,14),endDate:addDays(today,17),reason:'بيانات تجريبية / Fictional sample',status:'pending'},{audit});const advance=createRecord(db,'advances',{employeeId:employees[2].id,amountHalala:150000,requestDate:today,reason:'سلفة تجريبية / Demo advance',status:'draft',installmentHalala:15000},{audit});updateRecord(db,'advances',advance.id,{status:'partially_repaid',disbursedHalala:150000,repaidHalala:50000,outstandingHalala:100000,transactions:[{type:'disbursement',amountHalala:150000,reference:'DEMO-001',at:stamp()},{type:'direct_repayment',amountHalala:50000,reference:'DEMO-002',at:stamp()}]},{audit,internal:true});ledger(db,{employeeId:employees[2].id,entity:'advances',recordId:advance.id,kind:'disbursement',amountHalala:150000,reference:`advance:${advance.id}:disbursement`,data:{demo:true}});ledger(db,{employeeId:employees[2].id,entity:'advances',recordId:advance.id,kind:'direct_repayment',amountHalala:-50000,reference:`advance:${advance.id}:repay:DEMO-002`,data:{demo:true}});createRecord(db,'shortages',{branchId:branches[0].id,businessDate:today,till:'POS-01',expectedHalala:245000,countedHalala:242500,reason:'فرق جرد تجريبي، قيد التحقيق / Fictional reconciliation discrepancy',status:'reported',employeeIds:[]},{audit});const payroll=createRecord(db,'payroll',{period:today.slice(0,7),status:'draft'},{audit});updateRecord(db,'payroll',payroll.id,payrollCalculate(db,payroll),{audit,internal:true});return {mode:'demo',employees:employees.length,branches:branches.length,messageAr:'بيانات خيالية منفصلة — لا تستخدم هذا الملف لبيانات الشركة الفعلية',messageEn:'Fictional demo database. Use a new separate database for real company records.'};});}
