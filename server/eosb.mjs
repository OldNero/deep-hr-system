import {randomUUID} from 'node:crypto';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import {calculateEosb, deadlineFor, EXIT_REASONS} from './eosb.calculator.ts';
import {eosbCreateSchema, eosbPreviewSchema, eosbStatusSchema, eosbUpdateSchema} from './eosb.schema.ts';
import {createPdf} from './printing.mjs';
import {getSetting} from './db.mjs';

const EXIT_LABELS = {
  employer_termination:['إنهاء من صاحب العمل','Employer termination'],
  contract_expiration:['انتهاء العقد','Contract expiration'],
  resignation:['استقالة','Resignation'],
  article_81_valid_cause:['إنهاء لعذر مشروع (المادة 81)','Article 81 valid cause'],
  force_majeure:['قوة قاهرة','Force majeure'],
  marriage_or_maternity_exit:['زواج أو وضع (المادة 87)','Marriage or maternity exit'],
};
const STATUS_LABELS = {draft:['مسودة','Draft'],approved:['معتمد','Approved'],paid:['مدفوع','Paid']};

const DEFAULT_DEADLINE_DAYS = {
  employer_termination:7,
  contract_expiration:7,
  resignation:14,
  article_81_valid_cause:14,
  force_majeure:14,
  marriage_or_maternity_exit:14,
};

function fail(message, status = 400) {
  throw Object.assign(new Error(message), {status});
}

function isAdmin(user) {
  return ['admin', 'administrator', 'Administrator'].includes(user?.role);
}

function canUse(user) {
  return isAdmin(user) || user?.permissions?.employees === true;
}

function requireModule(user) {
  if (!canUse(user)) fail('صلاحية الموظفين مطلوبة / Employee permission is required', 403);
}

function scopeAllowed(user, db, employeeId) {
  if (isAdmin(user)) return true;
  const branches = Array.isArray(user?.branches) ? user.branches : [];
  if (!branches.length) return true;
  const employee = employeeRow(db, employeeId);
  return !employee || !employee.branchId || branches.includes(employee.branchId);
}

function stamp() {
  return new Date().toISOString();
}

function addDays(value, days) {
  return new Date(+new Date(`${value}T00:00:00.000Z`) + days * 86400000).toISOString().slice(0, 10);
}

function employeeRow(db, id) {
  const row = db.prepare('SELECT id,data,version,created_at,updated_at FROM employees WHERE id=?').get(id);
  if (!row) return null;
  return {...JSON.parse(row.data), id:row.id, version:row.version, createdAt:row.created_at, updatedAt:row.updated_at};
}

function wageOf(employee) {
  const total = Math.round(Number(employee?.totalSalaryHalala) || 0);
  if (total > 0) return total;
  return Math.round(Number(employee?.basicSalaryHalala) || 0) + Math.round(Number(employee?.allowancesHalala) || 0);
}

function recordById(db, id) {
  const row = db.prepare('SELECT s.*,e.data AS employee_data FROM end_of_service_settlements s JOIN employees e ON e.id=s.employee_id WHERE s.id=?').get(id);
  return row ? mapRecord(row) : null;
}

