import ExcelJS from 'exceljs';
import { randomUUID, createHash } from 'node:crypto';
import { fail } from './security.mjs';
import { companyEmployeeFields } from './company-employee-profile.mjs';
import { occupationByArabicName } from './occupations.mjs';
import { normalizeSaudiIban } from './calculations.mjs';

export const exportCell=value=>{let s=String(value??'');if(/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function csv(rows){return '\ufeff'+rows.map(row=>row.map(exportCell).join(',')).join('\r\n');}
export function parseCsv(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!quoted&&cell.length)fail('Invalid CSV quote');else quoted=!quoted;}else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}if(quoted)fail('Unclosed CSV quote');row.push(cell);if(row.some(Boolean))rows.push(row);return rows;}
const headerMap={number:['employee number','employee code','number','employee id','رقم الموظف','الرقم الوظيفي'],nameAr:['arabic name','name ar','namear','الاسم العربي','اسم الموظف','الاسم'],nameEn:['english name','name en','nameen','الاسم الانجليزي','الاسم الإنجليزي'],iqamaNumber:['iqama','iqama number','identity number','الهوية','رقم الإقامة','رقم الاقامة'],phone:['phone','mobile','الهاتف','الجوال'],email:['email','البريد الإلكتروني'],joinDate:['joining date','join date','joindate','تاريخ الالتحاق','تاريخ المباشرة'],branchId:['branch','branch id','الفرع'],basicSalary:['basic salary','الراتب الأساسي','الراتب الاساسي'],nationality:['nationality','الجنسية']};
const digits=s=>String(s??'').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
const standardDates=new Set(['joinDate','endDate','dateOfBirth','iqamaExpiry','passportExpiry','workPermitExpiry','healthCertificateExpiry','effectiveDate','contractEndDate']);
const known=new Set(['number','nameAr','nameEn','iqamaNumber','phone','email','branchId','nationality','basicSalary','totalSalary','housing','transport','allowances','nationalAddress','medicalInsurance','contractEndDate','servicesTransfer','gosiDeduction','iqamaStatus','workerStatus','transferCount','jobTitle','jobTitleId','departmentId','status','address','iban',...standardDates]);
Object.assign(headerMap,{effectiveDate:['effective date','salary effective date','تاريخ السريان'],dateOfBirth:['date of birth','birth date','تاريخ الميلاد'],iqamaExpiry:['iqama expiry','identity expiry','انتهاء الإقامة','انتهاء الاقامة'],passportExpiry:['passport expiry','انتهاء الجواز'],allowances:['allowances','البدلات'],totalSalary:['total salary','gross salary','الراتب الإجمالي','الراتب الاجمالي','اجمالي الراتب'],basicSalary:[...headerMap.basicSalary,'الأساسي','الأساسي 65%','basic','basic 65%'],housing:['housing','housing allowance','housing 25%','السكن','بدل السكن','السكن 25%'],transport:['transport','transport allowance','transport 10%','النقل','بدل النقل','النقل 10%'],nationalAddress:['national address','العنوان الوطني'],medicalInsurance:['medical insurance','التأمين الطبي','التامين الطبي'],contractEndDate:['contract end','contract expiry','تاريخ انتهاء العقد'],servicesTransfer:['services transfer','نقل الخدمات'],gosiDeduction:['gosi deduction','gosi','استقطاع gosi','استقطاع قوسي'],iqamaStatus:['iqama status','حالة الإقامة','حالة الاقامة'],workerStatus:['worker status','حالة العامل'],transferCount:['transfer count','مرات النقل'],workPermitExpiry:[...(headerMap.workPermitExpiry||[]),'رخصة العمل']});
// Literal company headers; percentage-labelled salary columns are custom references,
// never aliases for operational salary components.
headerMap.iqamaNumber.push('رقم الهوية','رقم الهوية الوطنية','national id','national id number','national identity number');
headerMap.phone.push('رقم الجوال');
Object.assign(headerMap, {
  iban: ['iban', 'رقم الآيبان', 'رقم الايبان'],
  jobTitleId: ['job title', 'المسمى الوظيفي'],
  branchId: [...headerMap.branchId, 'branch name', 'branchname', 'اسم الفرع'],
  iqamaExpiry: [...headerMap.iqamaExpiry, 'تاريخ انتهاء الإقامة'],
});
const DAY=86400000;
const textOf=raw=>raw&&typeof raw==='object'?(raw.text??String(raw.value??'')):String(raw??'');
const blank=raw=>raw===undefined||raw===null||textOf(raw).trim()==='';
const isoDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const normalizedHeader=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
function importFieldClassification(header){
  const value=normalizedHeader(header);
  if(/\biban\b|\bbank\b|آيبان|ايبان|بنك|مصرف/.test(value))return 'bank';
  if(/salary|wage|gosi|deduction|basic|gross|housing|transport|راتب|استقطاع|خصم|تأمينات|الأساسي|بدل|سكن/.test(value)||/النقل/.test(value)&&/\d+(?:[.,٫]\d+)?\s*%/.test(value))return 'salary';
  if(/medical|health|تأمين طبي|التأمين الطبي|صحي|طبي|مرض/.test(value))return 'medical';
  return 'identity';
}
function importFieldForHeader(header){
  const sourceHeader=String(header??'').trim();if(!sourceHeader||sourceHeader.length>200)return null;
  const key='import_'+createHash('sha256').update(normalizedHeader(sourceHeader)).digest('hex').slice(0,56);
  return {key,labelAr:sourceHeader,labelEn:sourceHeader,sourceHeader,type:'text',classification:importFieldClassification(sourceHeader),sourceReferenceOnly:true,status:'active',createdFromImport:true};
}
const normalizedBranchName=value=>normalizedHeader(value);
function importBranchForName(name){
  const sourceName=String(name??'').trim();if(!sourceName||sourceName.length>200)throw new Error('Branch name must contain 1–200 characters');
  const digest=createHash('sha256').update(normalizedBranchName(sourceName)).digest('hex').slice(0,24);
  return {provisionalId:'import_branch_'+digest,sourceName,nameAr:sourceName,nameEn:sourceName,name:sourceName,status:'active',createdFromImport:true};
}

