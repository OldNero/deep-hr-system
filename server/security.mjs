import { randomBytes, scryptSync, timingSafeEqual, createHash, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync,writeFileSync,mkdirSync,existsSync } from 'node:fs';
import path from 'node:path';

export const allPermissions={salary:true,identity:true,bank:true,medical:true,attachments:true,reports:true,exports:true,print:true};
export const defaultPermissions={salary:false,identity:false,bank:false,medical:false,attachments:false,reports:true,exports:false,print:false};
/** Employee self-service accounts see no classified fields by default. */
export const employeePermissions={salary:false,identity:false,bank:false,medical:false,attachments:false,reports:false,exports:false,print:false};
export const userRoles=['administrator','viewer','manager','employee'];
export const isEmployee=user=>user?.role==='employee';
export const isManager=user=>user?.role==='manager';
/** Manager and administrator may write; viewers and employees are read-only except self-service actions. */
export const canWrite=user=>user?.role==='administrator'||user?.role==='manager';
export function fail(message,status=400){throw Object.assign(new Error(message),{status});}
export const tokenHash = value=>createHash('sha256').update(value).digest('hex');
export function passwordHash(password){if(typeof password!=='string'||password.length<12||password.length>200)fail('Use a password of 12–200 characters / استخدم كلمة مرور من 12 إلى 200 حرف');const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`;}
export function checkPassword(password,hash){try{const [salt,key]=hash.split(':');const candidate=scryptSync(String(password),salt,64),expected=Buffer.from(key,'hex');return candidate.length===expected.length&&timingSafeEqual(candidate,expected);}catch{return false;}}
export function safeUser(row){if(!row)return null;return {id:row.id,name:row.name,email:row.email,role:row.role,employeeId:row.employee_id||null,permissions:row.role==='administrator'?allPermissions:row.role==='employee'?employeePermissions:{...defaultPermissions,...JSON.parse(row.permissions)},branches:JSON.parse(row.branches),modules:JSON.parse(row.modules),active:!!row.active,language:row.language,mfaEnabled:!!row.mfa_secret,version:row.version};}
export function createSession(db,userId){const token=randomBytes(32).toString('base64url'),now=Date.now();db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(tokenHash(token),userId,now+8*60*60*1000,now);return token;}
export function readSession(db,cookie=''){const token=Object.fromEntries(cookie.split(';').map(s=>{const p=s.trim().split('=');return [p[0],p.slice(1).join('=')];})).amhr_session;if(!token)return null;const row=db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires_at>? AND users.active=1').get(tokenHash(token),Date.now());return safeUser(row);}
export function throttle(db,key,limit=8,window=15*60*1000){const now=Date.now();let row=db.prepare('SELECT * FROM rate_limits WHERE key=?').get(key);if(!row||row.reset_at<=now){db.prepare('INSERT OR REPLACE INTO rate_limits VALUES(?,?,?)').run(key,1,now+window);return;}if(row.count>=limit)fail('Too many attempts; try later / محاولات كثيرة، حاول لاحقًا',429);db.prepare('UPDATE rate_limits SET count=count+1 WHERE key=?').run(key);}
let cachedKey;
function fileKey(){if(cachedKey)return cachedKey;if(process.env.STORAGE_KEY){cachedKey=Buffer.from(process.env.STORAGE_KEY,'hex');if(cachedKey.length!==32)fail('STORAGE_KEY must contain 64 hexadecimal characters',500);return cachedKey;}const filename=path.resolve(process.env.KEY_PATH||'data/storage.key');mkdirSync(path.dirname(filename),{recursive:true});if(!existsSync(filename))writeFileSync(filename,randomBytes(32),{mode:0o600,flag:'wx'});cachedKey=readFileSync(filename);return cachedKey;}
export function encrypt(buffer){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',fileKey(),iv),encrypted=Buffer.concat([cipher.update(buffer),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);}
export function decrypt(buffer){const decipher=createDecipheriv('aes-256-gcm',fileKey(),buffer.subarray(0,12));decipher.setAuthTag(buffer.subarray(12,28));return Buffer.concat([decipher.update(buffer.subarray(28)),decipher.final()]);}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newMfaSecret(){const bytes=randomBytes(20);let bits='',out='';for(const byte of bytes)bits+=byte.toString(2).padStart(8,'0');for(let i=0;i<bits.length;i+=5)out+=alphabet[parseInt(bits.slice(i,i+5),2)];return out;}
export function totp(secret,at=Date.now()){let bits='';for(const c of secret)bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');const bytes=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(at/30000)));const digest=createHmac('sha1',bytes).update(counter).digest();const offset=digest[19]&15;return ((digest.readUInt32BE(offset)&0x7fffffff)%1000000).toString().padStart(6,'0');}
export function verifyTotp(secret,code){return /^\d{6}$/.test(String(code))&&[-1,0,1].some(window=>totp(secret,Date.now()+window*30000)===String(code));}

const financialCollections=new Set(['advances','deductions','payroll']);
export function documentAllowed(db,user,document){
  if(user.role==='administrator')return true;
  if((document.requiredPermissions||[]).some(permission=>!user.permissions[permission]))return false;
  const source=document.snapshot?.template?.content||document.templateContent||'';
  const keys=[...source.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)].map(m=>m[1]);
  const fields=db.prepare('SELECT data FROM custom_fields').all().map(r=>JSON.parse(r.data));
  return keys.every(key=>{if(/^(salary|deductions?|advances?|payroll)\./.test(key)&&!user.permissions.salary)return false;if(!user.permissions.medical&&document.snapshot?.event?.type==='sick'&&/^leave\.(reason|sick|support|attach)/.test(key))return false;if(/iqama|identity|passport/.test(key)&&!user.permissions.identity)return false;if(/bank|iban/.test(key)&&!user.permissions.bank)return false;if(key.startsWith('custom.')){const f=fields.find(f=>f.key===key.slice(7));let c=f?.classification||'general';if(c==='health')c='medical';return !!f&&(c==='general'||user.permissions[c]);}return true;});
}
export function medicalRecordAllowed(db,user,collection,record){
  if(user.role==='administrator'||!['documents','notifications'].includes(collection))return true;
  const type=String(record.type||'').toLowerCase();let classification=record.classification||'general';
  if(classification==='health')classification='medical';
  if(classification==='general'){if(/health|medical/.test(type))classification='medical';else if(/iqama|passport|identity/.test(type))classification='identity';else if(/bank/.test(type))classification='bank';}
  if(classification!=='general'&&!user.permissions[classification])return false;
  if(record.field){const fields=db.prepare('SELECT data FROM custom_fields').all().map(r=>JSON.parse(r.data));const field=fields.find(f=>f.key===record.field);const c=field?.classification==='health'?'medical':field?.classification||'general';if(c!=='general'&&!user.permissions[c])return false;}
  return true;
}
export function canModule(user,module){return user.role==='administrator'||!user.modules.length||user.modules.includes(module);}
export function checkRecordScope(db,user,collection,record={}){
  if(!canModule(user,collection))fail('Access denied / غير مصرح',403);
  // Employee self-service accounts can only ever reach their own records.
  if(isEmployee(user)){const own=record.employeeId===user.employeeId||(collection==='employees'&&record.id===user.employeeId);if(!own)fail('Access denied / غير مصرح',403);return;}
  if(['policies','templates','customFields','departments','jobs','shifts','reminderRules','candidates','candidateDocuments','applications','applicationEvents','interviews','offers'].includes(collection)&&!record.branchId)return;
  if(user.branches.length){let branch=collection==='branches'?record.id:record.branchId;if(record.employeeId){try{const e=db.prepare('SELECT data FROM employees WHERE id=?').get(record.employeeId);branch=e?JSON.parse(e.data).branchId:branch;}catch{}}
    if(!branch||!user.branches.includes(branch))fail('Branch access denied / الفرع غير مصرح',403);
  }
}
export function project(db,user,value,collection='',scopeRecords=true){
  if(user.role==='administrator')return value;
  const p=user.permissions;
  if(collection&&(!canModule(user,collection)||(financialCollections.has(collection)&&!p.salary)))return Array.isArray(value)?[]:null;
  if(collection==='issued'&&value&&!Array.isArray(value)&&!documentAllowed(db,user,value))return null;
  if(Array.isArray(value))return value.filter(row=>{try{if(scopeRecords){if(collection==='issued'&&!documentAllowed(db,user,row))return false;if(collection==='customFields'){let classification=row.classification||'general';if(classification==='health')classification='medical';if(classification!=='general'&&!p[classification])return false;}if(!medicalRecordAllowed(db,user,collection,row))return false;if(row&&typeof row==='object'&&collection)checkRecordScope(db,user,collection,row);}return true;}catch{return false;}}).map(row=>project(db,user,row,collection,false));
  if(value&&typeof value==='object'){
    const out={};for(const [key,item]of Object.entries(value)){if(collection==='attendance'&&!p.medical&&(value.medicalReportFileId||value.manualStatus==='excused')&&['reason','whatsappReference','corrections','originalEvents'].includes(key))continue;
      if(collection==='issued'&&key==='snapshot')continue;
      if(collection==='leave'&&value.type==='sick'&&!p.medical&&['reason','sickBreakdown','supportingDocuments','sickPayBands'].includes(key))continue;
      if(!p.salary&&/salary|wage|payroll|allowance|earnings|netPay|advance|deduction|outstanding/i.test(key))continue;
      if(!p.identity&&/iqama|identityNumber|nationalId|passportNumber|idNumber/i.test(key))continue;
      if(!p.bank&&/iban|bank|accountNumber/i.test(key))continue;
      if(!p.medical&&/medical|health|diagnos|religion|sickPay/i.test(key))continue;
      if(!p.attachments&&/attachment|fileId/i.test(key))continue;
      if(['customValues','customValueOriginals','originalDates'].includes(key)){
        const allowed={};const fields=db.prepare('SELECT data FROM custom_fields').all().map(r=>JSON.parse(r.data));for(const [k,v]of Object.entries(item||{})){if(key==='originalDates'&&!k.startsWith('custom.')){allowed[k]=v;continue;}const def=fields.find(f=>f.key===(key==='originalDates'?k.slice(7):k));let classification=def?.classification||def?.permissionClassification||'general';if(classification==='health')classification='medical';if(def&&(classification==='general'||p[classification]))allowed[k]=v;}out[key]=key==='originalDates'?project(db,user,allowed,collection,false):allowed;
      }else {const collectionArray=scopeRecords&&!collection&&Array.isArray(item);out[key]=project(db,user,item,collectionArray?key:collection,collectionArray);}
    }return out;
  }return value;
}
