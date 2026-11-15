import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, auditEvent } from '../server/db.mjs';
import { initBusiness, listRecords, updateRecord } from '../server/business.mjs';

// The former-employee register lives in its own database so that staff who
// retired, resigned or were let go leave the working records while their
// history stays durable and separately retained. This tool never deletes
// payroll, attendance or document rows; it snapshots the employee record and
// archives it in place, then records the departure here.
const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const archivePath = () => path.resolve(process.env.ARCHIVE_DATABASE_PATH || path.join(ROOT, 'data', 'hr-archive.sqlite'));
const DEPARTURE_TYPES = ['resigned', 'retired', 'dismissed', 'contract_end', 'absconded', 'unknown'];

function openArchive() {
  const filename = archivePath();
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS former_employees(
  id TEXT PRIMARY KEY,
  iqama_number TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  nationality TEXT,
  job_title TEXT,
  branch_name TEXT,
  data TEXT NOT NULL CHECK(json_valid(data)),
  departed_on TEXT,
  departed_month TEXT,
  departure_type TEXT NOT NULL,
  departure_reason TEXT,
  note TEXT,
  source TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS archive_log(id TEXT PRIMARY KEY, at TEXT NOT NULL, action TEXT NOT NULL, iqama_number TEXT, details TEXT);`);
  return { db, filename };
}

function log(db, action, iqama, details) {
  db.prepare('INSERT INTO archive_log VALUES(?,?,?,?,?)').run(randomUUID(), new Date().toISOString(), action, iqama, JSON.stringify(details));
}

function argumentsOf(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { const key = argv[i].slice(2); const next = argv[i + 1]; if (next && !next.startsWith('--')) { flags[key] = next; i++; } else flags[key] = true; }
    else positional.push(argv[i]);
  }
  return { positional, flags };
}

const validMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value ?? ''));
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) && Number.isFinite(Date.parse(String(value) + 'T00:00:00Z'));

function listCommand() {
  const { db } = openArchive();
  const rows = db.prepare('SELECT iqama_number,name_ar,nationality,job_title,departure_type,departed_on,departed_month,source FROM former_employees ORDER BY recorded_at DESC').all();
  if (!rows.length) { console.log('No former employees recorded.'); return; }
  for (const row of rows) {
    const when = row.departed_on || (row.departed_month ? row.departed_month + ' (month only)' : 'date unknown');
    console.log(`${row.iqama_number} | ${row.name_ar} | ${row.nationality ?? '—'} | ${row.job_title ?? '—'} | ${row.departure_type} | ${when}`);
  }
  console.log(`\n${rows.length} former employee(s) in ${archivePath()}`);
}

function removeCommand(iqama, flags) {
  const { db } = openArchive();
  const existing = db.prepare('SELECT * FROM former_employees WHERE iqama_number=?').get(iqama);
  if (!existing) throw new Error('No archived record for ' + iqama);
  if (!flags.reason) throw new Error('Removing an archived record requires --reason');
  db.prepare('DELETE FROM former_employees WHERE iqama_number=?').run(iqama);
  log(db, 'removed', iqama, { reason: flags.reason, snapshot: JSON.parse(existing.data) });
  console.log(`Removed ${iqama} from the archive register.`);
  if (flags.reactivate) {
    const main = openDatabase(); initBusiness(main);
    try {
      const employee = listRecords(main, 'employees').find(e => e.iqamaNumber === iqama);
      if (employee) {
        updateRecord(main, 'employees', employee.id, { status: 'active', version: employee.version, reason: String(flags.reason) }, { audit: e => auditEvent(main, { id: 'offline-archive-tool' }, e) });
        console.log(`Reactivated ${employee.nameAr} in the working database.`);
      }
    } finally { main.close(); }
  }
}

function addCommand(iqama, flags) {
  if (!/^\d{10}$/.test(String(iqama ?? ''))) throw new Error('A 10-digit identity number is required.');
  const type = String(flags.type || 'unknown');
  if (!DEPARTURE_TYPES.includes(type)) throw new Error('Departure type must be one of: ' + DEPARTURE_TYPES.join(', '));
  if (flags.date && !validDate(flags.date)) throw new Error('--date must be YYYY-MM-DD');
  if (flags.month && !validMonth(flags.month)) throw new Error('--month must be YYYY-MM');
  if (flags.date && flags.month) throw new Error('Give either an exact --date or a --month, not both');
  const source = String(flags.source || 'manual');
  const main = openDatabase(); initBusiness(main);
  try {
    const employee = listRecords(main, 'employees').find(e => e.iqamaNumber === iqama) || null;
    let snapshot;
    if (employee) snapshot = { ...employee };
    else if (flags['data-json']) snapshot = JSON.parse(readFileSync(path.resolve(String(flags['data-json'])), 'utf8'));
    else snapshot = {};
    const name = String(flags.name || snapshot.nameAr || employee?.nameAr || '').trim();
    if (!name) throw new Error('Employee not found in the working database; pass --name (and optional --nationality, --job, --data-json).');
    const { db } = openArchive();
    try {
      if (db.prepare('SELECT id FROM former_employees WHERE iqama_number=?').get(iqama)) throw new Error(`An archived record already exists for ${iqama}.`);
      const record = {
        id: randomUUID(), iqama,
        nameAr: name,
        nationality: flags.nationality || snapshot.nationality || null,
        jobTitle: flags.job || snapshot.jobTitle || null,
        branchName: snapshot.branchName || null,
        data: JSON.stringify(snapshot),
        departed_on: flags.date || null,
        departed_month: flags.month || null,
        departure_type: type,
        departure_reason: flags.reason || null,
        note: flags.note || null,
        source,
        recorded_at: new Date().toISOString(),
        recorded_by: String(flags.by || 'offline-archive-tool'),
      };
      db.prepare('INSERT INTO former_employees(id,iqama_number,name_ar,nationality,job_title,branch_name,data,departed_on,departed_month,departure_type,departure_reason,note,source,recorded_at,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(record.id, record.iqama, record.nameAr, record.nationality, record.jobTitle, record.branchName, record.data, record.departed_on, record.departed_month, record.departure_type, record.departure_reason, record.note, record.source, record.recorded_at, record.recorded_by);
      log(db, 'added', iqama, { departure_type: type, source, inWorkingDatabase: !!employee });
      console.log(`Archived ${name} (${iqama}) as ${type}.`);
      console.log(`  when   : ${record.departed_on || record.departed_month || 'unknown'}`);
      console.log(`  source : ${source}`);
      if (employee && employee.status !== 'archived') {
        updateRecord(main, 'employees', employee.id, { status: 'archived', version: employee.version, reason: String(flags.reason || `Archived on departure (${type})`) }, { audit: e => auditEvent(main, { id: 'offline-archive-tool' }, e) });
        // A departed employee must not keep generating contract reminders.
        for (const contract of listRecords(main, 'contracts').filter(c => c.employeeId === employee.id && c.status === 'active')) {
          updateRecord(main, 'contracts', contract.id, { status: 'archived', version: contract.version, reason: `Employee archived on departure (${type})` }, { audit: e => auditEvent(main, { id: 'offline-archive-tool' }, e) });
        }
        console.log('  working record: archived (history, payroll and documents are untouched)');
      } else if (employee) console.log('  working record: already archived');
      else console.log('  working record: not present; archived record created from supplied data only');
      console.log(`\nRegister: ${archivePath()}`);
    } finally { db.close(); }
  } finally { main.close(); }
}

function main() {
  const { positional, flags } = argumentsOf(process.argv.slice(2));
  const command = positional[0] || 'list';
  if (command === 'list') return listCommand();
  if (command === 'add') return addCommand(positional[1], flags);
  if (command === 'remove') return removeCommand(positional[1], flags);
  throw new Error('Usage: node scripts/archive.mjs <list|add|remove> [identity] [--date|--month|--type|--reason|--note|--name|--nationality|--job|--data-json|--source|--by|--reactivate]');
}

try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
