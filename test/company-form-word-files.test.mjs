import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { fillDocx } from '../server/docx-fill.mjs';
import { companyTemplateDefinitions } from '../server/company-templates.mjs';

// The Word files keep the owner's own layout and letterhead, so each
// {{placeholder}} inside them has to line up with a field the panel renders.
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TEXT_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;
const wordTemplates = companyTemplateDefinitions.filter(definition => definition.wordTemplate);

async function textParts(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const names = Object.keys(zip.files).filter(name => TEXT_PARTS.test(name));
  const parts = {};
  for (const name of names) parts[name] = await zip.file(name).async('string');
  return parts;
}

test('every Word template placeholder has exactly one input field', async () => {
  for (const definition of wordTemplates) {
    const parts = await textParts(readFileSync(path.join(root, definition.wordTemplate)));
    const xml = Object.values(parts).join('\n');
    const placeholders = new Set([...xml.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)].map(match => match[1]));
    // {{leave_type__annual}} prints a tick for one dropdown option; it is derived
    // from the field of the same prefix rather than being a field of its own.
    const ticks = new Set([...placeholders].filter(placeholder => placeholder.includes('__')));
    const keys = new Set(definition.inputFields.map(field => field.key));
    assert.ok(placeholders.size > 0, definition.builtinKey + ' has no placeholders');
    for (const placeholder of ticks) {
      const [base, suffix] = placeholder.split('__');
      const field = definition.inputFields.find(item => item.key === base);
      assert.ok(field, definition.builtinKey + ' ticks a field it does not have: ' + placeholder);
      if (suffix === 'tick') assert.equal(field.type, 'boolean', definition.builtinKey + ' ticks a non-boolean field ' + base);
      else assert.ok((field.options || []).some(option => option.value === suffix), definition.builtinKey + ' ticks an unknown option ' + placeholder);
    }
    for (const placeholder of placeholders) {
      if (ticks.has(placeholder)) continue;
      assert.ok(keys.has(placeholder), definition.builtinKey + ' renders an unknown field ' + placeholder);
    }
    for (const key of keys) {
      // A hidden input carries a value the server needs (the violation schedule
      // row) and is never printed, so it needs no placeholder.
      const field = definition.inputFields.find(item => item.key === key);
      if (field?.hidden) continue;
      const printed = placeholders.has(key) || [...ticks].some(placeholder => placeholder.startsWith(key + '__'));
      assert.ok(printed, definition.builtinKey + ' has a field with no placeholder: ' + key);
    }
  }
});

test('every Word template fills completely and keeps its letterhead', async () => {
  for (const definition of wordTemplates) {
    const values = Object.fromEntries(definition.inputFields.map((field, index) => [field.key, 'قيمة ' + (index + 1)]));
    const firstTextIndex = Math.max(0, definition.inputFields.findIndex(field => field.type === 'text'));
    const filled = await fillDocx(readFileSync(path.join(root, definition.wordTemplate)), values);
    assert.ok(filled.length > 1000, definition.builtinKey + ' produced an empty document');
    const parts = await textParts(filled);
    for (const [name, xml] of Object.entries(parts)) assert.equal(xml.includes('{{'), false, definition.builtinKey + ' left a placeholder in ' + name);
    assert.ok(parts['word/document.xml'].includes('قيمة ' + (firstTextIndex + 1)), definition.builtinKey + ' did not write the first text value');
    const letterhead = Object.entries(parts)
      .filter(([name]) => /header|footer/.test(name))
      .map(([, xml]) => xml.replace(/<[^>]+>/g, ''))
      .join('\n')
      .replace(/\s+/g, ' ');
    assert.ok(letterhead.includes('ABU MAHAL FAST FOOD . CO'), definition.builtinKey + ' lost the company header');
    assert.ok(letterhead.includes('5855348496'), definition.builtinKey + ' lost the company footer');
  }
});

test('the leave and permission forms join the Abu Mahal set as drafts for review', () => {
  for (const key of ['abu_mahal.leave_request', 'abu_mahal.permission_request', 'abu_mahal.notice']) {
    const definition = companyTemplateDefinitions.find(item => item.builtinKey === key);
    assert.ok(definition, key + ' is missing');
    assert.equal(['leave_request', 'permission_request', 'notice'].includes(definition.category), true);
    assert.equal(definition.financialEffect, 'none');
    assert.equal(definition.status, 'draft');
    assert.equal(definition.requiresReview, true);
    assert.equal(definition.layoutProfile, 'company_form_v1');
    assert.ok(definition.wordTemplate.startsWith('forms/word/'));
    assert.ok(definition.content.includes('{{input.employee_name}}'));
    assert.match(definition.sourceHash, /^[a-f0-9]{64}$/);
  }
  assert.equal(companyTemplateDefinitions.find(item => item.builtinKey === 'abu_mahal.leave_request').nameAr, 'نموذج طلب إجازة');
  assert.equal(companyTemplateDefinitions.find(item => item.builtinKey === 'abu_mahal.permission_request').nameAr, 'نموذج طلب استئذان');
});

test('the salary adjustment notice fills its salary tables from the employee record', () => {
  const definition = companyTemplateDefinitions.find(item => item.builtinKey === 'abu_mahal.salary_adjustment');
  assert.ok(definition, 'abu_mahal.salary_adjustment is missing');
  assert.equal(definition.nameAr, 'إشعار تعديل راتب');
  assert.equal(definition.category, 'notice');
  assert.equal(definition.financialEffect, 'none');
  assert.equal(definition.status, 'draft');
  assert.equal(definition.requiresReview, true);
  assert.equal(definition.layoutProfile, 'company_form_v1');
  assert.equal(definition.wordTemplate, 'forms/word/salary-adjustment.docx');
  const fields = new Map(definition.inputFields.map(field => [field.key, field]));
  // The "before" columns mirror the recorded salary and stay locked; the owner
  // types the new figures.
  for (const key of ['basic_salary', 'housing_allowance', 'transport_allowance', 'total_salary']) {
    assert.equal(fields.get(key)?.type, 'money', key + ' must be money');
    assert.equal(fields.get(key)?.readOnly, true, key + ' must be read-only');
  }
  for (const key of ['new_basic_salary', 'new_total_salary']) {
    assert.equal(fields.get(key)?.type, 'money', key + ' must be money');
    assert.equal(fields.get(key)?.required, true, key + ' must be required');
  }
  assert.equal(definition.inputFields.length, 13);
  assert.ok(definition.content.includes('{{input.total_salary}}'));
  assert.ok(definition.content.includes('{{input.new_total_salary}}'));
});