function mapRecord(row) {
  const employee = row.employee_data ? JSON.parse(row.employee_data) : null;
  return {
    id:row.id,
    employeeId:row.employee_id,
    employee:employee ? {
      id:row.employee_id,
      iqamaNumber:employee.iqamaNumber,
      nameAr:employee.nameAr,
      nameEn:employee.nameEn,
      branchId:employee.branchId,
      joinDate:employee.joinDate,
      workerStatus:employee.workerStatus,
      totalSalaryHalala:employee.totalSalaryHalala,
      basicSalaryHalala:employee.basicSalaryHalala,
      allowancesHalala:employee.allowancesHalala,
    } : null,
    employeeNameAr:employee?.nameAr || '',
    employeeNameEn:employee?.nameEn || '',
    employeeIqamaNumber:employee?.iqamaNumber || '',
    status:row.status,
    hireDate:row.hire_date,
    lastWorkingDay:row.last_working_day,
    exitReason:row.exit_reason,
    exitReasonAr:EXIT_LABELS[row.exit_reason]?.[0] || row.exit_reason,
    exitReasonEn:EXIT_LABELS[row.exit_reason]?.[1] || row.exit_reason,
    lastMonthlyWage:row.last_monthly_wage,
    unpaidSalaryDays:row.unpaid_salary_days,
    unusedLeaveDays:row.unused_leave_days,
    deductionsAmount:row.deductions_amount,
    deductionsNotes:row.deductions_notes,
    tenureYears:row.tenure_years,
    tenureMonths:row.tenure_months,
    tenureDays:row.tenure_days,
    totalTenureDecimal:row.total_tenure_decimal,
    first5YearsEosb:row.first_5_years_eosb,
    beyond5YearsEosb:row.beyond_5_years_eosb,
    grossEosb:row.gross_eosb,
    eosbMultiplier:row.eosb_multiplier,
    eosbPercent:Math.round(row.eosb_multiplier * 1000) / 10,
    netEosb:row.net_eosb,
    unpaidSalaryAmount:row.unpaid_salary_amount,
    unusedLeaveAmount:row.unused_leave_amount,
    totalGrossSettlement:row.total_gross_settlement,
    finalNetPayout:row.final_net_payout,
    payoutDeadlineDate:row.payout_deadline_date,
    deadlineDays:DEFAULT_DEADLINE_DAYS[row.exit_reason] || 14,
    createdBy:row.created_by,
    approvedBy:row.approved_by,
    createdAt:row.created_at,
    updatedAt:row.updated_at,
    paidAt:row.paid_at,
    version:row.version,
  };
}

function resolveDefaults(db, raw, leaveBalance) {
  if (!raw?.employeeId) return {resolved:{...raw}, employee:null};
  const employee = employeeRow(db, raw.employeeId);
  if (!employee) fail('الموظف غير موجود / Employee does not exist', 404);
  const resolved = {...raw};
  if (!resolved.hireDate) resolved.hireDate = employee.joinDate;
  if (resolved.lastMonthlyWage === undefined || resolved.lastMonthlyWage === null) resolved.lastMonthlyWage = wageOf(employee);
  if (!resolved.hireDate) fail('الموظف بلا تاريخ مباشرة / Employee has no hire date');
  if (!resolved.lastMonthlyWage) fail('الموظف بلا راتب مسجل / Employee has no recorded salary');
  if (resolved.unusedLeaveDays === undefined || resolved.unusedLeaveDays === null) {
    try {
      const asOf = resolved.lastWorkingDay || new Date().toISOString().slice(0, 10);
      resolved.unusedLeaveDays = Math.max(0, Number(leaveBalance(db, employee, asOf)?.availableDays) || 0);
    } catch {
      resolved.unusedLeaveDays = 0;
    }
  }
  return {resolved, employee};
}

function insertRecord(db, input, calculation, employee, user) {
  const id = randomUUID();
  const now = stamp();
  db.prepare(`INSERT INTO end_of_service_settlements(
    id,employee_id,status,hire_date,last_working_day,exit_reason,last_monthly_wage,
    unpaid_salary_days,unused_leave_days,deductions_amount,deductions_notes,
    tenure_years,tenure_months,tenure_days,total_tenure_decimal,
    first_5_years_eosb,beyond_5_years_eosb,gross_eosb,eosb_multiplier,net_eosb,
    unpaid_salary_amount,unused_leave_amount,total_gross_settlement,final_net_payout,
    payout_deadline_date,created_by,created_at,updated_at,version
  ) VALUES(?,?,'draft',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`).run(
    id, employee.id, input.hireDate, input.lastWorkingDay, input.exitReason, input.lastMonthlyWage,
    input.unpaidSalaryDays, input.unusedLeaveDays, input.deductionsAmount, input.deductionsNotes,
    calculation.tenureYears, calculation.tenureMonths, calculation.tenureDays, calculation.totalTenureDecimal,
    calculation.first5YearsEosb, calculation.beyond5YearsEosb, calculation.grossEosb,
    calculation.eosbMultiplier, calculation.netEosb, calculation.unpaidSalaryAmount,
    calculation.unusedLeaveAmount, calculation.totalGrossSettlement, calculation.finalNetPayout,
    calculation.payoutDeadlineDate, user.id, now, now,
  );
  return recordById(db, id);
}

