import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync,readdirSync} from 'node:fs';
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {openDatabase,setSetting,getSetting} from '../server/db.mjs';
import {initBusiness,createRecord} from '../server/business.mjs';
import {passwordHash,createSession,tokenHash} from '../server/security.mjs';
import {createBackup,restoreBackup} from '../scripts/backup.mjs';

const backupPassword='Fictional-Backup-Passphrase-2026!';
const sourceDocument=Buffer.from('%PDF-1.7\nFictional protected backup document\n%%EOF');
mkdirSync('test-output',{recursive:true});
function fixture(){
  const folder=mkdtempSync(path.resolve('test-output','backup-evidence-'));const databasePath=path.join(folder,'source','hr.sqlite');const storagePath=path.join(folder,'source','storage');const keyPath=path.join(folder,'source','storage.key');const directory=path.join(folder,'snapshots');
  mkdirSync(storagePath,{recursive:true});const key=randomBytes(32);writeFileSync(keyPath,key);
  const db=openDatabase(databasePath);initBusiness(db);const ownerId='fictional-backup-owner';
  db.prepare('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)').run(ownerId,'backup-owner@example.invalid','Fictional backup owner',passwordHash('Fictional-Owner-Backup-Password!'),'administrator',new Date().toISOString());
  setSetting(db,'company',{nameAr:'شركة اختبار النسخ الاحتياطي',nameEn:'Fictional backup company',timeZone:'Asia/Riyadh'});
  const branch=createRecord(db,'branches',{nameEn:'Fictional branch'});const employee=createRecord(db,'employees',{number:'BACKUP-0001',nameEn:'Fictional persisted backup employee',branchId:branch.id,basicSalaryHalala:350010,joinDate:'2020-01-01'});
  createSession(db,ownerId);db.prepare('INSERT INTO reset_tokens VALUES(?,?,?,0)').run(tokenHash('fictional-reset-token'),ownerId,Date.now()+60000);
  const fileId='aabbccdd-1111-2222-3333-444455556666';const filename=path.join(storagePath,fileId+'.enc');
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);const ciphertext=Buffer.concat([cipher.update(sourceDocument),cipher.final()]);writeFileSync(filename,Buffer.concat([iv,cipher.getAuthTag(),ciphertext]));
  db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?,?,?)').run(fileId,employee.id,'Fictional evidence.pdf','application/pdf',sourceDocument.length,'identity',filename,createHash('sha256').update(sourceDocument).digest('hex'),ownerId,new Date().toISOString());
  db.close();return {folder,databasePath,storagePath,keyPath,directory,fileId,employee,key};
}
function snapshot(f){const inherited=process.env.STORAGE_KEY;delete process.env.STORAGE_KEY;try{return createBackup({...f,password:backupPassword});}finally{if(inherited!==undefined)process.env.STORAGE_KEY=inherited;}}

test('encrypted backup restores isolated database and attachments while revoking sessions and disabling jobs',()=>{
  const f=fixture(),backup=snapshot(f);assert.equal(backup.files,1);assert.ok(backup.filename.endsWith('.amhr'));
  const bytes=readFileSync(backup.filename);assert.equal(bytes.subarray(0,8).toString(),'AMHRBK01');assert.ok(!bytes.includes(Buffer.from('SQLite format 3')));assert.ok(!bytes.includes(sourceDocument));
  const target=path.join(f.folder,'restored');const result=restoreBackup({backupPath:backup.filename,target,password:backupPassword});assert.deepEqual({integrity:result.integrity,jobsDisabled:result.jobsDisabled,sessionsRevoked:result.sessionsRevoked,files:result.files},{integrity:'ok',jobsDisabled:true,sessionsRevoked:true,files:1});
  const restored=openDatabase(path.join(target,'data','hr.sqlite'));try{
    assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(restored.prepare('SELECT count(*) count FROM employees').get().count,1);
    const employee=JSON.parse(restored.prepare('SELECT data FROM employees WHERE id=?').get(f.employee.id).data);assert.equal(employee.number,'BACKUP-0001');assert.equal(employee.basicSalaryHalala,350010);
    assert.equal(restored.prepare('SELECT count(*) count FROM users').get().count,1);assert.equal(restored.prepare('SELECT count(*) count FROM sessions').get().count,0);assert.equal(restored.prepare('SELECT count(*) count FROM reset_tokens').get().count,0);
    const state=getSetting(restored,'restoration');assert.equal(state.isolated,true);assert.equal(state.jobsDisabled,true);
    const file=restored.prepare('SELECT * FROM files WHERE id=?').get(f.fileId);assert.equal(file.path,path.join(target,'storage',f.fileId+'.enc'));assert.ok(existsSync(file.path));
    const restoredKey=readFileSync(path.join(target,'data','storage.key'));assert.deepEqual(restoredKey,f.key);const encrypted=readFileSync(file.path),decipher=createDecipheriv('aes-256-gcm',restoredKey,encrypted.subarray(0,12));decipher.setAuthTag(encrypted.subarray(12,28));const plaintext=Buffer.concat([decipher.update(encrypted.subarray(28)),decipher.final()]);assert.deepEqual(plaintext,sourceDocument);assert.equal(createHash('sha256').update(plaintext).digest('hex'),file.sha256);
  }finally{restored.close();}
  const environment=readFileSync(path.join(target,'.env'),'utf8');assert.match(environment,/^JOBS_DISABLED=true$/m);assert.match(environment,/^HOST=127\.0\.0\.1$/m);assert.match(environment,/^PORT=4311$/m);
  const source=openDatabase(f.databasePath);try{assert.equal(source.prepare('SELECT count(*) count FROM sessions').get().count,1);assert.equal(source.prepare('SELECT count(*) count FROM reset_tokens').get().count,1);assert.equal(getSetting(source,'backupStatus').encrypted,true);}finally{source.close();}
});

