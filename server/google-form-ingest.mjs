import { canModule, canWrite, fail } from './security.mjs';
import { createInspectionVisit, inspectionDefinition } from './inspections.mjs';

const activeImports = new WeakSet();

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value) {
  return normalizeText(value);
}

function questionText(value) {
  return normalizeText(String(value ?? '')
    .replace(/^\s*\d+\s*[.)]?\s*/, '')
    .replace(/\s*[—-]\s*بند\s*\d+\s*$/, ''));
}

const metadataAliases = new Map();
const aliases = {
  'طابع زمني': 'timestamp', 'timestamp': 'timestamp',
  'اسم الفرع': 'branchId', 'الفرع': 'branchId', 'branch': 'branchId', 'branch name': 'branchId',
  'اسم المفتش / المشرف': 'inspectorName', 'اسم المفتش': 'inspectorName', 'المفتش / المشرف': 'inspectorName',
  'المفتش': 'inspectorName', 'المشرف': 'inspectorName', 'inspector': 'inspectorName', 'supervisor': 'inspectorName',
  'تاريخ التفتيش': 'inspectionDate', 'inspection date': 'inspectionDate', 'date': 'inspectionDate',
  'وقت التفتيش': 'inspectionTime', 'inspection time': 'inspectionTime', 'time': 'inspectionTime',
  'اسم مدير / مسؤول الفرع': 'branchManagerName', 'مسؤول الفرع': 'branchManagerName', 'branch manager': 'branchManagerName',
  'email address': 'email', 'البريد الإلكتروني': 'email',
};
for (const [alias, key] of Object.entries(aliases)) metadataAliases.set(normalizeHeader(alias), key);

const items = inspectionDefinition.sections.flatMap(section => section.items.map(item => ({
  ...item,
  sectionId: section.id,
  sectionTitle: section.title,
})));
const exactHeaders = new Map();
for (const item of items) {
  for (const candidate of [item.text, item.form_title]) {
    const key = questionText(candidate);
    if (!key) continue;
    if (!exactHeaders.has(key)) exactHeaders.set(key, []);
    const matches = exactHeaders.get(key);
    if (!matches.some(match => match.id === item.id)) matches.push(item);
  }
}

function ignoredHeader(header) {
  const normalized = normalizeHeader(header);
  if (['بيانات التفتيش', 'ملخص الامتثال'].includes(normalized)) return true;
  if (['إجمالي البنود', 'عدد البنود', 'نسبة الامتثال'].some(prefix => normalized.startsWith(normalizeHeader(prefix)))) return true;
  return [
    'ملاحظات المفتش العامة والتوصيات الميدانية',
    'توقيع مدير / مسؤول الفرع (اكتب الاسم)',
    'توقيع المفتش / المشرف (اكتب الاسم)',
  ].some(extra => normalizeHeader(extra) === normalized);
}

function isSectionNotes(header) {
  const normalized = normalizeHeader(header);
  return normalized.includes(normalizeHeader('ملاحظات'))
    && normalized.includes(normalizeHeader('إجراءات تصحيحية'));
}

function specialItem(header) {
  const normalized = normalizeHeader(header);
  if (normalized.startsWith(normalizeHeader('وقت التسليم بالدقائق'))) {
    if (normalized.includes('146')) return 'F001';
    if (normalized.includes('147')) return 'F002';
  }
  if (normalized.startsWith(normalizeHeader('عدد المتدربين'))) return 'F005';
  return null;
}

function tokens(value) {
  return new Set(questionText(value).split(' ').filter(Boolean));
}

function textScore(header, item) {
  const left = tokens(header);
  let best = 0;
  for (const candidate of [item.text, item.form_title]) {
    if (!candidate) continue;
    const right = tokens(candidate);
    let common = 0;
    for (const token of left) if (right.has(token)) common += 1;
    const score = left.size && right.size ? 2 * common / (left.size + right.size) : 0;
    best = Math.max(best, score);
  }
  return best;
}

