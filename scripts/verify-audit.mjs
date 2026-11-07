import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const db=new DatabaseSync(process.env.DATABASE_PATH||'data/hr.sqlite',{readOnly:true});
try{let previous='GENESIS',count=0;for(const row of db.prepare('SELECT * FROM audit_events ORDER BY rowid').all()){
  if(row.previous_hash!==previous)throw new Error(`Audit chain break at event ${row.id}`);
  const values=[row.id,row.actor_id,row.at,row.action,row.entity,row.record_id,row.reason,row.changes,row.previous_hash],hash=createHash('sha256').update(JSON.stringify(values)).digest('hex');
  if(hash!==row.event_hash)throw new Error(`Audit digest mismatch at event ${row.id}`);previous=hash;count++;
}console.log(JSON.stringify({valid:true,events:count,lastHash:previous}));}catch(error){console.error(error.message);process.exitCode=1;}finally{db.close();}
