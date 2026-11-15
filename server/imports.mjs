import ExcelJS from 'exceljs';
import { randomUUID, createHash } from 'node:crypto';
import { fail } from './security.mjs';
import { normalizeSaudiIban } from './calculations.mjs';

export const exportCell = value => { let s = String(value ?? ''); if (/^[\s]*[=+@\-\t\r]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
export function csv(rows) { return '\ufeff' + rows.map(row => row.map(exportCell).join(',')).join('\r\n'); }
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else if (!quoted && cell.length) fail('Invalid CSV quote'); else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (quoted) fail('Unclosed CSV quote'); row.push(cell); if (row.some(Boolean)) rows.push(row); return rows;
}

const DAY = 86400000;
const digits = s => String(s ?? '').replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776));
const textOf = raw => raw && typeof raw === 'object' ? (raw.text ?? String(raw.value ?? '')) : String(raw ?? '');
const blank = raw => raw === undefined || raw === null || textOf(raw).trim() === '';
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
const normalizedHeader = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const normalizedBranchName = value => normalizedHeader(value);
const dateOnly = (value = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);

// ---------------------------------------------------------------------------
// The owner's employee export is the single source of truth for the columns.
// Each entry: [Arabic header, employee field key, parser kind]. A null field
// means the column (serial number, external alert) is deliberately ignored.
// ---------------------------------------------------------------------------
const COLUMNS = [
  ['م', null, 'skip'],
  ['الاسم', 'nameAr', 'text'],
  ['رقم الهوية', 'iqamaNumber', 'identity'],
  ['الفرع', 'branchId', 'branch'],
  ['العنوان الوطني', 'nationalAddress', 'text'],
  ['المسمى الوظيفي', 'jobTitle', 'job'],
  ['الجنسية', 'nationality', 'text'],
  ['تاريخ الميلاد', 'dateOfBirth', 'date'],
  ['تاريخ المباشرة', 'joinDate', 'date'],
  ['الراتب الإجمالي', 'totalSalaryHalala', 'money'],
  ['الأساسي 65%', 'basicSalaryHalala', 'money'],
  ['السكن 25%', 'housingAllowanceHalala', 'money'],
  ['النقل 10%', 'transportAllowanceHalala', 'money'],
  ['رقم الآيبان', 'iban', 'iban'],
  ['رقم الجوال', 'phone', 'identity'],
  ['البريد الإلكتروني', 'email', 'text'],
  ['التأمين الطبي', 'medicalInsurance', 'text'],
  ['تاريخ انتهاء العقد', 'contractEndDate', 'date'],
  ['نقل الخدمات', 'servicesTransfer', 'text'],
  ['تنبيه انتهاء عقد قوى', null, 'skip'],
  ['استقطاع gosi', 'gosiDeductionHalala', 'money'],
  ['حالة الإقامة', 'iqamaStatus', 'status'],
  ['حالة العامل', 'workerStatus', 'status-worker'],
  ['تاريخ انتهاء الإقامة', 'iqamaExpiry', 'date'],
  ['مرات النقل', 'transferCount', 'count'],
  ['رخصة العمل', 'workPermitStatus', 'status'],
];

const fieldByHeader = new Map(COLUMNS.filter(column => column[1]).map(column => [normalizedHeader(column[0]), { field: column[1], type: column[2] }]));

export function excelSerialDate(serial, date1904 = false) {
  if (!Number.isSafeInteger(serial) || serial < 0 || serial > 2958465) throw new Error('Excel calendar date must be a whole, nonnegative serial without a time component');
  if (!date1904 && serial === 60) throw new Error('Excel serial 60 is the nonexistent 1900-02-29 and cannot be imported');
  if (!date1904 && serial === 0) throw new Error('Excel 1900 date serial must begin at 1');
  const epoch = date1904 ? Date.UTC(1904, 0, 1) + serial * DAY : Date.UTC(1899, 11, 31) + (serial - (serial > 60 ? 1 : 0)) * DAY;
  const date = new Date(epoch).toISOString().slice(0, 10); if (!isoDate(date)) throw new Error('Excel date is outside the supported calendar range'); return date;
}

