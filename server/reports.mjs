import ExcelJS from 'exceljs';
import { csv } from './imports.mjs';
const labels={manualStatus:['نتيجة التقرير اليدوي','Manual outcome'],whatsappReference:['مرجع التسجيل','Entry reference'],attendanceMethod:['طريقة المتابعة','Attendance method'],id:['المعرف','Record ID'],nameAr:['الاسم العربي','Arabic name'],nameEn:['الاسم الإنجليزي','English name'],branchId:['الفرع','Branch'],departmentId:['القسم','Department'],jobTitleId:['الوظيفة','Job title'],joinDate:['تاريخ الالتحاق','Joining date'],status:['الحالة','Status'],nationality:['الجنسية','Nationality'],phone:['الجوال','Phone'],email:['البريد الإلكتروني','Email'],iqamaNumber:['رقم الهوية / الإقامة','Identity / iqama number'],iqamaExpiry:['انتهاء الهوية','Identity expiry'],passportNumber:['رقم الجواز','Passport number'],passportExpiry:['انتهاء الجواز','Passport expiry'],basicSalaryHalala:['الراتب الأساسي (ريال)','Basic salary (SAR)'],allowancesHalala:['البدلات (ريال)','Allowances (SAR)'],amountHalala:['المبلغ (ريال)','Amount (SAR)'],outstandingHalala:['الرصيد المستحق (ريال)','Outstanding (SAR)'],disbursedHalala:['المصروف (ريال)','Disbursed (SAR)'],repaidHalala:['المسدد (ريال)','Repaid (SAR)'],varianceHalala:['فرق النقد (ريال)','Cash variance (SAR)'],shortageHalala:['العجز (ريال)','Shortage (SAR)'],countedHalala:['النقد الفعلي (ريال)','Counted (SAR)'],expectedHalala:['النقد المتوقع (ريال)','Expected (SAR)'],employeeId:['الموظف','Employee'],workDate:['تاريخ العمل','Work date'],startDate:['تاريخ البداية','Start date'],endDate:['تاريخ النهاية','End date'],expiryDate:['تاريخ الانتهاء','Expiry date'],checkIn:['الدخول','Check-in'],checkOut:['الخروج','Check-out'],workedMinutes:['دقائق العمل','Worked minutes'],lateMinutes:['دقائق التأخر','Late minutes'],earlyDepartureMinutes:['المغادرة المبكرة (دقيقة)','Early departure minutes'],period:['الفترة','Period'],type:['النوع','Type'],days:['الأيام','Days'],category:['الفئة','Category'],reason:['السبب','Reason'],businessDate:['تاريخ العمل','Business date'],name:['الاسم','Name'],at:['الوقت','Time'],actor_id:['المستخدم','Actor'],action:['الإجراء','Action'],entity:['القسم','Module'],record_id:['السجل','Record'],createdAt:['تاريخ التسجيل','Created at'],reference:['المرجع','Reference']};
const states={pending_manual:['بانتظار التسجيل اليدوي','Awaiting manual entry'],excused:['عذر مسجل','Reported excuse'],active:['على رأس العمل','Active'],inactive:['غير نشط','Inactive'],archived:['مؤرشف','Archived'],draft:['مسودة','Draft'],pending:['قيد المراجعة','Pending'],approved:['معتمد','Approved'],cancelled:['ملغى','Cancelled'],present:['حاضر','Present'],absent:['غائب','Absent'],exception:['استثناء للمراجعة','Exception'],missing_punch:['بصمة ناقصة','Missing punch'],posted:['مرحّل','Posted'],repaid:['مسدد','Repaid'],partially_repaid:['مسدد جزئياً','Partially repaid'],disbursed:['مصروف','Disbursed'],reported:['مبلغ عنه','Reported'],reversed:['معكوس','Reversed'],sick:['مرضية','Sick leave'],annual:['سنوية','Annual leave']};
const titles={employees:['سجل الموظفين','Employee register'],attendance:['الحضور والانصراف','Attendance'],leave:['سجل الإجازات','Leave register'],advances:['السلف والأرصدة','Advances and balances'],deductions:['الحسميات','Deductions'],shortages:['عجز الصندوق','Cash shortages'],payroll:['تسوية الرواتب','Payroll reconciliation'],documents:['انتهاء الوثائق','Document expiry'],audit:['سجل النشاط','Audit history'],branches:['الفروع','Branches'],departments:['الأقسام','Departments'],jobs:['المسميات الوظيفية','Job titles'],shifts:['الورديات','Shifts'],shiftAssignments:['تكليفات الورديات','Shift assignments'],holidays:['عطليات الشركة','Company holidays'],overtimeRequests:['طلبات العمل الإضافي','Overtime requests'],leaveSettlements:['تسويات الإجازات','Leave settlements'],templates:['النماذج','Templates'],issued:['الوثائق الصادرة','Issued documents'],notifications:['التنبيهات','Reminders'],candidates:['المرشحون','Candidates'],vacancies:['الوظائف الشاغرة','Vacancies'],applications:['طلبات التوظيف','Job applications'],interviews:['المقابلات','Interviews'],offers:['عروض العمل','Offers'],customFields:['الحقول المخصصة','Custom fields'],reminderRules:['قواعد التذكير','Reminder rules'],policies:['السياسات','Policies'],privacyRequests:['طلبات الخصوصية','Privacy requests'],processingPurposes:['سجل معالجة البيانات','Processing register']};
const ignored=new Set(['body','content','html','transactions','snapshot','customValues','originalEvents','corrections','leaveBalance','salaryComponents','version','number']);
export function prepareReport({records,collection,company,language='ar',branch,period,employees=[],branches=[],departments=[],jobs=[],customFields=[]}){
  const index=language==='en'?1:0,expanded=records.map(record=>({...record,...Object.fromEntries(Object.entries(record.customValues||{}).map(([key,value])=>['custom.'+key,value]))}));
  const keys=[...new Set(expanded.flatMap(Object.keys))].filter(key=>!ignored.has(key)&&expanded.some(row=>row[key]!==null&&row[key]!==undefined&&typeof row[key]!=='object'));
  const header=key=>key.startsWith('custom.')?(()=>{const field=customFields.find(f=>f.key===key.slice(7));return (index?field?.labelEn:field?.labelAr)||key;})():labels[key]?.[index]||key;
  const lookup=(rows,id)=>{const row=rows.find(row=>row.id===id);return row?(index?row.nameEn||row.nameAr:row.nameAr||row.nameEn)||row.name:id;};
  const value=(key,item)=>{if(item===undefined||item===null)return '';if(key==='employeeId')return lookup(employees,item);if(key==='branchId')return lookup(branches,item);if(key==='departmentId')return lookup(departments,item);if(key==='jobTitleId')return lookup(jobs,item);if((/Halala$/.test(key)||key.startsWith('custom.')&&customFields.find(f=>f.key===key.slice(7))?.type==='money')&&Number.isSafeInteger(item)){const sign=item<0?'-':'';const whole=Math.floor(Math.abs(item)/100),fraction=Math.abs(item)%100;return `${sign}${whole}.${String(fraction).padStart(2,'0')}`;}if(['status','type'].includes(key)&&states[item])return states[item][index];return typeof item==='object'?JSON.stringify(item):String(item);};
  const title=titles[collection]?.[index]||collection,preparedAt=new Intl.DateTimeFormat(index?'en-GB-u-ca-gregory':'ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'}).format(new Date());
  const metadata=[[company.nameAr,company.nameEn],[title,index?'Prepared in Riyadh':'أُعد بتوقيت الرياض',preparedAt],[index?'Branch':'الفرع',branch?lookup(branches,branch):index?'All permitted branches':'جميع الفروع المسموحة'],[index?'Period':'الفترة',period|| (index?'All dates':'كل التواريخ')]];
  const rows=expanded.map(row=>keys.map(key=>value(key,row[key])));return {title,keys,headers:keys.map(header),rows,metadata,language,preparedAt,csv:csv([...metadata,keys.map(header),...rows])};
}
export function reportDocument(report,company){
  // Keep printable tables narrow; the complete permission-filtered data remains available in CSV.
  const selected=report.keys.map((key,index)=>({key,index})).filter(({key})=>key!=='id'&&!key.endsWith('At')&&key!=='created_at').slice(0,8);
  const cell=value=>String(value??'').replaceAll('|',' / ').replaceAll('\n',' ');
  const content=report.metadata.slice(1).map(row=>row.join(' · ')).join('\n')+'\n\n| '+selected.map(({index})=>cell(report.headers[index])).join(' | ')+' |\n'+report.rows.map(row=>'| '+selected.map(({index})=>cell(row[index])).join(' | ')+' |').join('\n');
  return {reference:'REPORT-'+new Date().toISOString().slice(0,10),nameAr:report.title,nameEn:report.title,content,language:report.language,issuedAt:new Date().toISOString(),isReport:true,snapshot:{company}};
}

