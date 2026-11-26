import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { auditEvent } from '../server/db.mjs';
import { companyTemplateDefinitions } from '../server/company-templates.mjs';

// Applies the owner's current form definitions to an installation that already
// has templates installed. The normal boot only refreshes drafts that were
// never issued; once the company approves a form the wording is owner-managed.
// This command is for the case where the owner deliberately replaces the files
// and the installed wording must follow, keeping the approval status.
//
//   node --env-file=.env scripts/refresh-company-forms.mjs [--dry]
const dry = process.argv.includes('--dry');
const db = new DatabaseSync(process.env.DATABASE_PATH || 'data/hr.sqlite');
db.exec('PRAGMA busy_timeout=8000');

const now = new Date().toISOString();
const rows = db.prepare('SELECT id, version, data FROM templates').all().map(row => ({ id: row.id, version: row.version, data: JSON.parse(row.data) }));

let created = 0, updated = 0, unchanged = 0;
for (const definition of companyTemplateDefinitions) {
  // Only the forms that print from a Word file are refreshed here. A form
  // without one (مباشرة موظف جديد) is left exactly as the company installed it.
  if (!definition.wordTemplate) { continue; }
  const current = rows.find(row => row.data.builtinKey === definition.builtinKey)
    || rows.find(row => row.data.nameAr === definition.nameAr && !row.data.builtinKey);
  if (!current) {
    const data = { ...structuredClone(definition), status: 'approved', requiresReview: false, approvedAt: now, approvedBy: 'owner-form-refresh', approvalReason: 'Owner supplied this form and replaced the earlier ones', createdAt: now, updatedAt: now };
    if (!dry) {
      db.prepare('INSERT INTO templates(id,data,version,created_at,updated_at) VALUES(?,?,?,?,?)')
        .run(randomUUID(), JSON.stringify(data), 1, now, now);
      auditEvent(db, { id: 'offline-form-refresh' }, {
        action: 'template.created', entity: 'templates', recordId: data.builtinKey,
        reason: 'Owner supplied a new company form; installed by offline form refresh',
        after: { nameAr: data.nameAr, wordTemplate: data.wordTemplate },
      });
    }
    console.log(`created   ${definition.nameAr} (${definition.wordTemplate})`);
    created++;
    continue;
  }
  // The owner's new file decides the printed fields. A field the file no longer
  // prints is dropped unless the form already posts it to a record (advance
  // amount, deduction month and legal basis); dropping one of those would break
  // the record the form creates. Fields still listed keep the definition's
  // settings so read-only/derived flags travel with the refresh.
  const existing = Array.isArray(current.data.inputFields) ? current.data.inputFields : [];
  // A definition that declares its own posting map replaces the installed one, so
  // the fields it referenced stop counting as "must keep" below.
  const mapping = definition.postMapping && typeof definition.postMapping === 'object' ? definition.postMapping : current.data.postMapping;
  const posted = new Set(Object.values(mapping || {})
    .filter(value => typeof value === 'string' && value.startsWith('input.'))
    .map(value => value.slice('input.'.length)));
  const fields = (definition.inputFields || []).map(field => {
    const previous = existing.find(item => item.key === field.key);
    // The definition wins outright: a flag it no longer sets (say `hidden`) must
    // not survive from the copy that was installed earlier.
    return previous
      ? { ...previous, ...field, hidden: field.hidden === true, readOnly: field.readOnly === true, derived: field.derived }
      : field;
  });
  const known = new Set(fields.map(field => field.key));
  for (const field of existing) if (posted.has(field.key) && !known.has(field.key)) { fields.push(field); known.add(field.key); }
  const merged = {
    // Everything the company already recorded (approval, posts-to mapping,
    // template version) survives; the owner-supplied wording replaces the rest.
    ...current.data,
    ...structuredClone(definition),
    inputFields: fields,
    id: current.data.id,
    status: current.data.status,
    requiresReview: current.data.requiresReview,
    approvalReason: current.data.approvalReason,
    approvedAt: current.data.approvedAt,
    approvedBy: current.data.approvedBy,
    reason: current.data.reason,
    createdAt: current.data.createdAt || now,
    updatedAt: now,
  };
  if (JSON.stringify(merged.inputFields) === JSON.stringify(current.data.inputFields)
    && merged.wordTemplate === current.data.wordTemplate
    && merged.content === current.data.content
    && merged.nameAr === current.data.nameAr) {
    console.log(`unchanged ${definition.nameAr}`);
    unchanged++;
    continue;
  }
  if (!dry) {
    db.prepare('UPDATE templates SET data=?, version=?, updated_at=? WHERE id=?')
      .run(JSON.stringify(merged), current.version + 1, now, current.id);
    auditEvent(db, { id: 'offline-form-refresh' }, {
      action: 'template.refreshed', entity: 'templates', recordId: current.id,
      reason: 'Owner replaced the company form file and field list',
      before: { builtinKey: current.data.builtinKey, wordTemplate: current.data.wordTemplate, fields: (current.data.inputFields || []).length },
      after: { builtinKey: merged.builtinKey, wordTemplate: merged.wordTemplate, fields: (merged.inputFields || []).length, status: merged.status },
    });
  }
  console.log(`updated   ${definition.nameAr} -> ${definition.wordTemplate} (${(definition.inputFields || []).length} fields)`);
  updated++;
}
db.close();
console.log(`\n${dry ? 'dry run: ' : ''}created ${created}, updated ${updated}, unchanged ${unchanged}`);
