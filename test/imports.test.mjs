import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,listRecords} from '../server/business.mjs';
import {moneyToHalalas,hijriToGregorian} from '../server/calculations.mjs';
import {makePreview,csv,excelSerialDate} from '../server/imports.mjs';
import {occupationByCode} from '../server/occupations.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';

function fixture(t){const db=openDatabase(':memory:');initBusiness(db);t.after(()=>db.close());const dependencies={listRecords,moneyToHalalas,hijriToGregorian};const preview=(rows,options={})=>makePreview(db,{id:'fictional-import-owner',role:'administrator'},{filename:'fictional.csv',content:Buffer.from(typeof rows==='string'?rows:csv(rows)).toString('base64'),...options},dependencies);const field=(data)=>createRecord(db,'customFields',{labelEn:data.key,...data});return {db,preview,field,dependencies};}
async function workbookPreview(db,dependencies,workbook,options={}){return makePreview(db,{id:'fictional-import-owner',role:'administrator'},{filename:'fictional.xlsx',content:Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64'),...options},dependencies);}

test('explicit worksheet and header-row choices are retained and invalid header rows fail',async t=>{
  const {db,dependencies,preview}=fixture(t),workbook=new ExcelJS.Workbook();
  workbook.addWorksheet('Cover').addRow(['Fictional cover, not employee data']);
  const employees=workbook.addWorksheet('موظفون خياليون');employees.addRow(['Company employee source']);employees.addRow(['number','nameAr','iqamaNumber']);employees.addRow(['HEADER-001','موظف خيالي','2000000001']);
  const result=await workbookPreview(db,dependencies,workbook,{worksheet:'موظفون خياليون',headerRow:2,matchBy:'identity'});
  assert.equal(result.summary.valid,1,JSON.stringify(result.rows));assert.equal(result.rows[0].rowNumber,3);assert.equal(result.worksheet,'موظفون خياليون');assert.equal(result.headerRow,2);assert.equal(result.matchBy,'identity');assert.deepEqual(result.worksheets,['Cover','موظفون خياليون']);
  await assert.rejects(preview([['number','nameAr'],['X','Fictional']],{headerRow:0}),/header row/);
  await assert.rejects(workbookPreview(db,dependencies,workbook,{worksheet:'Missing'}),/valid worksheet/);
});

test('custom numeric, money, date, boolean, dropdown and multi-select values normalize in preview',async t=>{
  const {db,preview,field}=fixture(t);
  field({key:'rating',type:'number'});field({key:'deposit',type:'money'});field({key:'certificate_date',type:'date'});field({key:'uniform_issued',type:'boolean'});
  const options=[{value:'small',labelAr:'صغير',labelEn:'Small'},{value:'large',labelAr:'كبير',labelEn:'Large'}];field({key:'uniform_size',type:'dropdown',options});field({key:'skills',type:'multi-select',options});
  const result=await preview([['رقم الموظف','اسم الموظف','تاريخ الالتحاق','rating','deposit','certificate_date','uniform_issued','uniform_size','skills','Identity number'],['٠٠٠١','موظف خيالي','٢٠٢٠-٠١-٠١','١٢٫٥','١٢٣٫٤٥','١٤٤٦-٠٨-٢٠','نعم','كبير','small;كبير','2000000001']],{calendar:'hijri',fieldCalendars:{joinDate:'gregorian'}});
  assert.equal(result.summary.valid,1,JSON.stringify(result.rows));const data=result.rows[0].data;assert.equal(data.number,'0001');assert.equal(data.joinDate,'2020-01-01');assert.deepEqual(data.customValues,{rating:12.5,deposit:12345,certificate_date:'2025-02-19',uniform_issued:true,uniform_size:'large',skills:['small','large']});
  assert.equal(data.originalDates['custom.certificate_date'].calendar,'hijri');assert.equal(data.originalDates['custom.certificate_date'].enteredValue,'١٤٤٦-٠٨-٢٠');assert.equal(data.originalJoinDate.enteredValue,'٢٠٢٠-٠١-٠١');
  assert.doesNotThrow(()=>createRecord(db,'employees',data));
});

test('required custom fields and invalid typed values are errors before live records are changed',async t=>{
  const {db,preview,field}=fixture(t);field({key:'required_note',type:'text',required:true});field({key:'rating',type:'number'});field({key:'deposit',type:'money'});field({key:'expires',type:'date'});field({key:'enabled',type:'boolean'});field({key:'size',type:'dropdown',options:['S','L']});field({key:'tags',type:'multi-select',options:['a','b']});
  const result=await preview([['Employee number','English name','rating','deposit','expires','enabled','size','tags'],['BAD-001','Fictional invalid row','1e3','0.001','01/02/2026','maybe','XL','a;unknown']],{calendar:'gregorian'});
  assert.equal(result.summary.valid,0);const errors=result.rows[0].errors.join('\n');for(const expected of ['required_note','numeric','two decimal','YYYY-MM-DD','yes/no','dropdown'])assert.ok(errors.includes(expected),errors);
  assert.ok(result.rows[0].errors.length>=7);assert.equal(listRecords(db,'employees').length,0);
});

test('existing employees may update without name columns and blank custom cells preserve other values',async t=>{
  const {db,preview,field}=fixture(t);field({key:'certificate',type:'date'});field({key:'accommodation',type:'text',required:true});
  const old=createRecord(db,'employees',{number:'0007',nameEn:'Existing fictional employee',iqamaNumber:'2000000007',customValues:{certificate:'2026-01-01',accommodation:'Retain this value'},originalDates:{old:{calendar:'gregorian',value:'2020-01-01'}}});
  const result=await preview([['Employee number','certificate','accommodation','Identity number'],['0007','2027-02-01','','2000000007']],{calendar:'gregorian'});assert.equal(result.summary.valid,1,JSON.stringify(result.rows[0]));const row=result.rows[0];assert.equal(row.action,'update');assert.equal(row.existingId,old.id);assert.equal(row.existingSnapshot.customValues.certificate,'2026-01-01');assert.deepEqual(row.data.customValues,{certificate:'2027-02-01',accommodation:'Retain this value'});assert.equal(row.data.originalDates.old.value,'2020-01-01');
  const erased=await preview([['Employee number','accommodation','Identity number'],['0007','','2000000007']],{eraseBlanks:true});assert.equal(erased.summary.valid,0);assert.ok(erased.rows[0].errors.some(e=>/Required/.test(e)));
  const missingEffective=await preview([['Employee number','Basic salary','Identity number'],['0007','4000.00','2000000007']],{calendar:'gregorian'});assert.ok(missingEffective.rows[0].errors.some(e=>/effective date/.test(e)));
  const dated=await preview([['Employee number','Basic salary','Identity number'],['0007','4000.00','2000000007']],{calendar:'gregorian',effectiveDate:'2026-11-07'});assert.equal(dated.summary.valid,1);assert.equal(dated.rows[0].data.effectiveDate,'2026-11-07');
});

test('Gregorian and Hijri custom date entry is explicit and ambiguous dates stay blocked',async t=>{
  const {preview,field}=fixture(t);field({key:'expiry',type:'date'});
  const noCalendar=await preview([['Employee number','English name','expiry'],['DATE-001','Fictional','2026-11-07']]);assert.equal(noCalendar.summary.valid,0);assert.ok(noCalendar.rows[0].errors.some(e=>/calendar/.test(e)));
  const hijri=await preview([['Employee number','English name','Joining date','expiry','Identity number'],['DATE-001','Fictional','1446-08-20','١٤٤٦-٠٨-٢١','2000000001']],{calendar:'hijri'});assert.equal(hijri.summary.valid,1);assert.equal(hijri.rows[0].data.joinDate,'2025-02-19');assert.equal(hijri.rows[0].data.customValues.expiry,'2025-02-20');
  const ambiguous=await preview([['Employee number','English name','expiry','Identity number'],['DATE-001','Fictional','07/11/2026','2000000002']],{calendar:'gregorian'});assert.equal(ambiguous.summary.valid,0);
});

test('Excel serials require explicit choice, honor date1904, and reject the fictitious serial60 leap date',async t=>{
  const {db,dependencies}=fixture(t);const workbook=new ExcelJS.Workbook();workbook.properties.date1904=true;const sheet=workbook.addWorksheet('Employees');sheet.addRow(['Employee number','English name','Joining date','Identity number']);sheet.addRow(['1904-001','Fictional',1,'2000000001']);
  const ambiguous=await workbookPreview(db,dependencies,workbook,{calendar:'gregorian'});assert.equal(ambiguous.summary.valid,0);assert.ok(ambiguous.rows[0].errors.some(e=>/excel_serial/.test(e)));
  const selected=await workbookPreview(db,dependencies,workbook,{calendar:'gregorian',dateFormat:'excel_serial'});assert.equal(selected.summary.valid,1,JSON.stringify(selected.rows[0]));assert.equal(selected.rows[0].data.joinDate,'1904-01-02');assert.equal(selected.rows[0].data.originalDates.joinDate.date1904,true);
  sheet.getCell('C2').numFmt='yyyy-mm-dd';const formatted=await workbookPreview(db,dependencies,workbook,{calendar:'gregorian'});assert.equal(formatted.summary.valid,1);assert.equal(formatted.rows[0].data.joinDate,'1904-01-02');
  const old=new ExcelJS.Workbook();const oldSheet=old.addWorksheet('Old');oldSheet.addRow(['Employee number','English name','Joining date','Identity number']);for(const [i,serial]of [59,60,61].entries()){oldSheet.addRow(['OLD-'+i,'Fictional',serial,`200000000${i+2}`]);oldSheet.getCell(`C${i+2}`).numFmt='yyyy-mm-dd';}
  const oldResult=await workbookPreview(db,dependencies,old,{calendar:'gregorian'});assert.equal(oldResult.rows[0].data.joinDate,'1900-02-28');assert.ok(oldResult.rows[1].errors.some(e=>/nonexistent/.test(e)));assert.equal(oldResult.rows[2].data.joinDate,'1900-03-01');assert.equal(excelSerialDate(0,true),'1904-01-01');assert.throws(()=>excelSerialDate(60),/nonexistent/);assert.throws(()=>excelSerialDate(1.5));
});

test('XLSX zero formats preserve identifiers and unformatted numeric identifiers carry a warning',async t=>{
  const {db,dependencies}=fixture(t);const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('Identifiers');sheet.addRow(['Employee number','English name','Identity number']);sheet.addRow([7,'Padded fictional',123456789]);sheet.getCell('A2').numFmt='0000';sheet.getCell('C2').numFmt='0000000000';sheet.addRow([8,'Unpadded fictional','0123456790']);
  const result=await workbookPreview(db,dependencies,workbook);assert.equal(result.summary.valid,2,JSON.stringify(result.rows));assert.equal(result.rows[0].data.number,'0007');assert.equal(result.rows[0].data.iqamaNumber,'0123456789');assert.equal(result.rows[0].warnings.length,0);assert.equal(result.rows[1].data.number,'8');assert.ok(result.rows[1].warnings.some(e=>/leading zeros/.test(e)));
});

test('formulas in unmapped columns and duplicate target mappings prevent commit-ready preview rows',async t=>{
  const {db,preview,dependencies}=fixture(t);const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('Do not execute');sheet.addRow(['Employee number','English name','Ignore']);sheet.addRow(['SAFE-001','Fictional',{formula:'1+2',result:3}]);
  const formulas=await workbookPreview(db,dependencies,workbook,{mapping:{0:'number',1:'nameEn',2:''}});assert.equal(formulas.summary.valid,0);assert.ok(formulas.rows[0].errors.some(e=>/unmapped/.test(e)));
  const collision=await preview([['Code1','Code2','Name'],['001','002','Fictional']],{mapping:{0:'number',1:'number',2:'nameEn'}});assert.equal(collision.summary.valid,0);assert.ok(collision.mappingErrors.some(e=>/Duplicate target/.test(e)));assert.ok(collision.rows[0].errors.some(e=>/Duplicate target/.test(e)));assert.equal(listRecords(db,'employees').length,0);
});

test('patched UUID dependency supports ExcelJS extended conditional-formatting XLSX round trips',async t=>{
  const {db,dependencies}=fixture(t);const workbook=new ExcelJS.Workbook(),sheet=workbook.addWorksheet('Fictional employees');sheet.addRow(['Employee number','Identity number','English name','Basic salary']);sheet.addRow(['CF-0001','2000000001','Fictional formatting one',3000.01]);sheet.addRow(['CF-0002','2000000002','Fictional formatting two',6000.10]);
  // Non-gradient data bars use ExcelJS's x14 extension and its CommonJS uuid.v4() call.
  sheet.addConditionalFormatting({ref:'D2:D3',rules:[{type:'dataBar',priority:1,gradient:false,cfvo:[{type:'min'},{type:'max'}],color:{argb:'FFCD2828'}}]});
  const first=Buffer.from(await workbook.xlsx.writeBuffer());const loaded=new ExcelJS.Workbook();await loaded.xlsx.load(first);const loadedSheet=loaded.getWorksheet('Fictional employees');
  const rule=loadedSheet.conditionalFormattings.flatMap(format=>format.rules).find(rule=>rule.type==='dataBar');assert.ok(rule);assert.equal(rule.gradient,false);assert.match(rule.x14Id,/^\{[A-F0-9]{8}-[A-F0-9]{4}-4[A-F0-9]{3}-[89AB][A-F0-9]{3}-[A-F0-9]{12}\}$/);assert.equal(loadedSheet.getCell('D2').value,3000.01);
  const second=Buffer.from(await loaded.xlsx.writeBuffer());const restored=new ExcelJS.Workbook();await restored.xlsx.load(second);assert.equal(restored.getWorksheet(1).getCell('D3').value,6000.10);assert.ok(restored.getWorksheet(1).conditionalFormattings.some(format=>format.rules.some(rule=>rule.type==='dataBar')));
  const preview=await makePreview(db,{id:'fictional-import-owner',role:'administrator'},{filename:'conditional-formatting.xlsx',content:second.toString('base64')},dependencies);assert.equal(preview.summary.valid,2,JSON.stringify(preview.rows));assert.equal(preview.rows[0].data.basicSalaryHalala,300001);assert.equal(preview.rows[1].data.basicSalaryHalala,600010);
  mkdirSync('test-output',{recursive:true});writeFileSync('test-output/conditional-formatting-roundtrip.xlsx',second);
});

test('normalized HRSD titles resolve to existing occupation records without phantom updates',async t=>{
  const {db,preview}=fixture(t),official=occupationByCode('541402');
  const job=createRecord(db,'jobs',{nameAr:official.nameAr,occupationCode:official.code,status:'active'});
  const employee=createRecord(db,'employees',{number:'EXISTING-SECURITY',nameEn:'Fictional security employee',iqamaNumber:'2000000001',jobTitleId:job.id});
  const result=await preview([['Employee number','English name','Identity number','Job title'],['SOURCE-001',employee.nameEn,employee.iqamaNumber,'حارس امن']]);
  assert.equal(result.summary.valid,1,JSON.stringify(result.rows));
  assert.equal(result.rows[0].existingId,employee.id);assert.equal(result.rows[0].data.number,employee.number);
  assert.equal(result.rows[0].data.jobTitleId,job.id);assert.deepEqual(result.proposedJobs,[]);assert.deepEqual(result.rows[0].changes,{});
});
