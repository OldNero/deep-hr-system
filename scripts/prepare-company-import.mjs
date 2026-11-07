import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csv } from '../server/imports.mjs';
import { moneyToHalalas, halalasToDecimal, normalizeDigits, dateEpoch } from '../server/calculations.mjs';
import { companyEmployeeFields } from '../server/company-employee-profile.mjs';

export const companySourceHeaders = Object.freeze([
  'م', 'الاسم', 'رقم الهوية', 'الفرع', 'العنوان الوطني', 'المسمى الوظيفي', 'الجنسية',
  'تاريخ الميلاد', 'تاريخ المباشرة', 'الراتب الإجمالي', 'الأساسي 65%', 'السكن 25%',
  'النقل 10%', 'رقم الآيبان', 'رقم الجوال', 'البريد الإلكتروني', 'التأمين الطبي',
  'تاريخ انتهاء العقد', 'نقل الخدمات', 'تنبيه انتهاء عقد', 'استقطاع gosi',
  'حالة الإقامة', 'حالة العامل', 'تاريخ انتهاء الإقامة', 'مرات النقل', 'رخصة العمل', 'رصيد الاجازات',
]);
const coreHeaders = {
  'الاسم': 'nameAr', 'رقم الهوية': 'iqamaNumber', 'الجنسية': 'nationality',
  'تاريخ الميلاد': 'dateOfBirth', 'تاريخ المباشرة': 'joinDate',
  'رقم الآيبان': 'iban', 'رقم الجوال': 'phone', 'البريد الإلكتروني': 'email',
  'تاريخ انتهاء الإقامة': 'iqamaExpiry',
};
const coreDates = new Set(['dateOfBirth', 'joinDate', 'iqamaExpiry']);
const allowedCachedReferences = new Set(['حالة الإقامة', 'رصيد الاجازات']);
const profileByHeader = new Map(companyEmployeeFields.filter(field => field.sourceHeader).map(field => [field.sourceHeader, field]));
const salaryKeys = ['company_gross_salary_reference', 'company_basic_salary_reference', 'company_housing_reference', 'company_transport_reference'];
const digest = value => createHash('sha256').update(String(value)).digest('hex');
const empty = value => value === null || value === undefined || String(value).trim() === '';

export function proposedCompanyEmployeeNumber(identity) {
  const value = normalizeDigits(String(identity ?? '').trim());
  if (!/^\d{10}$/.test(value)) throw new Error('A valid 10-digit identity is required before proposing a stable employee number.');
  return 'AM-SRC-' + digest('abu-mahal:employee-source:v1:' + value).slice(0, 12).toUpperCase();
}

function columnName(index) {
  let result = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
  return result;
}

function literalCell(cell, header, issue, provenance) {
  if (!cell) return null;
  const formula = cell.userEnteredValue?.formulaValue;
  if (header === 'م') return null; // The worksheet's formula serial is never an employee number.
  if (formula && !allowedCachedReferences.has(header)) {
    issue('unsupported_formula', true, header);
    return null;
  }
  const typed = cell.effectiveValue || (formula ? null : cell.userEnteredValue);
  if (typed?.errorValue) { issue('source_cell_error', true, header); return null; }
  let value = typed?.stringValue ?? typed?.numberValue ?? typed?.boolValue ?? null;
  if (formula) {
    provenance.kind = 'cached_formula_reference';
    provenance.formulaSha256 = digest(formula);
    if (value === null) issue('formula_reference_empty', false, header);
  } else provenance.kind = 'literal';
  if (typeof value === 'string') value = value.trim();
  return value;
}

function sourceDate(value, cell) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || !String(cell.effectiveFormat?.numberFormat?.type || '').includes('DATE')) throw new Error('A typed, whole Google Sheets date is required.');
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 10);
    dateEpoch(date);
    return date;
  }
  const date = normalizeDigits(String(value).trim());
  dateEpoch(date);
  return date;
}