function updateDraftRecord(db, record, input, calculation) {
  const now = stamp();
  const result = db.prepare(`UPDATE end_of_service_settlements SET
    hire_date=?,last_working_day=?,exit_reason=?,last_monthly_wage=?,
    unpaid_salary_days=?,unused_leave_days=?,deductions_amount=?,deductions_notes=?,
    tenure_years=?,tenure_months=?,tenure_days=?,total_tenure_decimal=?,
    first_5_years_eosb=?,beyond_5_years_eosb=?,gross_eosb=?,eosb_multiplier=?,net_eosb=?,
    unpaid_salary_amount=?,unused_leave_amount=?,total_gross_settlement=?,final_net_payout=?,
    payout_deadline_date=?,updated_at=?,version=version+1
    WHERE id=? AND version=?`).run(
    input.hireDate, input.lastWorkingDay, input.exitReason, input.lastMonthlyWage,
    input.unpaidSalaryDays, input.unusedLeaveDays, input.deductionsAmount, input.deductionsNotes,
    calculation.tenureYears, calculation.tenureMonths, calculation.tenureDays, calculation.totalTenureDecimal,
    calculation.first5YearsEosb, calculation.beyond5YearsEosb, calculation.grossEosb,
    calculation.eosbMultiplier, calculation.netEosb, calculation.unpaidSalaryAmount,
    calculation.unusedLeaveAmount, calculation.totalGrossSettlement, calculation.finalNetPayout,
    calculation.payoutDeadlineDate, now, record.id, record.version,
  );
  if (Number(result?.changes ?? 0) !== 1) fail('تم تعديل التسوية من مستخدم آخر؛ أعد التحميل / Settlement changed; refresh and retry', 409);
  return recordById(db, record.id);
}

function listSettlements(db, user, query) {
  const status = query?.get?.('status') || '';
  const employeeId = query?.get?.('employeeId') || '';
  const search = String(query?.get?.('q') || '').trim().toLowerCase();
  let sql = 'SELECT s.*,e.data AS employee_data FROM end_of_service_settlements s JOIN employees e ON e.id=s.employee_id';
  const where = [];
  const values = [];
  if (status && ['draft', 'approved', 'paid'].includes(status)) {
    where.push('s.status=?');
    values.push(status);
  }
  if (employeeId) {
    where.push('s.employee_id=?');
    values.push(employeeId);
  }
  if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
  sql += ' ORDER BY s.last_working_day DESC,s.created_at DESC';
  return db.prepare(sql).all(...values).map(mapRecord).filter(record => {
    if (!scopeAllowed(user, db, record.employeeId)) return false;
    if (!search) return true;
    return [record.employeeIqamaNumber, record.employeeNameAr, record.employeeNameEn, record.exitReason]
      .some(value => String(value || '').toLowerCase().includes(search));
  });
}

