import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { canModule, canWrite, fail } from './security.mjs';
import { getSetting } from './db.mjs';
import { buildInspectionDocx, inspectionReportModel, inspectionReportName, renderHandoverHtml, renderInspectionHtml } from './inspection-report.mjs';

export const inspectionDefinition = JSON.parse(readFileSync(new URL('./inspection-definition.json', import.meta.url), 'utf8'));
const ACTION_STATUSES = new Set(['open', 'in_progress', 'resolved', 'verified_closed']);
const initializedDatabases = new WeakSet();

export function inspectionDefinitionVersion(definition = inspectionDefinition) {
  const hash = createHash('sha256').update(JSON.stringify(definition)).digest('hex').slice(0, 12);
  return `${definition.version || 1}-${hash}`;
}

export function initInspections(db) {
  if (initializedDatabases.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS inspection_visits(
      id TEXT PRIMARY KEY,
      source_key TEXT,
      branch_id TEXT NOT NULL REFERENCES branches(id),
      inspector_name TEXT NOT NULL,
      inspector_user_id TEXT,
      inspector_email TEXT NOT NULL DEFAULT '',
      branch_manager_name TEXT NOT NULL,
      inspection_date TEXT NOT NULL,
      inspection_time TEXT NOT NULL DEFAULT '',
      inspected_at TEXT NOT NULL,
      answers TEXT NOT NULL CHECK(json_valid(answers)),
      summary TEXT NOT NULL CHECK(json_valid(summary)),
      definition_version TEXT,
      definition_snapshot TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS inspection_visits_branch_date ON inspection_visits(branch_id,inspected_at DESC);
    CREATE TABLE IF NOT EXISTS inspection_actions(
      id TEXT PRIMARY KEY,
      visit_id TEXT NOT NULL REFERENCES inspection_visits(id),
      branch_id TEXT NOT NULL REFERENCES branches(id),
      section_id TEXT NOT NULL,
      section_title TEXT NOT NULL,
      question_id TEXT NOT NULL,
      question_text TEXT NOT NULL,
      inspector_name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      owner_user_id TEXT,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved','verified_closed')),
      notes TEXT NOT NULL DEFAULT '',
      resolution_notes TEXT NOT NULL DEFAULT '',
      evidence_url TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      closed_at TEXT,
      closed_by TEXT
    );
    CREATE INDEX IF NOT EXISTS inspection_actions_branch_status ON inspection_actions(branch_id,status,due_date);
    CREATE INDEX IF NOT EXISTS inspection_actions_visit ON inspection_actions(visit_id);
  `);
  const columns = db.prepare('PRAGMA table_info(inspection_visits)').all().map(column => column.name);
  if (!columns.includes('definition_version')) db.exec('ALTER TABLE inspection_visits ADD COLUMN definition_version TEXT');
  if (!columns.includes('definition_snapshot')) db.exec('ALTER TABLE inspection_visits ADD COLUMN definition_snapshot TEXT');
  if (!columns.includes('source_key')) db.exec('ALTER TABLE inspection_visits ADD COLUMN source_key TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS inspection_visits_source_key ON inspection_visits(source_key) WHERE source_key IS NOT NULL');
  db.prepare('UPDATE inspection_visits SET definition_version=COALESCE(definition_version,?), definition_snapshot=COALESCE(definition_snapshot,?)')
    .run(inspectionDefinitionVersion(), JSON.stringify(inspectionDefinition));
  initializedDatabases.add(db);
}

function json(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}
function text(value, label, max = 200, required = true) {
  const result = String(value ?? '').trim();
  if (required && !result) fail(`${label} مطلوب / ${label} is required`, 400);
  if (result.length > max) fail(`${label}: الحد الأقصى ${max} أحرف / maximum ${max} characters`, 400);
  return result;
}
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function validTime(value) {
  return !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value));
}
function addDays(date, days) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}
function inspectedAtValue(body, inspectionDate, inspectionTime) {
  const supplied = body.inspectedAt || body.inspected_at;
  if (supplied) {
    const parsed = new Date(supplied);
    if (Number.isNaN(parsed.getTime())) fail('Inspection timestamp is invalid / تاريخ التفتيش غير صالح', 400);
    return parsed.toISOString();
  }
  // DeepHR operations use Riyadh time; the offset is fixed because Riyadh has no DST.
  const parsed = new Date(`${inspectionDate}T${inspectionTime || '00:00'}:00+03:00`);
  if (Number.isNaN(parsed.getTime())) fail('Inspection timestamp is invalid / تاريخ التفتيش غير صالح', 400);
  return parsed.toISOString();
}
function normalizeYesNo(value) {
  if (value === true || value === 1) return 'yes';
  if (value === false || value === 0) return 'no';
  const normalized = String(value ?? '').trim().toLowerCase();
  if (['yes', 'نعم', 'مطبق', 'سليم', 'مكتمل', 'ممتاز', 'true', '1'].includes(normalized)) return 'yes';
  if (['no', 'لا', 'غير مطبق', 'غير سليم', 'غير مكتمل', 'false', '0'].includes(normalized)) return 'no';
  if (['na', 'n/a', 'not applicable', 'غير منطبق', 'لا ينطبق'].includes(normalized)) return 'na';
  return '';
}
function allItems(definition = inspectionDefinition) {
  return definition.sections.flatMap(section => section.items.map(item => ({ ...item, sectionId: section.id, sectionTitle: section.title })));
}
function normalizeAnswers(input, definition = inspectionDefinition, { allowUnanswered = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('answers must be an object / يلزم إرسال الإجابات ككائن', 400);
  const items = allItems(definition), allowed = new Set(items.map(item => item.id));
  for (const key of Object.keys(input)) if (!allowed.has(key)) fail(`إجابة تفتيش غير معروفة: ${key} / Unknown inspection answer: ${key}`, 400);
  const answers = {};
  for (const item of items) {
    if (item.type === 'yes_no') {
      const answer = normalizeYesNo(input[item.id]);
      if (!answer) {
        const blank = input[item.id] === undefined || input[item.id] === null || String(input[item.id]).trim() === '';
        if (allowUnanswered && blank) {
          answers[item.id] = '';
          continue;
        }
        fail(`أجب عن البند ${item.id} / Answer required for ${item.id}`, 400);
      }
      answers[item.id] = answer;
    } else {
      answers[item.id] = text(input[item.id], item.id, item.type === 'notes' ? 5000 : 1000, false);
    }
  }
  return answers;
}
function calculateSummary(answers, definition = inspectionDefinition) {
  const summary = { compliant: 0, nonCompliant: 0, na: 0, unanswered: 0, evaluated: 0, complianceRate: 0 };
  for (const item of allItems(definition).filter(item => item.type === 'yes_no')) {
    const answer = answers[item.id];
    if (answer === 'yes') summary.compliant += 1;
    else if (answer === 'no') summary.nonCompliant += 1;
    else if (answer === 'na') summary.na += 1;
    else summary.unanswered += 1;
  }
  summary.evaluated = summary.compliant + summary.nonCompliant;
  summary.positive = summary.compliant;
  summary.negative = summary.nonCompliant;
  summary.complianceRate = summary.evaluated ? Math.round(summary.compliant / summary.evaluated * 10000) / 100 : 0;
  return summary;
}
function sectionNotes(answers, sectionId, definition = inspectionDefinition) {
  const section = definition.sections.find(item => item.id === sectionId);
  const notes = section?.items.find(item => item.type === 'notes');
  return notes ? answers[notes.id] || '' : '';
}
function assertModule(user) {
  if (user?.role === 'employee' || !canModule(user, 'inspections')) fail('Inspection module access denied / صلاحية التفتيش غير مصرح بها', 403);
}
function assertWrite(user) {
  if (!canWrite(user)) fail('Inspection write access required / صلاحية كتابة التفتيش غير مصرح بها', 403);
}
function assertBranch(db, user, branchId) {
  if (!branchId || !db.prepare('SELECT id FROM branches WHERE id=?').get(branchId)) fail('Branch not found / الفرع غير موجود', 404);
  if (user.role !== 'administrator' && (user.branches || []).length && !(user.branches || []).includes(branchId)) fail('Branch access denied / الفرع غير مصرح', 403);
}
function branchScope(user, alias = 'v') {
  const branches = user.role === 'administrator' ? [] : user.branches || [];
  return branches.length ? { sql: ` AND ${alias}.branch_id IN (${branches.map(() => '?').join(',')})`, params: branches } : { sql: '', params: [] };
}
function branchNames(row) {
  const branch = json(row.branch_data, {}) || {};
  const ar = branch.nameAr || branch.name || '';
  const en = branch.nameEn || ar;
  return { branchNameAr: ar, branchNameEn: en, branchName: ar || en };
}
function visitFromRow(row, { includeDefinition = false } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    sourceKey: row.source_key || null,
    branchId: row.branch_id,
    ...branchNames(row),
    inspectorName: row.inspector_name,
    inspectorUserId: row.inspector_user_id,
    inspectorEmail: row.inspector_email,
    branchManagerName: row.branch_manager_name,
    inspectionDate: row.inspection_date,
    inspectionTime: row.inspection_time,
    inspectedAt: row.inspected_at,
    answers: json(row.answers, {}),
    summary: json(row.summary, {}),
    definitionVersion: row.definition_version || inspectionDefinitionVersion(),
    ...(includeDefinition ? { definitionSnapshot: json(row.definition_snapshot, inspectionDefinition) } : {}),
    createdBy: row.created_by,
    createdAt: row.created_at,
    actionCount: Number(row.action_count || 0),
    openActionCount: Number(row.open_action_count || 0),
  };
}
function actionFromRow(row) {
  if (!row) return null;
  const branch = json(row.branch_data, {}) || {};
  return {
    id: row.id,
    visitId: row.visit_id,
    branchId: row.branch_id,
    branchNameAr: row.branch_name_ar || branch.nameAr || branch.name || '',
    branchNameEn: row.branch_name_en || branch.nameEn || branch.nameAr || branch.name || '',
    sectionId: row.section_id,
    sectionTitle: row.section_title,
    questionId: row.question_id,
    questionText: row.question_text,
    inspectorName: row.inspector_name,
    inspectorEmail: row.inspector_email || '',
    ownerName: row.owner_name,
    ownerUserId: row.owner_user_id,
    dueDate: row.due_date,
    status: row.status,
    notes: row.notes,
    resolutionNotes: row.resolution_notes,
    evidenceUrl: row.evidence_url,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at,
    closedBy: row.closed_by,
    inspectionDate: row.inspection_date,
  };
}
const VISIT_SELECT = `SELECT v.*,b.data AS branch_data,
  (SELECT count(*) FROM inspection_actions a WHERE a.visit_id=v.id) AS action_count,
  (SELECT count(*) FROM inspection_actions a WHERE a.visit_id=v.id AND a.status<>'verified_closed') AS open_action_count
  FROM inspection_visits v JOIN branches b ON b.id=v.branch_id`;
const ACTION_SELECT = `SELECT a.*,v.inspection_date,v.inspector_email,b.data AS branch_data
  FROM inspection_actions a JOIN inspection_visits v ON v.id=a.visit_id JOIN branches b ON b.id=a.branch_id`;
function visitRow(db, id) { return db.prepare(`${VISIT_SELECT} WHERE v.id=?`).get(id); }
function actionRow(db, id) {
  return db.prepare(`${ACTION_SELECT} WHERE a.id=?`).get(id) || null;
}
function getVisit(db, id, { includeDefinition = false } = {}) {
  const visit = visitFromRow(visitRow(db, id), { includeDefinition });
  if (!visit) fail('Inspection not found / الزيارة غير موجودة', 404);
  visit.actions = db.prepare(`${ACTION_SELECT} WHERE a.visit_id=? ORDER BY a.created_at,a.id`).all(id).map(actionFromRow);
  return visit;
}
function listVisits(db, user, branchId = '') {
  if (branchId) assertBranch(db, user, branchId);
  const scope = branchScope(user);
  const params = [];
  let where = '';
  if (branchId) { where += ' AND v.branch_id=?'; params.push(branchId); }
  params.push(...scope.params);
  const rows = db.prepare(`${VISIT_SELECT} WHERE 1=1${where}${scope.sql} ORDER BY v.inspected_at DESC,v.id LIMIT 500`).all(...params);
  return rows.map(visitFromRow);
}
function listActions(db, user, { branchId = '', visitId = '', openOnly = false } = {}) {
  if (branchId) assertBranch(db, user, branchId);
  const scope = branchScope(user, 'a'), params = [], clauses = ['1=1'];
  if (branchId) { clauses.push('a.branch_id=?'); params.push(branchId); }
  if (visitId) { clauses.push('a.visit_id=?'); params.push(visitId); }
  if (openOnly) clauses.push("a.status IN ('open','in_progress','resolved')");
  params.push(...scope.params);
  const rows = db.prepare(`${ACTION_SELECT} WHERE ${clauses.join(' AND ')}${scope.sql} ORDER BY a.due_date,a.created_at,a.id LIMIT 1000`).all(...params);
  return rows.map(actionFromRow);
}
function lastVisit(db, user, branchId) {
  if (branchId) assertBranch(db, user, branchId);
  const scope = branchScope(user), params = [];
  let where = '';
  if (branchId) { where = ' AND v.branch_id=?'; params.push(branchId); }
  params.push(...scope.params);
  const row = db.prepare(`${VISIT_SELECT} WHERE 1=1${where}${scope.sql} ORDER BY v.inspected_at DESC,v.id LIMIT 1`).get(...params);
  return visitFromRow(row);
}
function createVisit(db, user, body, now, audit, { ingestion = false, sourceKey = null } = {}) {
  assertWrite(user);
  if (sourceKey) {
    const key = text(sourceKey, 'Source key', 300);
    const existing = db.prepare('SELECT id FROM inspection_visits WHERE source_key=?').get(key);
    if (existing) return { status: 200, data: getVisit(db, existing.id), duplicate: true };
  }
  const branchId = text(body.branchId || body.branch_id, 'Branch');
  assertBranch(db, user, branchId);
  const inspectorName = text(body.inspectorName || body.inspector_name || user.name, 'Inspector');
  const inspectorUserId = ingestion ? body.inspectorUserId || null : user.id;
  const inspectorEmail = ingestion ? body.inspectorEmail || user.email || '' : user.email || '';
  const ownerUserId = ingestion ? inspectorUserId : user.id;
  const branchManagerName = text(body.branchManagerName || body.branch_manager_name, 'Branch manager');
  const inspectionDate = text(body.inspectionDate || body.inspection_date, 'Inspection date', 10);
  if (!validDate(inspectionDate)) fail('Inspection date must use YYYY-MM-DD / استخدم تاريخاً بصيغة YYYY-MM-DD', 400);
  const inspectionTime = text(body.inspectionTime || body.inspection_time || '', 'Inspection time', 5, false);
  if (!validTime(inspectionTime)) fail('Inspection time must use HH:mm / استخدم وقتاً بصيغة HH:mm', 400);
  const answers = normalizeAnswers(body.answers, inspectionDefinition, { allowUnanswered: ingestion }), summary = calculateSummary(answers, inspectionDefinition);
  const id = randomUUID(), createdAt = now.toISOString(), inspectedAt = inspectedAtValue(body, inspectionDate, inspectionTime), dueDate = addDays(inspectionDate, 7);
  const definitionVersion = inspectionDefinitionVersion(), definitionSnapshot = JSON.stringify(inspectionDefinition);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`INSERT INTO inspection_visits(id,source_key,branch_id,inspector_name,inspector_user_id,inspector_email,branch_manager_name,inspection_date,inspection_time,inspected_at,answers,summary,definition_version,definition_snapshot,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, sourceKey || null, branchId, inspectorName, inspectorUserId, inspectorEmail, branchManagerName, inspectionDate, inspectionTime, inspectedAt, JSON.stringify(answers), JSON.stringify(summary), definitionVersion, definitionSnapshot, user.id, createdAt);
    for (const item of allItems(inspectionDefinition).filter(item => item.type === 'yes_no' && answers[item.id] === 'no')) {
      db.prepare(`INSERT INTO inspection_actions(id,visit_id,branch_id,section_id,section_title,question_id,question_text,inspector_name,owner_name,owner_user_id,due_date,status,notes,resolution_notes,evidence_url,version,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(randomUUID(), id, branchId, item.sectionId, item.sectionTitle, item.id, item.text, inspectorName, inspectorName, ownerUserId, dueDate, 'open', sectionNotes(answers, item.sectionId), '', '', 1, createdAt, createdAt);
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  audit({ action: 'inspection.created', entity: 'inspections', recordId: id, details: { branchId, summary, definitionVersion } });
  return { status: 201, data: getVisit(db, id) };
}
function updateAction(db, user, visitId, actionId, body, now, audit) {
  assertWrite(user);
  const visit = getVisit(db, visitId);
  assertBranch(db, user, visit.branchId);
  const existing = actionRow(db, actionId);
  if (!existing || existing.visit_id !== visitId) fail('Corrective action not found / الإجراء غير موجود', 404);
  if (Number(body.version) !== Number(existing.version)) fail('Record changed; refresh and retry / السجل تغير، أعد تحميله', 409);
  const ownerName = body.ownerName === undefined ? existing.owner_name : text(body.ownerName, 'Owner');
  const dueDate = body.dueDate === undefined ? existing.due_date : text(body.dueDate, 'Due date', 10);
  if (!validDate(dueDate)) fail('Due date must use YYYY-MM-DD / استخدم تاريخاً بصيغة YYYY-MM-DD', 400);
  const status = body.status === undefined ? existing.status : String(body.status);
  if (!ACTION_STATUSES.has(status)) fail('Invalid corrective action status / حالة الإجراء غير صالحة', 400);
  const resolutionNotes = body.resolutionNotes === undefined ? existing.resolution_notes : text(body.resolutionNotes, 'Resolution notes', 5000, false);
  const evidenceUrl = body.evidenceUrl === undefined ? existing.evidence_url : text(body.evidenceUrl, 'Evidence URL', 2000, false);
  const ownerUserId = body.ownerUserId === undefined ? existing.owner_user_id : body.ownerUserId || null;
  const closed = status === 'verified_closed';
  if (closed && !resolutionNotes.trim() && !evidenceUrl.trim()) fail('Resolution notes or evidence are required to verify closure / يلزم توثيق الحل أو الدليل لإغلاق الإجراء', 400);
  const updatedAt = now.toISOString();
  db.prepare(`UPDATE inspection_actions SET owner_name=?,owner_user_id=?,due_date=?,status=?,resolution_notes=?,evidence_url=?,version=version+1,updated_at=?,closed_at=?,closed_by=? WHERE id=?`)
    .run(ownerName, ownerUserId, dueDate, status, resolutionNotes, evidenceUrl, updatedAt, closed ? updatedAt : null, closed ? user.id : null, actionId);
  audit({ action: 'inspection.action_updated', entity: 'inspection_actions', recordId: actionId, details: { visitId, status, ownerName, dueDate } });
  return { data: actionFromRow(actionRow(db, actionId)) };
}
async function sendHandoverEmail(db, user, branchId, body, audit) {
  assertWrite(user);
  assertBranch(db, user, branchId);
  const recipient = text(body.recipientEmail || body.to, 'Recipient email', 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) fail('A valid recipient email is required / بريد المستلم مطلوب', 400);
  const last = lastVisit(db, user, branchId);
  const actions = listActions(db, user, { branchId, openOnly: true });
  const branchRow = db.prepare('SELECT data FROM branches WHERE id=?').get(branchId);
  const branch = json(branchRow?.data, {}) || {};
  const branchName = last?.branchNameAr || branch.nameAr || branch.name || branch.nameEn || branchId;
  const company = getSetting(db, 'company', {}) || {};
  const html = renderHandoverHtml({ branchName, lastVisit: last, actions }, company, 'ar');
  const lines = [
    `متابعة إجراءات التصحيح - ${branchName}`,
    last ? `آخر زيارة: ${last.inspectionDate} بواسطة ${last.inspectorName}` : 'لا توجد زيارات سابقة.',
    `عدد الإجراءات غير المغلقة: ${actions.length}`,
    '',
    ...actions.flatMap((action, index) => [`${index + 1}. ${action.questionText}`, `   المسؤول: ${action.ownerName} | الاستحقاق: ${action.dueDate} | الحالة: ${action.status}`]),
  ];
  const { sendMail } = await import('./mailer.mjs');
  await sendMail(db, { to: recipient, subject: `متابعة إجراءات التصحيح - ${branchName}`, text: lines.join('\n'), html });
  audit({ action: 'inspection.handover_sent', entity: 'inspections', recordId: last?.id || branchId, details: { branchId, recipient, count: actions.length } });
  return { data: { sent: true, recipient, count: actions.length } };
}

function reportResponse(visit, actions, format, lang, company) {
  const model = inspectionReportModel(visit, actions, visit.definitionSnapshot || inspectionDefinition, lang);
  const html = renderInspectionHtml(model, company);
  if (format === 'html') return { data: html, headers: { 'Content-Type': 'text/html; charset=utf-8' }, raw: true };
  return (async () => {
    const docx = await buildInspectionDocx(model);
    if (format === 'docx') return { data: docx, headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${inspectionReportName(visit, 'docx')}"` }, raw: true };
    let pdf;
    try {
      const { docxToPdf } = await import('./word-pdf.mjs');
      pdf = await docxToPdf(docx);
    } catch (docxError) {
      try {
        const { createPdf } = await import('./printing.mjs');
        pdf = await createPdf(html);
      } catch { throw docxError; }
    }
    return { data: pdf, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${inspectionReportName(visit, 'pdf')}"` }, raw: true };
  })();
}

/** Handle the dedicated inspection API. Return null for unrelated routes. */
export async function handleInspections({ db, user, method, path, body = {}, url, audit = () => {}, now = new Date() }) {
  if (path !== '/api/inspections' && !path.startsWith('/api/inspections/')) return null;
  initInspections(db);
  assertModule(user);
  if (path === '/api/inspections/definition' && method === 'GET') return { data: {
    ...inspectionDefinition,
    definitionVersion: inspectionDefinitionVersion(),
    ingestion: {
      enabled: Boolean(process.env.GOOGLE_FORM_FEED_URL && process.env.GOOGLE_FORM_INGEST_TOKEN),
      responseSheetUrl: process.env.GOOGLE_FORM_RESPONSE_URL || 'https://docs.google.com/spreadsheets/d/1P5smLf2EsqrClLuyccFi7TbA3WglwLzGdTyjUEnS6_M/edit?gid=1420677334#gid=1420677334',
    },
  } };
  if (path === '/api/inspections' && method === 'GET') {
    const branchId = url.searchParams.get('branchId') || '';
    return { data: { visits: listVisits(db, user, branchId), actions: listActions(db, user, { branchId }) } };
  }
  if (path === '/api/inspections' && method === 'POST') return createVisit(db, user, body, now, audit);
  if (path === '/api/inspections/handover' && method === 'GET') {
    const branchId = url.searchParams.get('branchId') || '';
    return { data: { lastVisit: lastVisit(db, user, branchId), actions: listActions(db, user, { branchId, openOnly: true }) } };
  }
  if (path === '/api/inspections/handover/email' && method === 'POST') return sendHandoverEmail(db, user, text(body.branchId, 'Branch'), body, audit);
  const reportMatch = path.match(/^\/api\/inspections\/([^/]+)\/report$/);
  if (reportMatch && method === 'GET') {
    const visit = getVisit(db, reportMatch[1], { includeDefinition: true });
    assertBranch(db, user, visit.branchId);
    const format = url.searchParams.get('format') || 'html';
    if (!['html', 'docx', 'pdf'].includes(format)) fail('صيغة التقرير يجب أن تكون html أو docx أو pdf / Report format must be html, docx or pdf', 400);
    const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    return reportResponse(visit, visit.actions, format, lang, getSetting(db, 'company', {}) || {});
  }
  const actionMatch = path.match(/^\/api\/inspections\/([^/]+)\/actions\/([^/]+)$/);
  if (actionMatch && ['PATCH', 'PUT'].includes(method)) return updateAction(db, user, actionMatch[1], actionMatch[2], body, now, audit);
  const visitMatch = path.match(/^\/api\/inspections\/([^/]+)$/);
  if (visitMatch && method === 'GET') {
    const visit = getVisit(db, visitMatch[1]);
    assertBranch(db, user, visit.branchId);
    return { data: visit };
  }
  fail('Inspection endpoint not found / مسار التفتيش غير موجود', 404);
}

export { calculateSummary, normalizeAnswers, createVisit as createInspectionVisit };
