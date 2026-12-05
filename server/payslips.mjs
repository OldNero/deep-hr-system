import { randomUUID } from 'node:crypto';
import { createPdf } from './printing.mjs';
import { getSetting } from './db.mjs';
import JSZip from 'jszip';
import { sendMail } from './mailer.mjs';

const ISSUEABLE = new Set(['locked', 'settled']);

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function isAdmin(user) {
  return ['admin', 'administrator', 'Administrator'].includes(user?.role);
}

function requireSalary(user) {
  if (!isAdmin(user) && user?.permissions?.salary !== true) {
    fail('صلاحية الرواتب مطلوبة / Salary permission is required', 403);
  }
}

function stamp() {
  return new Date().toISOString();
}

function parseJson(value, fallback = {}) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function payrollRow(db, id) {
  const row = db.prepare('SELECT * FROM payroll WHERE id=?').get(id);
  if (!row) return null;
  return { ...parseJson(row.data), id: row.id, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at };
}

function employeeRow(db, id) {
  const row = db.prepare('SELECT * FROM employees WHERE id=?').get(id);
  if (!row) return null;
  return { ...parseJson(row.data), id: row.id, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at };
}

function branchName(db, id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM branches WHERE id=?').get(id);
  return row ? parseJson(row.data, {}) : null;
}

function jobName(db, id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM jobs WHERE id=?').get(id);
  return row ? parseJson(row.data, {}) : null;
}

function branchAllowed(user, employee) {
  if (isAdmin(user)) return true;
  const branches = Array.isArray(user?.branches) ? user.branches : [];
  if (!branches.length) return true;
  return !employee.branchId || branches.includes(employee.branchId);
}

function currentCompany(db) {
  const company = getSetting(db, 'company', {}) || {};
  return {
    nameAr: String(company.nameAr || ''),
    nameEn: String(company.nameEn || ''),
    addressAr: String(company.addressAr || ''),
    addressEn: String(company.addressEn || ''),
    phone: String(company.phone || ''),
    email: String(company.email || ''),
    commercialRegistration: String(company.commercialRegistration || ''),
  };
}

function maskIban(value) {
  const iban = String(value || '').replace(/\s+/g, '').toUpperCase();
  if (!iban) return '';
  if (iban.length <= 8) return iban;
  return `${iban.slice(0, 4)}••••••${iban.slice(-4)}`;
}

