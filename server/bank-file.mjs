/**
 * Al Rajhi Business (Al Mubasher) WPS salary file — .sif layout.
 *
 * The layout mirrors the bank's own "Al_Rajhi_SIF_Format" sheet:
 *   line 1  SCR,<employer id>,<bank code>,<date>,<time>,<debit iban>,<count>,<total net>,<currency>,<reference>
 *   line 2+ EDR,<id type>,<id number>,<name>,<bank code>,<iban>,<basic>,<housing>,<other>,<deductions>,<net>,<working days>
 * The bank asks for CSV UTF-8 with no header row, saved with a .sif extension.
 */

/** SAMA IBAN bank identifier (digits 5-6) → the SIF code Al Rajhi expects. */
export const SIF_BANK_CODES = Object.freeze({
  '05': 'INMA',
  '10': 'NCBK',
  '15': 'ALBI',
  '20': 'RIBL',
  '30': 'ARNB',
  '45': 'SABB',
  '55': 'BSFR',
  '60': 'BJAZ',
  '65': 'SIBC',
  '78': 'STC',
  '80': 'RJHI',
  '91': 'D360',
  '92': 'VSN',
  '95': 'GULB'
});

const COMPANY_BANK_CODE = 'RJHI';

const compactIban = value => String(value ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const digitsOnly = value => String(value ?? '').replace(/[^0-9]/g, '');
const sar = halala => (Math.round(Number(halala) || 0) / 100).toFixed(2);
const cleanName = value => String(value ?? '').replace(/[,\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

/** The app records sponsorship in servicesTransfer; emoji and punctuation are noise. */
const transferText = employee => String(employee?.servicesTransfer ?? '')
  .replace(/[\u2700-\u27BF\uFE0F\u2600-\u26FF]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const isSaudi = employee => /سعود|saudi/i.test(String(employee?.nationality ?? ''));

/** 'under' | 'not' | 'unknown' — Saudi nationals are never on kafala. */
function sponsorshipOf(employee) {
  const value = transferText(employee);
  if (value === 'تحت الكفالة' || value === 'مكتمل' || /^under/i.test(value)) return 'under';
  if (value === 'ليس على الكفالة' || /^not\b/i.test(value)) return 'not';
  return 'unknown';
}

function riyadhClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(now);
  const pick = type => parts.find(part => part.type === type)?.value || '';
  return { date: `${pick('year')}-${pick('month')}-${pick('day')}`, time: `${pick('hour')}${pick('minute')}` };
}

/**
 * Build the file for one payroll record.
 * `lines` are the payroll lines, `employees` the current employee records (name, ids, iban, allowances).
 */
export function bankFileForPayroll({ payroll, employees = [], options = {}, now = new Date() }) {
  const clock = riyadhClock(now);
  const headerIssues = [];
  const employerId = digitsOnly(options.employerId);
  const debitIban = compactIban(options.debitIban);
  const reference = String(options.reference ?? '').trim();
  const date = String(options.date || clock.date).slice(0, 10);
  const time = String(options.time || clock.time).replace(/[^0-9]/g, '').padEnd(4, '0').slice(0, 4);

  if (!employerId) headerIssues.push({ level: 'error', message: 'أدخل رقم المنشأة (الرقم الموحد 700 أو السجل التجاري). / Employer ID (700 or CR) is required.' });
  else if (employerId.length !== 10) headerIssues.push({ level: 'error', message: 'رقم المنشأة يجب أن يكون 10 أرقام. / Employer ID must be 10 digits.' });
  if (!debitIban) headerIssues.push({ level: 'error', message: 'أدخل آيبان حساب الشركة المدينة (24 خانة). / Company debit IBAN (24 chars) is required.' });
  else if (debitIban.length !== 24 || !debitIban.startsWith('SA')) headerIssues.push({ level: 'error', message: 'آيبان حساب الشركة يجب أن يكون 24 خانة ويبدأ بـ SA. / Company debit IBAN must be 24 characters starting with SA.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) headerIssues.push({ level: 'error', message: 'تاريخ الإنشاء يجب أن يكون بصيغة YYYY-MM-DD. / Creation date must be YYYY-MM-DD.' });
  if (!/^\d{4}$/.test(time)) headerIssues.push({ level: 'error', message: 'وقت الإنشاء يجب أن يكون HHMM. / Creation time must be HHMM.' });
  if (!reference) headerIssues.push({ level: 'warning', message: 'بدون مرجع دفعة سيبحث البنك عن الملف برقمه فقط. / Without a payment reference the bank only sees the file number.' });

  const byId = new Map(employees.map(employee => [employee.id, employee]));
  const rows = [];
  const excluded = [];

  for (const line of payroll.lines || []) {
    const employee = byId.get(line.employeeId) || {};
    const issues = [];
    const sponsorship = sponsorshipOf(employee);
    if (!isSaudi(employee) && sponsorship !== 'under') {
      excluded.push({
        employeeId: line.employeeId,
        name: cleanName(employee.nameEn || employee.nameAr || line.nameAr),
        reason: sponsorship === 'unknown' ? 'unknown_sponsorship' : 'not_under_kafala'
      });
      continue;
    }
    const name = cleanName(employee.nameEn || line.nameEn || employee.nameAr || line.nameAr);
    const idNumber = digitsOnly(employee.nationalId || employee.iqamaNumber || '');
    const iban = compactIban(employee.iban);
    const basicHalala = Math.max(0, Number(line.basicSalaryHalala) || 0);
    const allowancesHalala = Math.max(0, Number(line.allowancesHalala) || 0);
    const housingHalala = Math.max(0, Math.min(Number(employee.housingAllowanceHalala) || 0, allowancesHalala));
    const otherHalala = Math.max(0, allowancesHalala - housingHalala);
    const deductionsHalala = Math.max(0, Number(line.deductionHalala) || 0);
    const netHalala = Number(line.netHalala) || 0;
    const grossHalala = Math.max(0, Number(line.grossHalala) || basicHalala + allowancesHalala);
    const attendance = line.basis?.attendance || {};
    const periodDays = Number(line.basis?.periodDays ?? line.basis?.rules?.dayBasis ?? 30) || 30;
    const unpaidDays = (Number(attendance.absentDays) || 0) + (Number(attendance.unpaidLeaveDays) || 0);
    const workingDays = Math.max(0, Math.round(periodDays - unpaidDays));

    if (!idNumber) issues.push({ level: 'error', message: 'رقم الهوية / الإقامة مفقود. / Identity or iqama number is missing.' });
    else if (idNumber.length !== 10) issues.push({ level: 'error', message: `رقم الهوية ${idNumber} ليس 10 أرقام. / Identity number must be 10 digits.` });
    else if (!['1', '2'].includes(idNumber[0])) issues.push({ level: 'error', message: 'رقم الهوية يجب أن يبدأ بـ 1 أو 2. / Identity number must start with 1 or 2.' });
    if (!iban) issues.push({ level: 'error', message: 'الآيبان مفقود. / IBAN is missing.' });
    else if (iban.length !== 24 || !iban.startsWith('SA')) issues.push({ level: 'error', message: `الآيبان ${iban} غير صالح (24 خانة تبدأ بـ SA). / IBAN must be 24 characters starting with SA.` });
    const bankCode = SIF_BANK_CODES[iban.slice(4, 6)] || '';
    if (iban && !bankCode) issues.push({ level: 'error', message: `لا يوجد رمز بنك للآيبان ${iban}. / No bank code for this IBAN prefix.` });
    if (!name) issues.push({ level: 'error', message: 'اسم الموظف مفقود. / Employee name is missing.' });
    else if (!/[A-Za-z]/.test(name)) issues.push({ level: 'warning', message: `الاسم بالعربية فقط: ${name}. البنك يفضّل الاسم بالإنجليزية. / Name is Arabic only; the bank expects English.` });
    if (netHalala < 0) issues.push({ level: 'error', message: 'صافي الراتب سالب. / Net salary is negative.' });
    else if (grossHalala > 0 && netHalala * 2 < grossHalala) issues.push({ level: 'warning', message: 'صافي الراتب أقل من 50% من الأجر — قد يطلب منداد تبريرًا. / Net is below 50% of wage; Mudad may require a justification.' });

    const named = issues.map(issue => ({ level: issue.level, message: `${name || line.nameAr || line.employeeId}: ${issue.message}` }));
    rows.push({
      employeeId: line.employeeId,
      name,
      nameAr: employee.nameAr || line.nameAr || '',
      idType: idNumber.startsWith('1') ? '1' : '2',
      idNumber,
      bankCode,
      iban,
      basicHalala,
      housingHalala,
      otherHalala,
      deductionsHalala,
      netHalala,
      grossHalala,
      workingDays,
      issues: named
    });
  }

  const excludeInvalid = options.excludeInvalid === true || options.excludeInvalid === 'true';
  const blocked = excludeInvalid ? rows.filter(row => row.issues.some(issue => issue.level === 'error')) : [];
  const payable = excludeInvalid ? rows.filter(row => !row.issues.some(issue => issue.level === 'error')) : rows;

  const totalNetHalala = payable.reduce((sum, row) => sum + row.netHalala, 0);
  const header = {
    employerId,
    bankCode: COMPANY_BANK_CODE,
    date,
    time,
    debitIban,
    currency: 'SAR',
    reference,
    employeeCount: payable.length,
    totalNetHalala,
    issues: headerIssues
  };
  const errors = [...headerIssues, ...payable.flatMap(row => row.issues)].filter(issue => issue.level === 'error');

  return {
    header,
    rows: payable,
    blocked,
    excluded,
    totals: { employeeCount: payable.length, totalNetHalala, blockedCount: blocked.length, excludedCount: excluded.length },
    issues: errors,
    warnings: [...headerIssues, ...rows.flatMap(row => row.issues)].filter(issue => issue.level === 'warning'),
    ok: errors.length === 0 && payable.length > 0
  };
}

/** Serialise the built file exactly as the bank expects: CSV UTF-8, no header row. */
export function bankFileText(file) {
  const { header, rows } = file;
  const lines = [
    ['SCR', header.employerId, header.bankCode, header.date, header.time, header.debitIban,
      String(header.employeeCount), sar(header.totalNetHalala), header.currency, header.reference].join(',')
  ];
  for (const row of rows) {
    lines.push([
      'EDR',
      row.idType,
      row.idNumber,
      row.name,
      row.bankCode,
      row.iban,
      sar(row.basicHalala),
      sar(row.housingHalala),
      sar(row.otherHalala),
      sar(row.deductionsHalala),
      sar(row.netHalala),
      String(row.workingDays)
    ].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
