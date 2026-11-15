import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { passwordHash, allPermissions } from '../server/security.mjs';
import { auditEvent } from '../server/db.mjs';
// Offline administrator provisioning. Use it when every existing account is
// unreachable (lost password, new machine) and no administrator can sign in to
// create one through the interface. Possession of the database directory is
// required, exactly like scripts/recover-owner.mjs.
const [email, ...nameParts] = process.argv.slice(2);
if (!email) {
  console.error('Usage: node scripts/add-admin.mjs <email> ["Display name"]');
  console.error('       ADD_ADMIN_PASSWORD=<12+ chars> node scripts/add-admin.mjs <email> ["Display name"]');
  process.exit(1);
}
const normalized = String(email).trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
  console.error('That is not a valid email address.');
  process.exit(1);
}
const name = nameParts.join(' ').trim() || 'Administrator';
// Avoid characters that are easy to confuse when typing by hand.
function generatePassword(length = 20) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%*-_+='];
  const all = sets.join('');
  const pick = (set) => set[randomBytes(1)[0] % set.length];
  const chars = sets.map(pick);
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
const db = new DatabaseSync(process.env.DATABASE_PATH || 'data/hr.sqlite');
try {
  db.exec('PRAGMA busy_timeout=5000');
  if (db.prepare('SELECT id FROM users WHERE email=?').get(normalized)) throw new Error(`An account with ${normalized} already exists.`);
  const password = process.env.ADD_ADMIN_PASSWORD || generatePassword();
  const id = randomUUID();
  db.prepare('INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, normalized, name, passwordHash(password), 'administrator', JSON.stringify(allPermissions), '[]', '[]', new Date().toISOString());
  auditEvent(db, { id: 'offline-admin-provisioning' }, {
    action: 'user.created', entity: 'users', recordId: id,
    reason: 'Offline administrator provisioning with local database access',
    after: { email: normalized, name, role: 'administrator' },
  });
  console.log('Administrator account created.');
  console.log(`  Email    : ${normalized}`);
  console.log(`  Name     : ${name}`);
  if (process.env.ADD_ADMIN_PASSWORD) console.log('  Password : (as supplied in ADD_ADMIN_PASSWORD)');
  else console.log(`  Password : ${password}`);
  console.log('\nSign in at http://127.0.0.1:4310 and change this password under account controls.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
