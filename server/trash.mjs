import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';

const tables = Object.freeze({
  branches:'branches', departments:'departments', jobs:'jobs', employees:'employees', customFields:'custom_fields',
  contracts:'contracts', documents:'documents', shifts:'shifts', shiftAssignments:'shift_assignments', attendance:'attendance',
  leave:'leave_records', advances:'advances', deductions:'deductions', shortages:'shortages', payroll:'payroll', templates:'templates',
  issued:'issued_documents', notifications:'notifications', policies:'policies', reminderRules:'reminder_rules',
  privacyRequests:'privacy_requests', processingPurposes:'processing_purposes', files:'files', imports:'import_batches'
});

export function isTrashed(db,collection,recordId) {
  return !!db.prepare('SELECT 1 FROM trash_items WHERE collection=? AND record_id=?').get(collection,recordId);
}

function rawRow(db,collection,recordId) {
  const table=tables[collection];
  if(!table)throw Object.assign(new Error('This record type cannot be moved to trash'),{status:400});
  return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(recordId);
}

function jsonRecord(row) {
  if(typeof row?.data==='string')try{return JSON.parse(row.data);}catch{return {};}
  return row||{};
}

function hasFileReferences(db,fileId) {
  return !!db.prepare("SELECT 1 FROM documents WHERE json_extract(data,'$.fileId')=? UNION ALL SELECT 1 FROM attendance WHERE json_extract(data,'$.medicalReportFileId')=? LIMIT 1").get(fileId,fileId);
}

function trashLabel(db,collection,row) {
  const record=jsonRecord(row);
  const employeeId=record.employeeId||row.employee_id;
  let employeeName='';
  if(employeeId){const employee=db.prepare("SELECT data FROM employees WHERE id=?").get(employeeId);if(employee){const e=JSON.parse(employee.data);employeeName=e.nameAr||e.nameEn||e.iqamaNumber||'';}}
  const label=record.nameAr||record.nameEn||record.name||record.title||record.filename||row.name||row.filename||record.type||record.period||record.workDate||record.startDate||record.id||row.id;
  return {label:String(label||row.id),employeeName,employeeId:employeeId||null};
}

export function listTrash(db) {
  return db.prepare('SELECT * FROM trash_items ORDER BY deleted_at DESC,id').all().map(item=>{
    const snapshot=JSON.parse(item.snapshot),label=trashLabel(db,item.collection,snapshot);
    return {id:item.id,collection:item.collection,recordId:item.record_id,deletedAt:item.deleted_at,deletedBy:item.deleted_by,reason:item.reason,...label};
  });
}


/** الجداول التي ما زالت تشير إلى هذا السجل، مع عدد الصفوف. */
function referencingRows(db, table, id) {
  const out = [];
  let tables = [];
  try { tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name); } catch { return out; }
  for (const name of tables) {
    if (name === table || name === 'trash_items' || name.startsWith('sqlite_')) continue;
    let keys = [];
    try { keys = db.prepare(`PRAGMA foreign_key_list(${name})`).all(); } catch { continue; }
    for (const key of keys) {
      if (key.table !== table) continue;
      try {
        const count = db.prepare(`SELECT COUNT(*) n FROM ${name} WHERE ${key.from}=?`).get(id).n;
        if (count) out.push({ table: name, column: key.from, count });
      } catch {}
    }
  }
  return out.sort((a, b) => b.count - a.count);
}

function restrictTrash(db,collection,row,opts={}) {
  const record=jsonRecord(row),status=record.status;
  if(collection==='leave'&&['approved','completed'].includes(status))throw Object.assign(new Error('Cancel approved leave and reverse its balance entry before moving it to trash'),{status:409});
  if(collection==='advances'){const outstanding=Number(record.outstandingHalala||0);if(['disbursed','partially_repaid'].includes(status)||outstanding>0)throw Object.assign(new Error('This advance still has an outstanding balance. Settle or reverse it before moving it to trash'),{status:409});}
  if(collection==='deductions'&&status==='posted')throw Object.assign(new Error('Reverse the posted deduction before moving it to trash'),{status:409});
  if(collection==='payroll'){
    // A payroll the run has already prepared carries payroll_prepared ledger rows.
    // Removal is only safe after the caller wrote their reversals, which only the
    // payroll discard action does; through the plain recycle-bin route a locked,
    // approved or validated payroll must first be undone.
    const blocked=opts.preparationReversed?['settled','paid']:['validated','approved','locked','settled','paid'];
    if(blocked.includes(status))throw Object.assign(new Error(opts.preparationReversed?'A settled or paid payroll cannot be removed':'Only draft payroll can be moved to trash'),{status:409});
  }
  if(collection==='attendance'&&record.workDate){
    const locked=db.prepare("SELECT id FROM payroll WHERE json_extract(data,'$.period')=? AND json_extract(data,'$.status') IN ('locked','settled','paid') LIMIT 1").get(record.workDate.slice(0,7));
    if(locked)throw Object.assign(new Error('Attendance in a locked payroll period cannot be moved to trash'),{status:409});
  }
  if(collection==='files'&&hasFileReferences(db,row.id))throw Object.assign(new Error('Remove or retain records that reference this attachment before moving it to trash'),{status:409});
}

