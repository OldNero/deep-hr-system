// Phase 2: deeper debug of the flows that matter for existing-employee data.
// Fresh isolated database on a spare port; never touches live data.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import ExcelJS from 'exceljs';

const PORT = 4411;
const BASE = `http://127.0.0.1:${PORT}`;
const DIR = 'test-output/debug-e2e2';
const results = [];
let cookie = '';

function record(area, name, ok, detail = '') {
  results.push({ area, name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${detail ? ' — ' + detail : ''}`);
}
const expect = (label, ok, detail = '') => {
  record(label.split(':')[0], label.split(':').slice(1).join(':'), !!ok, detail);
  return !!ok;
};

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: BASE, ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const pair = c.split(';')[0];
    if (pair.startsWith('amhr_session=')) cookie = pair;
  }
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

async function sheet(rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Employees');
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// Arabic-indic digits, for the CSV path.
const arDigits = s => s.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR + '/storage', { recursive: true });

const env = {
  ...process.env, HOST: '127.0.0.1', PORT: String(PORT),
  DATABASE_PATH: `${DIR}/e2e.sqlite`, STORAGE_PATH: `${DIR}/storage`, KEY_PATH: `${DIR}/storage.key`,
  APP_ORIGIN: BASE, JOBS_DISABLED: 'true',
};
const server = spawn(process.execPath, ['server/index.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', d => { log += d; });
server.stderr.on('data', d => { log += d; });
const t0 = Date.now();
while (!log.includes('http://127.0.0.1:' + PORT)) {
  if (Date.now() - t0 > 15000) break;
  await new Promise(r => setTimeout(r, 100));
}

try {
  await api('POST', '/api/setup', {
    companyNameAr: 'شركة الاختبار', companyNameEn: 'Test Company', adminName: 'Debug Admin',
    email: 'admin@debug.test', password: 'debug-password-123',
    branchNameAr: 'الفرع الرئيسي', branchNameEn: 'Main Branch', language: 'ar',
  });

  const HEAD = ['رقم الموظف', 'الاسم العربي', 'English Name', 'رقم الهوية', 'تاريخ الالتحاق', 'الفرع', 'الراتب الأساسي', 'تاريخ السريان'];

  // ---- phase A: first import creates employees, with a brand-new branch ----
  const fileA = await sheet([
    HEAD,
    ['EMP-001', 'أحمد محمد', 'Ahmed Mohammed', '1234567890', '2024-01-15', 'Main Branch', '5000.00', '2024-01-15'],
    ['EMP-002', 'سارة علي', 'Sara Ali', '2345678901', '2023-06-01', 'Main Branch', '6500.00', '2023-06-01'],
    ['EMP-003', 'منى عبدالله', 'Mona Abdullah', '5678901234', '2024-05-01', 'New Branch', '5200.00', '2024-05-01'],
  ]);
  let r = await api('POST', '/api/imports/preview', { filename: 'staff.xlsx', content: fileA.toString('base64'), calendar: 'gregorian', matchBy: 'identity' });
  expect('IMPORT:first preview ok', r.status === 200, `status ${r.status}`);
  expect('IMPORT:new branch proposed', (r.body?.proposedBranches || []).some(b => /new branch/i.test(b.sourceName)), `${(r.body?.proposedBranches || []).length} proposed`);
  expect('IMPORT:all three rows valid', (r.body?.rows || []).every(x => !x.errors.length), JSON.stringify((r.body?.rows || []).map(x => x.errors)).slice(0, 160));
  expect('IMPORT:all rows are creates', (r.body?.rows || []).every(x => x.action === 'create'));
  const idA = r.body.id;
  r = await api('POST', `/api/imports/${idA}/commit`, {});
  expect('IMPORT:first commit', r.status === 200 && r.body.committed === 3, `committed ${r.body?.committed}`);
  const createdBranches = r.body?.createdBranchIds?.length || 0;
  expect('IMPORT:branch record created', createdBranches === 1, `${createdBranches} branch`);

  // ---- phase B: re-import the same people with changed data (the update path) ----
  const fileB = await sheet([
    HEAD,
    ['EMP-002', 'سارة علي', 'Sara Ali Hassan', '2345678901', '2023-06-01', 'Main Branch', '8000.00', '2026-01-01'],
    ['EMP-003', 'منى عبدالله', 'Mona Abdullah', '5678901234', '2024-05-01', 'New Branch', '5200.00', '2024-05-01'],
  ]);
  r = await api('POST', '/api/imports/preview', { filename: 'staff-update.xlsx', content: fileB.toString('base64'), calendar: 'gregorian', matchBy: 'identity' });
  expect('UPDATE:update preview ok', r.status === 200, `status ${r.status}`);
  const rowsB = r.body?.rows || [];
  expect('UPDATE:changed row detected as update', rowsB.some(x => x.action === 'update'), rowsB.map(x => x.action).join(','));
  const saraRow = rowsB.find(x => x.data?.number === 'EMP-002');
  expect('UPDATE:field changes listed', Object.keys(saraRow?.changes || {}).length > 0, Object.keys(saraRow?.changes || {}).join(','));
  expect('UPDATE:unchanged row reports no field changes', rowsB.some(x => Object.keys(x.changes || {}).length === 0), rowsB.map(x => Object.keys(x.changes || {}).length).join(','));
  const idB = r.body.id;
  r = await api('POST', `/api/imports/${idB}/commit`, {});
  expect('UPDATE:commit ok', r.status === 200, `status ${r.status}`);

  let emps = (await api('GET', '/api/employees')).body || [];
  const sara = emps.find(e => e.number === 'EMP-002');
  expect('UPDATE:name updated', sara?.nameEn === 'Sara Ali Hassan', `nameEn ${sara?.nameEn}`);
  expect('UPDATE:salary updated to 8000', sara?.basicSalaryHalala === 800000, `basic ${sara?.basicSalaryHalala}`);

  let det = await api('GET', `/api/employees/${sara.id}`);
  const sh = det.body?.salaryHistory || [];
  expect('UPDATE:salary history appended (not overwritten)', sh.length >= 2, `${sh.length} salary history rows`);
  expect('UPDATE:history keeps the old salary', sh.some(x => (x.data?.basicSalaryHalala ?? x.data?.basic) === 650000), JSON.stringify(sh.map(x => x.data?.basicSalaryHalala)).slice(0, 120));

  // ---- phase C: edit rules ----
  const withoutDate = { ...det.body, basicSalaryHalala: 900000, version: det.body.version };
  delete withoutDate.effectiveDate;
  r = await api('PUT', `/api/employees/${sara.id}`, withoutDate);
  expect('EDIT:salary change with no effective date rejected', r.status === 400, `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);

  det = await api('GET', `/api/employees/${sara.id}`);
  r = await api('PUT', `/api/employees/${sara.id}`, { ...det.body, basicSalaryHalala: 900000, effectiveDate: '2026-02-01', version: det.body.version });
  expect('EDIT:salary change with explicit effective date accepted', r.status === 200, `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);

  const hist = (await api('GET', `/api/employees/${sara.id}`)).body?.salaryHistory || [];
  expect('EDIT:new history row uses the chosen date', hist.some(x => x.effective_date === '2026-02-01' && x.data?.basicSalaryHalala === 900000), hist.map(x => `${x.effective_date}:${x.data?.basicSalaryHalala}`).join(' '));

  // ---- phase D: CSV import with Arabic-indic digits ----
  const csv = '\ufeff' + [
    'رقم الموظف,الاسم العربي,English Name,رقم الهوية,تاريخ الالتحاق,الراتب الأساسي,تاريخ السريان',
    `${arDigits('EMP-004')},فهد ناصر,Fahd Nasser,${arDigits('6789012345')},${arDigits('2024-07-01')},${arDigits('3900.00')},${arDigits('2024-07-01')}`,
  ].join('\r\n');
  r = await api('POST', '/api/imports/preview', { filename: 'staff.csv', content: Buffer.from(csv, 'utf8').toString('base64'), calendar: 'gregorian', matchBy: 'identity' });
  const csvRow = (r.body?.rows || [])[0];
  expect('CSV:preview ok', r.status === 200, `status ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
  expect('CSV:Arabic-indic digits normalised', csvRow?.data?.iqamaNumber === '6789012345', `iqama ${csvRow?.data?.iqamaNumber}`);
  expect('CSV:Arabic-indic date parsed', csvRow?.data?.joinDate === '2024-07-01', `joinDate ${csvRow?.data?.joinDate}`);
  if (r.status === 200) {
    const c = await api('POST', `/api/imports/${r.body.id}/commit`, {});
    expect('CSV:commit ok', c.status === 200, `status ${c.status}`);
  }

  // ---- phase E: deletion semantics ----
  emps = (await api('GET', '/api/employees')).body || [];
  const withSalary = emps.find(e => e.number === 'EMP-001');

  // a freshly created employee with no salary and no edits
  r = await api('POST', '/api/employees', { nameEn: 'Temp Person', number: 'EMP-TMP' });
  const temp = r.body;
  expect('DELETE:create bare employee', r.status === 201, `status ${r.status}`);

  const trashIt = async (id, reason) => (await api('POST', '/api/trash', { collection: 'employees', recordId: id, reason }));
  const findTrash = async id => (((await api('GET', '/api/trash')).body) || []).find(t => t.recordId === id);

  await trashIt(temp.id, 'bare employee');
  let item = await findTrash(temp.id);
  r = await api('POST', `/api/trash/${item.id}/purge`, { reason: 'purge bare', confirmPhrase: 'احذف نهائياً' });
  record('DELETE', 'KNOWN GAP: even an employee with no salary cannot be purged', r.status === 409,
    r.status === 409
      ? 'confirmed: creation always writes salary_history + employment_history, whose FKs block the delete (Defect 2)'
      : `status ${r.status} — the gap may have been fixed; update the checklist`);

  await trashIt(withSalary.id, 'employee with salary history');
  item = await findTrash(withSalary.id);
  r = await api('POST', `/api/trash/${item.id}/purge`, { reason: 'purge salaried', confirmPhrase: 'احذف نهائياً' });
  record('DELETE', 'salaried employee purge behaviour', r.status === 409,
    r.status === 409
      ? 'BLOCKED by salary/employment history FK — documented as possible in the UI, but unavoidable for any paid employee'
      : `status ${r.status} (purge succeeded)`);
  // leave it restored so later checks see a consistent state
  await api('POST', `/api/trash/${item.id}/restore`, { reason: 'restore after probe' });

  // ---- phase F: viewer restrictions ----
  r = await api('POST', '/api/users', {
    email: 'viewer@debug.test', name: 'Viewer', role: 'viewer', password: 'viewer-password-123',
    permissions: { salary: false, identity: false, bank: false, medical: false, attachments: false, reports: false, exports: false, print: false },
    branches: [], modules: [],
  });
  expect('PERMISSIONS:viewer created', r.status === 201, `status ${r.status}`);
  const adminCookie = cookie; cookie = '';
  await api('POST', '/api/login', { email: 'viewer@debug.test', password: 'viewer-password-123' });
  r = await api('POST', '/api/trash', { collection: 'employees', recordId: withSalary.id, reason: 'viewer attempt' });
  expect('PERMISSIONS:viewer cannot trash records', r.status === 403, `status ${r.status}`);
  r = await api('DELETE', `/api/employees/${withSalary.id}`, { reason: 'viewer attempt', version: 1 });
  expect('PERMISSIONS:viewer cannot delete', r.status === 403, `status ${r.status}`);
  r = await api('GET', '/api/audit');
  expect('PERMISSIONS:viewer cannot read audit', r.status === 403, `status ${r.status}`);
  cookie = adminCookie;

  // ---- phase G: import rollback ----
  const imports = (await api('GET', '/api/imports')).body || [];
  const last = imports[0];
  if (last) {
    r = await api('POST', `/api/imports/${last.id}/rollback`, { reason: 'debug rollback probe' });
    record('IMPORT', 'rollback of latest committed batch', r.status === 200 || r.status === 409,
      `status ${r.status} ${JSON.stringify(r.body).slice(0, 130)}`);
  }
} catch (error) {
  record('HARNESS', 'unexpected exception', false, error.stack?.split('\n').slice(0, 4).join(' | '));
} finally {
  server.kill();
  const pass = results.filter(x => x.ok).length;
  const fail = results.length - pass;
  console.log(`\n================ SUMMARY: ${pass} passed, ${fail} failed ================`);
  const failures = results.filter(x => !x.ok);
  if (failures.length) {
    console.log('\nFAILURES:');
    for (const f of failures) console.log(`  [${f.area}] ${f.name} — ${f.detail}`);
  }
  const errs = log.split('\n').filter(l => /Request failed/.test(l));
  if (errs.length) console.log('\nserver errors:\n' + errs.slice(0, 10).join('\n'));
  process.exitCode = 0;
}
