import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {tokenHash} from '../server/security.mjs';
import {auditEvent} from '../server/db.mjs';
// This is an offline owner recovery tool. Possession of the database directory is required.
const email=process.argv[2];if(!email){console.error('Usage: node scripts/recover-owner.mjs owner@company.example');process.exit(1);}
const db=new DatabaseSync(process.env.DATABASE_PATH||'data/hr.sqlite');try{
  const user=db.prepare("SELECT id FROM users WHERE email=? AND role='administrator' AND active=1").get(email.toLowerCase());if(!user)throw new Error('No active administrator with that email.');
  const token=randomBytes(32).toString('base64url');db.prepare('INSERT INTO reset_tokens VALUES(?,?,?,0)').run(tokenHash(token),user.id,Date.now()+30*60*1000);auditEvent(db,{id:'offline-owner-recovery'},{action:'password.recovery-token-issued',entity:'users',recordId:user.id,reason:'Local database owner recovery tool'});
  console.log('One-time recovery token (expires in 30 minutes):\n'+token+'\nEnter this in the local sign-in screen. Existing MFA remains required.');
}catch(error){console.error(error.message);process.exitCode=1;}finally{db.close();}
