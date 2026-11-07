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
const db=openDatabase(filename),{server}=createApplication({db,disableJobs:true});
const password=randomBytes(18).toString('base64url');
const fresh=!db.prepare('SELECT id FROM users LIMIT 1').get();
if(fresh){db.prepare('INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(),'preview@example.invalid','Demo administrator',passwordHash(password),'administrator',JSON.stringify(allPermissions),'[]','[]',new Date().toISOString());setSetting(db,'company',{nameAr:'شركة أبو مهل للوجبات السريعة',nameEn:'Abu Mahal Fast Food Co.',demo:true,timeZone:'Asia/Riyadh',currency:'SAR'});seedDemo(db);}
runReminders(db);
server.listen(4311,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:4311',email:'preview@example.invalid',...(fresh?{password}:{}),mode:'isolated fictional preview',database:filename})));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));