/**
 * Professional Excel export: branded title block, metadata, styled frozen
 * header row, zebra striping, hairline borders and content-fitted column widths.
 * The sheet reads right-to-left when the report language is Arabic.
 */
export async function reportXlsx(report,company){
  const workbook=new ExcelJS.Workbook();
  workbook.creator=company.nameEn||company.nameAr||'Deep HR System';
  const columnCount=Math.max(report.headers.length,1),lastColumn=String.fromCharCode(64+Math.min(columnCount,26));
  const sheet=workbook.addWorksheet(report.title,{views:[{state:'frozen',ySplit:5,rtl:report.language==='ar'}]});
  const brandFill={type:'pattern',pattern:'solid',fgColor:{argb:'FF7F1D1D'}},headerFill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1F1F1F'}},zebraFill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF7F7F7'}};
  const thin={style:'thin',color:{argb:'FFD4D4D4'}};
  sheet.mergeCells(1,1,1,columnCount);
  const companyCell=sheet.getCell('A1');
  companyCell.value=[company.nameAr,company.nameEn].filter(Boolean).join(' · ')||'Deep HR System';
  companyCell.font={bold:true,size:16,color:{argb:'FFFFFFFF'}};
  companyCell.fill=brandFill;
  companyCell.alignment={horizontal:'center',vertical:'middle'};
  sheet.getRow(1).height=30;
  sheet.mergeCells(2,1,2,columnCount);
  const titleCell=sheet.getCell('A2');
  titleCell.value=report.title;
  titleCell.font={bold:true,size:13,color:{argb:'FF1F1F1F'}};
  titleCell.alignment={horizontal:'center',vertical:'middle'};
  sheet.getRow(2).height=22;
  sheet.mergeCells(3,1,3,columnCount);
  const metaCell=sheet.getCell('A3');
  metaCell.value=report.metadata.slice(1).map(row=>row.filter(Boolean).join(' · ')).filter(Boolean).join('   |   ');
  metaCell.font={italic:true,size:10,color:{argb:'FF6B6B6B'}};
  metaCell.alignment={horizontal:'center',vertical:'middle'};
  const headerRow=sheet.getRow(5);
  report.headers.forEach((header,index)=>{
    const cell=headerRow.getCell(index+1);
    cell.value=header;
    cell.font={bold:true,size:10,color:{argb:'FFFFFFFF'}};
    cell.fill=headerFill;
    cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};
    cell.border={top:thin,bottom:thin,left:thin,right:thin};
  });
  headerRow.height=24;
  report.rows.forEach((row,index)=>{
    const excelRow=sheet.getRow(6+index);
    row.forEach((value,column)=>{
      const cell=excelRow.getCell(column+1);
      cell.value=value===''?null:value;
      cell.border={bottom:{style:'hair',color:{argb:'FFE5E5E5'}}};
      cell.alignment={vertical:'middle',horizontal:typeof value==='number'?'right':'left'};
      if(index%2===1)cell.fill=zebraFill;
    });
  });
  for(let column=1;column<=columnCount;column++){
    let width=String(report.headers[column-1]||'').length;
    for(const row of report.rows)width=Math.max(width,String(row[column-1]??'').length);
    sheet.getColumn(column).width=Math.min(Math.max(width+4,12),45);
  }
  return await workbook.xlsx.writeBuffer();
}
