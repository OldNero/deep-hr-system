import path from 'node:path';
import { existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync,rmSync,statSync,copyFileSync,cpSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Backups are encrypted .amhr files written by scripts/backup.mjs. This module is
// the server-side face of that tool: it lists what exists, creates one on demand,
// and stages a restore so the swap happens at boot instead of under a live handle.

const pattern=/^deep-hr-[0-9TZ-]+-[a-f0-9]{6}\.amhr$/;

const dataPaths=()=>({
  database:path.resolve(process.env.DATABASE_PATH||'data/hr.sqlite'),
  archive:path.resolve(process.env.ARCHIVE_DATABASE_PATH||'data/hr-archive.sqlite'),
  storage:path.resolve(process.env.STORAGE_PATH||'storage'),
  key:path.resolve(process.env.KEY_PATH||'data/storage.key')
});
// Backups default to a folder beside the live database rather than inside the
// checkout: the deploy resets the code directory, the data directory is the one
// place that survives it.
const directory=()=>process.env.BACKUP_DIRECTORY?path.resolve(process.env.BACKUP_DIRECTORY):path.join(path.dirname(dataPaths().database),'backups');
const marker=()=>path.join(directory(),'pending-restore.json');
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');

function refuse(message,status){const error=new Error(message);error.status=status;return error;}

export function backupDirectory(){return directory();}

export function listBackups(){
  const folder=directory();
  if(!existsSync(folder))return [];
  return readdirSync(folder).filter(name=>pattern.test(name)).map(name=>{
    const info=statSync(path.join(folder,name));
    return {name,size:info.size,createdAt:info.mtime.toISOString()};
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}

export function backupPath(name){
  if(!pattern.test(String(name??'')))throw refuse('Unknown backup file',404);
  const file=path.join(directory(),String(name));
  if(!existsSync(file))throw refuse('Unknown backup file',404);
  return file;
}

export async function createBackupNow(password=process.env.BACKUP_PASSWORD){
  // A passphrase supplied by the administrator is used as-is, so a backup can
  // be taken and downloaded even when the server has no BACKUP_PASSWORD set.
  const passphrase=String(password??'');
  if(passphrase.length<16)throw refuse('Set a backup passphrase of at least 16 characters',400);
  const {createBackup}=await import('../scripts/backup.mjs');
  const result=createBackup({password:passphrase});
  const info=existsSync(result.filename)?statSync(result.filename):null;
  return {name:path.basename(result.filename),files:result.files,createdAt:result.createdAt,size:info?info.size:0};
}

export function pendingRestore(){
  const file=marker();
  if(!existsSync(file))return null;
  try{const plan=JSON.parse(readFileSync(file,'utf8'));return {stagedAt:plan.stagedAt,files:plan.files??0,source:plan.source??null};}catch{return null;}
}

export async function stageRestore({buffer,password,source=null}){
  if(!buffer||!buffer.length)throw refuse('Choose a backup file',400);
  if(buffer.subarray(0,8).toString()!=='AMHRBK01')throw refuse('This is not a Deep HR backup file',400);
  const folder=directory();mkdirSync(folder,{recursive:true});
  // Only one restore may be staged at a time; a second upload replaces the first.
  cancelRestore();
  for(const entry of readdirSync(folder))if(entry.startsWith('staged-'))rmSync(path.join(folder,entry),{recursive:true,force:true});
  const incoming=path.join(folder,`incoming-${stamp()}.amhr`);
  const target=path.join(folder,`staged-${stamp()}`);
  writeFileSync(incoming,buffer,{mode:0o600});
  try{
    const {restoreBackup}=await import('../scripts/backup.mjs');
    // restoreBackup decrypts, verifies both checksums and runs PRAGMA
    // integrity_check, so a corrupt or wrong-password upload never gets staged.
    const result=restoreBackup({backupPath:incoming,target,password});
    const plan={stagedAt:new Date().toISOString(),target,source:typeof source==='string'&&source.trim()?source.trim().slice(0,180):null,files:result.files};
    writeFileSync(marker(),JSON.stringify(plan),{mode:0o600});
    return {stagedAt:plan.stagedAt,files:plan.files,source:plan.source};
  }catch(error){
    rmSync(target,{recursive:true,force:true});
    throw refuse(error.message?.includes('auth')||error.message?.includes('Unsupported')?'The backup password is wrong or the file is damaged':'Restore could not be prepared',400);
  }finally{rmSync(incoming,{force:true});}
}

export function cancelRestore(){
  const file=marker();
  if(existsSync(file)){
    try{const plan=JSON.parse(readFileSync(file,'utf8'));if(plan.target)rmSync(plan.target,{recursive:true,force:true});}catch{}
    rmSync(file,{force:true});
  }
}

// Runs before the database is opened, so the replacement is a plain file copy.
// The current data is copied aside first; nothing is deleted.
export function applyPendingRestore(log=()=>{}){
  const file=marker();
  if(!existsSync(file))return null;
  const plan=JSON.parse(readFileSync(file,'utf8'));
  const paths=dataPaths();
  const safety=path.join(directory(),`pre-restore-${stamp()}`);
  mkdirSync(safety,{recursive:true});
  for(const [key,source] of Object.entries(paths)){
    if(key==='storage')continue;
    if(existsSync(source))copyFileSync(source,path.join(safety,path.basename(source)));
  }
  if(existsSync(paths.storage))cpSync(paths.storage,path.join(safety,'storage'),{recursive:true});
  const staged=plan.target;
  const stagedDatabase=path.join(staged,'data','hr.sqlite');
  if(!existsSync(stagedDatabase))throw new Error('Staged restore is missing its database; refusing to start from it.');
  mkdirSync(path.dirname(paths.database),{recursive:true});
  mkdirSync(paths.storage,{recursive:true});
  copyFileSync(stagedDatabase,paths.database);
  const stagedArchive=path.join(staged,'data','hr-archive.sqlite');
  if(existsSync(stagedArchive))copyFileSync(stagedArchive,paths.archive);
  const stagedKey=path.join(staged,'data','storage.key');
  if(existsSync(stagedKey))copyFileSync(stagedKey,paths.key);
  const stagedStorage=path.join(staged,'storage');
  if(existsSync(stagedStorage))cpSync(stagedStorage,paths.storage,{recursive:true});
  const db=new DatabaseSync(paths.database);
  try{
    db.exec('DELETE FROM sessions; DELETE FROM reset_tokens;');
    // Attachment rows carry absolute paths from the machine that took the
    // backup, so point them at this server's storage folder.
    for(const row of db.prepare('SELECT id,path FROM files').all())db.prepare('UPDATE files SET path=? WHERE id=?').run(path.join(paths.storage,path.basename(String(row.path).replaceAll('\\','/'))),row.id);
  }finally{db.close();}
  rmSync(staged,{recursive:true,force:true});
  rmSync(file,{force:true});
  log(`Restore applied from a backup staged at ${plan.stagedAt}; previous data kept in ${safety}`);
  return {restoredAt:new Date().toISOString(),safety,stagedAt:plan.stagedAt};
}