function matchItem(header) {
  const exact = exactHeaders.get(questionText(header)) || [];
  if (exact.length) return exact;
  const ranked = items
    .filter(item => item.type !== 'notes')
    .map(item => ({ item, score: textScore(header, item) }))
    .sort((left, right) => right.score - left.score);
  return ranked[0]?.score >= 0.72 ? [ranked[0].item] : [];
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalizeDate(value) {
  const text = String(value ?? '').trim();
  if (!text) fail('Inspection date is required / تاريخ التفتيش مطلوب', 400);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && validDate(text)) return text;
  const slash = text.match(/^(\d{1,2})[\//-](\d{1,2})[\//-](\d{4})$/);
  if (slash) {
    const first = Number(slash[1]), second = Number(slash[2]), year = Number(slash[3]);
    const day = first > 12 && second <= 12 ? first : second > 12 && first <= 12 ? second : first;
    const month = first > 12 && second <= 12 ? second : second > 12 && first <= 12 ? first : second;
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (validDate(iso)) return iso;
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(parsed);
  }
  fail(`Inspection date is invalid: ${text} / تاريخ التفتيش غير صالح`, 400);
}

function normalizeTime(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) return text;
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(parsed);
  }
  fail(`Inspection time is invalid: ${text} / وقت التفتيش غير صالح`, 400);
}

function resolveBranch(db, value) {
  const branchValue = String(value ?? '').trim();
  if (!branchValue) fail('Branch is required / اسم الفرع مطلوب', 400);
  if (db.prepare('SELECT id FROM branches WHERE id=?').get(branchValue)) return branchValue;
  const normalized = normalizeHeader(branchValue);
  const wanted = [...new Set([normalized, normalized.replace(/^فرع\s+/, '')].filter(Boolean))];
  const rows = db.prepare('SELECT id,data FROM branches').all().map(row => {
    let data = {};
    try { data = JSON.parse(row.data || '{}'); } catch { data = {}; }
    return { id: row.id, names: [data.nameAr, data.nameEn, data.name].map(name => normalizeHeader(name)).filter(Boolean) };
  });
  const exact = rows.filter(row => wanted.some(candidate => row.names.includes(candidate)));
  const partial = rows.filter(row => wanted.some(candidate => row.names.some(name =>
    name.endsWith(` ${candidate}`) || candidate.endsWith(` ${name}`))));
  const matches = exact.length ? exact : partial;
  if (matches.length === 1) return matches[0].id;
  if (matches.length > 1) fail(`Branch name is ambiguous: ${branchValue} / اسم الفرع غير واضح`, 409);
  fail(`Branch not found in DeepHR: ${branchValue} / الفرع غير موجود في ديب`, 404);
}

function responseDate(value) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function mapGoogleResponse(response, db) {
  if (!response || !Array.isArray(response.headers) || !Array.isArray(response.values)) {
    fail('Google Form response must contain headers and values / رد نموذج Google غير صالح', 400);
  }
  if (response.headers.length !== response.values.length || response.headers.length > 1000) {
    fail('Google Form response columns are inconsistent / أعمدة رد نموذج Google غير متطابقة', 400);
  }
  const raw = {}, unknown = [];
  let currentSectionId = '';
  const assign = (item, value, header) => {
    if (typeof raw[item.id] === 'undefined') {
      raw[item.id] = value;
    } else if (item.type === 'text' || item.type === 'notes') {
      const left = String(raw[item.id] ?? ''), right = String(value ?? '');
      raw[item.id] = left && right ? `${left} | ${right}` : left || right;
    } else {
      unknown.push(String(header || `Column ${item.id}`));
    }
  };

  response.headers.forEach((header, index) => {
    const value = response.values[index];
    const metadataKey = metadataAliases.get(normalizeHeader(header));
    if (metadataKey) {
      raw[metadataKey] = value;
      return;
    }
    if (ignoredHeader(header)) return;
    if (isSectionNotes(header)) {
      const note = items.find(item => item.type === 'notes' && item.sectionId === currentSectionId);
      if (note) assign(note, value, header);
      else unknown.push(String(header));
      return;
    }
    const special = specialItem(header);
    const candidates = special ? items.filter(item => item.id === special) : matchItem(header);
    if (!candidates.length) {
      unknown.push(String(header || `Column ${index + 1}`));
      return;
    }
    const item = candidates.length === 1
      ? candidates[0]
      : candidates.find(candidate => typeof raw[candidate.id] === 'undefined') || candidates[0];
    assign(item, value, header);
    if (item.sectionId) currentSectionId = item.sectionId;
  });
  if (unknown.length) fail(`Unmapped Google Form columns: ${unknown.slice(0, 8).join(' | ')} / أعمدة غير مطابقة في نموذج Google`, 400);

  // Blank Google answers are retained as unanswered. The visit summary makes
  // incomplete inspections visible instead of treating them as compliant or N/A.
  const email = String(response.email || raw.email || '').trim();
  const inspectorName = String(raw.inspectorName || '').trim();
  const branchManagerName = String(raw.branchManagerName || '').trim();
  if (!inspectorName) fail('Inspector name is required / اسم المفتش مطلوب', 400);
  if (!branchManagerName) fail('Branch manager is required / اسم مسؤول الفرع مطلوب', 400);
  const inspector = email ? db.prepare('SELECT id FROM users WHERE email=? AND active=1').get(email.toLowerCase()) : null;
  const answers = {};
  for (const item of items) answers[item.id] = raw[item.id] ?? '';
  return {
    branchId: resolveBranch(db, raw.branchId),
    inspectorName,
    inspectorEmail: email,
    inspectorUserId: inspector?.id || null,
    branchManagerName,
    inspectionDate: normalizeDate(raw.inspectionDate),
    inspectionTime: normalizeTime(raw.inspectionTime),
    inspectedAt: responseDate(response.timestamp || raw.timestamp),
    answers,
  };
}