// All dates are Gregorian, as the owner's file is.
function parseDate(raw, context) {
  const entered = textOf(raw).trim();
  const typedExcel = raw && typeof raw === 'object' && raw.kind === 'date';
  if (typedExcel || (raw?.kind === 'number')) {
    const serial = typedExcel ? raw.serial : raw.value;
    return { value: excelSerialDate(serial, context.date1904), original: { calendar: 'gregorian', value: entered, source: 'excel_serial', serial } };
  }
  const value = digits(entered);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Date must be explicit YYYY-MM-DD');
  if (!isoDate(value)) throw new Error('Invalid date');
  return { value, original: { calendar: 'gregorian', value, enteredValue: entered, source: 'text' } };
}

function parseIdentifier(raw, field, warnings) {
  if (raw?.kind === 'date') throw new Error('Date-formatted identifier must be corrected to text in the source file');
  if (raw?.kind === 'number') {
    if (!Number.isSafeInteger(raw.value) || raw.value < 0) throw new Error('Numeric identifier is not an exact nonnegative integer; store it as text');
    const format = String(raw.numFmt || '').split(';')[0];
    if (/^0+$/.test(format)) return String(raw.value).padStart(format.length, '0');
    warnings.push(`${field}: numeric identifier has no explicit zero-padding; leading zeros may be lost. Store it as text.`);
    return String(raw.value);
  }
  return digits(textOf(raw).trim());
}

function parseStatus(word, worker) {
  if (/ساري|سارية|valid|نشط|active|عامل|رأس العمل/.test(word)) return worker ? 'active' : 'valid';
  if (/منته|expired/.test(word)) return worker ? 'ended' : 'expired';
  if (/إجاز|اجاز|vacation/.test(word)) return 'vacation';
  if (/موقوف|suspend/.test(word)) return 'suspended';
  return 'pending';
}

function importBranchForName(name) {
  const sourceName = String(name ?? '').trim(); if (!sourceName || sourceName.length > 200) throw new Error('Branch name must contain 1–200 characters');
  const digest = createHash('sha256').update(normalizedBranchName(sourceName)).digest('hex').slice(0, 24);
  return { provisionalId: 'import_branch_' + digest, sourceName, nameAr: sourceName, nameEn: sourceName, name: sourceName, status: 'active', createdFromImport: true };
}