export function excelSerialDate(serial,date1904=false){
  if(!Number.isSafeInteger(serial)||serial<0||serial>2958465)throw new Error('Excel calendar date must be a whole, nonnegative serial without a time component');
  if(!date1904&&serial===60)throw new Error('Excel serial 60 is the nonexistent 1900-02-29 and cannot be imported');
  if(!date1904&&serial===0)throw new Error('Excel 1900 date serial must begin at 1');
  const epoch=date1904?Date.UTC(1904,0,1)+serial*DAY:Date.UTC(1899,11,31)+(serial-(serial>60?1:0))*DAY;
  const date=new Date(epoch).toISOString().slice(0,10);if(!isoDate(date))throw new Error('Excel date is outside the supported calendar range');return date;
}
function dateValue(raw,field,body,context){
  const calendar=body.fieldCalendars?.[field]||body.calendar;
  if(!['gregorian','hijri'].includes(calendar))throw new Error('Choose Gregorian or Hijri calendar');
  const enteredValue=textOf(raw).trim();const normalized=digits(enteredValue);
  const isTypedExcel=raw&&typeof raw==='object'&&raw.kind==='date';
  const isSerial=isTypedExcel||((raw?.kind==='number'||/^\d+(?:\.\d+)?$/.test(normalized))&&body.dateFormat==='excel_serial');
  if(isSerial){
    if(calendar!=='gregorian')throw new Error('Excel serial dates use the Gregorian calendar');
    const serial=isTypedExcel?raw.serial:raw?.kind==='number'?raw.value:Number(normalized);
    return {value:excelSerialDate(serial,context.date1904),original:{calendar:'gregorian',value:enteredValue,source:'excel_serial',serial,date1904:context.date1904}};
  }
  if(raw?.kind==='number'||/^\d+(?:\.\d+)?$/.test(normalized))throw new Error('Numeric date requires explicit dateFormat excel_serial');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(normalized))throw new Error('Date must be explicit YYYY-MM-DD');
  let value=normalized;if(calendar==='hijri'){try{value=context.hijriToGregorian(normalized);}catch{throw new Error('Invalid Hijri date');}}
  if(!isoDate(value))throw new Error('Invalid date');
  return {value,original:{calendar,value:normalized,enteredValue,source:'text'}};
}
function identifier(raw,field,warnings){
  if(raw?.kind==='date')throw new Error('Date-formatted identifier must be corrected to text in the source file');
  if(raw?.kind==='number'){
    if(!Number.isSafeInteger(raw.value)||raw.value<0)throw new Error('Numeric identifier is not an exact nonnegative integer; store it as text');
    const format=String(raw.numFmt||'').split(';')[0];
    if(/^0+$/.test(format))return String(raw.value).padStart(format.length,'0');
    warnings.push(`${field}: numeric identifier has no explicit zero-padding; lost leading zeros cannot be recovered. Confirm the source or store it as text.`);
    return String(raw.value);
  }
  return digits(textOf(raw).trim());
}
function optionValue(value,definition){
  const needle=String(value).trim();const options=(definition.options||[]).filter(o=>!(o&&typeof o==='object'&&(o.archived||o.status==='archived')));
  const exact=options.filter(o=>String(typeof o==='object'?o.value:o)===needle);if(exact.length===1)return typeof exact[0]==='object'?exact[0].value:exact[0];
  const labels=options.filter(o=>o&&typeof o==='object'&&[o.labelAr,o.labelEn,o.label].some(label=>label!=null&&String(label).trim()===needle));
  if(labels.length===1)return labels[0].value;throw new Error('Invalid or ambiguous dropdown option');
}
function customValue(raw,definition,field,body,context){
  const value=textOf(raw).trim();let parsed;
  switch(definition.type){
    case 'date':return dateValue(raw,field,body,context);
    case 'number':{const normalized=digits(value).replaceAll('٫','.');if(!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)||!Number.isFinite(Number(normalized)))throw new Error('Invalid numeric value');parsed=Number(normalized);break;}
    case 'money':parsed=context.moneyToHalalas(digits(value));break;
    case 'boolean':case 'yes/no':{const normalized=digits(value).toLowerCase();if(['true','yes','y','1','نعم','صحيح'].includes(normalized))parsed=true;else if(['false','no','n','0','لا','خطأ','خطا'].includes(normalized))parsed=false;else throw new Error('Use yes/no, true/false, نعم/لا or 1/0');break;}
    case 'dropdown':parsed=optionValue(value,definition);break;
    case 'multi-select':{let values;if(value.startsWith('[')){try{values=JSON.parse(value);}catch{throw new Error('Invalid multi-select list');}if(!Array.isArray(values)||values.some(v=>typeof v!=='string'&&typeof v!=='number'))throw new Error('Invalid multi-select list');}else values=value.split(/[;,|،؛]/).map(v=>v.trim()).filter(Boolean);parsed=[...new Set(values.map(v=>optionValue(v,definition)))];break;}
    case 'attachment':throw new Error('Upload protected attachments through the document workflow; spreadsheet file paths are unsupported');
    default:parsed=value;if(value.length>(definition.maxLength||10000))throw new Error('Text exceeds the configured length');
  }
  if(typeof parsed==='number'){if(definition.min!==undefined&&parsed<definition.min)throw new Error('Value is below the configured minimum');if(definition.max!==undefined&&parsed>definition.max)throw new Error('Value is above the configured maximum');}
  return {value:parsed};
}
function validateTypedCustom(value,f){
  if(value===undefined||value===null||value===''){if(f.required)throw new Error('Required custom field is missing');return;}
  if(f.type==='date'&&!isoDate(value))throw new Error('Invalid date');
  if(f.type==='number'&&(typeof value!=='number'||!Number.isFinite(value)))throw new Error('Invalid numeric value');
  if(f.type==='money'&&!Number.isSafeInteger(value))throw new Error('Money must use integer halalas');
  if(['boolean','yes/no'].includes(f.type)&&typeof value!=='boolean')throw new Error('Invalid boolean value');
  if(f.type==='dropdown')optionValue(value,f);
  if(f.type==='multi-select'){if(!Array.isArray(value))throw new Error('Invalid multi-select list');value.forEach(v=>optionValue(v,f));}
}