async function fetchGoogleFeed(feedUrl, token, fetchImpl) {
  const request = async url => {
    const response = await fetchImpl(url, {
      headers: { 'x-ingest-token': token },
      signal: AbortSignal.timeout(20000),
    });
    const payload = await response.json();
    return { response, payload };
  };
  let result;
  try {
    result = await request(feedUrl);
  } catch {
    fail('Could not reach the Google Form feed / تعذر الوصول إلى تغذية نموذج Google', 503);
  }
  const unauthorized = result.response.status === 401 || result.response.status === 403
    || /unauthorized/i.test(String(result.payload?.error || ''));
  if (unauthorized) {
    // Apps Script web apps may not forward custom headers. Retry with the
    // token in the query string; the bridge accepts either mechanism.
    const url = new URL(feedUrl);
    url.searchParams.set('token', token);
    try {
      result = await request(url.toString());
    } catch {
      fail('Could not reach the Google Form feed / تعذر الوصول إلى تغذية نموذج Google', 503);
    }
  }
  return result;
}

export async function importGoogleFormResponses({ db, user, now = new Date(), audit = () => {}, fetchImpl = fetch } = {}) {
  if (user?.role === 'employee' || !canModule(user, 'inspections')) fail('Inspection module access denied / صلاحية التفتيش غير مصرح بها', 403);
  if (!canWrite(user)) fail('Inspection write access required / صلاحية كتابة التفتيش غير مصرح بها', 403);
  const feedUrl = process.env.GOOGLE_FORM_FEED_URL, token = process.env.GOOGLE_FORM_INGEST_TOKEN;
  if (!feedUrl || !token) fail('Google Form feed is not configured / تغذية نموذج Google غير مهيأة', 503);
  if (activeImports.has(db)) fail('A Google Form import is already running / استيراد نموذج Google جارٍ بالفعل', 409);
  activeImports.add(db);
  try {
    const { response, payload } = await fetchGoogleFeed(feedUrl, token, fetchImpl);
    if (!response.ok) fail(`Google Form feed returned HTTP ${response.status} / تغذية نموذج Google أرجع خطأ`, 502);
    if (payload?.error) fail(`Google Form feed error: ${payload.error} / خطأ في تغذية نموذج Google`, 502);
    if (!Array.isArray(payload?.responses) || payload.responses.length > 500) fail('Google Form feed returned an invalid response list / قائمة ردود نموذج Google غير صالحة', 502);

    const systemUser = { id: 'google-form-ingest', role: 'administrator', name: 'Google Form Ingest', email: '', branches: [], modules: [] };
    let created = 0, skipped = 0;
    const errors = [];
    for (let index = 0; index < payload.responses.length; index += 1) {
      const response = payload.responses[index];
      const submissionId = String(response.submissionId || [response.spreadsheetId || 'google-form', response.sheetId || 0, response.rowNumber || index + 2].join(':'));
      if (db.prepare('SELECT id FROM inspection_visits WHERE source_key=?').get(submissionId)) {
        skipped += 1;
        continue;
      }
      try {
        const input = mapGoogleResponse(response, db);
        createInspectionVisit(db, systemUser, input, now, audit, { ingestion: true, sourceKey: submissionId });
        created += 1;
      } catch (error) {
        errors.push({ submissionId, message: error.message || String(error) });
      }
    }
    audit({ action: 'inspection.google_form_imported', entity: 'inspections', details: { received: payload.responses.length, created, skipped, errors: errors.length } });
    return { data: { received: payload.responses.length, created, skipped, errors } };
  } finally {
    activeImports.delete(db);
  }
}
