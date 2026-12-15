import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import ExcelJS from 'exceljs';
import {calculateEosb, deadlineFor, EXIT_REASONS} from './eosb.calculator.ts';
import {eosbCreateSchema, eosbPreviewSchema, eosbStatusSchema, eosbUpdateSchema} from './eosb.schema.ts';
import {fillDocx} from './docx-fill.mjs';
import {docxToPdf} from './word-pdf.mjs';
import {EOSB_FORM_TEMPLATE, settlementFormValues} from './eosb-form.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REFERENCE_TABLES = new Set(['jobs', 'departments']);

const EXIT_LABELS = {
  employer_termination:['إنهاء من صاحب العمل','Employer termination'],
  contract_expiration:['انتهاء العقد','Contract expiration'],
  resignation:['استقالة','Resignation'],
  article_81_valid_cause:['إنهاء لعذر مشروع (المادة 81)','Article 81 valid cause'],
  force_majeure:['قوة قاهرة','Force majeure'],
  marriage_or_maternity_exit:['زواج أو وضع (المادة 87)','Marriage or maternity exit'],
  paid_vacation:['إجازة مدفوعة','Paid vacation'],
};
const STATUS_LABELS = {draft:['مسودة','Draft'],approved:['معتمد','Approved'],paid:['مدفوع','Paid']};

const DEFAULT_DEADLINE_DAYS = {
  employer_termination:7,
  contract_expiration:7,
  resignation:14,
  article_81_valid_cause:14,
  force_majeure:14,
  marriage_or_maternity_exit:14,
  paid_vacation:14,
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

/**
 * The printed settlement has a details line beside each amount; the owner types
 * the wording and it is stored as one JSON object keyed by the printed row.
 */
function detailMap(value) {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, text]) => typeof text === 'string' && text));
  } catch {
    return {};
  }
}

function detailJson(details) {
  return JSON.stringify(detailMap(JSON.stringify(details || {})));
}

/**
 * Adds the printed-settlement columns to databases created before the form was
 * revamped; fresh databases get them from schema.sql.
 */
