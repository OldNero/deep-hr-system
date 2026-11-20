import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,readdirSync,rmSync} from 'node:fs';
import {randomBytes,createCipheriv,createHash} from 'node:crypto';
import {openDatabase,setSetting,getSetting} from '../server/db.mjs';
import {initBusiness,createRecord} from '../server/business.mjs';
import {listBackups,backupPath,createBackupNow,stageRestore,pendingRestore,cancelRestore,applyPendingRestore,backupDirectory} from '../server/backups.mjs';

const passphrase='Fictional-Backup-Passphrase-2026!';
const keys=['DATABASE_PATH','ARCHIVE_DATABASE_PATH','STORAGE_PATH','KEY_PATH','BACKUP_DIRECTORY','BACKUP_PASSWORD','STORAGE_KEY'];

async function withEnvironment(values,run){
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  for(const key of keys){if(values[key]===undefined)delete process.env[key];else process.env[key]=values[key];}
  try{return await run();}finally{for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
}

function fixture(){
  const folder=mkdtempSync(path.resolve('test-output','backup-panel-'));
  const database=path.join(folder,'data','hr.sqlite'),storage=path.join(folder,'storage'),key=path.join(folder,'data','storage.key'),archive=path.join(folder,'data','hr-archive.sqlite'),backups=path.join(folder,'backups');
  mkdirSync(path.dirname(database),{recursive:true});mkdirSync(storage,{recursive:true});
  const secret=randomBytes(32);writeFileSync(key,secret);
  const db=openDatabase(database);initBusiness(db);
  db.prepare('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)').run('panel-owner','panel@example.invalid','Panel owner','x:y','administrator',new Date().toISOString());
  setSetting(db,'company',{nameAr:'شركة اختبار النسخ',nameEn:'Backup panel company',timeZone:'Asia/Riyadh'});
  const branch=createRecord(db,'branches',{nameEn:'Panel branch'});
  const employee=createRecord(db,'employees',{number:'PANEL-1',nameEn:'Panel employee',branchId:branch.id,basicSalaryHalala:120000,joinDate:'2021-01-01'});
  const document=Buffer.from('%PDF-1.7\npanel attachment\n%%EOF');const id='11112222-3333-4444-5555-666677778888';
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);const encrypted=Buffer.concat([cipher.update(document),cipher.final()]);
  writeFileSync(path.join(storage,id+'.enc'),Buffer.concat([iv,cipher.getAuthTag(),encrypted]));
  db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,employee.id,'panel.pdf','application/pdf',document.length,'identity',path.join(storage,id+'.enc'),createHash('sha256').update(document).digest('hex'),'panel-owner',new Date().toISOString());
  db.close();
  return {folder,database,archive,storage,key,backups,employee:id};
}

test('backup panel lists, creates and stages a restore without touching live data',async()=>{
  const f=fixture();
  process.env.STORAGE_KEY&&delete process.env.STORAGE_KEY;
  await withEnvironment({DATABASE_PATH:f.database,ARCHIVE_DATABASE_PATH:f.archive,STORAGE_PATH:f.storage,KEY_PATH:f.key,BACKUP_DIRECTORY:f.backups,BACKUP_PASSWORD:passphrase},async()=>{
    assert.deepEqual(listBackups(),[]);
    assert.equal(backupDirectory(),f.backups);

    const created=await createBackupNow();
    assert.ok(created.name.endsWith('.amhr'));
    assert.ok(created.size>0);
    const listed=listBackups();
    assert.equal(listed.length,1);
    assert.equal(listed[0].name,created.name);
    assert.equal(backupPath(created.name),path.join(f.backups,created.name));
    assert.throws(()=>backupPath('../escape.amhr'),/Unknown backup file/);

    const bytes=readFileSync(path.join(f.backups,created.name));
    assert.equal(bytes.subarray(0,8).toString(),'AMHRBK01');
    assert.ok(!bytes.includes(Buffer.from('SQLite format 3')),'the archive must not contain a plain database');

    const staged=await stageRestore({buffer:bytes,password:passphrase});
    assert.equal(staged.files,1);
    const pending=pendingRestore();
    assert.ok(pending&&pending.files===1);

    // Staging is inert: the live database still holds the same row count.
    const live=openDatabase(f.database);const liveCount=live.prepare('SELECT count(*) n FROM employees').get().n;live.close();
    assert.equal(liveCount,1);

    cancelRestore();
    assert.equal(pendingRestore(),null);
    assert.equal(readdirSync(f.backups).filter(name=>name.startsWith('staged-')).length,0);
  });
});

test('applying a staged restore swaps the files and keeps the previous copy',async()=>{
  const f=fixture();
  await withEnvironment({DATABASE_PATH:f.database,ARCHIVE_DATABASE_PATH:f.archive,STORAGE_PATH:f.storage,KEY_PATH:f.key,BACKUP_DIRECTORY:f.backups,BACKUP_PASSWORD:passphrase},async()=>{
    const created=await createBackupNow();
    const bytes=readFileSync(path.join(f.backups,created.name));

    // Simulate later drift: a second employee added after the snapshot.
    const db=openDatabase(f.database);const branch=db.prepare("SELECT id FROM branches LIMIT 1").get();
    createRecord(db,'employees',{number:'PANEL-2',nameEn:'Added later',branchId:branch.id,basicSalaryHalala:99900,joinDate:'2024-01-01'});
    assert.equal(db.prepare('SELECT count(*) n FROM employees').get().n,2);db.close();

    await stageRestore({buffer:bytes,password:passphrase});
    const messages=[];const applied=applyPendingRestore(message=>messages.push(message));
    assert.ok(applied&&applied.safety&&existsSync(applied.safety));
    assert.equal(pendingRestore(),null);
    assert.equal(messages.length,1);

    const restored=openDatabase(f.database);
    try{
      assert.equal(restored.prepare('SELECT count(*) n FROM employees').get().n,1);
      const file=restored.prepare('SELECT * FROM files').get();
      assert.equal(path.dirname(file.path),f.storage);
      assert.ok(existsSync(file.path));
    }finally{restored.close();}
    assert.ok(existsSync(path.join(applied.safety,'hr.sqlite')),'previous database is kept aside');
  });
});

test('a wrong passphrase is refused and leaves nothing staged',async()=>{
  const f=fixture();
  await withEnvironment({DATABASE_PATH:f.database,ARCHIVE_DATABASE_PATH:f.archive,STORAGE_PATH:f.storage,KEY_PATH:f.key,BACKUP_DIRECTORY:f.backups,BACKUP_PASSWORD:passphrase},async()=>{
    const created=await createBackupNow();
    const bytes=readFileSync(path.join(f.backups,created.name));
    await assert.rejects(()=>stageRestore({buffer:bytes,password:'not-the-passphrase-at-all'}),/password is wrong|damaged/);
    assert.equal(pendingRestore(),null);
    assert.equal(readdirSync(f.backups).filter(name=>name.startsWith('staged-')).length,0);
    await assert.rejects(()=>stageRestore({buffer:Buffer.from('not a backup'),password:passphrase}),/not a Deep HR backup/);
  });
});
