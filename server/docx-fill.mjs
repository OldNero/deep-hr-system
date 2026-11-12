import JSZip from 'jszip';

const XML_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escapeXml = value => String(value ?? '').replace(/[&<>"']/g, character => XML_ESCAPE[character]);
// Inside a Word run a newline has to be a break element, not a character.
const asRunText = value => escapeXml(value).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">');

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
const TEXT_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;

/**
 * Fills the owner's Word file by replacing {{key}} placeholders with values.
 * The document structure, header and footer are left exactly as supplied.
 * A placeholder Word has split across runs cannot be matched, so the call fails
 * with a message naming it rather than producing a half-filled document.
 */
export async function fillDocx(buffer, values = {}) {
  const zip = await JSZip.loadAsync(buffer);
  const parts = Object.keys(zip.files).filter(name => TEXT_PARTS.test(name));
  if (!parts.length) throw Object.assign(new Error('This file is not a Word document'), { status: 400 });

  const unresolved = new Set();
  for (const name of parts) {
    let xml = await zip.file(name).async('string');
    xml = xml.replace(PLACEHOLDER, (_all, key) => asRunText(values[key]));
    for (const match of xml.matchAll(/\{\{[^}]{0,60}\}\}/g)) unresolved.add(match[0].replace(/\s+/g, ' '));
    zip.file(name, xml);
  }
  if (unresolved.size) {
    throw Object.assign(new Error(`The Word file has placeholders the system cannot fill: ${[...unresolved].join(', ')}. Retype each one in a single cell, in one go, then upload it again.`), { status: 409 });
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
