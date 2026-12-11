import { readFileSync, writeFileSync } from 'node:fs';
import JSZip from 'jszip';

/**
 * Puts every {{placeholder}} in a Word file back inside a single run.
 *
 * Word splits a typed "{{ ... }}" across runs whenever the operator edits the
 * cell (spell check, typing continue, copy/paste). The filler matches a
 * placeholder only inside one run, so an owner file can arrive with
 * "{{ identity_number }}" split in two and the form would refuse to print.
 * This command rewrites the text parts in place and leaves every other
 * character, style and relationship untouched:
 *
 *   node scripts/normalize-docx-placeholders.mjs forms/word/notice.docx
 */
const [, , target] = process.argv;
if (!target) {
  console.error('usage: node scripts/normalize-docx-placeholders.mjs <file.docx>');
  process.exit(1);
}

const PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;
const TEXT_NODE = /(<w:t[^>]*>)([\s\S]*?)(<\/w:t>)/;

function rebuildParagraph(xml) {
  const runs = [...xml.matchAll(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g)];
  const pieces = runs
    .map(match => {
      const text = TEXT_NODE.exec(match[0]);
      return text ? { xml: match[0], value: text[2] } : null;
    })
    .filter(Boolean);
  if (pieces.length < 2) return xml;

  const combined = pieces.map(piece => piece.value).join('');
  if (!/\{\{[\s\S]{0,60}\}\}/.test(combined)) return xml;

  let offset = 0;
  for (const piece of pieces) {
    piece.start = offset;
    offset += piece.value.length;
    piece.end = offset;
  }

  let changed = false;
  for (const token of combined.matchAll(/\{\{[^{}]{1,60}\}\}/g)) {
    const from = token.index;
    const to = token.index + token[0].length;
    const holders = pieces.filter(piece => piece.start < to && piece.end > from);
    if (holders.length < 2) continue;
    const [first] = holders;
    const keep = first.value.slice(0, from - first.start);
    const tail = first.value.slice(to - first.start);
    first.value = keep + token[0] + tail;
    for (const piece of holders.slice(1)) {
      const localFrom = Math.max(0, from - piece.start);
      const localTo = Math.min(piece.value.length, to - piece.start);
      piece.value = piece.value.slice(0, localFrom) + piece.value.slice(localTo);
    }
    changed = true;
  }
  if (!changed) return xml;

  let output = xml;
  for (const piece of pieces) {
    const escaped = piece.value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const replaced = piece.xml.replace(TEXT_NODE, (_all, open, _value, close) => open + escaped + close);
    output = output.replace(piece.xml, replaced);
  }
  return output;
}

const zip = await JSZip.loadAsync(readFileSync(target));
let repaired = 0;
for (const name of Object.keys(zip.files).filter(file => PARTS.test(file))) {
  let xml = await zip.file(name).async('string');
  xml = xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, paragraph => {
    const next = rebuildParagraph(paragraph);
    if (next !== paragraph) repaired++;
    return next;
  });
  zip.file(name, xml);
}
writeFileSync(target, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log(`repaired ${repaired} paragraph(s) in ${target}`);
