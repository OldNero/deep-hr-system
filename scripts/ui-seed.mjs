// Seeds a demo administrator in a scratch database so the UI screenshot rig can
// sign in without touching the owner's data. Never run against production.
//
// Usage: DATABASE_PATH=data-e2e/hr.sqlite node scripts/ui-seed.mjs
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../server/db.mjs';
import { passwordHash } from '../server/security.mjs';

const email = process.env.UI_EMAIL || 'ui@demo.local';
const password = process.env.UI_PASSWORD || 'Demo-Passw0rd!';
const db = openDatabase(process.env.DATABASE_PATH || 'data-e2e/hr.sqlite');

const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
if (existing) {
  db.prepare('UPDATE users SET password_hash = ?, active = 1 WHERE id = ?').run(passwordHash(password), existing.id);
  console.log('reset password for', email);
} else {
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, permissions, branches, modules, active, language, created_at)
     VALUES (?, ?, ?, ?, 'administrator', '{}', '[]', '[]', 1, 'ar', ?)`,
  ).run(randomUUID(), email, 'UI Demo', passwordHash(password), new Date().toISOString());
  console.log('created', email);
}
console.log('password', password);
db.close();

