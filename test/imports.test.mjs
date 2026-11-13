import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,listRecords} from '../server/business.mjs';
import {moneyToHalalas} from '../server/calculations.mjs';
import {makePreview,csv} from '../server/imports.mjs';

// The owner's sheet has a fixed set of 26 Arabic columns; the importer matches those
// headers by name and ignores everything else.
const HEADERS=['م','الاسم','رقم الهوية','الفرع','العنوان الوطني','المسمى الوظيفي','الجنسية','تاريخ الميلاد','تاريخ المباشرة','الراتب الإجمالي','الأساسي 65%','السكن 25%','النقل 10%','رقم الآيبان','رقم الجوال','البريد الإلكتروني','التأمين الطبي','تاريخ انتهاء العقد','نقل الخدمات','تنبيه انتهاء عقد قوى','استقطاع gosi','حالة الإقامة','حالة العامل','تاريخ انتهاء الإقامة','مرات النقل','رخصة العمل'];
const row=(overrides={})=>{const base={م:'1',الاسم:'موظف خيالي للاستيراد','رقم الهوية':'1099887701','الفرع':'الإدارة','العنوان الوطني':'RYD1001','المسمى الوظيفي':'مدير عام','الجنسية':'سعودي','تاريخ الميلاد':'1990-05-12','تاريخ المباشرة':'2026-01-01','الراتب الإجمالي':'5,000.00','الأساسي 65%':'3,250.00','السكن 25%':'1,250.00','النقل 10%':'500.00','رقم الآيبان':'SA0380000000608010167519','رقم الجوال':'0555555555','البريد الإلكتروني':'fictional@example.com','التأمين الطبي':'Bupa','تاريخ انتهاء العقد':'2028-12-31','نقل الخدمات':'لا','تنبيه انتهاء عقد قوى':'','استقطاع gosi':'0','حالة الإقامة':'سارية','حالة العامل':'عامل','تاريخ انتهاء الإقامة':'2027-03-31','مرات النقل':'1','رخصة العمل':'سارية'};return {...base,...overrides};};
const sheet=(rows,headers=HEADERS)=>[headers,...rows.map(item=>headers.map(header=>item[header]??''))];

function fixture(t){const db=openDatabase(':memory:');initBusiness(db);t.after(()=>db.close());const preview=(rows,options={})=>makePreview(db,{id:'fictional-import-owner',role:'administrator'},{filename:'fictional.csv',content:Buffer.from(typeof rows==='string'?rows:csv(rows)).toString('base64'),...options},{listRecords,moneyToHalalas});return {db,preview};}

test('the owner sheet maps by Arabic header and stores every salary column exactly as supplied',async t=>{
  const {preview}=fixture(t);
  const result=await preview(sheet([row()]));
  assert.equal(result.summary.errors,0,JSON.stringify(result.rows[0]?.errors));
  assert.equal(result.summary.creates,1);
  const data=result.rows[0].data;
  assert.equal(data.nameAr,'موظف خيالي للاستيراد');
  assert.equal(data.iqamaNumber,'1099887701');
  assert.equal(data.joinDate,'2026-01-01');
  assert.equal(data.dateOfBirth,'1990-05-12');
  assert.equal(data.totalSalaryHalala,500000);
  assert.equal(data.basicSalaryHalala,325000);
  assert.equal(data.housingAllowanceHalala,125000);
  assert.equal(data.transportAllowanceHalala,50000);
  assert.equal(data.iban,'SA0380000000608010167519');
  assert.equal(data.phone,'0555555555');
  assert.equal(data.iqamaStatus,'valid');
  assert.equal(data.workerStatus,'active');
  assert.equal(data.workPermitStatus,'valid');
  // the serial column and the Qiwa reminder are not employee fields
  const mapped=Object.values(result.mapping);
  assert.equal(mapped.includes(null),false);
  assert.equal(mapped.includes('م'),false);
});

test('blank money cells become zero and unknown columns are ignored',async t=>{
  const {preview}=fixture(t);
  const headers=[...HEADERS,'ملاحظات داخلية'];
  const result=await preview([headers,...[row({'الراتب الإجمالي':'','الأساسي 65%':'','السكن 25%':'','النقل 10%':'','ملاحظات داخلية':'لا تُستورد'})].map(item=>headers.map(header=>item[header]??''))]);
  assert.equal(result.summary.errors,0,JSON.stringify(result.rows[0]?.errors));
  const data=result.rows[0].data;
  assert.equal(data.totalSalaryHalala,0);assert.equal(data.basicSalaryHalala,0);assert.equal(data.housingAllowanceHalala,0);assert.equal(data.transportAllowanceHalala,0);
  assert.equal(Object.values(data).includes('لا تُستورد'),false);
});

test('identity numbers must be ten digits and may not repeat inside one file',async t=>{
  const {preview}=fixture(t);
  const short=await preview(sheet([row({'رقم الهوية':'10998877'})]));
  assert.match(short.rows[0].errors.join('\n'),/10 digits/);
  assert.equal(short.summary.valid,0);
  const twice=await preview(sheet([row(),row({'الاسم':'موظف خيالي آخر'})]));
  assert.match(twice.rows[1].errors.join('\n'),/Duplicate identity/);
});

