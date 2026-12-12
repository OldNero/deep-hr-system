// Mints a dev session cookie for the screenshot rig without going through the
// login endpoint (which is rate limited). Development use only.
import { randomBytes, createHash } from 'node:crypto';
import fs from 'node:fs';
import { openDatabase } from './server/db.mjs';

const db = openDatabase(process.env.DATABASE_PATH || 'C:/hr-data-dev/data/hr.sqlite');
const email = process.env.UI_EMAIL || 'ui@demo.local';
const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
if (!user) throw new Error(`no user ${email}`);

const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
const now = Date.now();
db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash, user.id, now + 8 * 60 * 60 * 1000, now);
db.close();

const origin = process.env.BASE || 'http://127.0.0.1:5173';
const state = {
  cookies: [
    {
      name: 'amhr_session',
      value: token,
      domain: '127.0.0.1',
      path: '/',
      expires: Math.floor(now / 1000) + 8 * 60 * 60,
      httpOnly: true,
      secure: false,
      sameSite: 'Strict',
    },
  ],
  origins: [{ origin, localStorage: [] }],
};
fs.writeFileSync('.tmp-ui-state.json', JSON.stringify(state, null, 1));
console.log('session cookie written for', email);