function number(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

function money(value) {
  return `${(number(value) / 100).toFixed(2)} SAR`;
}

function moneyAr(value) {
  return `${(number(value) / 100).toFixed(2)} ر.س`;
}

function periodLabel(period, lang = 'ar') {
  const date = new Date(`${period}-01T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return period;
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return period;
  }
}

function earningsRows(line, employee) {
  const basic = number(line.basicSalaryHalala);
  const allowances = number(line.allowancesHalala);
  const housing = Math.min(allowances, number(employee.housingAllowanceHalala));
  const transport = Math.min(Math.max(0, allowances - housing), number(employee.transportAllowanceHalala));
  const otherAllowances = Math.max(0, allowances - housing - transport);
  const overtime = number(line.additions?.overtimeHalala);
  const bonus = line.additions?.bonusHalala !== undefined
    ? number(line.additions.bonusHalala)
    : Math.max(0, number(line.additionsHalala) - overtime);
  const rows = [
    ['basic', 'الراتب الأساسي', 'Basic salary', basic],
    ['housing', 'بدل السكن', 'Housing allowance', housing],
    ['transport', 'بدل النقل', 'Transport allowance', transport],
    ['allowances', 'بدلات أخرى', 'Other allowances', otherAllowances],
    ['bonus', 'مكافآت وإضافات', 'Bonus and additions', bonus],
    ['overtime', 'عمل إضافي', 'Overtime', overtime],
  ];
  return rows.filter(([, , , amount]) => amount > 0);
}

function deductionRows(line) {
  const d = line.deductions || {};
  return [
    ['absence', 'خصم الغياب', 'Absence', number(d.absenceHalala)],
    ['unpaid_leave', 'إجازة غير مدفوعة', 'Unpaid leave', number(d.unpaidLeaveHalala)],
    ['late', 'خصم التأخير', 'Lateness', number(d.lateHalala)],
    ['sick', 'خصم الإجازة المرضية', 'Sick leave adjustment', number(d.sickHalala)],
    ['violations', 'مخالفات وجزاءات', 'Violations and penalties', number(d.violationsHalala)],
    ['other', 'خصومات أخرى مصرح بها', 'Other authorized deductions', number(d.otherHalala)],
    ['advance', 'قسط سلفة', 'Advance installment', number(d.advanceHalala)],
    ['gosi', 'التأمينات الاجتماعية (حصة الموظف)', 'GOSI employee share', number(d.gosiHalala)],
  ].filter(([, , , amount]) => amount > 0);
}

function lineTotals(line) {
  const grossHalala = number(line.grossHalala ?? line.earningsDueHalala);
  const additionsHalala = number(line.additionsHalala ?? line.additions?.totalHalala);
  const deductionsHalala = number(line.deductions?.totalHalala)
    || number(line.unpaidTimeHalala) + number(line.sickPayAdjustmentHalala) + number(line.deductionHalala);
  const netHalala = number(line.netHalala);
  return { grossHalala, additionsHalala, deductionsHalala, netHalala };
}

function payslipPayload({ payroll, line, employee, db, user }) {
  const branch = branchName(db, employee.branchId);
  const job = jobName(db, employee.jobTitleId);
  const company = currentCompany(db);
  const totals = lineTotals(line);
  const version = Number(payroll.lockSequence || 1);
  return {
    payrollId: payroll.id,
    period: payroll.period,
    periodStart: payroll.periodStart || payroll.snapshot?.periodStart || '',
    periodEnd: payroll.periodEnd || payroll.snapshot?.periodEnd || '',
    version,
    status: 'issued',
    employee: {
      id: employee.id,
      nameAr: employee.nameAr || employee.nameEn || '',
      nameEn: employee.nameEn || employee.nameAr || '',
      iqamaNumber: employee.iqamaNumber || '',
      joinDate: employee.joinDate || '',
      jobTitleAr: job?.nameAr || '',
      jobTitleEn: job?.nameEn || '',
      branchNameAr: branch?.nameAr || '',
      branchNameEn: branch?.nameEn || '',
      bankName: employee.bankName || '',
      ibanMasked: maskIban(employee.iban),
    },
    company,
    amounts: totals,
    line,
    earnings: earningsRows(line, employee).map(([key, labelAr, labelEn, amountHalala]) => ({ key, labelAr, labelEn, amountHalala })),
    deductions: deductionRows(line).map(([key, labelAr, labelEn, amountHalala]) => ({ key, labelAr, labelEn, amountHalala })),
    attendance: line.basis?.attendance || null,
    explanation: line.explanation || '',
    issuedAt: stamp(),
    issuedBy: user?.id || null,
    payrollStatus: payroll.status,
    payrollVersion: payroll.version,
  };
}

function insertPayslip(db, payload) {
  const id = randomUUID();
  const now = stamp();
  db.prepare(`INSERT INTO payslips(id,payroll_id,employee_id,period,version,status,net_halala,data,issued_at,created_at,updated_at)
    VALUES(?,?,?,?,?,'issued',?,?,?,?,?)`).run(
    id,
    payload.payrollId,
    payload.employee.id,
    payload.period,
    payload.version,
    payload.amounts.netHalala,
    JSON.stringify(payload),
    payload.issuedAt,
    now,
    now,
  );
  return id;
}

export function issuePayslipsForPayroll({ db, payrollId, user, audit }) {
  requireSalary(user);
  const payroll = payrollRow(db, payrollId);
  if (!payroll) fail('فترة الرواتب غير موجودة / Payroll period not found', 404);
  if (!ISSUEABLE.has(payroll.status)) {
    fail('أقفل مسير الرواتب أولاً قبل إصدار القسائم / Lock the payroll before issuing payslips', 409);
  }
  const snapshot = payroll.snapshot;
  if (!snapshot || !Array.isArray(snapshot.lines) || !snapshot.lines.length) {
    fail('لا توجد بنود رواتب مقفلة لإصدار القسائم / No locked payroll lines were found', 409);
  }
  const version = Number(payroll.lockSequence || 1);
  const created = [];
  const skipped = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const line of snapshot.lines) {
      const employee = employeeRow(db, line.employeeId);
      if (!employee || !branchAllowed(user, employee)) {
        skipped.push({ employeeId: line.employeeId, reason: 'not_found_or_out_of_scope' });
        continue;
      }
      const exists = db.prepare('SELECT id FROM payslips WHERE payroll_id=? AND employee_id=? AND version=?').get(payroll.id, employee.id, version);
      if (exists) {
        skipped.push({ employeeId: employee.id, reason: 'already_issued' });
        continue;
      }
      const payload = payslipPayload({ payroll, line, employee, db, user });
      const id = insertPayslip(db, payload);
      created.push(id);
    }
    if (created.length) {
      audit({
        action: 'payslips.issued',
        entity: 'payroll',
        recordId: payroll.id,
        details: { period: payroll.period, version, created: created.length, skipped: skipped.length },
      });
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return {
    payrollId: payroll.id,
    period: payroll.period,
    version,
    created: created.length,
    skipped: skipped.length,
    payslipIds: created,
  };
}

function parsePayslip(row) {
  if (!row) return null;
  const data = parseJson(row.data);
  return {
    ...data,
    id: row.id,
    payrollId: row.payroll_id,
    employeeId: row.employee_id,
    period: row.period,
    version: row.version,
    status: row.status,
    netHalala: row.net_halala,
    issuedAt: row.issued_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function payslipRow(db, id) {
  return parsePayslip(db.prepare('SELECT * FROM payslips WHERE id=?').get(id));
}

function payslipRows(db, query = {}) {
  const clauses = [];
  const values = [];
  if (query.employeeId) {
    clauses.push('employee_id=?');
    values.push(String(query.employeeId));
  }
  if (query.period) {
    clauses.push('period=?');
    values.push(String(query.period));
  }
  if (query.payrollId) {
    clauses.push('payroll_id=?');
    values.push(String(query.payrollId));
  }
  if (query.status) {
    clauses.push('status=?');
    values.push(String(query.status));
  }
  const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM payslips${where} ORDER BY period DESC,created_at DESC`).all(...values).map(parsePayslip);
}

function visiblePayslips(db, user, query) {
  return payslipRows(db, query).filter((payslip) => {
    const employee = employeeRow(db, payslip.employeeId);
    return employee && branchAllowed(user, employee);
  });
}

function requireVisiblePayslip(db, user, id) {
  const payslip = payslipRow(db, id);
  if (!payslip) fail('قسيمة الراتب غير موجودة / Payslip not found', 404);
  const employee = employeeRow(db, payslip.employeeId);
  if (!employee || !branchAllowed(user, employee)) fail('Payslip not found', 404);
  return payslip;
}

export function listPayslips({ db, user, query }) {
  requireSalary(user);
  return visiblePayslips(db, user, query || {});
}

export function getPayslip({ db, user, id }) {
  requireSalary(user);
  return requireVisiblePayslip(db, user, id);
}

export function payrollPayslips({ db, user, payrollId }) {
  requireSalary(user);
  const payroll = payrollRow(db, payrollId);
  if (!payroll) fail('Payroll period not found', 404);
  return visiblePayslips(db, user, { payrollId });
}

export function voidPayslip({ db, user, id, body, audit }) {
  requireSalary(user);
  if (!isAdmin(user)) fail('اعتماد الإلغاء يتطلب مديراً / Administrator approval is required to void a payslip', 403);
  const payslip = requireVisiblePayslip(db, user, id);
  if (payslip.status === 'voided') return payslip;
  const reason = String(body?.reason || '').trim();
  if (reason.length < 5) fail('سبب الإلغاء مطلوب / A void reason is required');
  const now = stamp();
  const data = { ...payslip, status: 'voided', voidedAt: now, voidedBy: user.id, voidReason: reason };
  db.prepare('UPDATE payslips SET status=?,data=?,updated_at=? WHERE id=?').run('voided', JSON.stringify(data), now, id);
  audit({ action: 'payslips.voided', entity: 'payslips', recordId: id, reason, details: { period: payslip.period, employeeId: payslip.employeeId } });
  return parsePayslip(db.prepare('SELECT * FROM payslips WHERE id=?').get(id));
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

function row(labelAr, labelEn, amount) {
  return `<tr><td><span class="ar">${esc(labelAr)}</span><span class="en">${esc(labelEn)}</span></td><td class="amount">${esc(money(amount))}</td></tr>`;
}

export function payslipHtml(payslip) {
  const employee = payslip.employee || {};
  const company = payslip.company || {};
  const earnings = payslip.earnings || [];
  const deductions = payslip.deductions || [];
  const attendance = payslip.attendance || {};
  const period = `${periodLabel(payslip.period, 'ar')} — ${periodLabel(payslip.period, 'en')}`;
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
  @page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:'Noto Sans Arabic','Segoe UI',Arial,sans-serif;color:#111827;font-size:10.5px;line-height:1.65;margin:0}
  header{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #111827;padding-bottom:9px;margin-bottom:12px}
  .brand h1{font-size:18px;margin:0 0 2px}.brand div{color:#6b7280;font-size:9.5px}.badge{text-align:left}.badge strong{font-size:16px;display:block}.badge span{color:#6b7280;font-size:9.5px}
  .meta{display:grid;grid-template-columns:1fr 1fr;gap:3px 18px;margin:10px 0 12px}.meta div{display:flex;justify-content:space-between;border-bottom:1px dotted #d1d5db;padding:3px 0}.meta span{color:#6b7280}.meta b{font-weight:600}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #e5e7eb;padding:5px 7px;text-align:right}th{background:#f3f4f6;font-size:10px}td.amount{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}
  .ar{display:block}.en{display:block;color:#9ca3af;font-size:8.5px;direction:ltr;text-align:right}.total{background:#111827;color:white;display:flex;justify-content:space-between;padding:8px 12px;margin:10px 0;font-size:13px}.total b{font-size:16px}
  .attendance{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:10px 0}.attendance div{border:1px solid #e5e7eb;padding:5px;text-align:center}.attendance span{display:block;color:#6b7280;font-size:8.5px}.attendance b{font-size:12px}
  .note{border:1px solid #e5e7eb;background:#f9fafb;padding:7px;color:#4b5563;font-size:9px;margin-top:8px}.foot{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:6px;color:#9ca3af;font-size:8.5px;display:flex;justify-content:space-between}
  </style></head><body>
  <header><div class="brand"><h1>${esc(company.nameAr || company.nameEn || 'الشركة')}</h1><div>${esc(company.nameEn || '')}</div><div>${esc(company.addressAr || company.addressEn || '')}${company.phone ? ' · ' + esc(company.phone) : ''}</div></div><div class="badge"><strong>قسيمة راتب</strong><span>PAYSLIP</span><span>${esc(period)}</span></div></header>
  <div class="meta"><div><span>الاسم / Name</span><b>${esc(employee.nameAr || employee.nameEn)}</b></div><div><span>رقم الهوية / الإقامة</span><b>${esc(employee.iqamaNumber)}</b></div><div><span>المسمى الوظيفي</span><b>${esc(employee.jobTitleAr || employee.jobTitleEn || '—')}</b></div><div><span>الفرع</span><b>${esc(employee.branchNameAr || employee.branchNameEn || '—')}</b></div><div><span>تاريخ المباشرة</span><b>${esc(employee.joinDate || '—')}</b></div><div><span>البنك / IBAN</span><b>${esc(employee.bankName || '—')}${employee.ibanMasked ? ' · ' + esc(employee.ibanMasked) : ''}</b></div></div>
  <div class="grid"><table><thead><tr><th>الاستحقاقات / Earnings</th><th>المبلغ</th></tr></thead><tbody>${earnings.length ? earnings.map((item) => row(item.labelAr, item.labelEn, item.amountHalala)).join('') : '<tr><td colspan="2">لا توجد استحقاقات</td></tr>'}<tr><th>إجمالي الاستحقاقات</th><th class="amount">${esc(money(payslip.amounts.grossHalala + payslip.amounts.additionsHalala))}</th></tr></tbody></table>
  <table><thead><tr><th>الاستقطاعات / Deductions</th><th>المبلغ</th></tr></thead><tbody>${deductions.length ? deductions.map((item) => row(item.labelAr, item.labelEn, item.amountHalala)).join('') : '<tr><td colspan="2">لا توجد استقطاعات</td></tr>'}<tr><th>إجمالي الاستقطاعات</th><th class="amount">${esc(money(payslip.amounts.deductionsHalala))}</th></tr></tbody></table></div>
  <div class="total"><span>صافي الراتب المستحق / Net pay</span><b>${esc(moneyAr(payslip.amounts.netHalala))}</b></div>
  <div class="attendance"><div><span>أيام العمل</span><b>${esc(attendance.scheduledDays ?? '—')}</b></div><div><span>الغياب</span><b>${esc(attendance.absentDays ?? '—')}</b></div><div><span>إجازة غير مدفوعة</span><b>${esc(attendance.unpaidLeaveDays ?? '—')}</b></div><div><span>التأخير (دقائق)</span><b>${esc(attendance.lateMinutes ?? '—')}</b></div><div><span>عمل إضافي (دقائق)</span><b>${esc(attendance.overtimeMinutes ?? '—')}</b></div></div>
  ${payslip.explanation ? `<div class="note">${esc(payslip.explanation)}</div>` : ''}
  <div class="foot"><span>${esc(company.nameAr || company.nameEn || '')} · ${esc(payslip.period)} · v${esc(payslip.version)}</span><span>${esc(payslip.id)}</span></div>
  </body></html>`;
}

export async function payslipPdf(payslip) {
  return createPdf(payslipHtml(payslip));
}

function attachmentHeaders(filename, mime) {
  return {
    'Content-Type': mime,
    'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Cache-Control': 'no-store',
  };
}

function emailBody(payslip) {
  const employee = payslip.employee || {};
  const company = payslip.company || {};
  const net = moneyAr(payslip.amounts.netHalala);
  return `<!doctype html><html dir="rtl" lang="ar"><body style="font-family:Arial,sans-serif;background:#f5f6f8;padding:24px;color:#111827">
  <div style="max-width:560px;margin:0 auto;background:white;border:1px solid #e5e7eb;padding:26px">
    <h2 style="margin:0 0 4px">${esc(company.nameAr || company.nameEn || '')}</h2>
    <p style="margin:0 0 18px;color:#6b7280">${esc(company.nameEn || '')}</p>
    <p>${esc(employee.nameAr || employee.nameEn || '')}</p>
    <p style="color:#4b5563">أرفقنا قسيمة راتبك للفترة <b dir="ltr">${esc(payslip.period)}</b>. صافي المستحق: <b>${esc(net)}</b>.</p>
    <p style="color:#4b5563;direction:ltr;text-align:left">Attached is your payslip for ${esc(payslip.period)}. Net pay: <b>${esc(net)}</b>.</p>
    <p style="margin-top:22px;color:#9ca3af;font-size:12px">${esc(payslip.id)}</p>
  </div></body></html>`;
}

export async function emailPayslip({ db, user, id, audit }) {
  requireSalary(user);
  const payslip = requireVisiblePayslip(db, user, id);
  if (payslip.status !== 'issued') fail('لا يمكن إرسال قسيمة ملغاة / Voided payslips cannot be emailed', 409);
  const employeeRow = db.prepare('SELECT data FROM employees WHERE id=?').get(payslip.employeeId);
  const employee = employeeRow ? JSON.parse(employeeRow.data) : {};
  const email = String(employee.email || payslip.employee?.email || '').trim();
  if (!email) fail('لا يوجد بريد إلكتروني للموظف / The employee has no email address', 409);
  const buffer = await payslipPdf(payslip);
  await sendMail(db, {
    to: email,
    subject: `${payslip.company?.nameAr || payslip.company?.nameEn || 'Payslip'} - ${payslip.period}`,
    html: emailBody(payslip),
    text: `Payslip ${payslip.period}: ${moneyAr(payslip.amounts.netHalala)}`,
    attachments: [{ filename: `payslip-${payslip.period}-${payslip.employee?.iqamaNumber || payslip.id}.pdf`, content: buffer, contentType: 'application/pdf' }],
  });
  const now = stamp();
  const data = { ...payslip, lastEmailedAt: now, lastEmailedTo: email, emailCount: Number(payslip.emailCount || 0) + 1 };
  db.prepare('UPDATE payslips SET data=?,updated_at=? WHERE id=?').run(JSON.stringify(data), now, id);
  audit({ action: 'payslips.emailed', entity: 'payslips', recordId: id, details: { period: payslip.period, to: email } });
  return parsePayslip(db.prepare('SELECT * FROM payslips WHERE id=?').get(id));
}

export async function emailPayrollPayslips({ db, user, payrollId, audit }) {
  requireSalary(user);
  const payroll = payrollRow(db, payrollId);
  if (!payroll) fail('فترة الرواتب غير موجودة / Payroll period not found', 404);
  const rows = visiblePayslips(db, user, { payrollId }).filter((payslip) => payslip.status === 'issued');
  if (!rows.length) fail('لا توجد قسائم رواتب لإرسالها / No issued payslips to email', 409);
  const result = { total: rows.length, sent: 0, failed: 0, skipped: 0, errors: [] };
  for (const payslip of rows) {
    const email = String(payslip.employee?.email || '').trim();
    if (!email) { result.skipped += 1; continue; }
    try {
      await emailPayslip({ db, user, id: payslip.id, audit });
      result.sent += 1;
    } catch (error) {
      result.failed += 1;
      result.errors.push({ payslipId: payslip.id, employeeId: payslip.employeeId, error: error.message });
    }
  }
  audit({ action: 'payslips.email_batch', entity: 'payroll', recordId: payroll.id, details: { period: payroll.period, ...result, errors: result.errors.length } });
  return result;
}

export async function payrollPayslipsZip({ db, user, payrollId, audit }) {
  requireSalary(user);
  const payroll = payrollRow(db, payrollId);
  if (!payroll) fail('فترة الرواتب غير موجودة / Payroll period not found', 404);
  const rows = visiblePayslips(db, user, { payrollId });
  if (!rows.length) fail('لا توجد قسائم رواتب لتنزيلها / No payslips to download', 409);
  const zip = new JSZip();
  for (const payslip of rows) {
    const buffer = await payslipPdf(payslip);
    const iqama = String(payslip.employee?.iqamaNumber || payslip.employeeId).replace(/[^0-9A-Za-z_-]/g, '');
    zip.file(`payslip-${payslip.period}-${iqama}.pdf`, buffer);
  }
  const data = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  audit({ action: 'payslips.zip_downloaded', entity: 'payroll', recordId: payroll.id, details: { period: payroll.period, count: rows.length } });
  return {
    data,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="payslips-${payroll.period}.zip"; filename*=UTF-8''${encodeURIComponent(`payslips-${payroll.period}.zip`)}`,
      'Cache-Control': 'no-store',
    },
  };
}

export async function handlePayslips({ db, user, method, path, body = {}, query, audit }) {
  requireSalary(user);
  const rest = path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [, id, action] = rest;
  if (method === 'GET' && !id) return { data: visiblePayslips(db, user, Object.fromEntries(query || [])) };
  if (method === 'GET' && id && !action) return { data: requireVisiblePayslip(db, user, id) };
  if (method === 'GET' && id && action === 'pdf') {
    const payslip = requireVisiblePayslip(db, user, id);
    const buffer = await payslipPdf(payslip);
    audit({ action: 'payslips.downloaded', entity: 'payslips', recordId: id, details: { period: payslip.period, format: 'pdf' } });
    return { data: buffer, raw: true, headers: attachmentHeaders(`payslip-${payslip.period}-${payslip.employee.iqamaNumber || payslip.id}.pdf`, 'application/pdf') };
  }
  if (method === 'POST' && id && action === 'email') return { data: await emailPayslip({ db, user, id, audit }) };
  if (method === 'POST' && id && action === 'void') return { data: voidPayslip({ db, user, id, body, audit }) };
  fail('Payslip endpoint not found', 404);
}

export async function handlePayrollPayslips({ db, user, method, path, body = {}, audit }) {
  requireSalary(user);
  const rest = path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [, payrollId, , action] = rest;
  if (!payrollId) fail('Payroll period is required', 400);
  if (method === 'GET' && !action) return { data: payrollPayslips({ db, user, payrollId }) };
  if (method === 'GET' && action === 'zip') { const result = await payrollPayslipsZip({ db, user, payrollId, audit }); return { ...result, raw: true }; }
  if (method === 'POST' && action === 'email') return { data: await emailPayrollPayslips({ db, user, payrollId, audit }) };
  if (method === 'POST' && action === 'issue') return { data: issuePayslipsForPayroll({ db, payrollId, user, audit }) };
  fail('Payroll payslip endpoint not found', 404);
}
