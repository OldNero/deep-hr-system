import { DatabaseSync } from 'node:sqlite';
import { createCipheriv,createDecipheriv,scryptSync,randomBytes,createHash } from 'node:crypto';
import { mkdirSync,readFileSync,writeFileSync,existsSync,readdirSync,rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function createBackup({databasePath=process.env.DATABASE_PATH||'data/hr.sqlite',archivePath=process.env.ARCHIVE_DATABASE_PATH||'data/hr-archive.sqlite',storagePath=process.env.STORAGE_PATH||'storage',keyPath=process.env.KEY_PATH||'data/storage.key',password=process.env.BACKUP_PASSWORD,directory=process.env.BACKUP_DIRECTORY||'backups'}={}){
  if(typeof password!=='string'||password.length<16)throw new Error('Set BACKUP_PASSWORD to at least 16 characters before creating backups.');
  const destination=path.resolve(directory);mkdirSync(destination,{recursive:true});const db=new DatabaseSync(databasePath),temporary=path.join(destination,randomBytes(8).toString('hex')+'.sqlite');
  const archiveTemporary=path.join(destination,randomBytes(8).toString('hex')+'.archive.sqlite');let archiveSnapshot=null;
  try{
    db.exec(`VACUUM INTO '${temporary.replaceAll("'","''")}'`);
    // The former-employee register is a separate database; carry it in the same
    // authenticated archive so a restore never silently loses departure history.
    if(existsSync(archivePath)){const archiveDb=new DatabaseSync(archivePath);try{archiveDb.exec(`VACUUM INTO '${archiveTemporary.replaceAll("'","''")}'`);}finally{archiveDb.close();}const archiveBytes=readFileSync(archiveTemporary);archiveSnapshot={database:archiveBytes.toString('base64'),databaseSha256:createHash('sha256').update(archiveBytes).digest('hex'),filename:'hr-archive.sqlite'};}
    const files=existsSync(storagePath)?readdirSync(storagePath).filter(n=>/^[a-f0-9-]+\.enc$/.test(n)).map(name=>({name,content:readFileSync(path.join(storagePath,name)).toString('base64')})):[];
    const database=readFileSync(temporary);const manifest={version:1,createdAt:new Date().toISOString(),database:database.toString('base64'),databaseSha256:createHash('sha256').update(database).digest('hex'),archive:archiveSnapshot,files,key:process.env.STORAGE_KEY?Buffer.from(process.env.STORAGE_KEY,'hex').toString('base64'):existsSync(keyPath)?readFileSync(keyPath).toString('base64'):null,jobsMustBeDisabledOnRestore:true};
    const encryptedMfa=db.prepare('SELECT id FROM users WHERE mfa_secret IS NOT NULL OR mfa_pending IS NOT NULL LIMIT 1').get();
    if((files.length||encryptedMfa||manifest.key)&&(!manifest.key||Buffer.from(manifest.key,'base64').length!==32))throw new Error('Protected encryption key is missing or invalid; an unrestorable backup will not be created.');
    const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(password,salt,32),cipher=createCipheriv('aes-256-gcm',key,iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(manifest),'utf8'),cipher.final()]);
    const filename=path.join(destination,`deep-hr-${new Date().toISOString().replace(/[:.]/g,'-')}-${randomBytes(3).toString('hex')}.amhr`);writeFileSync(filename,Buffer.concat([Buffer.from('AMHRBK01'),salt,iv,cipher.getAuthTag(),encrypted]),{flag:'wx',mode:0o600});
    db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('backupStatus',JSON.stringify({lastSuccess:new Date().toISOString(),filename:path.basename(filename),encrypted:true,files:files.length}));return {filename,files:files.length,createdAt:manifest.createdAt};
  }finally{db.close();if(existsSync(temporary))rmSync(temporary);if(existsSync(archiveTemporary))rmSync(archiveTemporary);}
}
export function restoreBackup({backupPath,target,password=process.env.BACKUP_PASSWORD}={}){
  if(!target||!backupPath)throw new Error('Supply a backup file and a new isolated target directory.');const destination=path.resolve(target);if(existsSync(destination))throw new Error('Restore target must not exist; production data will never be overwritten.');
  const buffer=readFileSync(backupPath);if(buffer.subarray(0,8).toString()!=='AMHRBK01')throw new Error('Unsupported backup format');const key=scryptSync(String(password||''),buffer.subarray(8,24),32),decipher=createDecipheriv('aes-256-gcm',key,buffer.subarray(24,36));decipher.setAuthTag(buffer.subarray(36,52));const manifest=JSON.parse(Buffer.concat([decipher.update(buffer.subarray(52)),decipher.final()]).toString());
  const database=Buffer.from(manifest.database,'base64');if(createHash('sha256').update(database).digest('hex')!==manifest.databaseSha256)throw new Error('Database checksum mismatch');mkdirSync(path.join(destination,'data'),{recursive:true});mkdirSync(path.join(destination,'storage'));writeFileSync(path.join(destination,'data','hr.sqlite'),database,{mode:0o600});if(manifest.archive){const archive=Buffer.from(manifest.archive.database,'base64');if(createHash('sha256').update(archive).digest('hex')!==manifest.archive.databaseSha256)throw new Error('Archive database checksum mismatch');writeFileSync(path.join(destination,'data','hr-archive.sqlite'),archive,{mode:0o600});}if(manifest.key)writeFileSync(path.join(destination,'data','storage.key'),Buffer.from(manifest.key,'base64'),{mode:0o600});
  for(const file of manifest.files){if(!/^[a-f0-9-]+\.enc$/.test(file.name))throw new Error('Unsafe attachment name in backup');writeFileSync(path.join(destination,'storage',file.name),Buffer.from(file.content,'base64'),{mode:0o600});}
  const db=new DatabaseSync(path.join(destination,'data','hr.sqlite'));try{if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw new Error('Restored database integrity check failed');db.exec('DELETE FROM sessions; DELETE FROM reset_tokens;');for(const file of db.prepare('SELECT id,path FROM files').all())db.prepare('UPDATE files SET path=? WHERE id=?').run(path.join(destination,'storage',path.basename(file.path.replaceAll('\\','/'))),file.id);db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('restoration',JSON.stringify({isolated:true,restoredAt:new Date().toISOString(),sourceCreatedAt:manifest.createdAt,jobsDisabled:true}));}finally{db.close();}
  writeFileSync(path.join(destination,'.env'),`JOBS_DISABLED=true\nDATABASE_PATH=${path.join(destination,'data','hr.sqlite').replaceAll('\\','/')}\nARCHIVE_DATABASE_PATH=${path.join(destination,'data','hr-archive.sqlite').replaceAll('\\','/')}\nSTORAGE_PATH=${path.join(destination,'storage').replaceAll('\\','/')}\nKEY_PATH=${path.join(destination,'data','storage.key').replaceAll('\\','/')}\nHOST=127.0.0.1\nPORT=4311\n`,{mode:0o600});
  return {target:destination,files:manifest.files.length,integrity:'ok',jobsDisabled:true,sessionsRevoked:true};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const result=process.argv[2]==='restore'?restoreBackup({backupPath:process.argv[3],target:process.argv[4]}):createBackup();console.log(JSON.stringify(result,null,2));}catch(error){console.error(error.message);process.exitCode=1;}
}