export function initializeEosbSchema(db) {
  const columns = new Set(db.prepare('PRAGMA table_info(end_of_service_settlements)').all().map(column => column.name));
  for (const [name, definition] of [
    ['custody_amount', 'INTEGER NOT NULL DEFAULT 0'],
    ['advance_amount', 'INTEGER NOT NULL DEFAULT 0'],
    ['settlement_details', "TEXT NOT NULL DEFAULT '{}'"],
    ['include_service_benefit', 'INTEGER NOT NULL DEFAULT 1'],
  ]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE end_of_service_settlements ADD COLUMN ${name} ${definition}`);
  }
}

/**
 * The settlement form prints the amounts the user enters for the leave, salary,
 * benefit, custody, advance and other-deduction rows. When an amount is absent
 * the legal calculator supplies it, so older drafts and the API keep working.
 */
function applyAmounts(calculation, input) {
  const unusedLeaveAmount = input.unusedLeaveAmount ?? calculation.unusedLeaveAmount;
  const unpaidSalaryAmount = input.unpaidSalaryAmount ?? calculation.unpaidSalaryAmount;
  const netEosb = input.includeServiceBenefit === false ? 0 : (input.serviceBenefitAmount ?? calculation.netEosb);
  const deductionsAmount = input.deductionsAmount || 0;
  const custodyAmount = input.custodyAmount || 0;
  const advanceAmount = input.advanceAmount || 0;
  const totalGrossSettlement = netEosb + unpaidSalaryAmount + unusedLeaveAmount;
  return {
    ...calculation,
    netEosb,
    unpaidSalaryAmount,
    unusedLeaveAmount,
    custodyAmount,
    advanceAmount,
    totalGrossSettlement,
    finalNetPayout: Math.max(totalGrossSettlement - deductionsAmount - custodyAmount - advanceAmount, 0),
  };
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
    includeServiceBenefit:row.include_service_benefit === undefined || row.include_service_benefit === null ? true : Number(row.include_service_benefit) !== 0,
    unpaidSalaryAmount:row.unpaid_salary_amount,
    unusedLeaveAmount:row.unused_leave_amount,
    custodyAmount:row.custody_amount,
    advanceAmount:row.advance_amount,
    settlementDetails:detailMap(row.settlement_details),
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
    first_5_years_eosb,beyond_5_years_eosb,gross_eosb,eosb_multiplier,net_eosb,include_service_benefit,
    unpaid_salary_amount,unused_leave_amount,custody_amount,advance_amount,settlement_details,
    total_gross_settlement,final_net_payout,
    payout_deadline_date,created_by,created_at,updated_at,version
  ) VALUES(?,?,'draft',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`).run(
    id, employee.id, input.hireDate, input.lastWorkingDay, input.exitReason, input.lastMonthlyWage,
    input.unpaidSalaryDays, input.unusedLeaveDays, input.deductionsAmount, input.deductionsNotes,
    calculation.tenureYears, calculation.tenureMonths, calculation.tenureDays, calculation.totalTenureDecimal,
    calculation.first5YearsEosb, calculation.beyond5YearsEosb, calculation.grossEosb,
    calculation.eosbMultiplier, calculation.netEosb, input.includeServiceBenefit === false ? 0 : 1, calculation.unpaidSalaryAmount,
    calculation.unusedLeaveAmount, calculation.custodyAmount, calculation.advanceAmount,
    detailJson(input.settlementDetails),
    calculation.totalGrossSettlement, calculation.finalNetPayout,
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
    first_5_years_eosb=?,beyond_5_years_eosb=?,gross_eosb=?,eosb_multiplier=?,net_eosb=?,include_service_benefit=?,
    unpaid_salary_amount=?,unused_leave_amount=?,custody_amount=?,advance_amount=?,settlement_details=?,
    total_gross_settlement=?,final_net_payout=?,
    payout_deadline_date=?,updated_at=?,version=version+1
    WHERE id=? AND version=?`).run(
    input.hireDate, input.lastWorkingDay, input.exitReason, input.lastMonthlyWage,
    input.unpaidSalaryDays, input.unusedLeaveDays, input.deductionsAmount, input.deductionsNotes,
    calculation.tenureYears, calculation.tenureMonths, calculation.tenureDays, calculation.totalTenureDecimal,
    calculation.first5YearsEosb, calculation.beyond5YearsEosb, calculation.grossEosb,
    calculation.eosbMultiplier, calculation.netEosb, input.includeServiceBenefit === false ? 0 : 1, calculation.unpaidSalaryAmount,
    calculation.unusedLeaveAmount, calculation.custodyAmount, calculation.advanceAmount,
    detailJson(input.settlementDetails),
    calculation.totalGrossSettlement, calculation.finalNetPayout,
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

/** The register name behind a job-title or department id, for the printed form. */
function referenceName(db, table, id) {
  if (!id || !REFERENCE_TABLES.has(table)) return '';
  const row = db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id);
  if (!row) return '';
  const data = JSON.parse(row.data || '{}');
  return data.nameAr || data.nameEn || '';
}

/**
 * The owner prints the final settlement on their own one-page Word form. The
 * supplied file is filled in place, so the letterhead, table, wording and
 * signature blocks stay exactly as the owner designed them.
 */
export async function settlementDocx(db, record) {
  const templatePath = path.resolve(ROOT, EOSB_FORM_TEMPLATE);
  if (!existsSync(templatePath)) fail('نموذج تصفية المستحقات غير موجود على الخادم / The settlement Word form is missing on the server', 409);
  // The settlement row keeps only the calculator's employee summary; the form
  // prints the register itself (nationality, job, department, salary split).
  const employee = employeeRow(db, record.employeeId) || record.employee || {};
  const values = settlementFormValues(record, {
    employee,
    jobTitle: referenceName(db, 'jobs', employee.jobTitleId),
    department: referenceName(db, 'departments', employee.departmentId),
  });
  return fillDocx(readFileSync(templatePath), values);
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
    {header:'نوع المستحقات', key:'exitReasonAr', width:24},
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
export async function handleEosb({db,user,method,path,body = {},query,audit,now = new Date(),leaveBalance,payrollContext,updateEmployee}) {
  requireModule(user);
  const rest = path.replace(/^\/api\/?/,'').split('/').filter(Boolean);
  const [, first, second, third] = rest;

  if (method === 'POST' && first === 'preview') {
    const {resolved, employee} = resolveDefaults(db, body, leaveBalance);
    const input = parseInput(eosbPreviewSchema, resolved);
    const calculation = applyAmounts(calculateEosb(input), input);
    return {data:publicPreview(calculation, employee, input, input.unusedLeaveDays)};
  }

  if (method === 'GET' && first === 'payroll-period') {
    const employeeId = String(query?.get?.('employeeId') || '').trim();
    if (!employeeId) fail('الموظف مطلوب / Employee is required', 400);
    if (!scopeAllowed(user, db, employeeId)) fail('الموظف خارج نطاق فروعك / Employee is outside your branch scope', 403);
    if (!payrollContext) fail('حساب الرواتب غير متاح / Payroll basis is unavailable', 503);
    const date = String(query?.get?.('date') || '').trim() || stamp().slice(0, 10);
    return {data:payrollContext(db, employeeId, date)};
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
      const calculation = applyAmounts(calculateEosb(input), input);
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
    const calculation = applyAmounts(calculateEosb(input), input);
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

  if (!second && method === 'DELETE') {
    const record = recordById(db, first);
    if (!record || !scopeAllowed(user, db, record.employeeId)) fail('التسوية غير موجودة / Settlement not found', 404);
    if (record.status !== 'draft') fail('لا يمكن حذف إلا المسودات / Only draft settlements can be deleted', 409);
    db.prepare("DELETE FROM end_of_service_settlements WHERE id=? AND status='draft'").run(record.id);
    audit?.({
      action:'eosb.draft_deleted',
      entity:'end_of_service_settlements',
      recordId:record.id,
      before:record,
      after:null,
      reason:'EOSB draft deleted',
    });
    return {data:{id:record.id, deleted:true}};
  }

  if (second === 'export' && method === 'GET') {
    const record = recordById(db, first);
    if (!record || !scopeAllowed(user, db, record.employeeId)) fail('التسوية غير موجودة / Settlement not found', 404);
    if (third === 'docx') {
      const buffer = await settlementDocx(db, record);
      return {data:buffer, raw:true, headers:attachmentHeaders(`eosb-${record.employeeIqamaNumber || record.id}.docx`,'application/vnd.openxmlformats-officedocument.wordprocessingml.document')};
    }
    if (third === 'pdf') {
      // The PDF is the same filled form, converted by Word or LibreOffice, so
      // both downloads print identically.
      const buffer = await docxToPdf(await settlementDocx(db, record), {fitFooter:false});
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
