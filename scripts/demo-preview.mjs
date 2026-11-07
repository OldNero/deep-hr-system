import {randomBytes,randomUUID} from 'node:crypto';
import path from 'node:path';
import {mkdirSync} from 'node:fs';
import {openDatabase,setSetting} from '../server/db.mjs';
import {passwordHash,allPermissions} from '../server/security.mjs';
import {createApplication} from '../server/index.mjs';
import {seedDemo,runReminders} from '../server/business.mjs';
mkdirSync('test-output',{recursive:true});
const filename=process.argv[2]?path.resolve(process.argv[2]):path.resolve('test-output',`preview-${Date.now()}.sqlite`);
if(!filename.startsWith(path.resolve('test-output')+path.sep))throw new Error('Demonstrations must use a database inside test-output.');
// Keep every demonstration artifact separate from the real company workspace,
// including encrypted uploads, MFA keys and any manually requested backup.
const previewFiles=path.join(path.dirname(filename),path.basename(filename,'.sqlite')+'-files');
mkdirSync(previewFiles,{recursive:true});
process.env.DATABASE_PATH=filename;
process.env.STORAGE_PATH=path.join(previewFiles,'storage');
process.env.KEY_PATH=path.join(previewFiles,'storage.key');
process.env.BACKUP_DIRECTORY=path.join(previewFiles,'backups');
delete process.env.STORAGE_KEY;
delete process.env.BACKUP_PASSWORD;
process.env.JOBS_DISABLED='true';
const db=openDatabase(filename),{server}=createApplication({db,disableJobs:true});
const password=randomBytes(18).toString('base64url');
const fresh=!db.prepare('SELECT id FROM users LIMIT 1').get();
if(fresh){db.prepare('INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(),'preview@example.invalid','Demo administrator',passwordHash(password),'administrator',JSON.stringify(allPermissions),'[]','[]',new Date().toISOString());setSetting(db,'company',{nameAr:'شركة أبو مهل للوجبات السريعة',nameEn:'Abu Mahal Fast Food Co.',demo:true,timeZone:'Asia/Riyadh',currency:'SAR'});seedDemo(db);}
runReminders(db);
server.listen(4311,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:4311',email:'preview@example.invalid',...(fresh?{password}:{}),mode:'isolated fictional preview',database:filename,storage:process.env.STORAGE_PATH})));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));