export function buildSettlementDocx(settlement, company = {}) {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[character]));
  const run = (text, {bold = false, size = 22, color = '1f2937'} = {}) =>
    `<w:r><w:rPr><w:rFonts w:ascii="Noto Sans Arabic" w:hAnsi="Noto Sans Arabic" w:cs="Noto Sans Arabic"/><w:rtl/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  const paragraph = (text, options = {}) =>
    `<w:p><w:pPr><w:bidi/><w:jc w:val="${options.align || 'right'}"/><w:spacing w:after="${options.after ?? 100}" w:line="280" w:lineRule="auto"/></w:pPr>${run(text, options)}</w:p>`;
  const cell = (text, width = 3000, options = {}) =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:shd w:val="clear" w:fill="${options.fill || 'FFFFFF'}"/><w:vAlign w:val="center"/></w:tcPr>${paragraph(text, {...options, after:20})}</w:tc>`;
  const row = (values, widths, options = {}) => `<w:tr>${values.map((value, index) => cell(value, widths[index] || 3000, options)).join('')}</w:tr>`;
  const table = (rows, widths) =>
    `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="9600" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="6" w:color="d1d5db"/><w:left w:val="single" w:sz="6" w:color="d1d5db"/><w:bottom w:val="single" w:sz="6" w:color="d1d5db"/><w:right w:val="single" w:sz="6" w:color="d1d5db"/><w:insideH w:val="single" w:sz="6" w:color="d1d5db"/><w:insideV w:val="single" w:sz="6" w:color="d1d5db"/></w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>${rows.map((values, index) => row(values, widths, index === 0 ? {bold:true, fill:'F3F4F6'} : {})).join('')}</w:tbl>`;
  const money = value => `${(Number(value || 0) / 100).toFixed(2)} SAR`;
  const percent = `${Number(settlement.eosbPercent || 0).toFixed(1)}%`;
  const companyAr = company.nameAr || 'الشركة';
  const companyEn = company.nameEn || 'Company';

  const body = [
    paragraph(companyAr, {bold:true, size:32, align:'center', after:40}),
    paragraph(companyEn, {size:20, color:'6b7280', align:'center', after:180}),
    paragraph('مخالصة نهائية وتصفية مستحقات', {bold:true, size:34, align:'center', after:60}),
    paragraph('FINAL CLEARANCE & END-OF-SERVICE SETTLEMENT', {size:18, color:'6b7280', align:'center', after:220}),
    paragraph('بيانات الموظف / Employee details', {bold:true, size:24, after:80}),
    table([
      ['البيان / Item', 'القيمة / Value'],
      ['الاسم / Name', settlement.employeeNameAr || settlement.employeeNameEn || ''],
      ['رقم الهوية / الإقامة / ID / Iqama number', settlement.employeeIqamaNumber || ''],
      ['تاريخ المباشرة / Hire date', settlement.hireDate],
      ['آخر يوم عمل / Last working day', settlement.lastWorkingDay],
      ['سبب انتهاء العلاقة / Exit reason', settlement.exitReasonAr || settlement.exitReason],
      ['الراتب الشهري الأخير / Last monthly wage', money(settlement.lastMonthlyWage)],
    ], [3400, 6200]),
    paragraph('', {after:80}),
    paragraph('تفاصيل المستحقات / Settlement breakdown', {bold:true, size:24, after:80}),
    table([
      ['البند / Item', 'المبلغ / Amount'],
      ['مدة الخدمة / Service period', `${settlement.tenureYears} سنة، ${settlement.tenureMonths} شهر، ${settlement.tenureDays} يوم`],
      ['تعويض أول 5 سنوات / First 5 years (Article 84)', money(settlement.first5YearsEosb)],
      ['تعويض ما بعد 5 سنوات / Beyond 5 years (Article 84)', money(settlement.beyond5YearsEosb)],
      ['إجمالي مكافأة نهاية الخدمة / Gross EOSB', money(settlement.grossEosb)],
      ['نسبة الاستحقاق / Applied percentage (Articles 85 & 87)', percent],
      ['صافي مكافأة نهاية الخدمة / Net EOSB', money(settlement.netEosb)],
      ['أيام راتب غير مدفوعة / Unpaid salary days', `${settlement.unpaidSalaryDays} — ${money(settlement.unpaidSalaryAmount)}`],
      ['أيام إجازة غير مستخدمة / Unused leave days', `${settlement.unusedLeaveDays} — ${money(settlement.unusedLeaveAmount)}`],
      ['إجمالي التسوية / Total gross settlement', money(settlement.totalGrossSettlement)],
      ['الخصومات / Deductions (Article 88)', money(settlement.deductionsAmount)],
      ['صافي المستحق النهائي / Final net payout', money(settlement.finalNetPayout)],
      ['آخر موعد للسداد / Payout deadline', `${settlement.payoutDeadlineDate} (${settlement.deadlineDays} يوم)`],
    ], [5200, 4400]),
    paragraph('', {after:80}),
    paragraph(settlement.deductionsNotes ? `ملاحظات الخصومات / Deduction notes: ${settlement.deductionsNotes}` : '', {size:20, color:'4b5563', after:120}),
    paragraph('تم إعداد هذه المخالصة وفقاً لنظام العمل السعودي، وتُعد سنداً نهائياً بين الطرفين بعد التوقيع.', {size:20, color:'4b5563', after:260}),
    table([
      ['صاحب العمل / Employer', 'الموظف / Employee'],
      ['الاسم: __________________', 'الاسم: __________________'],
      ['التوقيع: __________________', 'التوقيع: __________________'],
      ['التاريخ: __________________', 'التاريخ: __________________'],
    ], [4800, 4800]),
  ].join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="850"/><w:bidi/></w:sectPr></w:body></w:document>`;
}

export async function buildDocxBuffer(settlement, company) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/document.xml', buildSettlementDocx(settlement, company));
  return zip.generateAsync({type:'nodebuffer', compression:'DEFLATE'});
}

function settlementHtml(settlement, company = {}) {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const money = value => `${(Number(value || 0) / 100).toFixed(2)} SAR`;
  const rows = [
    ['مدة الخدمة', `${settlement.tenureYears} سنة، ${settlement.tenureMonths} شهر، ${settlement.tenureDays} يوم`],
    ['تعويض أول 5 سنوات (المادة 84)', money(settlement.first5YearsEosb)],
    ['تعويض ما بعد 5 سنوات (المادة 84)', money(settlement.beyond5YearsEosb)],
    ['إجمالي مكافأة نهاية الخدمة', money(settlement.grossEosb)],
    ['نسبة الاستحقاق (المادتان 85 و87)', `${Number(settlement.eosbPercent || 0).toFixed(1)}%`],
    ['صافي مكافأة نهاية الخدمة', money(settlement.netEosb)],
    [`أيام راتب غير مدفوعة (${settlement.unpaidSalaryDays})`, money(settlement.unpaidSalaryAmount)],
    [`أيام إجازة غير مستخدمة (${settlement.unusedLeaveDays})`, money(settlement.unusedLeaveAmount)],
    ['إجمالي التسوية', money(settlement.totalGrossSettlement)],
    ['الخصومات (المادة 88)', money(settlement.deductionsAmount)],
    ['صافي المستحق النهائي', money(settlement.finalNetPayout)],
    ['آخر موعد للسداد', `${settlement.payoutDeadlineDate} (${settlement.deadlineDays} يوم)`],
  ];
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
  @page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:'Noto Sans Arabic','Segoe UI',sans-serif;color:#1f2937;font-size:11px;line-height:1.7;margin:0}
  header{text-align:center;border-bottom:2px solid #0f766e;padding-bottom:10px;margin-bottom:14px}h1{font-size:20px;margin:8px 0 2px}h2{font-size:15px;margin:0;color:#0f766e}.muted{color:#6b7280;font-size:10px}
  .meta{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;margin:12px 0}.meta div{display:flex;justify-content:space-between;border-bottom:1px dotted #d1d5db;padding:4px 0}
  table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:right}th{background:#f3f4f6}td:last-child{font-variant-numeric:tabular-nums;white-space:nowrap}
  .net{background:#ecfdf5;font-weight:700;color:#065f46}.note{background:#f9fafb;border:1px solid #e5e7eb;padding:8px;margin:10px 0;font-size:10px;color:#4b5563}
  .sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:34px}.sign div{border-top:1px solid #9ca3af;padding-top:6px;text-align:center}
  </style></head><body><header><div class="muted">${esc(company.nameEn || '')}</div><h1>${esc(company.nameAr || 'الشركة')}</h1><h2>مخالصة نهائية وتصفية مستحقات</h2><div class="muted">FINAL CLEARANCE &amp; END-OF-SERVICE SETTLEMENT</div></header>
  <div class="meta"><div><span>الاسم</span><strong>${esc(settlement.employeeNameAr || settlement.employeeNameEn)}</strong></div><div><span>رقم الهوية / الإقامة</span><strong>${esc(settlement.employeeIqamaNumber)}</strong></div><div><span>تاريخ المباشرة</span><strong>${esc(settlement.hireDate)}</strong></div><div><span>آخر يوم عمل</span><strong>${esc(settlement.lastWorkingDay)}</strong></div><div><span>سبب انتهاء العلاقة</span><strong>${esc(settlement.exitReasonAr || settlement.exitReason)}</strong></div><div><span>الراتب الشهري الأخير</span><strong>${money(settlement.lastMonthlyWage)}</strong></div></div>
  <table><thead><tr><th>البند</th><th>المبلغ / القيمة</th></tr></thead><tbody>${rows.map(([label, value], index) => `<tr class="${index === 10 ? 'net' : ''}"><td>${esc(label)}</td><td>${esc(value)}</td></tr>`).join('')}</tbody></table>
  ${settlement.deductionsNotes ? `<div class="note">ملاحظات الخصومات: ${esc(settlement.deductionsNotes)}</div>` : ''}
  <div class="note">تم إعداد هذه المخالصة وفقاً لنظام العمل السعودي (المواد 84، 85، 87، 88). تُعد سنداً نهائياً بين الطرفين بعد التوقيع، ويُحتفظ بنسخة في ملف الموظف.</div>
  <div class="sign"><div>صاحب العمل / Employer<br><br>الاسم والتوقيع</div><div>الموظف / Employee<br><br>الاسم والتوقيع</div></div>
  </body></html>`;
}

