// End-to-end debug of applying the commencement form in both modes.
// Runs against a throwaway database; never touches live data.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const PORT = 4413;
const BASE = `http://127.0.0.1:${PORT}`;
const DIR = 'test-output/debug-form';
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
  return { status: res.status, body: json, text };
}

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR + '/storage', { recursive: true });

const env = {
  ...process.env, HOST: '127.0.0.1', PORT: String(PORT),
  DATABASE_PATH: `${DIR}/form.sqlite`, STORAGE_PATH: `${DIR}/storage`, KEY_PATH: `${DIR}/storage.key`,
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

const newHire = {
  commencement_type: 'new', employee_name: 'موظف جديد تجريبي', identity_number: '1234567890',
  job_title: 'عامل', employee_number: 'EMP-9001', commencement_date: '2026-11-11',
  phone: '0500000000', email: 'new@example.invalid',
  national_address: 'عنوان تجريبي', bank_account: 'SA0380000000608010167519',
};

try {
  await api('POST', '/api/setup', {
    companyNameAr: 'شركة الاختبار', companyNameEn: 'Test Company', adminName: 'Debug Admin',
    email: 'admin@debug.test', password: 'debug-password-123',
    branchNameAr: 'الفرع الرئيسي', branchNameEn: 'Main Branch', language: 'ar',
  });
  const templates = (await api('GET', '/api/bootstrap')).body.templates;
  const template = templates.find(t => t.builtinKey === 'abu_mahal.work_commencement');
  expect('FORM:commencement form present', !!template, `templates: ${templates.map(t => t.builtinKey).join(', ')}`);

  // ---- new hire: blank form, no employee exists ----
  expect('NEW:register starts empty', (await api('GET', '/api/employees')).body.length === 0);

  let r = await api('POST', `/api/templates/${template.id}/preview`, { inputs: newHire });
  expect('NEW:blank form previews with no employee selected', r.status === 200, `status ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
  if (r.status === 200) {
    expect('NEW:no missing values', (r.body.missing || []).length === 0, JSON.stringify(r.body.missing));
    expect('NEW:typed name on the form', r.body.content.includes('موظف جديد تجريبي'));
    expect('NEW:typed identity on the form', r.body.content.includes('1234567890'));
    expect('NEW:preview creates nothing', (await api('GET', '/api/employees')).body.length === 0);
  }

  r = await api('POST', `/api/templates/${template.id}/issue`, { inputs: newHire, version: template.version });
  expect('NEW:issue blocked before approval', r.status === 409, `status ${r.status}`);

  await api('POST', `/api/templates/${template.id}/approve`, { reason: 'Approved for test' });
  const approved = (await api('GET', `/api/templates/${template.id}`)).body;

  r = await api('POST', `/api/templates/${template.id}/issue`, { inputs: newHire, version: approved.version });
  expect('NEW:issue succeeds', r.status === 201, `status ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
  const document = r.body;

  let employees = (await api('GET', '/api/employees')).body;
  expect('NEW:employee created from the form', employees.length === 1, `${employees.length}`);
  const hired = employees[0];
  expect('NEW:name stored', hired?.nameAr === 'موظف جديد تجريبي', hired?.nameAr);
  expect('NEW:identity stored', hired?.iqamaNumber === '1234567890', hired?.iqamaNumber);
  expect('NEW:employee number stored', hired?.number === 'EMP-9001', hired?.number);
  expect('NEW:joining date stored', hired?.joinDate === '2026-11-11', hired?.joinDate);
  expect('NEW:phone stored', hired?.phone === '0500000000', hired?.phone);
  expect('NEW:document linked to the new employee', document?.employeeId === hired?.id);

  // duplicate identity must be refused and pointed at the return flow
  r = await api('POST', `/api/templates/${template.id}/issue`, { inputs: { ...newHire, employee_name: 'شخص آخر' }, version: approved.version });
  expect('NEW:duplicate identity refused', r.status === 409 && /vacation|العودة/.test(JSON.stringify(r.body)), `status ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
  expect('NEW:no second employee created', (await api('GET', '/api/employees')).body.length === 1);

  // missing required identity
  r = await api('POST', `/api/templates/${template.id}/issue`, { inputs: { ...newHire, identity_number: '' }, version: approved.version });
  expect('NEW:missing identity refused', r.status === 400 || r.status === 409, `status ${r.status}`);

  // ---- returning from vacation: pick an existing employee ----
  const branches = (await api('GET', '/api/bootstrap')).body.branches;
  const returning = (await api('POST', '/api/employees', { nameAr: 'عائد من إجازة', iqamaNumber: '2345678901', branchId: branches[0].id, joinDate: '2024-01-01' })).body;
  const vacationInputs = { ...newHire, commencement_type: 'vacation', employee_name: returning.nameAr, identity_number: returning.iqamaNumber };
  r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: returning.id, inputs: vacationInputs, version: approved.version });
  expect('RETURN:issue for an existing employee', r.status === 201, `status ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
  expect('RETURN:document linked to that employee', r.body?.employeeId === returning.id);
  expect('RETURN:no extra employee created', (await api('GET', '/api/employees')).body.length === 2);

  // ---- rendering ----
  const html = await api('GET', `/api/issued/${document.id}/html`);
  expect('RENDER:html served', html.status === 200, `status ${html.status}`);
  expect('RENDER:corporate header', html.text.includes('ABU MAHAL FAST FOOD . CO') && html.text.includes('شركة أبو مهل للوجبات السريعة'));
  expect('RENDER:corporate footer', html.text.includes('C.R5855348496') && html.text.includes('E-mail : info@abumahal.com'));
  expect('RENDER:bilingual rows', html.text.includes('Employee Name') && html.text.includes('اسم الموظف'));
  expect('RENDER:new hire details printed', html.text.includes('موظف جديد تجريبي') && html.text.includes('1234567890'));

  const pdf = await fetch(BASE + `/api/issued/${document.id}/pdf`, { headers: { Cookie: cookie } });
  const bytes = Buffer.from(await pdf.arrayBuffer());
  expect('RENDER:pdf generated', pdf.status === 200 && bytes.subarray(0, 5).toString() === '%PDF-', `status ${pdf.status} ${bytes.length} bytes`);

  // ---- advance form: belongs to a chosen employee, never creates one ----
  const advance = (await api('GET', '/api/bootstrap')).body.templates.find(t => t.builtinKey === 'abu_mahal.advance_request');
  expect('ADVANCE:form installed', !!advance, advance?.builtinKey);
  if (advance) {
    const advanceInputs = {
      employee_name: returning.nameAr, identity_number: returning.iqamaNumber, job_title: 'عامل',
      department: 'التشغيل', request_date: '2026-11-13',
      amount_text: '5,000 ريال (خمسة آلاف ريال سعودي)', reason: 'ظروف عائلية', repayment_plan: 'خصم شهري 500 ريال',
    };
    let a = await api('POST', `/api/templates/${advance.id}/preview`, { inputs: advanceInputs });
    expect('ADVANCE:previews', a.status === 200 && (a.body.missing || []).length === 0, `status ${a.status} ${JSON.stringify(a.body.missing || [])}`);

    // approve first: the wording gate is checked before the employee guard
    if (advance.status !== 'approved') await api('POST', `/api/templates/${advance.id}/approve`, { reason: 'Approved for test' });
    const advanceApproved = (await api('GET', `/api/templates/${advance.id}`)).body;

    const beforeCount = (await api('GET', '/api/employees')).body.length;
    a = await api('POST', `/api/templates/${advance.id}/issue`, { inputs: advanceInputs, version: advanceApproved.version });
    expect('ADVANCE:cannot be issued without choosing an employee', a.status === 400, `status ${a.status} ${JSON.stringify(a.body).slice(0, 120)}`);
    expect('ADVANCE:no employee created by the attempt', (await api('GET', '/api/employees')).body.length === beforeCount);

    a = await api('POST', `/api/templates/${advance.id}/issue`, { employeeId: returning.id, inputs: advanceInputs, version: advanceApproved.version });
    expect('ADVANCE:issues for the chosen employee', a.status === 201, `status ${a.status} ${JSON.stringify(a.body).slice(0, 120)}`);
    expect('ADVANCE:linked to that employee', a.body?.employeeId === returning.id);
  }

  // ---- permissions ----
  const adminCookie = cookie;
  await api('POST', '/api/users', {
    email: 'viewer@debug.test', name: 'Viewer', role: 'viewer', password: 'viewer-password-123',
    permissions: { salary: false, identity: false, bank: false, medical: false, attachments: false, reports: false, exports: false, print: false },
    branches: [], modules: [],
  });
  cookie = '';
  await api('POST', '/api/login', { email: 'viewer@debug.test', password: 'viewer-password-123' });
  r = await api('POST', `/api/templates/${template.id}/issue`, { inputs: { ...newHire, identity_number: '9999999999' }, version: approved.version });
  expect('PERMISSIONS:viewer cannot issue', r.status === 403, `status ${r.status}`);
  r = await api('POST', `/api/templates/${template.id}/preview`, { inputs: newHire });
  expect('PERMISSIONS:viewer cannot preview restricted fields', r.status === 403, `status ${r.status}`);
  cookie = adminCookie;

  r = await api('GET', '/api/bootstrap');
  expect('PAGE:documents listed', (r.body.issued || []).length === 3, `${(r.body.issued || []).length}`);
} catch (error) {
  record('HARNESS', 'unexpected exception', false, error.stack?.split('\n').slice(0, 3).join(' | '));
} finally {
  server.kill();
  const pass = results.filter(x => x.ok).length;
  const fail = results.length - pass;
  console.log(`\n================ ${pass} passed, ${fail} failed ================`);
  for (const f of results.filter(x => !x.ok)) console.log(`  FAIL [${f.area}] ${f.name} — ${f.detail}`);
  const errors = log.split('\n').filter(l => /Request failed|Error:/.test(l));
  if (errors.length) console.log('\nserver errors:\n' + errors.slice(0, 8).join('\n'));
  process.exitCode = 0;
}