export function moveToTrash(db,{collection,recordId,userId,reason,audit,preparationReversed=false}) {
  const row=rawRow(db,collection,recordId);
  if(!row)throw Object.assign(new Error('Record not found'),{status:404});
  if(isTrashed(db,collection,recordId))throw Object.assign(new Error('Record is already in the recycle bin'),{status:409});
  restrictTrash(db,collection,row,{preparationReversed});
  if(typeof reason!=='string'||!reason.trim()||reason.trim().length>4000)throw Object.assign(new Error('A reason of 1–4000 characters is required'),{status:400});
  const id=randomUUID(),deletedAt=new Date().toISOString(),snapshot=JSON.stringify(row);
  db.prepare('INSERT INTO trash_items(id,collection,record_id,snapshot,deleted_by,deleted_at,reason) VALUES(?,?,?,?,?,?,?)').run(id,collection,recordId,snapshot,userId||null,deletedAt,reason.trim());
  audit?.({action:'record.trashed',entity:collection,recordId,reason:reason.trim(),details:{trashId:id,deletedAt}});
  return {id,collection,recordId,deletedAt,...trashLabel(db,collection,row)};
}

function trashItem(db,id) {
  const item=db.prepare('SELECT * FROM trash_items WHERE id=?').get(id);
  if(!item)throw Object.assign(new Error('Recycle-bin item not found'),{status:404});
  return item;
}

export function restoreFromTrash(db,{id,userId,reason,audit}) {
  const item=trashItem(db,id),table=tables[item.collection];
  if(!table)throw Object.assign(new Error('This record type cannot be restored'),{status:409});
  let row=rawRow(db,item.collection,item.record_id);
  if(!row){
    const snapshot=JSON.parse(item.snapshot),columns=Object.keys(snapshot);
    if(!columns.length||columns.some(column=>!/^[a-z_]+$/.test(column)))throw Object.assign(new Error('Stored record snapshot is invalid'),{status:409});
    try{db.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).run(...columns.map(column=>snapshot[column]));}
    catch{throw Object.assign(new Error('Record cannot be restored until its linked records are restored'),{status:409});}
    row=rawRow(db,item.collection,item.record_id);
  }
  db.prepare('DELETE FROM trash_items WHERE id=?').run(id);
  audit?.({action:'record.restored',entity:item.collection,recordId:item.record_id,reason:reason||'Restored from recycle bin',details:{trashId:id,deletedAt:item.deleted_at,restoredBy:userId}});
  return {id:item.id,collection:item.collection,recordId:item.record_id,...trashLabel(db,item.collection,row)};
}

export function permanentlyDeleteFromTrash(db,{id,userId,reason,audit}) {
  const item=trashItem(db,id),table=tables[item.collection],row=rawRow(db,item.collection,item.record_id);
  if(!table)throw Object.assign(new Error('This record type cannot be permanently deleted'),{status:409});
  if(!row)throw Object.assign(new Error('Original record is missing; remove this recycle-bin entry through database maintenance'),{status:409});
  if(typeof reason!=='string'||!reason.trim()||reason.trim().length>4000)throw Object.assign(new Error('A permanent-deletion reason of 1–4000 characters is required'),{status:400});
  const filePath=item.collection==='files'?row.path:null;
  let resolvedFilePath;
  if(filePath){
    if(hasFileReferences(db,item.record_id))throw Object.assign(new Error('Remove or retain records that reference this attachment before permanent deletion'),{status:409});
    const storageRoot=path.resolve(process.env.STORAGE_PATH||'storage'),candidate=path.resolve(filePath);
    if(candidate===storageRoot||!candidate.startsWith(storageRoot+path.sep))throw Object.assign(new Error('File is outside the managed storage folder'),{status:409});
    resolvedFilePath=candidate;
  }
  try{
    // An employee's own salary and job snapshots, plus the alerts derived from
    // them, are part of the record being erased, so they go with it. Records of
    // real business (contracts, attendance, leave, advances, deductions, issued
    // documents, the finance ledger) are deliberately left to block the delete.
    if(item.collection==='employees'){
      db.prepare('DELETE FROM salary_history WHERE employee_id=?').run(item.record_id);
      db.prepare('DELETE FROM employment_history WHERE employee_id=?').run(item.record_id);
      db.prepare('DELETE FROM notifications WHERE employee_id=?').run(item.record_id);
    }
    const deleted=db.prepare(`DELETE FROM ${table} WHERE id=?`).run(item.record_id);
    if(!deleted.changes)throw new Error('Record was not deleted');
    db.prepare('DELETE FROM trash_items WHERE id=?').run(id);
    audit?.({action:'record.permanently-deleted',entity:item.collection,recordId:item.record_id,reason:reason.trim(),details:{trashId:id,deletedAt:item.deleted_at,deletedBy:userId}});
  }catch(error){
    if(error.code?.startsWith('SQLITE_CONSTRAINT')||/FOREIGN KEY constraint failed/.test(error.message)){
      let label=item.collection,ledger=0;
      try{label=trashLabel(db,item.collection,JSON.parse(item.snapshot||'{}')).label||item.collection;}catch{}
      try{ledger=db.prepare('SELECT COUNT(*) n FROM finance_ledger WHERE record_id=?').get(item.record_id).n;}catch{}
      const linked=referencingRows(db,item.collection,item.record_id);
      const held=[
        ledger>0?`${ledger} ledger ${ledger===1?'entry':'entries'}`:'',
        ...linked.map(entry=>`${entry.count} in ${entry.table}`),
      ].filter(Boolean).join(', ')||'other records';
      throw Object.assign(new Error(`Cannot permanently delete «${label}» (${item.collection}): still referenced by ${held}. Resolve those first.`),{status:409,blockedBy:label,ledgerEntries:ledger,linked});
    }
    throw error;
  }
  return {id:item.id,collection:item.collection,recordId:item.record_id,deleted:true,cleanupPath:resolvedFilePath&&existsSync(resolvedFilePath)?resolvedFilePath:null};
}