async function xlsxBuffer(records) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Deep HR';
  const sheet = workbook.addWorksheet('EOSB', {views:[{rightToLeft:true, state:'frozen', xSplit:0, ySplit:1}]});
  sheet.columns = [
    {header:'رقم الهوية / الإقامة', key:'employeeIqamaNumber', width:16},
    {header:'الاسم', key:'employeeNameAr', width:28},
    {header:'تاريخ المباشرة', key:'hireDate', width:14},
    {header:'آخر يوم عمل', key:'lastWorkingDay', width:14},
    {header:'سبب الانتهاء', key:'exitReasonAr', width:24},
    {header:'الراتب الشهري', key:'wage', width:14, style:{numFmt:'#,##0.00'}},
    {header:'سنوات الخدمة', key:'tenureYears', width:12},
    {header:'أشهر', key:'tenureMonths', width:9},
    {header:'أيام', key:'tenureDays', width:9},
    {header:'تعويض أول 5 سنوات', key:'first5', width:18, style:{numFmt:'#,##0.00'}},
    {header:'تعويض ما بعد 5', key:'beyond5', width:18, style:{numFmt:'#,##0.00'}},
    {header:'إجمالي المكافأة', key:'gross', width:16, style:{numFmt:'#,##0.00'}},
    {header:'النسبة %', key:'percent', width:10},
    {header:'صافي المكافأة', key:'netEosb', width:15, style:{numFmt:'#,##0.00'}},
    {header:'راتب غير مدفوع', key:'unpaid', width:15, style:{numFmt:'#,##0.00'}},
    {header:'إجازة غير مستخدمة', key:'leave', width:16, style:{numFmt:'#,##0.00'}},
    {header:'إجمالي التسوية', key:'totalGross', width:16, style:{numFmt:'#,##0.00'}},
    {header:'الخصومات', key:'deductions', width:14, style:{numFmt:'#,##0.00'}},
    {header:'صافي المستحق', key:'net', width:16, style:{numFmt:'#,##0.00'}},
    {header:'آخر موعد للسداد', key:'deadline', width:16},
    {header:'الحالة', key:'status', width:12},
  ];
  for (const record of records) {
    sheet.addRow({
      employeeIqamaNumber:record.employeeIqamaNumber,
      employeeNameAr:record.employeeNameAr,
      hireDate:record.hireDate,
      lastWorkingDay:record.lastWorkingDay,
      exitReasonAr:record.exitReasonAr,
      wage:record.lastMonthlyWage / 100,
      tenureYears:record.tenureYears,
      tenureMonths:record.tenureMonths,
      tenureDays:record.tenureDays,
      first5:record.first5YearsEosb / 100,
      beyond5:record.beyond5YearsEosb / 100,
      gross:record.grossEosb / 100,
      percent:record.eosbPercent,
      netEosb:record.netEosb / 100,
      unpaid:record.unpaidSalaryAmount / 100,
      leave:record.unusedLeaveAmount / 100,
      totalGross:record.totalGrossSettlement / 100,
      deductions:record.deductionsAmount / 100,
      net:record.finalNetPayout / 100,
      deadline:record.payoutDeadlineDate,
      status:STATUS_LABELS[record.status]?.[0] || record.status,
    });
  }
  sheet.getRow(1).font = {bold:true};
  sheet.getRow(1).fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FFE5E7EB'}};
  return workbook.xlsx.writeBuffer();
}

