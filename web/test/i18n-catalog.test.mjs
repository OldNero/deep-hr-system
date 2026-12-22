import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = 'web/src';
const I18N = path.join(SRC, 'i18n');
const en = JSON.parse(fs.readFileSync(path.join(I18N, 'en.json'), 'utf8'));
const ar = JSON.parse(fs.readFileSync(path.join(I18N, 'ar.json'), 'utf8'));

function sourceFiles() {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (path.normalize(full) === path.normalize(I18N)) continue;
        walk(full);
      } else if (/\.tsx?$/.test(entry.name)) {
        out.push(full);
      }
    }
  };
  walk(SRC);
  return out;
}

const files = sourceFiles().map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
const placeholders = (text) => [...text.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort().join(',');

test('catalogs share one key set', () => {
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
  assert.ok(Object.keys(en).length > 1500, `expected a populated catalog, got ${Object.keys(en).length}`);
});

test('every catalog entry has both languages and matching placeholders', () => {
  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], 'string', `en.${key}`);
    assert.equal(typeof ar[key], 'string', `ar.${key}`);
    assert.ok(en[key].trim().length > 0, `en.${key} is empty`);
    assert.ok(ar[key].trim().length > 0, `ar.${key} is empty`);
    assert.equal(placeholders(ar[key]), placeholders(en[key]), `placeholder mismatch in ${key}`);
  }
});

test('every literal key passed to t() exists in the catalogs', () => {
  const missing = [];
  for (const { file, text } of files) {
    for (const match of text.matchAll(/\bt\(\s*'([^'\\]+)'\s*([,)])/g)) {
      if (match[2] === ',') continue; // legacy pair or vars form, checked below
      if (!(match[1] in en)) missing.push(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('every t() key with interpolated vars exists in the catalogs', () => {
  const missing = [];
  for (const { file, text } of files) {
    for (const match of text.matchAll(/\bt\(\s*'([^'\\]+)'\s*,\s*\[/g)) {
      if (!(match[1] in en)) missing.push(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('no inline literal copy pairs remain in t() calls', () => {
  const leftovers = [];
  const pair = /\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*,\s*(['"])((?:\\.|(?!\3)[^\\])*)\3\s*,?\s*\)/g;
  for (const { file, text } of files) {
    for (const match of text.matchAll(pair)) {
      if (/[\u0600-\u06FF]/.test(match[2]) || /[\u0600-\u06FF]/.test(match[4])) {
        leftovers.push(`${file}: ${match[0].slice(0, 60)}`);
      }
    }
  }
  assert.deepEqual(leftovers, []);
});

test('country names have matching entries in both language catalogs', () => {
  const countryKeys = Object.keys(en).filter((key) => key.startsWith('country.'));
  assert.ok(countryKeys.length >= 190, `expected a complete country catalog, got ${countryKeys.length}`);
  for (const key of countryKeys) {
    assert.equal(typeof ar[key], 'string', `ar.${key}`);
    assert.ok(ar[key].trim().length > 0, `ar.${key} is empty`);
  }
  assert.equal(en['country.saudi-arabia'], 'Saudi Arabia');
  assert.equal(ar['country.saudi-arabia'], 'السعودية');
  assert.equal(en['country.egypt'], 'Egypt');
  assert.equal(ar['country.egypt'], 'مصر');
});

test('main.tsx does not keep hardcoded ar/en label properties', () => {
  const text = fs.readFileSync(path.join(SRC, 'main.tsx'), 'utf8');
  const leftovers = [...text.matchAll(/\b(?:ar|en)\s*:/g)].map((match) => match[0]);
  assert.deepEqual(leftovers, []);
});

test('employee table uses the localized nationality label', () => {
  const text = fs.readFileSync(path.join(SRC, 'pages/EmployeesPage.tsx'), 'utf8');
  assert.ok(text.includes('nationalityLabel(employee.nationality, lang)'));
  assert.ok(!text.includes('<TableCell>{employee.nationality'));
});
