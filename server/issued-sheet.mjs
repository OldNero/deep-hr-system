import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { encrypt, decrypt } from './security.mjs';

// The issued sheet is a snapshot: the answers frozen in the record are printed
// once, through the same Word file the operator saw, and kept encrypted beside
// the other attachments. Editing the form or its .docx afterwards must not
// change a document that has already been handed to somebody.
export function issuedSheet(db, issuedId) {
  if (!issuedId) return null;
  return db.prepare('SELECT * FROM issued_files WHERE issued_id=? ORDER BY captured_at DESC LIMIT 1').get(issuedId) || null;
}

export function storeIssuedSheet(db, { issued, pdf }) {
  if (!issued?.id || !pdf?.length) return null;
  const existing = issuedSheet(db, issued.id);
  if (existing) return existing;
  const id = randomUUID();
  const filename = path.resolve(process.env.STORAGE_PATH || 'storage', id + '.enc');
  writeFileSync(filename, encrypt(pdf), { flag: 'wx', mode: 0o600 });
  db.prepare('INSERT INTO issued_files VALUES(?,?,?,?,?,?,?,?)').run(
    id,
    issued.id,
    `${issued.reference || issued.id}.pdf`,
    'application/pdf',
    pdf.length,
    filename,
    createHash('sha256').update(pdf).digest('hex'),
    new Date().toISOString()
  );
  return issuedSheet(db, issued.id);
}

export function readIssuedSheet(db, issuedId) {
  const row = issuedSheet(db, issuedId);
  if (!row || !existsSync(row.path)) return null;
  return { row, pdf: decrypt(readFileSync(row.path)) };
}
