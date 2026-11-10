// End-to-end debug harness for the crucial HR flows.
// Runs against an isolated database on a spare port; never touches live data.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';

const PORT = 4410;
const BASE = `http://127.0.0.1:${PORT}`;
const DIR = 'test-output/debug-e2e';
const results = [];
let cookie = '';

function record(area, name, ok, detail = '') {
  results.push({ area, name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${detail ? ' — ' + detail : ''}`);
}

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: BASE,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const c of setCookie) {
    const pair = c.split(';')[0];
    if (pair.startsWith('amhr_session=')) cookie = pair;
  }
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json, headers: res.headers };
}

function expect(label, cond, detail) {
  record(label.split(':')[0], label.split(':').slice(1).join(':'), !!cond, detail || '');
  return !!cond;
}

// ---------- fixture workbook ----------
async function buildWorkbook() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Employees');
  ws.addRow(['رقم الموظف', 'الاسم العربي', 'English Name', 'رقم الهوية', 'تاريخ الالتحاق', 'الفرع', 'الراتب الأساسي', 'الجوال', 'IBAN', 'تاريخ الميلاد']);
  ws.addRow(['EMP-001', 'أحمد محمد', 'Ahmed Mohammed', '1234567890', '2024-01-15', 'Main Branch', '5000.00', '0500000001', 'SA0380000000608010167519', '1990-05-01']);
  ws.addRow(['EMP-002', 'سارة علي', 'Sara Ali', '2345678901', '2023-06-01', 'Main Branch', '6500.00', '0500000002', 'SA0380000000608010167520', '1992-08-12']);
  // duplicate identity within the same file
  ws.addRow(['EMP-003', 'خالد سعيد', 'Khalid Saeed', '1234567890', '2024-02-01', 'Second Branch', '4000.00', '0500000003', 'SA0380000000608010167521', '1988-01-20']);
  // bad date
  ws.addRow(['EMP-004', 'نورة حسن', 'Noura Hasan', '3456789012', 'not-a-date', 'Second Branch', '4500.00', '0500000004', 'SA0380000000608010167522', '1995-03-03']);
  // missing required name
  ws.addRow(['EMP-005', '', '', '4567890123', '2024-03-01', 'Main Branch', '3000.00', '0500000005', '', '1991-07-07']);
  // valid row naming a branch that does not exist yet
  ws.addRow(['EMP-006', 'هند سالم', 'Hind Salem', '7890123456', '2024-09-01', 'West Branch', '4700.00', '0500000006', 'SA0380000000608010167523', '1993-11-11']);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

// ---------- main ----------
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR + '/storage', { recursive: true });

const env = {
  ...process.env,
  HOST: '127.0.0.1',
  PORT: String(PORT),
  DATABASE_PATH: `${DIR}/e2e.sqlite`,
  STORAGE_PATH: `${DIR}/storage`,
  KEY_PATH: `${DIR}/storage.key`,
  APP_ORIGIN: BASE,
  JOBS_DISABLED: 'true',
};
const server = spawn(process.execPath, ['server/index.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', d => { serverLog += d; });
server.stderr.on('data', d => { serverLog += d; });

const started = Date.now();
while (!serverLog.includes('http://127.0.0.1:' + PORT)) {
  if (Date.now() - started > 15000) break;
  await new Promise(r => setTimeout(r, 100));
}
console.log('--- server up ---\n' + serverLog.trim());

try {
  // 1. owner enrollment
  let r = await api('POST', '/api/setup', {
    companyNameAr: 'شركة الاختبار', companyNameEn: 'Test Company', adminName: 'Debug Admin',
    email: 'admin@debug.test', password: 'debug-password-123', branchNameAr: 'الفرع الرئيسي',
    branchNameEn: 'Main Branch', language: 'ar',
  });
  expect('SETUP:owner enrolment succeeds', r.status === 201, `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);

  r = await api('POST', '/api/setup', {
    companyNameAr: 'x', companyNameEn: 'x', adminName: 'x', email: 'x@y.z',
    password: 'debug-password-123', branchNameAr: 'x', language: 'ar',
  });
  expect('SETUP:second setup is refused', r.status === 409, `status ${r.status}`);

  // 2. bootstrap + auth
  r = await api('GET', '/api/bootstrap');
  expect('AUTH:bootstrap returns company', r.status === 200 && r.body?.company?.nameEn === 'Test Company');
  const initialBranches = (r.body?.branches || []).length;
  expect('AUTH:initial branch created', initialBranches >= 1, `${initialBranches} branch(es)`);

  r = await api('POST', '/api/login', { email: 'admin@debug.test', password: 'wrong-password' });
  expect('AUTH:wrong password rejected', r.status === 401 || r.status === 403, `status ${r.status}`);

  r = await api('POST', '/api/login', { email: 'admin@debug.test', password: 'debug-password-123' });
  expect('AUTH:login succeeds', r.status === 200, `status ${r.status}`);

  // 3. import preview
  const xlsx = await buildWorkbook();
  r = await api('POST', '/api/imports/preview', {
    filename: 'employees.xlsx', content: xlsx.toString('base64'), calendar: 'gregorian', matchBy: 'identity',
  });
  const preview = r.body;
  expect('IMPORT:preview accepted', r.status === 200, `status ${r.status} ${r.status !== 200 ? JSON.stringify(r.body).slice(0, 200) : ''}`);
  if (r.status === 200) {
    const rows = preview.rows || [];
    expect('IMPORT:rows parsed', rows.length === 6, `${rows.length} rows`);
    const valid = rows.filter(x => !x.errors.length);
    const invalid = rows.filter(x => x.errors.length);
    expect('IMPORT:duplicate identity flagged', invalid.some(x => x.errors.join(' ').match(/duplicate|مكرر/i)), invalid.map(x => x.errors.join(';')).join(' | ').slice(0, 160));
    expect('IMPORT:bad date flagged', invalid.some(x => x.errors.join(' ').match(/date|تاريخ/i)), '');
    expect('IMPORT:missing name flagged', invalid.some(x => x.errors.join(' ').match(/name|اسم/i)), '');
    expect('IMPORT:valid rows counted', valid.length === 3, `${valid.length} valid`);
    expect('IMPORT:branch proposed from name', (preview.proposedBranches || []).some(b => /west branch/i.test(b.sourceName)), `${(preview.proposedBranches || []).length} proposed`);

    // 4. commit
    const committed = await api('POST', `/api/imports/${preview.id}/commit`, {});
    expect('IMPORT:commit succeeds', committed.status === 200, `status ${committed.status} ${JSON.stringify(committed.body).slice(0, 160)}`);
    expect('IMPORT:commit count matches valid rows', committed.body?.committed === 3, `committed ${committed.body?.committed}`);

    // 5. re-import the same file must be blocked
    const again = await api('POST', '/api/imports/preview', {
      filename: 'employees.xlsx', content: xlsx.toString('base64'), calendar: 'gregorian', matchBy: 'identity',
    });
    const already = again.body?.alreadyCommitted;
    const blocked = again.status === 409 || !!already;
    expect('IMPORT:duplicate file replay blocked', blocked, `status ${again.status} alreadyCommitted=${already}`);

    // 6. employees landed
    const list = await api('GET', '/api/employees');
    const emps = list.body || [];
    expect('IMPORT:employees created', emps.length === 3, `${emps.length} employees`);
    const ahmed = emps.find(e => e.nameEn === 'Ahmed Mohammed');
    expect('IMPORT:identity preserved', ahmed?.iqamaNumber === '1234567890', `iqama ${ahmed?.iqamaNumber}`);
    expect('IMPORT:salary stored as halalas', ahmed?.basicSalaryHalala === 500000, `basic ${ahmed?.basicSalaryHalala}`);
    expect('IMPORT:branch resolved to real record', !!ahmed?.branchId && !String(ahmed.branchId).startsWith('import_branch_'), String(ahmed?.branchId).slice(0, 12));

    // 7. edit employee
    if (ahmed) {
      let det = await api('GET', `/api/employees/${ahmed.id}`);
      const rec = det.body;
      const upd = await api('PUT', `/api/employees/${ahmed.id}`, { ...rec, phone: '0555555555', version: rec.version });
      expect('EDIT:field edit succeeds', upd.status === 200, `status ${upd.status} ${JSON.stringify(upd.body).slice(0, 160)}`);
      det = await api('GET', `/api/employees/${ahmed.id}`);
      expect('EDIT:phone persisted', det.body?.phone === '0555555555', `phone ${det.body?.phone}`);
      expect('EDIT:version incremented', det.body?.version > rec.version, `${rec.version} -> ${det.body?.version}`);

      const stale = await api('PUT', `/api/employees/${ahmed.id}`, { ...rec, phone: '0566666666', version: rec.version });
      expect('EDIT:stale version rejected', stale.status === 409, `status ${stale.status}`);

      const history = await api('GET', `/api/employees/${ahmed.id}/history`);
      expect('EDIT:version history kept', history.status === 200 && (history.body || []).length >= 2, `${(history.body || []).length} versions`);

      // 8. duplicate identity on manual create
      const dup = await api('POST', '/api/employees', { nameEn: 'Clone Person', number: 'EMP-999', iqamaNumber: '1234567890' });
      expect('DATA:duplicate identity rejected on create', dup.status === 409, `status ${dup.status}`);

      // 9. delete / restore / purge
      const trashed = await api('POST', '/api/trash', { collection: 'employees', recordId: ahmed.id, reason: 'debug delete' });
      expect('DELETE:move to recycle bin', trashed.status === 201, `status ${trashed.status} ${JSON.stringify(trashed.body).slice(0, 120)}`);
      const afterTrash = await api('GET', '/api/employees');
      expect('DELETE:hidden from active list', !(afterTrash.body || []).some(e => e.id === ahmed.id));
      const trashList = await api('GET', '/api/trash');
      const item = (trashList.body || []).find(t => t.recordId === ahmed.id);
      expect('DELETE:appears in recycle bin', !!item);

      if (item) {
        const restored = await api('POST', `/api/trash/${item.id}/restore`, { reason: 'debug restore' });
        expect('DELETE:restore works', restored.status === 200, `status ${restored.status}`);
        const afterRestore = await api('GET', '/api/employees');
        expect('DELETE:visible again after restore', (afterRestore.body || []).some(e => e.id === ahmed.id));

        // purge requires the exact Arabic phrase
        const re = await api('POST', '/api/trash', { collection: 'employees', recordId: ahmed.id, reason: 'debug purge' });
        const item2 = ((await api('GET', '/api/trash')).body || []).find(t => t.recordId === ahmed.id);
        const badPhrase = await api('POST', `/api/trash/${item2.id}/purge`, { reason: 'x', confirmPhrase: 'delete' });
        expect('DELETE:purge needs exact phrase', badPhrase.status >= 400, `status ${badPhrase.status}`);
        const purged = await api('POST', `/api/trash/${item2.id}/purge`, { reason: 'debug purge', confirmPhrase: 'احذف نهائياً' });
        record('DELETE', 'KNOWN GAP: employee permanent deletion is blocked by history rows', purged.status === 409,
          purged.status === 409
            ? 'confirmed: salary_history / employment_history FKs make every employee unpurgeable (see docs/hr-system-checklist.md, Defect 2)'
            : `unexpected status ${purged.status} — the gap may have been fixed; update the checklist`);
      }
    }

    // 10. export + audit
    const csvRes = await api('GET', '/api/reports/employees.csv');
    expect('REPORT:employees CSV export', csvRes.status === 200, `status ${csvRes.status}`);

    const audit = await api('GET', '/api/audit');
    const actions = new Set((Array.isArray(audit.body) ? audit.body : []).map(a => a.action));
    expect('AUDIT:import committed recorded', actions.has('import.committed'));
    expect('AUDIT:employee update recorded', (Array.isArray(audit.body) ? audit.body : []).some(a => a.action === 'update' && a.entity === 'employees'));
    expect('AUDIT:trash actions recorded', [...actions].some(a => /trash/.test(a)), [...actions].filter(a => /trash/.test(a)).join(','));

    // 11. viewer role cannot write
    const viewer = await api('POST', '/api/users', {
      email: 'viewer@debug.test', name: 'Viewer', role: 'viewer', password: 'viewer-password-123',
      permissions: { salary: false, identity: false, bank: false, medical: false, attachments: false, reports: false, exports: false, print: false },
      branches: [], modules: [],
    });
    if (viewer.status === 201) {
      const adminCookie = cookie;
      cookie = '';
      const login = await api('POST', '/api/login', { email: 'viewer@debug.test', password: 'viewer-password-123' });
      if (login.status === 200) {
        const attempts = await api('POST', '/api/employees', { nameEn: 'Viewer Made This', number: 'EMP-777' });
        expect('PERMISSIONS:viewer write blocked', attempts.status === 403, `status ${attempts.status}`);
        const read = await api('GET', '/api/employees');
        expect('PERMISSIONS:viewer can read directory', read.status === 200, `status ${read.status}`);
      } else {
        expect('PERMISSIONS:viewer login', false, `status ${login.status}`);
      }
      cookie = adminCookie;
    } else {
      expect('PERMISSIONS:viewer account creation', false, `status ${viewer.status} ${JSON.stringify(viewer.body).slice(0, 160)}`);
    }
  }
} catch (error) {
  record('HARNESS', 'unexpected exception', false, error.stack?.split('\n').slice(0, 3).join(' | '));
} finally {
  server.kill();
  const pass = results.filter(r => r.ok).length;
  const fail = results.length - pass;
  console.log(`\n================ SUMMARY: ${pass} passed, ${fail} failed ================`);
  if (fail) {
    console.log('\nFAILURES:');
    for (const f of results.filter(r => !r.ok)) console.log(`  [${f.area}] ${f.name} — ${f.detail}`);
  }
  if (serverLog.trim().split('\n').some(l => /Request failed|Error/.test(l))) {
    console.log('\n-- server log lines with errors --');
    console.log(serverLog.split('\n').filter(l => /Request failed|Error|at /.test(l)).slice(0, 20).join('\n'));
  }
  process.exitCode = fail ? 1 : 0;
}
