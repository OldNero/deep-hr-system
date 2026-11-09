import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {fail} from './security.mjs';
import {isTrashed} from './trash.mjs';
const tables={privacyRequests:'privacy_requests',processingPurposes:'processing_purposes'};
const text=z.string().trim().min(1).max(4000);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Invalid calendar date');
const request=z.object({employeeId:z.string().uuid(),type:z.enum(['access','correction','deletion','restriction']),requestedDate:date,dueDate:date.optional().or(z.literal('')),status:z.enum(['pending','in_review','closed']).default('pending'),reason:text,resolution:z.string().trim().max(4000).optional(),completionReference:z.string().trim().max(200).optional()}).refine(v=>v.status!=='closed'||!!v.resolution&&!!v.completionReference,{message:'Closing a request requires a documented resolution and completion reference'});
const purpose=z.object({nameAr:text,nameEn:text.optional().or(z.literal('')),purpose:text,legalBasis:text,categories:z.union([text,z.array(text).min(1)]).transform(value=>Array.isArray(value)?value:value.split(',').map(s=>s.trim()).filter(Boolean)),retentionDays:z.coerce.number().int().min(1).max(36500),reviewDate:date,status:z.enum(['draft','approved','archived']).default('draft'),approvedBy:z.string().trim().max(200).optional(),reason:z.string().trim().max(4000).optional()}).refine(v=>v.status!=='approved'||!!v.approvedBy&&!!v.reason,{message:'Policy approval requires the responsible controller and a recorded decision'});
export function initPrivacy(db){db.exec(`CREATE TABLE IF NOT EXISTS privacy_requests(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);CREATE TABLE IF NOT EXISTS processing_purposes(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);CREATE INDEX IF NOT EXISTS privacy_request_employee ON privacy_requests(employee_id);CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,description TEXT NOT NULL,applied_at TEXT NOT NULL);`);const newest=db.prepare('SELECT max(version) version FROM schema_migrations').get().version;if(newest>1)fail('This database requires a newer application version',503);db.prepare('INSERT OR IGNORE INTO schema_migrations VALUES(1,?,?)').run('Initial local HR schema and privacy request register',new Date().toISOString());}
const unpack=row=>row?{...JSON.parse(row.data),id:row.id,version:row.version,createdAt:row.created_at,updatedAt:row.updated_at}:null;
export function listPrivacy(db,collection){return db.prepare(`SELECT r.* FROM ${tables[collection]} r WHERE NOT EXISTS(SELECT 1 FROM trash_items t WHERE t.collection=? AND t.record_id=r.id) ORDER BY r.created_at DESC`).all(collection).map(unpack);}
export function handlePrivacy({db,user,method,path,body={},audit}){
  const [, ,collection,id]=path.split('/');if(!tables[collection])return null;if(user.role!=='administrator')fail('Administrator access is required for the privacy register',403);
  if(id&&isTrashed(db,collection,id))fail('Record is in the recycle bin',404);
  if(method==='GET'){if(id){const record=unpack(db.prepare(`SELECT * FROM ${tables[collection]} WHERE id=?`).get(id));if(!record)fail('Record not found',404);return {data:record};}return {data:listPrivacy(db,collection)};}
  if(!['POST','PUT'].includes(method))fail('Privacy requests retain their history; update the resolution instead',405);
  const old=id?unpack(db.prepare(`SELECT * FROM ${tables[collection]} WHERE id=?`).get(id)):null;if(id&&!old)fail('Record not found',404);if(old&&old.version!==body.version)fail('Record changed; refresh and retry',409);
  const data=(collection==='privacyRequests'?request:purpose).parse({...old,...body});
  if(old&&collection==='privacyRequests'&&data.employeeId!==old.employeeId)fail('The data subject of an existing request cannot be changed',409);
  if(collection==='privacyRequests'&&!db.prepare('SELECT id FROM employees WHERE id=?').get(data.employeeId))fail('Employee not found',404);
  const recordId=id||randomUUID(),at=new Date().toISOString();db.exec('BEGIN IMMEDIATE');try{
    if(id)db.prepare(`UPDATE ${tables[collection]} SET data=?,version=version+1,updated_at=? WHERE id=?`).run(JSON.stringify(data),at,id);
    else if(collection==='privacyRequests')db.prepare('INSERT INTO privacy_requests VALUES(?,?,?,?,?,?)').run(recordId,data.employeeId,JSON.stringify(data),1,at,at);
    else db.prepare('INSERT INTO processing_purposes VALUES(?,?,?,?,?)').run(recordId,JSON.stringify(data),1,at,at);
    const record=unpack(db.prepare(`SELECT * FROM ${tables[collection]} WHERE id=?`).get(recordId));audit({action:id?'privacy.updated':'privacy.created',entity:collection,recordId,before:old,after:record,reason:data.reason});db.exec('COMMIT');return {status:id?200:201,data:record};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