export async function makePreview(db, user, body, { listRecords, moneyToHalalas }) {
  if (body.dateFormat && !['iso', 'excel_serial'].includes(body.dateFormat)) fail('Choose ISO dates or explicit Excel serial dates');
  const filename = String(body.filename || 'import.csv');
  if (!/\.(csv|xlsx)$/i.test(filename)) fail('Only UTF-8 CSV and XLSX are supported / يدعم CSV و XLSX فقط');
  const buffer = Buffer.from(body.content || '', 'base64');
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) fail('File limit is 5 MB / الحد الأقصى ٥ ميغابايت');

  let source = [], sheets = [], date1904 = false;
  if (/\.xlsx$/i.test(filename)) {
    const workbook = new ExcelJS.Workbook(); try { await workbook.xlsx.load(buffer); } catch { fail('Invalid XLSX file / ملف Excel غير صالح'); }
    date1904 = !!workbook.properties.date1904; sheets = workbook.worksheets.map(sheet => sheet.name);
    const worksheet = body.worksheet ? workbook.getWorksheet(body.worksheet) : workbook.worksheets[0];
    if (!worksheet) fail('Select a valid worksheet');
    if (worksheet.rowCount > 5001 || worksheet.columnCount > 100) fail('Import limits: 100 columns and 5,000 rows');
    worksheet.eachRow({ includeEmpty: true }, row => {
      source.push(Array.from({ length: worksheet.columnCount }, (_, i) => {
        const cell = row.getCell(i + 1);
        if (cell.type === ExcelJS.ValueType.Formula || cell.formula || cell.sharedFormula) return { formula: true, text: cell.text };
        if (cell.value instanceof Date) { const serial = cell.value.getTime() / DAY + 25569 - (date1904 ? 1462 : 0); return { kind: 'date', serial: Math.abs(serial - Math.round(serial)) < 1e-8 ? Math.round(serial) : serial, text: cell.value.toISOString(), numFmt: cell.numFmt }; }
        if (typeof cell.value === 'number') return { kind: 'number', value: cell.value, text: cell.text, numFmt: cell.numFmt };
        if (cell.value && typeof cell.value === 'object') { if (cell.value.error) return { error: true, text: String(cell.value.error) }; if (cell.value.richText) return cell.value.richText.map(part => part.text).join(''); if (cell.value.hyperlink) return String(cell.value.text || ''); return String(cell.text || ''); }
        return cell.value == null ? '' : String(cell.value);
      }));
    });
  } else {
    try { source = parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\ufeff/, '')); }
    catch (error) { fail(error.message === 'Invalid CSV quote' ? error.message : 'Invalid UTF-8 CSV / ملف CSV غير صالح'); }
  }

  const headerRow = Number(body.headerRow ?? 1);
  if (!Number.isInteger(headerRow) || headerRow < 1 || headerRow > source.length) fail('Invalid header row');
  const headers = (source[headerRow - 1] || []).map(textOf);
  if (!headers.length || headers.length > 100 || source.length > 5001) fail('Import limits: 100 columns and 5,000 rows');

  // Match each column header to the fixed schema; anything else is ignored.
  const mapping = {};
  for (let index = 0; index < headers.length; index++) {
    const match = fieldByHeader.get(normalizedHeader(headers[index]));
    if (match) mapping[index] = match.field;
  }

  const employees = listRecords(db, 'employees');
  const branches = listRecords(db, 'branches');
  const jobs = listRecords(db, 'jobs');
  const proposedBranchesByName = new Map();
  const seenIdentities = new Set();
  const rows = [];
  const context = { moneyToHalalas, date1904 };

  for (let offset = headerRow; offset < source.length; offset++) {
    const values = source[offset];
    if (!values.some(value => !blank(value) || value?.formula || value?.error)) continue;
    const data = {}, errors = [], warnings = [];
    for (const [index, raw] of values.entries()) {
      if (raw?.formula) errors.push(`${headers[index] || 'Column ' + (index + 1)}: formula cells are unsupported`);
      if (raw?.error) errors.push(`${headers[index] || 'Column ' + (index + 1)}: Excel error cell ${raw.text}`);
    }
    for (const [index, field] of Object.entries(mapping)) {
      const column = COLUMNS.find(entry => entry[1] === field);
      const raw = values[Number(index)] ?? '';
      if (raw?.formula || raw?.error) continue;
      if (blank(raw)) { if (column && (column[2] === 'money' || column[2] === 'count')) data[field] = 0; continue; }
      try {
        const type = column?.[2];
        if (type === 'skip' || !type) continue;
        if (type === 'text') { data[field] = textOf(raw).trim(); continue; }
        if (type === 'identity') { const value = parseIdentifier(raw, field, warnings); if (field === 'iqamaNumber' && value && !/^\d{10}$/.test(value)) { errors.push('رقم الهوية must contain 10 digits'); continue; } data[field] = value; continue; }
        if (type === 'money') { const value = moneyToHalalas(digits(textOf(raw).trim())); if (value < 0) { errors.push(`${headers[index]}: salary amount must be nonnegative`); continue; } data[field] = value; continue; }
        if (type === 'date') { try { const parsed = parseDate(raw, context); data[field] = parsed.value; (data.originalDates ??= {})[field] = parsed.original; if (field === 'joinDate') data.originalJoinDate = parsed.original; } catch (error) { if (field === 'joinDate') throw error; warnings.push(`${headers[index]}: ${error.message}; left empty`); } continue; }
        if (type === 'status' || type === 'status-worker') { data[field] = parseStatus(textOf(raw), type === 'status-worker'); continue; }
        if (type === 'count') { const value = Number(digits(textOf(raw).trim()).replace(/[^0-9.-]/g, '')); if (!Number.isFinite(value)) { errors.push(`${headers[index]}: transfer count must be a number`); continue; } data[field] = value; continue; }
        if (type === 'iban') { const value = normalizeSaudiIban(textOf(raw).trim()); if (!/^SA\d{22}$/.test(value)) { errors.push(`${headers[index]}: Saudi IBAN must start with SA and contain 22 digits`); continue; } data[field] = value; continue; }
        if (type === 'branch') { const value = textOf(raw).trim(); const matches = branches.filter(record => record.id === value || [record.nameAr, record.nameEn, record.name].some(name => normalizedBranchName(name) === normalizedBranchName(value))); if (matches.length > 1) { errors.push(`${headers[index]}: branch name matches several records`); continue; } if (matches.length === 1) { if (matches[0].status === 'archived') { errors.push(`${headers[index]}: branch is archived`); continue; } data.branchId = matches[0].id; continue; } const branch = importBranchForName(value); const normalized = normalizedBranchName(value); if (!proposedBranchesByName.has(normalized)) proposedBranchesByName.set(normalized, branch); data.branchId = proposedBranchesByName.get(normalized).provisionalId; continue; }
        if (type === 'job') { const value = textOf(raw).trim(); const match = jobs.find(record => [record.id, record.nameAr, record.nameEn, record.name].includes(value)); if (match) data.jobTitleId = match.id; else data.jobTitle = value; continue; }
      } catch (error) { errors.push(`${headers[index] || field}: ${error.message}`); }
    }
    if (!data.nameAr) errors.push('Employee name is required');
    if (data.iqamaNumber && seenIdentities.has(data.iqamaNumber)) errors.push('Duplicate identity number within file');
    if (data.iqamaNumber) seenIdentities.add(data.iqamaNumber);
    const existing = data.iqamaNumber ? employees.find(employee => employee.iqamaNumber === data.iqamaNumber || employee.identityNumber === data.iqamaNumber) : null;
    // An update that moves pay, branch or job needs the date the change takes effect.
    if (existing && !data.effectiveDate && ['basicSalaryHalala', 'allowancesHalala', 'branchId', 'departmentId', 'jobTitleId'].some(key => data[key] !== undefined && data[key] !== existing[key])) data.effectiveDate = dateOnly();
    const changes = existing ? Object.fromEntries(Object.entries(data).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(existing[key])).map(([key, value]) => [key, { before: existing[key] ?? null, after: value }])) : data;
    rows.push({ rowNumber: offset + 1, data, errors: [...new Set(errors)], warnings: [...new Set(warnings)], action: existing ? 'update' : 'create', existingId: existing?.id, existingVersion: existing?.version, existingSnapshot: existing || null, changes });
  }

  const proposedBranches = [...proposedBranchesByName.values()].filter(branch => rows.some(row => !row.errors.length && row.data.branchId === branch.provisionalId));
  const hash = createHash('sha256').update(buffer).digest('hex');
  const committed = db.prepare("SELECT id,result FROM import_batches WHERE hash=? AND status='committed'").get(hash);
  const id = randomUUID();
  const summary = { total: rows.length, valid: rows.filter(row => !row.errors.length).length, errors: rows.filter(row => row.errors.length).length, warnings: rows.filter(row => row.warnings.length).length, creates: rows.filter(row => row.action === 'create' && !row.errors.length).length, updates: rows.filter(row => row.action === 'update' && !row.errors.length).length };
  const preview = {
    id, headers, mapping, mappingErrors: [], availableCustomFields: [], proposedCustomFields: [],
    proposedBranches, proposedJobs: [], worksheets: sheets, worksheet: body.worksheet || (sheets[0] ?? null),
    headerRow, matchBy: 'identity', rows, summary, alreadyCommitted: committed?.id || null, calendar: 'gregorian', dateFormat: body.dateFormat || 'iso', date1904,
  };
  db.prepare('INSERT INTO import_batches(id,filename,hash,uploader,created_at,mapping,preview) VALUES(?,?,?,?,?,?,?)').run(id, filename, hash, user.id, new Date().toISOString(), JSON.stringify(mapping), JSON.stringify(preview));
  return preview;
}

// The downloadable template is generated from the same schema the importer reads,
// so a filled-in template always imports without remapping.
export function importTemplateCsv() {
  const headers = COLUMNS.map(column => column[0]);
  const example = ['1','موظف تجريبي','1234567890','الرياض','RYD1001','عامل','سعودي','1990-01-01','2026-01-15','5000.00','3250.00','1250.00','500.00','SA0380000000608010167519','0500000001','employee@example.com','','2028-12-31','لا','','0','سارية','عامل','2027-03-31','0','سارية'];
  return csv([headers, example]);
}