test('Saudi IBANs are normalised and rejected when they do not match SA plus 22 digits',async t=>{
  const {preview}=fixture(t);
  const spaced=await preview(sheet([row({'رقم الآيبان':'SA03 8000 0000 6080 1016 7519'})]));
  assert.equal(spaced.summary.errors,0,JSON.stringify(spaced.rows[0]?.errors));
  assert.equal(spaced.rows[0].data.iban,'SA0380000000608010167519');
  const bad=await preview(sheet([row({'رقم الآيبان':'SA123'})]));
  assert.match(bad.rows[0].errors.join('\n'),/Saudi IBAN/);
});

test('dates are Gregorian only: a start date must be explicit, other bad dates warn and stay empty',async t=>{
  const {preview}=fixture(t);
  const blocked=await preview(sheet([row({'تاريخ المباشرة':'01/02/2026'})]));
  assert.equal(blocked.summary.valid,0,'an unreadable start date blocks the row');
  assert.match(blocked.rows[0].errors.join('\n'),/YYYY-MM-DD/);
  const warned=await preview(sheet([row({'تاريخ الميلاد':'1990/05/12'})]));
  assert.equal(warned.summary.errors,0,JSON.stringify(warned.rows[0]?.errors));
  assert.match(warned.rows[0].warnings.join('\n'),/YYYY-MM-DD/);
  assert.equal(warned.rows[0].data.dateOfBirth,undefined);
});

test('a known identity becomes an update and a pay change carries an effective date',async t=>{
  const {db,preview}=fixture(t);
  createRecord(db,'employees',{number:'IMP-001',nameAr:'موظف خيالي للاستيراد',iqamaNumber:'1099887701',joinDate:'2026-01-01',basicSalaryHalala:300000});
  const result=await preview(sheet([row()]));
  const previewed=result.rows[0];
  assert.equal(previewed.action,'update');assert.equal(result.summary.updates,1);assert.equal(result.summary.creates,0);
  assert.match(String(previewed.data.effectiveDate),/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(previewed.changes.basicSalaryHalala.before,300000);
  assert.equal(previewed.changes.basicSalaryHalala.after,325000);
  assert.equal(listRecords(db,'employees').length,1,'preview never writes employees');
});

test('an unregistered branch is proposed once and is not created before commit',async t=>{
  const {db,preview}=fixture(t);
  const result=await preview(sheet([row({'الفرع':'فرع خيالي غير مسجل'}),row({'الاسم':'موظف خيالي ثانٍ','رقم الهوية':'1099887702','الفرع':'فرع خيالي غير مسجل'})]));
  assert.equal(result.summary.valid,2,JSON.stringify(result.rows.map(entry=>entry.errors)));
  assert.equal(result.proposedBranches.length,1);
  const proposed=result.proposedBranches[0];
  assert.equal(proposed.nameAr,'فرع خيالي غير مسجل');
  assert.match(proposed.provisionalId,/^import_branch_[a-f0-9]{24}$/);
  assert.equal(result.rows.every(entry=>entry.data.branchId===proposed.provisionalId),true);
  assert.equal(listRecords(db,'branches').some(branch=>branch.nameAr===proposed.nameAr),false);
});

test('a known job title links to its job record, an unknown one stays as free text',async t=>{
  const {db,preview}=fixture(t);
  const job=createRecord(db,'jobs',{nameAr:'مدير عام',nameEn:'General Manager'});
  const linked=await preview(sheet([row({'المسمى الوظيفي':job.nameAr})]));
  assert.equal(linked.rows[0].data.jobTitleId,job.id);
  const free=await preview(sheet([row({'رقم الهوية':'1099887799','المسمى الوظيفي':'مسمى غير مسجل في النظام'})]));
  assert.equal(free.rows[0].data.jobTitle,'مسمى غير مسجل في النظام');
  assert.equal(free.rows[0].data.jobTitleId,undefined);
});

test('re-importing a file that was already committed is still a preview, not a rejection',async t=>{
  const {db,preview}=fixture(t);
  const body=csv(sheet([row()]));
  const buffer=Buffer.from(body);
  const hash=createHash('sha256').update(buffer).digest('hex');
  db.prepare("INSERT INTO import_batches(id,filename,hash,uploader,created_at,mapping,preview,status) VALUES(?,?,?,?,?,?,?,'committed')").run('fictional-committed-batch','fictional.csv',hash,'fictional-import-owner',new Date().toISOString(),'{}','{}');
  const result=await makePreview(db,{id:'fictional-import-owner',role:'administrator'},{filename:'fictional.csv',content:buffer.toString('base64')},{listRecords,moneyToHalalas});
  assert.equal(result.alreadyCommitted,'fictional-committed-batch');
  assert.equal(result.summary.valid,1,'the second run is offered as an update pass');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM import_batches').get().n,2,'a fresh preview batch is stored');
});