test('wrong backup password and authenticated-ciphertext tampering fail without creating a restore target',()=>{
  const f=fixture(),backup=snapshot(f),wrongTarget=path.join(f.folder,'wrong-password');
  assert.throws(()=>restoreBackup({backupPath:backup.filename,target:wrongTarget,password:'Incorrect-Fictional-Password!'}));assert.equal(existsSync(wrongTarget),false);
  const tampered=Buffer.from(readFileSync(backup.filename));tampered[tampered.length-1]^=1;const tamperedPath=path.join(f.folder,'tampered.amhr');writeFileSync(tamperedPath,tampered);const tamperedTarget=path.join(f.folder,'tampered-target');
  assert.throws(()=>restoreBackup({backupPath:tamperedPath,target:tamperedTarget,password:backupPassword}));assert.equal(existsSync(tamperedTarget),false);
});

test('restore never overwrites an existing target and backup rejects an inadequate password',()=>{
  const f=fixture(),backup=snapshot(f),target=path.join(f.folder,'existing');mkdirSync(target);const marker=path.join(target,'preserve.txt');writeFileSync(marker,'Existing data must survive');
  assert.throws(()=>restoreBackup({backupPath:backup.filename,target,password:backupPassword}),/must not exist/);assert.equal(readFileSync(marker,'utf8'),'Existing data must survive');
  assert.throws(()=>createBackup({...f,password:'too-short'}),/at least 16/);
});

test('encrypted MFA requires a valid recovery key even when there are no attachments',()=>{
  for(const missing of [true,false]){
    const f=fixture(),db=openDatabase(f.databasePath);try{db.exec('DELETE FROM files');db.prepare('UPDATE users SET mfa_secret=?').run('fictional-encrypted-MFA-secret');}finally{db.close();}
    rmSync(path.join(f.storagePath,f.fileId+'.enc'));if(missing)rmSync(f.keyPath);else writeFileSync(f.keyPath,Buffer.alloc(8));
    assert.throws(()=>snapshot(f),/encryption key/i);assert.equal(readdirSync(f.directory).filter(name=>name.endsWith('.amhr')).length,0);
    const source=openDatabase(f.databasePath);try{assert.equal(getSetting(source,'backupStatus'),null);}finally{source.close();}
  }
});

test('a backup without attachments preserves encrypted MFA and its decryption key',()=>{
  const f=fixture(),secret='FICTIONAL-MFA-RECOVERY-SECRET',iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',f.key,iv),ciphertext=Buffer.concat([cipher.update(secret),cipher.final()]),encrypted=Buffer.concat([iv,cipher.getAuthTag(),ciphertext]);
  const db=openDatabase(f.databasePath);try{db.exec('DELETE FROM files');db.prepare('UPDATE users SET mfa_secret=?').run(encrypted.toString('base64'));}finally{db.close();}rmSync(path.join(f.storagePath,f.fileId+'.enc'));
  const backup=snapshot(f),target=path.join(f.folder,'mfa-restored');assert.equal(backup.files,0);restoreBackup({backupPath:backup.filename,target,password:backupPassword});
  const restored=openDatabase(path.join(target,'data','hr.sqlite'));try{const protectedSecret=Buffer.from(restored.prepare('SELECT mfa_secret FROM users').get().mfa_secret,'base64'),restoredKey=readFileSync(path.join(target,'data','storage.key')),decipher=createDecipheriv('aes-256-gcm',restoredKey,protectedSecret.subarray(0,12));decipher.setAuthTag(protectedSecret.subarray(12,28));assert.equal(Buffer.concat([decipher.update(protectedSecret.subarray(28)),decipher.final()]).toString(),secret);}finally{restored.close();}
});