/** Convert a bounded CellData snapshot to inert records. This function never opens a database. */
export function prepareCompanyEmployeeSnapshot(snapshot) {
  if (!snapshot?.data?.sheets?.length) throw new Error('A Google Sheets CellData snapshot is required.');
  const source = snapshot.source || {};
  const sheet = snapshot.data.sheets.find(item => item.properties?.title === source.tab) || snapshot.data.sheets[0];
  const grid = sheet.data?.[0];
  if (!grid?.rowData || (grid.startColumn || 0) !== 0) throw new Error('A bounded snapshot beginning in column A is required.');
  const headerRow = Number(source.headerRow || 2), startRow = grid.startRow || 0;
  const headerOffset = headerRow - 1 - startRow;
  if (!Number.isInteger(headerRow) || headerOffset < 0 || !grid.rowData[headerOffset]) throw new Error('The source header row is outside the snapshot.');
  const headers = (grid.rowData[headerOffset].values || []).map(cell => String(cell.formattedValue ?? cell.userEnteredValue?.stringValue ?? '').trim());
  if (new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) throw new Error('Duplicate source headers require an explicit mapping review.');
  for (const required of ['الاسم', 'رقم الهوية', 'تاريخ المباشرة', 'حالة العامل']) if (!headers.includes(required)) throw new Error('Missing source header: ' + required);
  const sourceDigest = digest(JSON.stringify(snapshot.data));
  const candidates = grid.rowData.slice(headerOffset + 1).map((row, index) => ({ cells: row.values || [], sourceRow: headerRow + index + 1 })).filter(row => row.cells.some((cell, index) => {
    const header = headers[index];
    if (!header || header === 'م') return false;
    if (cell.userEnteredValue?.formulaValue) return !allowedCachedReferences.has(header);
    const typed = cell.effectiveValue || cell.userEnteredValue;
    return !empty(typed?.stringValue ?? typed?.numberValue ?? typed?.boolValue);
  }));
  const identities = new Map(), proposedNumbers = new Map();
  for (const row of candidates) {
    const cell = row.cells[headers.indexOf('رقم الهوية')];
    const value = cell?.userEnteredValue?.formulaValue ? '' : cell?.effectiveValue?.stringValue ?? cell?.effectiveValue?.numberValue ?? cell?.userEnteredValue?.stringValue ?? cell?.userEnteredValue?.numberValue ?? '';
    const identity = normalizeDigits(String(value).trim());
    row.identity = identity;
    if (/^\d{10}$/.test(identity)) {
      identities.set(identity, (identities.get(identity) || 0) + 1);
      const number = proposedCompanyEmployeeNumber(identity);
      const existing = proposedNumbers.get(number);
      if (existing && existing !== identity) row.codeCollision = true;
      proposedNumbers.set(number, identity);
    }
  }
  const records = [], quarantine = [], details = [], reasonCounts = {}, branchLabels = new Set(), jobLabels = new Set();
  let salaryComponentsComplete = 0, salaryComponentsReconciled = 0;
  for (const candidate of candidates) {
    const record = {}, issues = [], cellProvenance = {};
    const issue = (code, blocking = false, header = '') => {
      if (!issues.some(item => item.code === code && item.header === header)) issues.push({ code, blocking, ...(header ? { header } : {}) });
    };
    for (let index = 0; index < headers.length; index++) {
      const header = headers[index], cell = candidate.cells[index];
      if (!header || header === 'م') continue;
      const provenance = { cell: columnName(index) + candidate.sourceRow };
      const value = literalCell(cell, header, issue, provenance);
      if (empty(value)) continue;
      cellProvenance[header] = provenance;
      const core = coreHeaders[header], definition = profileByHeader.get(header);
      try {
        if (core) {
          if (coreDates.has(core)) record[core] = sourceDate(value, cell);
          else if (core === 'iqamaNumber') record[core] = candidate.identity;
          else if (core === 'phone') {
            record[core] = normalizeDigits(String(value));
            if (typeof value === 'number') issue('numeric_phone_review', false, header);
          } else if (core === 'iban') {
            const iban = normalizeDigits(String(value)).replace(/\s/g, '').toUpperCase();
            if (!/^SA\d{22}$/.test(iban)) { issue('invalid_iban', true, header); continue; }
            record[core] = iban;
          } else record[core] = String(value);
        } else if (definition) {
          if (definition.type === 'date') record[definition.key] = sourceDate(value, cell);
          else if (definition.type === 'money') {
            const money = moneyToHalalas(String(value));
            if (money < 0) throw new Error('Negative source salary component.');
            record[definition.key] = halalasToDecimal(money);
          } else record[definition.key] = String(value);
        } else issue('unmapped_source_header', false, header);
      } catch { issue(coreDates.has(core) || definition?.type === 'date' ? 'invalid_or_ambiguous_date' : 'invalid_salary_reference', true, header); }
    }
    if (!/^\d{10}$/.test(candidate.identity)) issue('malformed_identity', true, 'رقم الهوية');
    else {
      record.iqamaNumber = candidate.identity;
      record.number = proposedCompanyEmployeeNumber(candidate.identity);
      if (identities.get(candidate.identity) > 1) issue('duplicate_identity', true, 'رقم الهوية');
    }
    if (candidate.codeCollision) issue('proposed_number_collision', true);
    if (!record.nameAr) issue('missing_employee_name', true, 'الاسم');
    if (!record.joinDate) issue('missing_join_date', true, 'تاريخ المباشرة');
    const workerStatus = String(record.company_worker_status_reference || '').replace(/\s+/g, ' ').trim();
    record.status = workerStatus === 'على رأس العمل' ? 'active' : 'pending';
    if (record.status === 'pending') issue('worker_status_review', true, 'حالة العامل');
    if (record.company_source_branch) branchLabels.add(record.company_source_branch); else issue('missing_source_branch', false, 'الفرع');
    if (record.company_source_job_title) jobLabels.add(record.company_source_job_title); else issue('missing_source_job_title', false, 'المسمى الوظيفي');
    if (salaryKeys.every(key => record[key] !== undefined)) {
      salaryComponentsComplete++;
      const [gross, basic, housing, transport] = salaryKeys.map(key => moneyToHalalas(record[key]));
      if (gross === basic + housing + transport) salaryComponentsReconciled++;
      else issue('salary_reference_mismatch', true);
    } else issue('salary_components_incomplete', false);
    // Detailed issue reasons can disclose bank/medical/salary-field presence. Keep
    // them in the private review report, rather than a generally visible field.
    record.company_source_review = 'Source references are unverified. Review the private preparation report before operational use.';
    record.company_source_provenance = JSON.stringify({ source: 'company_employee_sheet', spreadsheetId: source.spreadsheetId || snapshot.data.spreadsheetId || null, sheet: sheet.properties.title, row: candidate.sourceRow, readAt: source.readAt || null, snapshotSha256: sourceDigest, referenceOnly: true, formulaExecution: false });
    const quarantined = issues.some(item => ['malformed_identity', 'duplicate_identity', 'proposed_number_collision', 'missing_employee_name', 'unsupported_formula', 'source_cell_error'].includes(item.code));
    const ready = !quarantined && !issues.some(item => item.blocking);
    details.push({ sourceRow: candidate.sourceRow, proposedNumber: record.number || null, disposition: quarantined ? 'quarantine' : ready ? 'ready_for_preview' : 'review', issues, provenance: cellProvenance });
    for (const item of issues) reasonCounts[item.code] = (reasonCounts[item.code] || 0) + 1;
    if (quarantined) quarantine.push({ sourceRow: candidate.sourceRow, record, issues });
    else records.push({ sourceRow: candidate.sourceRow, record, ready });
  }
  const report = {
    version: 1, source: { ...source, snapshotSha256: sourceDigest },
    counts: { sourceRows: candidates.length, normalized: records.length, readyForPreview: records.filter(item => item.ready).length, review: records.filter(item => !item.ready).length, quarantined: quarantine.length, salaryComponentsComplete, salaryComponentsReconciled },
    reasonCounts,
    matching: { mode: 'identity', exactIdentityDigits: 10, employeeNumber: 'AM-SRC- plus a 12-hex SHA-256 identity-derived proposal; source row serial is not used', existingEmployee: 'Retain the existing employee number when the exact identity matches. Conflicting identities/numbers are blocked by preview.', newEmployee: 'Generated numbers remain proposals until the owner reviews the preview.' },
    prerequisites: ['Review generated employee numbers and exact identity matching before commit.', 'Resolve every withheld record; joining dates are never invented.', 'Create/reconcile branch and job master records by their source labels before assigning scoped access. References do not assign a branch or job.', 'Company salary, GOSI and leave-balance fields are references only. They create no payroll components, deductions, ledger opening or entitlement.', 'Pending source worker statuses need an owner decision; absence is not mapped to termination.', 'Install the optional company custom-field profile before previewing the prepared CSV.'],
    sourceLabels: { branches: [...branchLabels].sort(), jobs: [...jobLabels].sort() },
    rows: details,
  };
  return { records, quarantine, report };
}

