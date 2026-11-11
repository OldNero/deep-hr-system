// End-to-end debug of applying the single company form.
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
  return { status: res.status, body: json, text, headers: res.headers };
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

try {
  await api('POST', '/api/setup', {
    companyNameAr: 'شركة الاختبار', companyNameEn: 'Test Company', adminName: 'Debug Admin',
    email: 'admin@debug.test', password: 'debug-password-123',
    branchNameAr: 'الفرع الرئيسي', branchNameEn: 'Main Branch', language: 'ar',
  });

  const branches = (await api('GET', '/api/bootstrap')).body.branches;
  // Deliberately sparse: no employee number, phone or e-mail, like most of the
  // imported register. The form must still be usable.
  const created = await api('POST', '/api/employees', {
    nameAr: 'موظف تجريبي', nameEn: 'Test Employee', iqamaNumber: '1234567890',
    branchId: branches[0].id, joinDate: '2026-11-11', jobTitle: 'عامل',
  });
  expect('EMPLOYEE:created without number/phone/email', created.status === 201, `status ${created.status}`);
  const employee = created.body;
  expect('EMPLOYEE:number really absent', !employee.number, `number ${employee.number}`);
  expect('EMPLOYEE:phone really absent', !employee.phone, `phone ${employee.phone}`);

  const templates = (await api('GET', '/api/bootstrap')).body.templates;
  expect('FORM:exactly one template', templates.length === 1, `${templates.length}`);
  const template = templates[0];
  expect('FORM:is the commencement form', template?.builtinKey === 'abu_mahal.work_commencement', template?.builtinKey);
  expect('FORM:starts as a draft needing review', template.status === 'draft' && template.requiresReview === true, `status ${template.status}`);

  const inputs = { national_address: 'عنوان تجريبي', bank_account: 'SA0380000000608010167519', commencement_type: 'new', commencement_date: '2026-11-11' };

  // preview
  let r = await api('POST', `/api/templates/${template.id}/preview`, { employeeId: employee.id, inputs });
  expect('PREVIEW:succeeds', r.status === 200, `status ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
  if (r.status === 200) {
    const preview = r.body;
    expect('PREVIEW:no missing variables for a sparse employee', (preview.missing || []).length === 0, JSON.stringify(preview.missing));
    expect('PREVIEW:employee name filled', preview.content.includes('موظف تجريبي'));
    expect('PREVIEW:identity filled', preview.content.includes('1234567890'));
    expect('PREVIEW:commencement date filled', preview.content.includes('2026-11-11'));
    expect('PREVIEW:absent phone leaves a blank cell, not a placeholder',
      !preview.content.includes('⟦') && /\| الرقم الوظيفي \|  \|/.test(preview.content), 'blank cells');
    expect('PREVIEW:national address filled', preview.content.includes('عنوان تجريبي'));
    expect('PREVIEW:commencement type shown as a label, not a raw value',
      !/\|\s*new\s*\|/.test(preview.content) && preview.content.includes('تعيين جديد'), 'dropdown formatting');
    expect('PREVIEW:bank permission required', (preview.requiredPermissions || []).includes('bank'), JSON.stringify(preview.requiredPermissions));
  }

  // identity stays mandatory: a record with no identity number cannot be issued
  const anon = await api('POST', '/api/employees', { nameAr: 'موظف بلا هوية', branchId: branches[0].id });
  const anonPreview = await api('POST', `/api/templates/${template.id}/preview`, { employeeId: anon.body.id, inputs });
  expect('PREVIEW:an employee without an identity number is refused',
    anonPreview.status === 200 && (anonPreview.body.missing || []).includes('employee.iqama_number'),
    `missing ${JSON.stringify(anonPreview.body.missing)}`);

  // issue while still a draft
  r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: employee.id, inputs, version: template.version });
  expect('ISSUE:blocked before wording approval', r.status === 409, `status ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);

  // approve the wording
  r = await api('POST', `/api/templates/${template.id}/approve`, { reason: 'Approved after review' });
  expect('APPROVE:succeeds', r.status === 200, `status ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);

  // issue for real
  const approved = (await api('GET', `/api/templates/${template.id}`)).body;
  r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: employee.id, inputs, version: approved.version });
  expect('ISSUE:succeeds after approval', r.status === 201, `status ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
  const document = r.body;
  if (r.status === 201) {
    expect('ISSUE:reference created', /^AM-\d{8}-[A-Z0-9]{8}$/.test(document.reference || ''), document.reference);
    expect('ISSUE:content frozen', typeof document.content === 'string' && document.content.includes('موظف تجريبي'));
    expect('ISSUE:snapshot keeps the employee', document.snapshot?.employee?.id === employee.id);
    expect('ISSUE:letterhead frozen', document.sourceLetterhead?.commercialRegistration === '5855348496');

    // rendering
    const html = await api('GET', `/api/issued/${document.id}/html`);
    expect('RENDER:html served', html.status === 200, `status ${html.status}`);
    expect('RENDER:corporate header', html.text.includes('ABU MAHAL FAST FOOD . CO') && html.text.includes('شركة أبو مهل للوجبات السريعة'));
    expect('RENDER:corporate footer', html.text.includes('C.R5855348496') && html.text.includes('E-mail : info@abumahal.com'));
    expect('RENDER:bilingual rows', html.text.includes('Employee Name') && html.text.includes('اسم الموظف'));
    expect('RENDER:values present', html.text.includes('موظف تجريبي') && html.text.includes('1234567890'));
    expect('RENDER:no app branding', !html.text.includes('Deep HR'));

    const pdf = await fetch(BASE + `/api/issued/${document.id}/pdf`, { headers: { Cookie: cookie } });
    const bytes = Buffer.from(await pdf.arrayBuffer());
    expect('RENDER:pdf generated', pdf.status === 200 && bytes.subarray(0, 5).toString() === '%PDF-', `status ${pdf.status} ${bytes.length} bytes`);
  }

  // the issued list the page shows
  r = await api('GET', '/api/bootstrap');
  expect('PAGE:issued document listed', (r.body.issued || []).length === 1, `${(r.body.issued || []).length}`);
  expect('PAGE:one template only', (r.body.templates || []).length === 1);

  // ---- negative cases ----
  const approvedTemplate = (await api('GET', `/api/templates/${template.id}`)).body;

  r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: employee.id, inputs: { national_address: 'x' }, version: approvedTemplate.version });
  expect('NEGATIVE:missing required dropdown refused', r.status === 400 || r.status === 409, `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);

  r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: employee.id, inputs, version: approvedTemplate.version + 99 });
  expect('NEGATIVE:stale template version refused', r.status === 409, `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);

  r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: 'missing', inputs, version: approvedTemplate.version });
  expect('NEGATIVE:unknown employee refused', r.status === 404, `status ${r.status}`);

  // ---- permissions: a viewer must not be able to issue documents ----
  const adminCookie = cookie;
  const viewer = await api('POST', '/api/users', {
    email: 'viewer@debug.test', name: 'Viewer', role: 'viewer', password: 'viewer-password-123',
    permissions: { salary: false, identity: false, bank: false, medical: false, attachments: false, reports: false, exports: false, print: false },
    branches: [], modules: [],
  });
  expect('PERMISSIONS:viewer account created', viewer.status === 201, `status ${viewer.status}`);
  if (viewer.status === 201) {
    cookie = '';
    const login = await api('POST', '/api/login', { email: 'viewer@debug.test', password: 'viewer-password-123' });
    expect('PERMISSIONS:viewer login', login.status === 200, `status ${login.status}`);

    r = await api('POST', `/api/templates/${template.id}/preview`, { employeeId: employee.id, inputs });
    // The form carries a bank-classified input, so a viewer without the bank
    // grant must be refused rather than shown the account number.
    record('PERMISSIONS', 'viewer without the bank grant cannot preview the form',
      r.status === 403 && /restricted inputs/.test(JSON.stringify(r.body)),
      `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);

    r = await api('POST', `/api/templates/${template.id}/issue`, { employeeId: employee.id, inputs, version: approvedTemplate.version });
    record('PERMISSIONS', 'viewer cannot issue a document', r.status === 403, `status ${r.status} ${r.status !== 403 ? JSON.stringify(r.body).slice(0, 120) + ' — viewer wrote a document' : ''}`);

    r = await api('GET', `/api/issued/${document.id}/html`);
    record('PERMISSIONS', 'viewer without print/identity may not read the document', r.status === 403, `status ${r.status}`);

    cookie = adminCookie;
  }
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
