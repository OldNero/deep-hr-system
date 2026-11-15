import { readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';

// Uploads the newest encrypted .amhr backup to Oracle Cloud Object Storage via a
// Pre-Authenticated Request (PAR). A PAR needs no access keys on this machine and
// grants write access only to the bucket it was issued for. The archive itself is
// already AES-256-GCM encrypted, so the bucket never holds readable HR data.
const directory = process.env.BACKUP_DIRECTORY || 'backups';
const base = process.env.BACKUP_UPLOAD_URL;
const keepLocal = Number(process.env.BACKUP_KEEP_LOCAL || 0);

if (!base) {
  console.error('Set BACKUP_UPLOAD_URL to the Oracle Object Storage pre-authenticated request URL.');
  process.exit(1);
}

function newestBackup() {
  let entries;
  try { entries = readdirSync(directory); } catch { throw new Error(`Backup directory not found: ${directory}`); }
  const files = entries.filter(name => name.endsWith('.amhr')).map(name => {
    const full = path.join(directory, name);
    return { name, full, mtime: statSync(full).mtimeMs, size: statSync(full).size };
  }).sort((a, b) => b.mtime - a.mtime);
  if (!files.length) throw new Error(`No .amhr backup found in ${directory}; run npm run backup first.`);
  return files;
}

function objectUrl(name) {
  // Bucket PARs end in "/o" or "/o/"; object PARs already point at the object.
  const trimmed = base.replace(/\/+$/, '');
  if (/\/o$/.test(trimmed)) return `${trimmed}/${encodeURIComponent(name)}`;
  return base.endsWith('/') ? `${base}${encodeURIComponent(name)}` : `${base}/${encodeURIComponent(name)}`;
}

function prune(files) {
  if (!Number.isFinite(keepLocal) || keepLocal <= 0) return [];
  const removed = [];
  for (const file of files.slice(keepLocal)) {
    try { unlinkSync(file.full); removed.push(file.name); } catch { /* keep going */ }
  }
  return removed;
}

const files = newestBackup();
const latest = files[0];
const body = readFileSync(latest.full);
const url = objectUrl(latest.name);

const response = await fetch(url, { method: 'PUT', body, headers: { 'content-type': 'application/octet-stream' } });
if (!response.ok) {
  console.error(`Upload failed: HTTP ${response.status} ${response.statusText}`);
  const text = await response.text().catch(() => '');
  if (text) console.error(text.slice(0, 400));
  process.exit(1);
}
console.log(`Uploaded ${latest.name} (${(body.length / 1024 / 1024).toFixed(2)} MB) to Oracle Object Storage.`);
const removed = prune(files);
if (removed.length) console.log(`Pruned ${removed.length} older local backup(s).`);