export async function makePreview(db,user,body,{listRecords,moneyToHalalas,hijriToGregorian}){
  if(body.dateFormat&&!['iso','excel_serial'].includes(body.dateFormat))fail('Choose ISO dates or explicit Excel serial dates');
  const matchBy=body.matchBy??'identity';if(!['number','identity'].includes(matchBy))fail('Choose employee-number or identity matching');
  const filename=String(body.filename||'import.csv');if(!/\.(csv|xlsx)$/i.test(filename))fail('Only UTF-8 CSV and XLSX are supported / يدعم CSV و XLSX فقط');
  const buffer=Buffer.from(body.content||'','base64');if(!buffer.length||buffer.length>5*1024*1024)fail('File limit is 5 MB / الحد الأقصى ٥ ميغابايت');
  let source=[],sheets=[],date1904=false;
  if(/\.xlsx$/i.test(filename)){
    const workbook=new ExcelJS.Workbook();try{await workbook.xlsx.load(buffer);}catch{fail('Invalid XLSX file / ملف Excel غير صالح');}
    date1904=!!workbook.properties.date1904;sheets=workbook.worksheets.map(s=>s.name);const worksheet=body.worksheet?workbook.getWorksheet(body.worksheet):workbook.worksheets[0];if(!worksheet)fail('Select a valid worksheet');if(worksheet.rowCount>5001||worksheet.columnCount>100)fail('Import limits: 100 columns and 5,000 rows');
    worksheet.eachRow({includeEmpty:true},row=>{source.push(Array.from({length:worksheet.columnCount},(_,i)=>{const cell=row.getCell(i+1);if(cell.type===ExcelJS.ValueType.Formula||cell.formula||cell.sharedFormula)return {formula:true,text:cell.text};if(cell.value instanceof Date){const serial=cell.value.getTime()/DAY+25569-(date1904?1462:0);return {kind:'date',serial:Math.abs(serial-Math.round(serial))<1e-8?Math.round(serial):serial,text:cell.value.toISOString(),numFmt:cell.numFmt};}if(typeof cell.value==='number')return {kind:'number',value:cell.value,text:cell.text,numFmt:cell.numFmt};if(cell.value&&typeof cell.value==='object'){if(cell.value.error)return {error:true,text:String(cell.value.error)};if(cell.value.richText)return cell.value.richText.map(v=>v.text).join('');if(cell.value.hyperlink)return String(cell.value.text||'');return String(cell.text||'');}return cell.value==null?'':String(cell.value);}));});
  }else{try{source=parseCsv(new TextDecoder('utf-8',{fatal:true}).decode(buffer).replace(/^\ufeff/,''));}catch(error){fail(error.message==='Invalid CSV quote'?error.message:'Invalid UTF-8 CSV / ملف CSV غير صالح');}}
  const headerRow=Number(body.headerRow??1);if(!Number.isInteger(headerRow)||headerRow<1||headerRow>source.length)fail('Invalid header row');
  const headers=(source[headerRow-1]||[]).map(textOf);if(!headers.length||headers.length>100||source.length>5001)fail('Import limits: 100 columns and 5,000 rows');
  const fields=listRecords(db,'customFields').filter(f=>f.status!=='archived');
  const proposedByKey=new Map(),automatic=Object.fromEntries(headers.map((h,i)=>{
    const normalized=normalizedHeader(h),standard=[...known].find(key=>key.toLowerCase()===normalized)||Object.entries(headerMap).find(([,aliases])=>aliases.some(alias=>normalizedHeader(alias)===normalized))?.[0];
    const custom=fields.find(f=>[f.key,f.labelAr,f.labelEn,f.nameAr,f.nameEn,f.sourceHeader].some(n=>normalizedHeader(n)===normalized));
    if(standard)return [i,standard];if(custom)return [i,'custom.'+custom.key];
    const generated=importFieldForHeader(h);if(generated){proposedByKey.set(generated.key,generated);return [i,'custom.'+generated.key];}
    return [i,''];
  }));
  const availableCustomFields=[...proposedByKey.values()];
  if(body.mapping&&(typeof body.mapping!=='object'||Array.isArray(body.mapping)))fail('Mapping must be an object keyed by column index');
  const mapping=Object.fromEntries(Object.entries(body.mapping||automatic).map(([index,field])=>[index,field==='identityNumber'?'iqamaNumber':field]));
  const mappingErrors=[],targets=new Set();for(const [index,field]of Object.entries(mapping)){
    if(!/^\d+$/.test(index)||Number(index)>=headers.length){mappingErrors.push('Invalid source column: '+index);continue;}
    if(typeof field!=='string'){mappingErrors.push('Invalid target field for column '+index);continue;}if(!field)continue;
    if(targets.has(field))mappingErrors.push('Duplicate target mapping: '+field);targets.add(field);
    if(!known.has(field)&&![...fields,...availableCustomFields].some(f=>'custom.'+f.key===field))mappingErrors.push('Unknown mapping: '+field);
    const companyField=companyEmployeeFields.find(item=>'custom.'+item.key===field);
    if(companyField){const definition=fields.find(item=>item.key===companyField.key);if(!definition||definition.type!==companyField.type||definition.classification!==companyField.classification||definition.sourceReferenceOnly!==true||definition.companyProfile!==companyField.companyProfile)mappingErrors.push('Company source field definition requires review: '+companyField.key);}
  }
  const importFields=[...fields,...availableCustomFields],proposedCustomFields=availableCustomFields.filter(field=>Object.values(mapping).includes('custom.'+field.key));
  const seen=new Set(),seenIdentities=new Set(),employees=listRecords(db,'employees'),branches=listRecords(db,'branches'),departments=listRecords(db,'departments'),jobs=listRecords(db,'jobs'),proposedBranchesByName=new Map(),proposedJobsByCode=new Map();const rows=[];
  const context={moneyToHalalas,hijriToGregorian,date1904};
  for(let offset=headerRow;offset<source.length;offset++){
    const values=source[offset];if(!values.some(v=>!blank(v)||v?.formula||v?.error))continue;const data={},errors=[...mappingErrors],warnings=[];
    values.forEach((raw,index)=>{if(raw?.formula)errors.push(`${headers[index]||'Column '+(index+1)}: formula cells are unsupported even when unmapped`);if(raw?.error)errors.push(`${headers[index]||'Column '+(index+1)}: Excel error cell ${raw.text}`);});
    for(const [index,field]of Object.entries(mapping)){
      if(typeof field!=='string'||!field||!known.has(field)&&!field.startsWith('custom.'))continue;const raw=values[Number(index)]??'';if(raw?.formula||raw?.error)continue;if(blank(raw)&&!body.eraseBlanks)continue;
      try{
        let value=textOf(raw).trim();
        if(field.startsWith('custom.')){
          const key=field.slice(7),definition=importFields.find(f=>f.key===key);if(!definition)throw new Error('Unknown custom field');
          if(blank(raw)){(data.customValues??={})[key]=null;continue;}
          const parsed=customValue(raw,definition,field,body,context);(data.customValues??={})[key]=parsed.value;if(parsed.original)(data.originalDates??={})[field]=parsed.original;continue;
        }
        if(['number','phone','iqamaNumber'].includes(field)&&!blank(raw))value=identifier(raw,field,warnings);
        if(standardDates.has(field)&&value){
          try{const parsed=dateValue(raw,field,body,context);value=parsed.value;(data.originalDates??={})[field]=parsed.original;if(field==='joinDate')data.originalJoinDate=parsed.original;}
          // a status word in an optional date column must not fail the whole row
          catch(error){if(field==='joinDate')throw error;warnings.push(`${field}: ${error.message}; left empty`);continue;}
        }
        if(field==='totalSalary'){
          if(blank(raw)){if(body.eraseBlanks)data.totalSalaryHalala=0;continue;}
          value=moneyToHalalas(digits(value));if(value<0)throw new Error('Total salary must be nonnegative');data.totalSalaryHalala=value;continue;
        }
        if(field==='gosiDeduction'){
          if(blank(raw)){data.gosiDeductionHalala=0;continue;}
          value=moneyToHalalas(digits(value));if(value<0)throw new Error('GOSI deduction must be nonnegative');data.gosiDeductionHalala=value;continue;
        }
        if(field==='transferCount'){
          if(blank(raw)){data.transferCount=0;continue;}
          const count=Number(digits(value).replace(/[^0-9.-]/g,''));
          if(!Number.isFinite(count))throw new Error('Transfer count must be a number');
          data.transferCount=count;continue;
        }
        if(field==='iqamaStatus'||field==='workerStatus'){
          const word=textOf(raw);
          if(blank(raw)){continue;}
          const codes=field==='iqamaStatus'?{valid:'valid',expired:'expired',pending:'pending'}:{active:'active',vacation:'vacation',suspended:'suspended',ended:'ended'};
          const guess=/ساري|valid|نشط|active/.test(word)?(field==='iqamaStatus'?'valid':'active'):/منته|expired/.test(word)?(field==='iqamaStatus'?'expired':'ended'):/إجاز|اجاز|vacation/.test(word)?'vacation':/موقوف|suspend/.test(word)?'suspended':'pending';
          data[field]=codes[guess]||guess;continue;
        }
        if(['housing','transport'].includes(field)){
          const target=field==='housing'?'housingAllowanceHalala':'transportAllowanceHalala';
          if(blank(raw)){data[target]=0;continue;}
          value=moneyToHalalas(digits(value));if(value<0)throw new Error('Salary components must be nonnegative');data[target]=value;continue;
        }
        if(['basicSalary','allowances'].includes(field)){
          if(blank(raw)){if(body.eraseBlanks)data[field==='basicSalary'?'basicSalaryHalala':'allowancesHalala']=0;continue;}
          value=moneyToHalalas(digits(value));if(value<0)throw new Error('Salary components must be nonnegative');data[field==='basicSalary'?'basicSalaryHalala':'allowancesHalala']=value;continue;
        }
        if(field==='branchId'&&value){
          const branchMatches=branches.filter(record=>record.id===value||[record.nameAr,record.nameEn,record.name].some(name=>normalizedBranchName(name)===normalizedBranchName(value)));
          if(branchMatches.length>1)throw new Error('Branch name matches multiple records; use a unique branch name');
          if(branchMatches.length===1){if(branchMatches[0].status==='archived')throw new Error('Branch is archived; reactivate it in Settings before importing');value=branchMatches[0].id;}
          else if(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value))throw new Error('Unknown branch ID; enter a branch name or create the branch in Settings');
          else{const branch=importBranchForName(value),normalized=normalizedBranchName(value);if(!proposedBranchesByName.has(normalized))proposedBranchesByName.set(normalized,branch);value=proposedBranchesByName.get(normalized).provisionalId;}
        }
        if(field==='departmentId'&&value){const match=departments.find(record=>[record.id,record.nameAr,record.nameEn,record.name].includes(value));if(!match)throw new Error('Unknown departmentId: '+value);value=match.id;}
        if(field==='jobTitleId'&&value){const match=jobs.find(record=>[record.id,record.nameAr,record.nameEn,record.name].includes(value));if(match)value=match.id;else{const official=occupationByArabicName(value);if(!official){(data.customValues??={});data.jobTitle=value;continue;}const officialMatches=jobs.filter(record=>record.occupationCode===official.code||record.nameAr===official.nameAr);if(officialMatches.length>1)throw new Error('HRSD occupation matches multiple job records; resolve the duplicate in Settings before importing');if(officialMatches.length===1){if(officialMatches[0].status==='archived')throw new Error('The matching HRSD occupation is archived; reactivate it in Settings before importing');value=officialMatches[0].id;}else{let proposal=proposedJobsByCode.get(official.code);if(!proposal){proposal={occupationCode:official.code,nameAr:official.nameAr,nameEn:official.nameEn,occupationGroup:official.group,provisionalId:`occupation:${official.code}`};proposedJobsByCode.set(official.code,proposal);}value=proposal.provisionalId;}}}
        if(field==='iban'&&value){value=normalizeSaudiIban(value);if(!/^SA\d{22}$/.test(value))throw new Error('Saudi IBAN must start with SA and contain 22 digits');}
        data[field]=value;
      }catch(error){errors.push(`${headers[index]||field}: ${error.message}`);}
    }
    const byCode=data.number?employees.find(e=>e.number===data.number):null;const byIdentity=data.iqamaNumber?employees.find(e=>e.iqamaNumber===data.iqamaNumber||e.identityNumber===data.iqamaNumber):null;
    let existing=byCode||(!data.number?byIdentity:null);
    if(matchBy==='identity'){
      if(!data.iqamaNumber||!/^\d{10}$/.test(data.iqamaNumber))errors.push('Identity matching requires an exact 10-digit identity number');
      if(byCode&&data.iqamaNumber&&byCode.id!==byIdentity?.id)errors.push('Employee number and identity identify different records; review the mapping');
      existing=byIdentity||null;
    }
    if(existing&&existing.number){
      if(matchBy==='identity'&&data.number&&data.number!==existing.number)warnings.push('The existing employee number is retained because the identity number matched an existing employee.');
      data.number=existing.number;
    }
    if(!(data.nameAr??existing?.nameAr)&&!(data.nameEn??existing?.nameEn))errors.push('Employee name is required');
    if(data.iqamaNumber&&!/^\d{10}$/.test(data.iqamaNumber))errors.push('Identity number must contain 10 digits');
    if(data.iqamaNumber&&seenIdentities.has(data.iqamaNumber))errors.push('Duplicate identity number within file');if(data.iqamaNumber)seenIdentities.add(data.iqamaNumber);
    if(data.number&&seen.has(data.number))errors.push('Duplicate employee number within file');if(data.number)seen.add(data.number);
    if(byIdentity&&byIdentity.id!==existing?.id)errors.push('Identity number belongs to another record');
    if(existing){if(data.customValues)data.customValues={...(existing.customValues||{}),...data.customValues};if(data.originalDates)data.originalDates={...(existing.originalDates||{}),...data.originalDates};}
    const resultingCustom={...(existing?.customValues||{}),...(data.customValues||{})};
    for(const field of importFields){try{validateTypedCustom(resultingCustom[field.key],field);}catch(error){errors.push(`${field.labelAr||field.labelEn||field.key}: ${error.message}`);}}
    if(existing&&(['basicSalaryHalala','allowancesHalala'].some(key=>data[key]!==undefined&&data[key]!==existing[key]))){
      if(!data.effectiveDate&&body.effectiveDate){try{const parsed=dateValue(body.effectiveDate,'effectiveDate',body,context);data.effectiveDate=parsed.value;(data.originalDates??={}).effectiveDate=parsed.original;}catch(error){errors.push('Effective date: '+error.message);}}
      if(!data.effectiveDate)errors.push('Salary update requires an explicit effective date');
    }
    const effective={...existing,...data};if(effective.joinDate&&effective.endDate&&effective.endDate<effective.joinDate)errors.push('Employment end date precedes joining date');
    const changes=existing?Object.fromEntries(Object.entries(data).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(existing[k])).map(([k,v])=>[k,{before:existing[k]??null,after:v}])):data;
    rows.push({rowNumber:offset+1,data,errors:[...new Set(errors)],warnings:[...new Set(warnings)],action:existing?'update':'create',existingId:existing?.id,existingVersion:existing?.version,existingSnapshot:existing||null,changes});
  }
  const proposedBranches=[...proposedBranchesByName.values()].filter(branch=>rows.some(row=>!row.errors.length&&row.data.branchId===branch.provisionalId));
  const proposedJobs=[...proposedJobsByCode.values()].filter(job=>rows.some(row=>!row.errors.length&&row.data.jobTitleId===job.provisionalId));
  const hash=createHash('sha256').update(buffer).digest('hex');const committed=db.prepare("SELECT id,result FROM import_batches WHERE hash=? AND status='committed'").get(hash);
  const id=randomUUID(),summary={total:rows.length,valid:rows.filter(r=>!r.errors.length).length,errors:rows.filter(r=>r.errors.length).length,warnings:rows.filter(r=>r.warnings.length).length,creates:rows.filter(r=>r.action==='create'&&!r.errors.length).length,updates:rows.filter(r=>r.action==='update'&&!r.errors.length).length};
  const preview={id,headers,mapping,mappingErrors,availableCustomFields,proposedCustomFields,proposedBranches,proposedJobs,worksheets:sheets,worksheet:body.worksheet||(sheets[0]??null),headerRow,matchBy,rows,summary,alreadyCommitted:committed?.id||null,calendar:body.calendar||null,dateFormat:body.dateFormat||'iso',date1904};
  db.prepare('INSERT INTO import_batches(id,filename,hash,uploader,created_at,mapping,preview) VALUES(?,?,?,?,?,?,?)').run(id,filename,hash,user.id,new Date().toISOString(),JSON.stringify(mapping),JSON.stringify(preview));return preview;
}