function parseInput(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    fail(`Invalid settlement data: ${issue?.message || 'validation failed'}`, 400);
  }
  return result.data;
}

function attachmentHeaders(filename, mime) {
  return {
    'Content-Type':mime,
    'Content-Disposition':`attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Cache-Control':'private, no-store',
  };
}

function publicPreview(calculation, employee, input, leaveDays) {
  return {
    ...input,
    ...calculation,
    employee: employee ? {
      id:employee.id,
      iqamaNumber:employee.iqamaNumber,
      nameAr:employee.nameAr,
      nameEn:employee.nameEn,
      branchId:employee.branchId,
      joinDate:employee.joinDate,
      wageHalala:wageOf(employee),
    } : null,
    input:{...input, unusedLeaveDays:leaveDays ?? input.unusedLeaveDays},
    monthlyWageHalala:input.lastMonthlyWage,
    dailyWageHalala:Math.round(input.lastMonthlyWage / 30),
    deadlineDays:deadlineFor(input.exitReason),
  };
}

/**
 * Handles every /api/eosb route. The router calls this before the generic
 * collection dispatch because settlements are an explicit-column table rather
 * than a JSON payload collection.
 */
export async function handleEosb({db,user,method,path,body = {},query,audit,now = new Date(),leaveBalance,updateEmployee}) {
  requireModule(user);
  const rest = path.replace(/^\/api\/?/,'').split('/').filter(Boolean);
  const [, first, second, third] = rest;

  if (method === 'POST' && first === 'preview') {
    const {resolved, employee} = resolveDefaults(db, body, leaveBalance);
    const input = parseInput(eosbPreviewSchema, resolved);
    const calculation = calculateEosb(input);
    return {data:publicPreview(calculation, employee, input, input.unusedLeaveDays)};
  }

  if (method === 'GET' && first === 'export' && second === 'xlsx') {
    const records = listSettlements(db, user, query);
    const buffer = await xlsxBuffer(records);
    return {data:Buffer.from(buffer), raw:true, headers:attachmentHeaders('end-of-service-settlements.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')};
  }

  if (!first) {
    if (method === 'GET') return {data:listSettlements(db, user, query)};
    if (method === 'POST') {
      const {resolved, employee} = resolveDefaults(db, body, leaveBalance);
      const input = parseInput(eosbCreateSchema, resolved);
      if (!scopeAllowed(user, db, employee.id)) fail('الموظف خارج نطاق فروعك / Employee is outside your branch scope', 403);
      const calculation = calculateEosb(input);
      const record = insertRecord(db, input, calculation, employee, user);
      audit?.({
        action:'eosb.created',
        entity:'end_of_service_settlements',
        recordId:record.id,
        before:null,
        after:record,
        reason:input.deductionsNotes || 'EOSB draft created',
      });
      return {data:record, status:201};
    }
    fail('Method not allowed', 405);
  }

  if (!second && method === 'GET') {
    const record = recordById(db, first);
    if (!record || !scopeAllowed(user, db, record.employeeId)) fail('التسوية غير موجودة / Settlement not found', 404);
    return {data:record};
  }

  if (!second && method === 'PATCH') {
    const record = recordById(db, first);
    if (!record || !scopeAllowed(user, db, record.employeeId)) fail('التسوية غير موجودة / Settlement not found', 404);
    const input = parseInput(eosbUpdateSchema, body);
    if (input.employeeId !== record.employeeId) fail('لا يمكن تغيير موظف التسوية / The settlement employee cannot be changed', 409);
    if (record.status !== 'draft') fail('يمكن تعديل المسودات فقط / Only draft settlements can be edited', 409);
    if (input.version !== record.version) fail('تم تعديل التسوية من مستخدم آخر؛ أعد التحميل / Settlement changed; refresh and retry', 409);
    const calculation = calculateEosb(input);
    const updated = updateDraftRecord(db, record, input, calculation);
    audit?.({
      action:'eosb.updated',
      entity:'end_of_service_settlements',
      recordId:record.id,
      before:record,
      after:updated,
      reason:input.deductionsNotes || 'EOSB draft updated',
    });
    return {data:updated};
  }

  if (second === 'export' && method === 'GET') {
    const record = recordById(db, first);
    if (!record || !scopeAllowed(user, db, record.employeeId)) fail('التسوية غير موجودة / Settlement not found', 404);
    const company = getSetting(db, 'company') || {};
    if (third === 'docx') {
      const buffer = await buildDocxBuffer(record, company);
      return {data:buffer, raw:true, headers:attachmentHeaders(`eosb-${record.employeeIqamaNumber || record.id}.docx`,'application/vnd.openxmlformats-officedocument.wordprocessingml.document')};
    }
    if (third === 'pdf') {
      const buffer = await createPdf(settlementHtml(record, company));
      return {data:buffer, raw:true, headers:attachmentHeaders(`eosb-${record.employeeIqamaNumber || record.id}.pdf`,'application/pdf')};
    }
    fail('Unknown export format', 404);
  }

  if (second === 'status' && method === 'PATCH') {
    const record = recordById(db, first);
    if (!record || !scopeAllowed(user, db, record.employeeId)) fail('التسوية غير موجودة / Settlement not found', 404);
    const input = parseInput(eosbStatusSchema, body);
    if (input.version !== record.version) fail('تم تعديل التسوية من مستخدم آخر؛ أعد التحميل / Settlement changed; refresh and retry', 409);
    if (input.status === record.status) fail('التسوية في هذه الحالة بالفعل / Settlement is already in this status', 409);
    if (input.status === 'approved' && record.status !== 'draft') fail('لا يمكن اعتماد تسوية مدفوعة / A paid settlement cannot be approved', 409);
    if (input.status === 'paid' && record.status !== 'approved') fail('يجب اعتماد التسوية قبل الدفع / Approve the settlement before marking it paid', 409);
    const nowText = stamp();
    db.exec('BEGIN IMMEDIATE');
    try {
      if (input.status === 'approved') {
        db.prepare('UPDATE end_of_service_settlements SET status=?,approved_by=?,updated_at=?,version=version+1 WHERE id=? AND version=?')
          .run('approved', user.id, nowText, record.id, record.version);
        if (input.markEmployeeEnded && updateEmployee) {
          updateEmployee(db, record.employeeId, {
            status:'archived',
            workerStatus:'ended',
            endDate:record.lastWorkingDay,
            eosbSettlementId:record.id,
          }, {audit, internal:true});
        }
      } else {
        db.prepare('UPDATE end_of_service_settlements SET status=?,paid_at=?,updated_at=?,version=version+1 WHERE id=? AND version=?')
          .run('paid', nowText, nowText, record.id, record.version);
      }
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
    const updated = recordById(db, record.id);
    audit?.({
      action:`eosb.${input.status}`,
      entity:'end_of_service_settlements',
      recordId:record.id,
      before:record,
      after:updated,
      reason:input.reason || `Settlement ${input.status}`,
    });
    return {data:updated};
  }

  fail('Endpoint not found', 404);
}
