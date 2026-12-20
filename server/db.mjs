import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export function openDatabase(filename = process.env.DATABASE_PATH || 'data/hr.sqlite') {
  if(filename !== ':memory:') mkdirSync(path.dirname(path.resolve(filename)), {recursive:true});
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('administrator','viewer','manager','employee')),permissions TEXT NOT NULL DEFAULT '{}',branches TEXT NOT NULL DEFAULT '[]',modules TEXT NOT NULL DEFAULT '[]',active INTEGER NOT NULL DEFAULT 1,language TEXT NOT NULL DEFAULT 'ar',mfa_secret TEXT,mfa_pending TEXT,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,employee_id TEXT);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS reset_tokens(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS audit_events(id TEXT PRIMARY KEY,actor_id TEXT,at TEXT NOT NULL,action TEXT NOT NULL,entity TEXT,record_id TEXT,reason TEXT,changes TEXT NOT NULL,previous_hash TEXT NOT NULL,event_hash TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS audit_time ON audit_events(at);
    CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT,'Audit history is append only'); END;
    CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT,'Audit history is append only'); END;
    CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,employee_id TEXT,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,classification TEXT NOT NULL,path TEXT NOT NULL,sha256 TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS issued_files(id TEXT PRIMARY KEY,issued_id TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,path TEXT NOT NULL,sha256 TEXT NOT NULL,captured_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS issued_files_record ON issued_files(issued_id);
    CREATE TABLE IF NOT EXISTS import_batches(id TEXT PRIMARY KEY,filename TEXT NOT NULL,hash TEXT NOT NULL,uploader TEXT NOT NULL,created_at TEXT NOT NULL,mapping TEXT NOT NULL,preview TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'preview',result TEXT);
    DROP INDEX IF EXISTS import_committed_hash;
    CREATE INDEX IF NOT EXISTS import_batch_hash ON import_batches(hash);
    CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,reset_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS saved_views(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),collection TEXT NOT NULL,name TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS saved_views_user ON saved_views(user_id,collection);
    CREATE UNIQUE INDEX IF NOT EXISTS saved_views_name ON saved_views(user_id,collection,name COLLATE NOCASE);
  `);
  migrateUsersRoles(db);
  return db;
}

/**
 * Idempotent users-table migration for the manager and employee self-service
 * roles. SQLite cannot alter a CHECK constraint, so the table is rebuilt when
 * the constraint still lists only administrator/viewer; employee_id is added
 * with a plain ALTER TABLE when missing. Existing rows keep their roles.
 */
function migrateUsersRoles(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (row && !/'manager'/.test(row.sql || '')) {
    db.exec(`PRAGMA foreign_keys=OFF; BEGIN;
      CREATE TABLE users_new(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('administrator','viewer','manager','employee')),permissions TEXT NOT NULL DEFAULT '{}',branches TEXT NOT NULL DEFAULT '[]',modules TEXT NOT NULL DEFAULT '[]',active INTEGER NOT NULL DEFAULT 1,language TEXT NOT NULL DEFAULT 'ar',mfa_secret TEXT,mfa_pending TEXT,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,employee_id TEXT);
      INSERT INTO users_new(id,email,name,password_hash,role,permissions,branches,modules,active,language,mfa_secret,mfa_pending,version,created_at,employee_id) SELECT id,email,name,password_hash,role,permissions,branches,modules,active,language,mfa_secret,mfa_pending,version,created_at,NULL FROM users;
      DROP TABLE users; ALTER TABLE users_new RENAME TO users; COMMIT; PRAGMA foreign_keys=ON;`);
  }
  const columns = db.prepare('PRAGMA table_info(users)').all().map(column => column.name);
  if (!columns.includes('employee_id')) db.exec('ALTER TABLE users ADD COLUMN employee_id TEXT');
}
export function getSetting(db,key,fallback=null){const row=db.prepare('SELECT value FROM settings WHERE key=?').get(key);return row?JSON.parse(row.value):fallback;}
export function setSetting(db,key,value){db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));}
const hidden=/password|secret|token|medical|diagnos|content|iban|identity|iqama|passport|religion/i;
function clean(value){if(Array.isArray(value))return value.map(clean);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!hidden.test(k)).map(([k,v])=>[k,clean(v)]));return value;}
export function auditEvent(db,actor,event){
  const previous=db.prepare('SELECT event_hash FROM audit_events ORDER BY rowid DESC LIMIT 1').get()?.event_hash||'GENESIS';
  const id=randomUUID(),at=new Date().toISOString();
  const changes=JSON.stringify(clean({before:event.before,after:event.after,details:event.details}));
  const values=[id,actor?.id||null,at,event.action,event.entity||null,event.recordId||null,event.reason||null,changes,previous];
  const hash=createHash('sha256').update(JSON.stringify(values)).digest('hex');
  db.prepare('INSERT INTO audit_events VALUES(?,?,?,?,?,?,?,?,?,?)').run(...values,hash);
  return id;
}