const outputHeaders = ['number', 'nameAr', 'iqamaNumber', 'nationality', 'dateOfBirth', 'joinDate', 'iban', 'phone', 'email', 'iqamaExpiry', 'status', ...companyEmployeeFields.map(field => field.key)];
function csvFor(records) { return csv([outputHeaders, ...records.map(item => outputHeaders.map(key => item.record[key] ?? ''))]); }

export function writePreparedCompanyImport(snapshotPath, outputDirectory) {
  const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)), 'test-output');
  const destination = path.resolve(outputDirectory);
  const relative = path.relative(root, destination);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Prepared company records must stay in a dedicated directory beneath test-output.');
  const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const prepared = prepareCompanyEmployeeSnapshot(snapshot);
  mkdirSync(destination, { recursive: true });
  const files = {
    normalized: path.join(destination, 'company-employees-normalized.csv'),
    ready: path.join(destination, 'company-employees-ready-for-preview.csv'),
    quarantine: path.join(destination, 'company-employees-quarantine.csv'),
    report: path.join(destination, 'company-data-quality.json'),
  };
  writeFileSync(files.normalized, csvFor(prepared.records), { mode: 0o600 });
  writeFileSync(files.ready, csvFor(prepared.records.filter(item => item.ready)), { mode: 0o600 });
  writeFileSync(files.quarantine, csvFor(prepared.quarantine), { mode: 0o600 });
  writeFileSync(files.report, JSON.stringify(prepared.report, null, 2), { mode: 0o600 });
  return { files, counts: prepared.report.counts, reasonCounts: prepared.report.reasonCounts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2] || !process.argv[3]) throw new Error('Usage: node scripts/prepare-company-import.mjs <private-snapshot.json> <test-output/private-directory>');
    console.log(JSON.stringify(writePreparedCompanyImport(process.argv[2], process.argv[3]), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
