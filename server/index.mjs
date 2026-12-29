import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { z } from 'zod';
import { clientErrorStatus,validStatus } from './http-status.mjs';
import { localizeError,zodIssueText } from './error-messages.mjs';
import { openDatabase,getSetting,setSetting,auditEvent,queryAuditEvents } from './db.mjs';
import { fail,passwordHash,checkPassword,safeUser,createSession,readSession,throttle,tokenHash,encrypt,decrypt,newMfaSecret,verifyTotp,allPermissions,defaultPermissions,employeePermissions,checkRecordScope,canModule,project,documentAllowed,medicalRecordAllowed } from './security.mjs';import { initBusiness,handleBusiness,listRecords,createRecord,updateRecord,collections,previewTemplate } from './business.mjs';
import { handleZkteco } from './zkteco-routes.mjs';
import { initInspections, handleInspections } from './inspections.mjs';
import { importGoogleFormResponses } from './google-form-ingest.mjs';
import { fillDocx } from './docx-fill.mjs';
import { docxFillValues } from './docx-values.mjs';
import { extractResumeText, detectKind as detectResumeKind } from './resume-text.mjs';
import { normaliseResumeText, extractResumeFacts, PARSER_VERSION } from './resume-parse.mjs';
import { scoreApplication as scoreMatch } from './match-score.mjs';
import { moneyToHalalas,hijriToGregorian,calendarDate,gregorianToHijri } from './calculations.mjs';
import { occupationByCode } from './occupations.mjs';
import { makePreview,csv } from './imports.mjs';
import {prepareReport,reportDocument,reportXlsx} from './reports.mjs';
import {validateReportRange,inAttendancePeriod} from './company-period.mjs';
import {initPrivacy,handlePrivacy,listPrivacy} from './privacy.mjs';
import {mailStatus,saveMailSettings} from './mailer.mjs';
import {listTrash,moveToTrash,restoreFromTrash,permanentlyDeleteFromTrash,isTrashed} from './trash.mjs';
import {listBackups,backupPath,backupDirectory,createBackupNow,stageRestore,pendingRestore,cancelRestore,applyPendingRestore} from './backups.mjs';

const ROOT=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json'};
const writeMethods=new Set(['POST','PUT','PATCH','DELETE']);
const requestLang=(req)=>String(req.headers['x-lang']||'').toLowerCase()==='ar'?'ar':'en';
const email=z.string().trim().email().max(254).transform(v=>v.toLowerCase());
const string=z.string().trim().min(1).max(200);
const normalizedBranchName=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const setupSchema=z.object({companyNameAr:string,companyNameEn:string,adminName:string,email,password:z.string().min(12).max(200),branchNameAr:string,branchNameEn:string.optional(),language:z.enum(['ar','en']).default('ar'),setupToken:z.string().optional()});
const savedViewSchema=z.object({collection:z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9]{1,40}$/),name:z.string().trim().min(1).max(60),data:z.record(z.string(),z.unknown()).refine(value=>JSON.stringify(value).length<=8000,'View settings are too large')});
const savedViewRow=row=>({id:row.id,collection:row.collection,name:row.name,data:JSON.parse(row.data),createdAt:row.created_at,updatedAt:row.updated_at});
const admin=(user)=>{if(user?.role!=='administrator')fail('Administrator access required / يتطلب صلاحية مدير النظام',403);};
const cookie=(token,expired=false)=>`amhr_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${expired?0:28800}${process.env.SECURE_COOKIES==='true'?'; Secure':''}`;

export function createApplication(options={}){
  // A staged restore is applied here, before the database is opened, so the swap
  // is a file copy rather than a write under a live connection.
  if(!options.db)applyPendingRestore(message=>console.log(message));
  const db=options.db||openDatabase();initBusiness(db);initPrivacy(db);initInspections(db);mkdirSync(process.env.STORAGE_PATH||'storage',{recursive:true});
  const bootedAt=new Date().toISOString();let runningJob=false,lastBackupAttempt=0,lastZktecoSync=0;
  async function job(){if(runningJob||process.env.JOBS_DISABLED==='true'||!getSetting(db,'company'))return;runningJob=true;try{await handleBusiness({db,user:{id:'system',role:'administrator',permissions:allPermissions,branches:[],modules:[]},method:'POST',path:'/api/jobs/run',body:{},query:new URLSearchParams(),audit:e=>auditEvent(db,{id:'system'},e),now:new Date()});try{if(process.env.ZKTECO_IP&&process.env.ZKTECO_SYNC!=='false'&&Date.now()-lastZktecoSync>=Number(process.env.ZKTECO_SYNC_MINUTES||5)*60000){lastZktecoSync=Date.now();const {syncZkteco}=await import('./zkteco-sync.mjs');const result=await syncZkteco({db,ip:process.env.ZKTECO_IP,port:Number(process.env.ZKTECO_PORT||4370),sinceDays:Number(process.env.ZKTECO_LOOKBACK_DAYS||60),audit:e=>auditEvent(db,{id:'system'},e)});if(result.created)console.log('ZKTeco sync: '+result.created+' attendance record(s) imported');}}catch(error){console.error('ZKTeco sync failed:',error.message);}const prior=getSetting(db,'backupStatus');if(process.env.BACKUP_PASSWORD&&Date.now()-Date.parse(prior?.lastSuccess||'1970-01-01')>=86400000&&Date.now()-lastBackupAttempt>=3600000){lastBackupAttempt=Date.now();try{const {createBackup}=await import('../scripts/backup.mjs');createBackup();auditEvent(db,{id:'system'},{action:'backup.succeeded',entity:'backups'});}catch(error){setSetting(db,'backupStatus',{...prior,lastFailure:new Date().toISOString(),error:'Encrypted backup failed; inspect server configuration.'});console.error('Backup job failed');}}}catch(error){console.error('Scheduled job failed:',error.status||'internal error');}finally{runningJob=false;}}
  const timer=options.disableJobs?null:setInterval(job,60000);timer?.unref();
  let zktecoSyncBusy=false;
  async function pullZktecoWithEnv(){
    if(zktecoSyncBusy||process.env.JOBS_DISABLED==='true'||process.env.ZKTECO_SYNC==='false'||!process.env.ZKTECO_IP||!getSetting(db,'company'))return;
    if(Date.now()-lastZktecoSync<Number(process.env.ZKTECO_SYNC_MINUTES||5)*60000)return;
    lastZktecoSync=Date.now();zktecoSyncBusy=true;
    try{const {syncZkteco}=await import('./zkteco-sync.mjs');const result=await syncZkteco({db,ip:process.env.ZKTECO_IP,port:Number(process.env.ZKTECO_PORT||4370),sinceDays:Number(process.env.ZKTECO_LOOKBACK_DAYS||60),audit:e=>auditEvent(db,{id:'system'},e)});if(result.created)console.log('ZKTeco sync: '+result.created+' attendance record(s) imported');}
    catch(error){console.error('ZKTeco sync failed:',error.message);}
    finally{zktecoSyncBusy=false;}
  }
  const zktecoSyncTimer=options.disableJobs?null:setInterval(()=>void pullZktecoWithEnv(),60000);zktecoSyncTimer?.unref();
  // Scheduled ZKTeco auto-pull: fires once per configured minute of the Riyadh day.
  let lastZktecoAutoPull='';
  async function autoPullZkteco(){
    if(process.env.ZKTECO_AUTO_SYNC==='false')return;
    try{
      const settings=getSetting(db,'zktecoSettings');
      const times=Array.isArray(settings?.autoSyncTimes)?settings.autoSyncTimes:[];
      if(!times.length)return;
      const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());
      const get=type=>parts.find(part=>part.type===type)?.value||'';
      const now=`${get('hour')}:${get('minute')}`;
      if(!times.includes(now))return;
      const dayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh'}).format(new Date());
      if(lastZktecoAutoPull===dayKey+now)return;
      lastZktecoAutoPull=dayKey+now;
      const {pullZkteco}=await import('./zkteco-routes.mjs');
      const result=await pullZkteco(db,{audit:event=>auditEvent(db,{id:'system'},event)});
      if(result.created)console.log('ZKTeco auto-pull: '+result.created+' punch(es) imported');
    }catch(error){console.error('ZKTeco auto-pull failed:',error.message);}
  }
  const zktecoTimer=options.disableJobs?null:setInterval(()=>void autoPullZkteco(),30000);zktecoTimer?.unref();
  const readingResumes=new Set();
  const systemAudit=e=>auditEvent(db,{id:'system'},e);
  // A restarted server used to leave a "running" parse behind and pick the same
  // document up again on every drain tick. Anything the previous process left
  // unfinished is closed here instead.
  function recoverInterruptedRuns(){
    try{
      const result=db.prepare("UPDATE job_runs SET status='failed',completed_at=?,error=COALESCE(error,'Interrupted by a server restart') WHERE status='running'").run(new Date().toISOString());
      if(result.changes)console.log('Recovered '+result.changes+' interrupted job run(s)');
    }catch(error){console.error('Job recovery failed:',error.message);}
  }
  function resumeDocumentFor(candidateId){
    return listRecords(db,'candidateDocuments')
      .filter(document=>document.candidateId===candidateId&&['parsed','ocr'].includes(document.parseStatus))
      .sort((left,right)=>String(right.parsedAt||right.createdAt||'').localeCompare(String(left.parsedAt||left.createdAt||'')))[0]||null;
  }
  // The resume-only intake asks for a file and nothing else, so the candidate
  // row is created from the file name and filled in when the parser finishes.
  function provisionalCandidateName(fileName) {
    const base = String(fileName || '').replace(/\\/g, '/').split('/').pop().replace(/\.[A-Za-z0-9]{1,6}$/, '');
    return base.replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  }
  function settleResumeIntake(candidateId, documentId, facts, failure) {
    try {
      const candidate = listRecords(db, 'candidates').find(item => item.id === candidateId);
      if (!candidate || candidate.intakeStatus !== 'pending' || (candidate.intakeDocumentId && candidate.intakeDocumentId !== documentId)) return;
      if (failure) {
        updateRecord(db, 'candidates', candidateId, { intakeStatus: 'failed', intakeReason: String(failure).slice(0, 200) }, { internal: true, audit: systemAudit });
        return;
      }
      const patch = { intakeStatus: 'parsed', intakeAt: new Date().toISOString() };
      const name = facts?.name;
      if (name?.value) {
        if (name.script === 'ar') {
          patch.nameAr = name.value;
          if (candidate.intakeNameField === 'nameEn') patch.nameEn = '';
        } else {
          patch.nameEn = name.value;
          if (candidate.intakeNameField === 'nameAr') patch.nameAr = '';
        }
      }
      if (!candidate.email && facts?.emails?.[0]) patch.email = facts.emails[0];
      if (!candidate.phone && facts?.phones?.[0]) patch.phone = facts.phones[0];
      if (!candidate.currentJobTitle && facts?.currentTitle?.value) patch.currentJobTitle = facts.currentTitle.value;
      if ((candidate.totalYears === undefined || candidate.totalYears === null || candidate.totalYears === '') && Number.isFinite(facts?.years?.value)) patch.totalYears = facts.years.value;
      if (!candidate.educationLevel && facts?.education?.value) patch.educationLevel = facts.education.value;
      const fields = Object.keys(patch).filter(key => !['intakeStatus', 'intakeAt'].includes(key));
      if (fields.length) patch.intakeFields = fields;
      updateRecord(db, 'candidates', candidateId, patch, { internal: true, audit: systemAudit });
    } catch (error) {
      console.error('Resume intake could not be completed:', error.message);
    }
  }
  function scoreOneApplication(application,audit=systemAudit){
    const candidate=listRecords(db,'candidates').find(item=>item.id===application.candidateId)||null;
    const vacancy=listRecords(db,'vacancies').find(item=>item.id===application.vacancyId)||null;
    const job=vacancy?.jobId?listRecords(db,'jobs').find(item=>item.id===vacancy.jobId)||null:null;
    const document=resumeDocumentFor(application.candidateId);
    const result=scoreMatch({candidate,document,vacancy,job});
    updateRecord(db,'applications',application.id,{
      score:result.score,scoreBreakdown:result.breakdown,scoreMissing:result.missing,scoreMatches:result.matches,scoreNotes:result.notes,
      scoreStatus:result.status||null,scoreSource:result.source||null,scoredDocumentId:document?.id||null,scoreAt:new Date().toISOString(),
    },{internal:true,audit});
    return {...result,documentId:document?.id||null};
  }
  // Documents parsed before the facts extractor carried a version are queued
  // again when the pattern set changes, so code and corpus stay in step.
  function requeueStaleResumes(){
    try{
      const stale=listRecords(db,'candidateDocuments').filter(document=>['parsed','ocr'].includes(document.parseStatus)&&document.parserVersion!==PARSER_VERSION&&document.text);
      for(const document of stale)updateRecord(db,'candidateDocuments',document.id,{parseStatus:'pending'},{internal:true,audit:systemAudit});
      if(stale.length)console.log('Re-queued '+stale.length+' resume(s) for parser '+PARSER_VERSION);
    }catch(error){console.error('Resume re-queue failed:',error.message);}
  }
  async function drainResumeQueue(){
    let pending;
    try{pending=db.prepare("SELECT id,data FROM candidate_documents WHERE parse_status='pending' ORDER BY created_at LIMIT 2").all();}catch(error){console.error('Resume queue lookup failed:',error.message);return;}
    for(const row of pending){
      if(readingResumes.has(row.id))continue;
      readingResumes.add(row.id);
      const runId=randomUUID(),startedMs=Date.now(),startedAt=new Date().toISOString(),document={...(JSON.parse(row.data)||{})};
      db.prepare('INSERT INTO job_runs(id,kind,status,started_at,data) VALUES(?,?,?,?,?)').run(runId,'resume-parse','running',startedAt,JSON.stringify({documentId:row.id}));
      try{
        const stored=path.resolve(process.env.STORAGE_PATH||'storage',document.storedName||row.id+'.enc');
        if(!existsSync(stored))throw new Error('Stored file is missing / الملف المخزن غير موجود');
        const parsed=await extractResumeText(decrypt(readFileSync(stored)),document.mime||'');
        const parsedAt=new Date().toISOString();
        const normalised=normaliseResumeText(parsed.text||'');
        const facts=['parsed','ocr'].includes(parsed.status)&&parsed.text?extractResumeFacts(normalised):null;
        const updated=updateRecord(db,'candidateDocuments',row.id,{...document,pageCount:parsed.pages||document.pageCount||null,parseStatus:parsed.status,parseEngine:parsed.engine,parseReason:parsed.reason,textChars:parsed.text.length,text:parsed.text,parsedAt,parserVersion:PARSER_VERSION,parsed:facts?{version:PARSER_VERSION,at:parsedAt,facts}:null},{internal:true,audit:systemAudit});
        settleResumeIntake(updated.candidateId,row.id,facts,facts?null:(parsed.reason||parsed.status||'No text was found in this file'));
        for(const application of listRecords(db,'applications').filter(item=>item.candidateId===updated.candidateId)){
          try{scoreOneApplication(application);}catch(error){console.error('Automatic scoring failed:',error.message);}
        }
        db.prepare('UPDATE job_runs SET status=?,completed_at=?,data=? WHERE id=?').run('succeeded',new Date().toISOString(),JSON.stringify({documentId:row.id,status:parsed.status,engine:parsed.engine,chars:parsed.text.length,ms:Date.now()-startedMs}),runId);
      }catch(error){
        try{updateRecord(db,'candidateDocuments',row.id,{...document,parseStatus:'failed',parseReason:String(error.message||error).slice(0,200),parsedAt:new Date().toISOString()},{internal:true,audit:systemAudit});}catch(ignored){console.error('Resume record could not be marked failed:',ignored.message);}
        settleResumeIntake(document.candidateId,row.id,null,String(error.message||error).slice(0,200));
        db.prepare('UPDATE job_runs SET status=?,completed_at=?,error=? WHERE id=?').run('failed',new Date().toISOString(),String(error.message||error).slice(0,500),runId);
      }finally{readingResumes.delete(row.id);}
    }
  }
  const resumeTimer=options.disableJobs?null:setInterval(()=>void drainResumeQueue(),3000);resumeTimer?.unref();
  if(!options.disableJobs)setTimeout(()=>void drainResumeQueue(),2000).unref();
  recoverInterruptedRuns();
  if(!options.disableJobs)requeueStaleResumes();
  async function filledWordFile(db,template,employee,body,user){
    if(!template.wordTemplate)fail('This form has no Word file',404);
    const templatePath=path.resolve(ROOT,String(template.wordTemplate));
    if(!existsSync(templatePath))fail('The Word file for this form is missing on the server',409);
    // A document issued before the form was revised can carry answers the Word
    // file no longer has a place for; the extras are dropped so it still prints.
    const known=new Set((template.inputFields||[]).map(field=>field.key));
    const answers={...(body?.inputs||{})};
    for(const key of Object.keys(answers))if(!known.has(key))delete answers[key];
    const preview=previewTemplate(db,template,employee,null,{...body,inputs:answers},user);
    return fillDocx(readFileSync(templatePath),docxFillValues(template,preview));
  }  async function route(req,res){
    let pathname='';const method=req.method;
    const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cache-Control':'no-store','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"};
    if(process.env.SECURE_COOKIES==='true')headers['Strict-Transport-Security']='max-age=31536000; includeSubDomains';
    function respond(data,status=200,extra={},raw=false){status=validStatus(status,500);res.writeHead(status,{...headers,'Content-Type':raw?'application/octet-stream':'application/json; charset=utf-8',...extra});res.end(raw?data:JSON.stringify(data));}
    try{
      let url;try{url=new URL(req.url,'http://'+(req.headers.host||'localhost'));pathname=decodeURIComponent(url.pathname);}catch{fail('Invalid request path',400);}
      if(!pathname.startsWith('/api/')){
        if(!['GET','HEAD'].includes(method))return respond({error:'Method not allowed'},405);
        const root=path.join(ROOT,'web','dist'),relative=pathname==='/'?'index.html':pathname.slice(1),candidate=path.resolve(root,relative);
        if(!candidate.startsWith(root+path.sep)&&candidate!==root)fail('Invalid path',400);
        const file=existsSync(candidate)?candidate:path.join(root,'index.html');
        if(!existsSync(file))return respond({error:'Run npm run build, then open this address.'},503);
        const content=readFileSync(file);return respond(method==='HEAD'?'':content,200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':pathname.includes('/assets/')?'public,max-age=31536000,immutable':'no-cache'},true);
      }
      if(pathname==='/api/health'){const{resolvePdfEngine}=await import('./word-pdf.mjs');const{word,office,engine}=resolvePdfEngine();return respond({ok:true,version:'0.1.0',database:!!db.prepare('SELECT 1').get(),bootedAt,jobsDisabled:process.env.JOBS_DISABLED==='true',pdf:{engine,word,office}});}
      let body={};
      if(writeMethods.has(method)){
        const origin=req.headers.origin,devOrigins=(process.env.DEV_APP_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean);if(origin&&!['http://'+req.headers.host,'https://'+req.headers.host,process.env.APP_ORIGIN,...devOrigins].filter(Boolean).includes(origin))fail('Origin not allowed',403);
        if(!/^application\/json\b/i.test(req.headers['content-type']||''))fail('JSON request required',415);
        let size=0;const chunks=[];const bodyLimit=pathname==='/api/backups/restore'?96*1024*1024:['/api/candidate-documents','/api/recruitment/intake'].includes(pathname)?24*1024*1024:8*1024*1024;for await(const chunk of req){size+=chunk.length;if(size>bodyLimit)fail(`Request exceeds ${Math.round(bodyLimit/1048576)} MB`,413);chunks.push(chunk);}try{body=JSON.parse(Buffer.concat(chunks).toString()||'{}');}catch{fail('Invalid JSON',400);}
        if(!body||Array.isArray(body)||typeof body!=='object')fail('JSON object required');
      }
      let user=readSession(db,req.headers.cookie);
      const auditRequest=()=>({ip:req.socket?.remoteAddress||null,userAgent:String(req.headers['user-agent']||'').slice(0,400),method,path:pathname});
      const audit=e=>auditEvent(db,user,{...e,request:e.request||auditRequest()});
      if(pathname==='/api/status')return respond({setupRequired:!db.prepare('SELECT id FROM users LIMIT 1').get(),setupTokenRequired:!!process.env.SETUP_TOKEN||!!(process.env.HOST&&process.env.HOST!=='127.0.0.1'),company:getSetting(db,'company')?{nameAr:getSetting(db,'company').nameAr,nameEn:getSetting(db,'company').nameEn}:null,user});
      if(pathname==='/api/setup'&&method==='POST'){
        throttle(db,'setup:'+req.socket.remoteAddress,5);if(db.prepare('SELECT id FROM users LIMIT 1').get())fail('Setup is already complete',409);
        const input=setupSchema.parse(body);if((process.env.SETUP_TOKEN||process.env.HOST&&process.env.HOST!=='127.0.0.1')&&(!process.env.SETUP_TOKEN||input.setupToken!==process.env.SETUP_TOKEN))fail('Owner enrollment token required',403);
        const id=randomUUID(),hash=passwordHash(input.password);db.exec('BEGIN IMMEDIATE');try{
          db.prepare('INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,input.email,input.adminName,hash,'administrator',JSON.stringify(allPermissions),'[]','[]',new Date().toISOString());
          setSetting(db,'company',{nameAr:input.companyNameAr,nameEn:input.companyNameEn,language:input.language,timeZone:'Asia/Riyadh',currency:'SAR',demo:false,legalReviewStatus:'pending',notificationEmailEnabled:false});
          user=safeUser(db.prepare('SELECT * FROM users WHERE id=?').get(id));
          createRecord(db,'branches',{nameAr:input.branchNameAr,nameEn:input.branchNameEn||input.branchNameAr,name:input.branchNameAr},{audit});
          audit({action:'owner.enrolled',entity:'users',recordId:id});db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
        return respond({user},201,{'Set-Cookie':cookie(createSession(db,id))});
      }
      if(pathname==='/api/login'&&method==='POST'){
        throttle(db,'login:'+req.socket.remoteAddress,12);const input=z.object({email,password:z.string().max(200),totp:z.string().optional()}).parse(body);throttle(db,'login-email:'+input.email,8);
        const row=db.prepare('SELECT * FROM users WHERE email=?').get(input.email);
        if(!row||!row.active||!checkPassword(input.password,row.password_hash)){auditEvent(db,null,{action:'session.login-failed',entity:'users',details:{email:input.email},reason:'Invalid email or password',request:auditRequest()});fail('Email or password is incorrect / البريد أو كلمة المرور غير صحيحة',401);}
        if(row.mfa_secret&&!verifyTotp(decrypt(Buffer.from(row.mfa_secret,'base64')).toString(),input.totp)){auditEvent(db,safeUser(row),{action:'session.login-mfa-failed',entity:'users',recordId:row.id,details:{email:row.email},reason:'Invalid authenticator code',request:auditRequest()});return respond({error:'Enter your authenticator code / أدخل رمز المصادقة',mfaRequired:true},401);}
        user=safeUser(row);audit({action:'session.login',entity:'users',recordId:user.id});return respond({user},200,{'Set-Cookie':cookie(createSession(db,user.id))});
      }
      if(pathname==='/api/reset'&&method==='POST'){
        throttle(db,'reset:'+req.socket.remoteAddress,8);const token=String(body.token||'');const row=db.prepare('SELECT * FROM reset_tokens WHERE token_hash=? AND used=0 AND expires_at>?').get(tokenHash(token),Date.now());if(!row)fail('Reset token is invalid or expired / رمز الاستعادة غير صالح أو منتهي',400);const hash=passwordHash(body.password);db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET password_hash=?,version=version+1 WHERE id=?').run(hash,row.user_id);db.prepare('UPDATE reset_tokens SET used=1 WHERE user_id=?').run(row.user_id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.user_id);audit({action:'password.reset',entity:'users',recordId:row.user_id});db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}return respond({ok:true});
      }
      if(!user)fail('Please sign in / يرجى تسجيل الدخول',401);
      if(pathname==='/api/calendar/convert'&&method==='GET'){try{const result=calendarDate(url.searchParams.get('value'),url.searchParams.get('calendar')||'gregorian');return respond({...result,hijriDate:gregorianToHijri(result.gregorianDate)});}catch(error){fail(error.message,400);}}
      if(pathname==='/api/me'&&method==='GET')return respond({user});
      if(pathname==='/api/logout'&&method==='POST'){const match=(req.headers.cookie||'').match(/(?:^|;\s*)amhr_session=([^;]+)/);if(match)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash(match[1]));audit({action:'session.logout',entity:'users',recordId:user.id});return respond({ok:true},200,{'Set-Cookie':cookie('',true)});}
      if(pathname==='/api/preferences'&&method==='PUT'){const language=z.enum(['ar','en']).parse(body.language);const previous=db.prepare('SELECT language FROM users WHERE id=?').get(user.id)?.language||null;db.prepare('UPDATE users SET language=? WHERE id=?').run(language,user.id);audit({action:'preferences.updated',entity:'users',recordId:user.id,details:{language,previousLanguage:previous}});return respond({language});}
      if(pathname==='/api/mfa/enroll'&&method==='POST'){admin(user);const row=db.prepare('SELECT * FROM users WHERE id=?').get(user.id);if(!checkPassword(body.password,row.password_hash))fail('Confirm your password',403);const secret=newMfaSecret();db.prepare('UPDATE users SET mfa_pending=? WHERE id=?').run(encrypt(Buffer.from(secret)).toString('base64'),user.id);audit({action:'mfa.enrollment-started',entity:'users',recordId:user.id});return respond({secret,uri:`otpauth://totp/Deep%20HR%20System:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Deep%20HR%20System`});}
      if(pathname==='/api/mfa/confirm'&&method==='POST'){admin(user);const row=db.prepare('SELECT mfa_pending FROM users WHERE id=?').get(user.id);if(!row.mfa_pending||!verifyTotp(decrypt(Buffer.from(row.mfa_pending,'base64')).toString(),body.code))fail('Invalid authenticator code');db.prepare('UPDATE users SET mfa_secret=mfa_pending,mfa_pending=NULL WHERE id=?').run(user.id);audit({action:'mfa.enabled',entity:'users',recordId:user.id});return respond({ok:true});}
      if(pathname==='/api/password'&&method==='PUT'){const row=db.prepare('SELECT * FROM users WHERE id=?').get(user.id);if(!checkPassword(body.currentPassword,row.password_hash))fail('Current password is incorrect',403);const hash=passwordHash(body.password);db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET password_hash=?,version=version+1 WHERE id=?').run(hash,user.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);db.prepare('UPDATE reset_tokens SET used=1 WHERE user_id=?').run(user.id);audit({action:'password.changed',entity:'users',recordId:user.id});db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}return respond({ok:true},200,{'Set-Cookie':cookie(createSession(db,user.id))});}
      if(pathname==='/api/views'&&method==='GET'){
        const collection=url.searchParams.get('collection');
        const rows=collection?db.prepare('SELECT * FROM saved_views WHERE user_id=? AND collection=? ORDER BY name COLLATE NOCASE').all(user.id,collection):db.prepare('SELECT * FROM saved_views WHERE user_id=? ORDER BY collection,name COLLATE NOCASE').all(user.id);
        return respond({views:rows.map(savedViewRow)});
      }
      if(pathname==='/api/views'&&method==='POST'){
        const input=savedViewSchema.parse(body);
        if(db.prepare('SELECT id FROM saved_views WHERE user_id=? AND collection=? AND name=? COLLATE NOCASE').get(user.id,input.collection,input.name))fail('A view with this name already exists / توجد طريقة عرض بهذا الاسم',409);
        if(db.prepare('SELECT count(*) AS n FROM saved_views WHERE user_id=? AND collection=?').get(user.id,input.collection).n>=20)fail('This table already has 20 saved views / بلغ عدد طرق العرض المحفوظة الحد الأقصى',409);
        const id=randomUUID(),now=new Date().toISOString();
        db.prepare('INSERT INTO saved_views(id,user_id,collection,name,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(id,user.id,input.collection,input.name,JSON.stringify(input.data),now,now);
        audit({action:'view.created',entity:'saved_views',recordId:id,details:{name:input.name,collection:input.collection}});
        return respond(savedViewRow(db.prepare('SELECT * FROM saved_views WHERE id=?').get(id)),201);
      }
      if(/^\/api\/views\/[^/]+$/.test(pathname)&&(method==='PUT'||method==='DELETE')){
        const id=pathname.slice('/api/views/'.length);
        const row=db.prepare('SELECT * FROM saved_views WHERE id=? AND user_id=?').get(id,user.id);
        if(!row)fail('View not found / طريقة العرض غير موجودة',404);
        if(method==='DELETE'){db.prepare('DELETE FROM saved_views WHERE id=?').run(id);audit({action:'view.deleted',entity:'saved_views',recordId:id,details:{name:row.name,collection:row.collection}});return respond({ok:true});}
        const input=z.object({name:z.string().trim().min(1).max(60).optional(),data:savedViewSchema.shape.data.optional()}).parse(body);
        const name=input.name||row.name;
        if(name!==row.name&&db.prepare('SELECT id FROM saved_views WHERE user_id=? AND collection=? AND name=? COLLATE NOCASE AND id<>?').get(user.id,row.collection,name,id))fail('A view with this name already exists / توجد طريقة عرض بهذا الاسم',409);
        db.prepare('UPDATE saved_views SET name=?,data=?,updated_at=? WHERE id=?').run(name,JSON.stringify(input.data??JSON.parse(row.data)),new Date().toISOString(),id);
        audit({action:'view.updated',entity:'saved_views',recordId:id,details:{name,collection:row.collection,previousName:row.name}});
        return respond(savedViewRow(db.prepare('SELECT * FROM saved_views WHERE id=?').get(id)));
      }
      // Coarse write gate by role; the business layer enforces collection-level
      // rules and branch scoping in more detail.
      const writeCollection=pathname.split('/')[2];
      const roleWrite={manager:new Set(['attendance','leave','overtimeRequests','documents','shifts','shiftAssignments','violations','notifications']),employee:new Set(['leave','violations','notifications'])};
      if(writeMethods.has(method)&&!(method==='POST'&&/^\/api\/templates\/[^/]+\/preview$/.test(pathname))&&user?.role!=='administrator'&&!(roleWrite[user?.role||'']?.has(writeCollection)))admin(user);
      if(pathname==='/api/users'&&method==='GET'){admin(user);return respond(db.prepare('SELECT * FROM users ORDER BY created_at').all().map(safeUser));}
      if(pathname==='/api/users'&&method==='POST'){
        admin(user);const input=z.object({email,name:string,role:z.enum(['administrator','viewer','manager','employee']),password:z.string().min(12).max(200),permissions:z.record(z.string(),z.boolean()).optional(),branches:z.array(z.string()).default([]),modules:z.array(z.string()).default([]),employeeId:z.string().optional()}).parse(body);
        const employeeId=input.role==='employee'?input.employeeId||null:null;
        if(input.role==='employee'&&!employeeId)fail('Employee self-service requires a linked employee / حساب الموظف requires linking an employee',400);
        if(employeeId&&!db.prepare('SELECT id FROM employees WHERE id=?').get(employeeId))fail('Employee not found',404);
        const id=randomUUID();db.prepare('INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,employee_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,input.email,input.name,passwordHash(input.password),input.role,JSON.stringify(input.role==='employee'?employeePermissions:{...defaultPermissions,...input.permissions}),JSON.stringify(input.branches),JSON.stringify(input.modules),employeeId,new Date().toISOString());audit({action:'user.created',entity:'users',recordId:id,after:{email:input.email,role:input.role}});return respond(safeUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)),201);
      }
      if(/^\/api\/users\/[^/]+$/.test(pathname)&&method==='PUT'){
        admin(user);const id=pathname.split('/')[3],old=db.prepare('SELECT * FROM users WHERE id=?').get(id);if(!old)fail('User not found',404);const input=z.object({version:z.number().int().positive(),email:email.optional(),name:string.optional(),role:z.enum(['administrator','viewer','manager','employee']).optional(),active:z.boolean().optional(),permissions:z.record(z.string(),z.boolean()).optional(),branches:z.array(z.string()).optional(),modules:z.array(z.string()).optional(),password:z.union([z.literal(''),z.string().min(12).max(200)]).optional(),employeeId:z.string().optional()}).parse(body);if(input.version!==old.version)fail('This user changed; refresh first',409);
        const next={...safeUser(old),...input};if(next.role==='employee'&&!next.employeeId)fail('Employee self-service requires a linked employee / حساب الموظف requires linking an employee',400);if(next.role!=='employee')next.employeeId=null;if(next.employeeId&&!db.prepare('SELECT id FROM employees WHERE id=?').get(next.employeeId))fail('Employee not found',404);if(old.role==='administrator'&&old.active&&(next.role!=='administrator'||!next.active)&&db.prepare("SELECT count(*) n FROM users WHERE role='administrator' AND active=1").get().n<=1)fail('The last administrator cannot be disabled / لا يمكن تعطيل آخر مدير نظام',409);
        const nextEmail=next.email,nextPassword=input.password?passwordHash(input.password):old.password_hash;
        let updated;db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET email=?,name=?,password_hash=?,role=?,active=?,permissions=?,branches=?,modules=?,employee_id=?,version=version+1 WHERE id=?').run(nextEmail,next.name,nextPassword,next.role,next.active?1:0,JSON.stringify(next.permissions),JSON.stringify(next.branches),JSON.stringify(next.modules),next.employeeId||null,id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);if(input.password)db.prepare('UPDATE reset_tokens SET used=1 WHERE user_id=?').run(id);updated=safeUser(db.prepare('SELECT * FROM users WHERE id=?').get(id));audit({action:'user.updated',entity:'users',recordId:id,before:safeUser(old),after:updated});db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}return respond(updated);
      }
      if(/^\/api\/users\/[^/]+\/reset-token$/.test(pathname)&&method==='POST'){admin(user);const id=pathname.split('/')[3];if(!db.prepare('SELECT id FROM users WHERE id=?').get(id))fail('User not found',404);const token=randomBytes(32).toString('base64url');db.prepare('INSERT INTO reset_tokens VALUES(?,?,?,0)').run(tokenHash(token),id,Date.now()+30*60*1000);audit({action:'password.reset-issued',entity:'users',recordId:id});return respond({token,expiresInMinutes:30});}
      if(pathname==='/api/settings'){
        if(method==='GET'){admin(user);return respond({company:getSetting(db,'company'),payrollRules:getSetting(db,'payrollRules',{}),notificationOrder:getSetting(db,'notificationOrder','due'),mail:mailStatus(db),backupStatus:getSetting(db,'backupStatus'),productionReady:false});}
        if(method==='PUT'){admin(user);if(body.mail&&typeof body.mail==='object'){const next=saveMailSettings(db,body.mail);audit({action:'settings.mail',entity:'settings',recordId:'mail',details:{host:next.host,fromEmail:next.fromEmail,configured:next.configured}});return respond({mail:next});}if(body.notificationOrder!==undefined){const order=String(body.notificationOrder);if(!['due','urgency','newest','oldest','employee'].includes(order))fail('Invalid notification order / ترتيب تنبيهات غير صالح',400);setSetting(db,'notificationOrder',order);audit({action:'settings.notification-order',entity:'settings',recordId:'notificationOrder',details:{order}});return respond({notificationOrder:order});}if(body.payrollRules&&typeof body.payrollRules==='object'){const rules={...getSetting(db,'payrollRules',{}),...body.payrollRules};const clean={};for(const [key,value] of Object.entries(rules)){if(key==='gosi'||key==='overtime')clean[key]=value!==false&&value!=='false';else if(Number.isFinite(Number(value))&&Number(value)>=0)clean[key]=Number(value);}setSetting(db,'payrollRules',clean);audit({action:'settings.payroll-rules',entity:'settings',recordId:'payrollRules',details:clean});return respond({payrollRules:clean});}const old=getSetting(db,'company'),changes=body.company||body;const allowed=['nameAr','nameEn','addressAr','addressEn','commercialRegistration','phone','email','signatory','signatoryTitle','language','shortageLabelAr','shortageLabelEn','retentionDays'];const next={...old,...Object.fromEntries(Object.entries(changes).filter(([k])=>allowed.includes(k)))};setSetting(db,'company',next);audit({action:'settings.updated',entity:'company',before:old,after:next});return respond({company:next});}
      }
      if(pathname==='/api/audit'&&method==='GET'){
        admin(user);
        return respond(queryAuditEvents(db,{q:url.searchParams.get('q')||'',actorId:url.searchParams.get('actorId')||'',action:url.searchParams.get('action')||'',entity:url.searchParams.get('entity')||'',from:url.searchParams.get('from')||'',to:url.searchParams.get('to')||'',limit:url.searchParams.get('limit')||undefined,offset:url.searchParams.get('offset')||undefined}));
      }
      if(pathname==='/api/backups'&&method==='GET'){
        admin(user);
        return respond({directory:backupDirectory(),passwordConfigured:!!process.env.BACKUP_PASSWORD,scheduled:!!process.env.BACKUP_PASSWORD&&process.env.JOBS_DISABLED!=='true',items:listBackups(),pending:pendingRestore(),status:getSetting(db,'backupStatus')});
      }
      if(pathname==='/api/backups'&&method==='POST'){
        admin(user);
        // The passphrase protects the downloaded file. Falling back to
        // BACKUP_PASSWORD keeps the scheduled job and manual copies identical.
        const passphrase=String(body.password||'').trim()||String(process.env.BACKUP_PASSWORD||'');
        if(passphrase.length<16)fail('Enter a backup passphrase of at least 16 characters',400);
        const created=await createBackupNow(passphrase);
        audit({action:'backup.created',entity:'backups',recordId:created.name,details:{files:created.files}});
        return respond({created,items:listBackups()},201);
      }
      if(pathname==='/api/backups/download'&&method==='GET'){
        admin(user);
        const file=backupPath(url.searchParams.get('name'));
        const content=readFileSync(file);
        audit({action:'backup.downloaded',entity:'backups',recordId:path.basename(file)});
        return respond(content,200,{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${path.basename(file)}"`,'Content-Length':String(content.length)},true);
      }
      if(pathname==='/api/backups/restore'&&method==='POST'){
        admin(user);
        const inline=typeof body.file==='string'?body.file:'';
        if(!/^[A-Za-z0-9+/=\r\n]+$/.test(inline))fail('Send the backup file as base64',400);
        const staged=await stageRestore({buffer:Buffer.from(inline,'base64'),password:String(body.password||process.env.BACKUP_PASSWORD||''),source:typeof body.filename==='string'?body.filename:null});
        audit({action:'backup.restore-staged',entity:'backups',details:{files:staged.files}});
        return respond({staged,pending:pendingRestore(),restartRequired:true},201);
      }
      if(pathname==='/api/backups/restore'&&method==='DELETE'){
        admin(user);cancelRestore();audit({action:'backup.restore-cancelled',entity:'backups'});return respond({ok:true});
      }
      if(pathname==='/api/imports/template.csv'&&method==='GET'){admin(user);const {importTemplateCsv}=await import('./imports.mjs');return respond(importTemplateCsv(),200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="employee-import-template.csv"'},true);}
      if(pathname==='/api/imports/mappings'){
        admin(user);if(method==='GET')return respond(getSetting(db,'importMappings',[]));
        if(method==='POST'){const mapping=z.object({name:string,mapping:z.record(z.string(),z.string()),calendar:z.enum(['gregorian','hijri'])}).parse(body);const mappings=getSetting(db,'importMappings',[]),saved={...mapping,id:randomUUID(),createdBy:user.id};mappings.push(saved);setSetting(db,'importMappings',mappings);audit({action:'import.mapping-saved',entity:'imports',recordId:saved.id});return respond(saved,201);}
      }
      if(pathname==='/api/imports/preview'&&method==='POST'){
        const preview=await makePreview(db,user,body,{listRecords,moneyToHalalas,hijriToGregorian,calendarDate,gregorianToHijri});audit({action:'import.preview',entity:'imports',recordId:preview.id,details:preview.summary});return respond(preview);
      }
      if(/^\/api\/imports\/[^/]+\/commit$/.test(pathname)&&method==='POST'){
        const batchId=pathname.split('/')[3];if(isTrashed(db,'imports',batchId))fail('Import batch is in the recycle bin',404);const batch=db.prepare('SELECT * FROM import_batches WHERE id=?').get(batchId);if(!batch)fail('Import not found',404);if(batch.status==='committed')return respond(JSON.parse(batch.result));if(batch.status!=='preview')fail('This import has already been rolled back; create a new preview',409);// Re-importing the same workbook is an update run: rows are matched by
        // identity, so a second commit refreshes those records instead of duplicating.
        
        const preview=JSON.parse(batch.preview);const selected=body.selectedRows?new Set(body.selectedRows):null;const chosen=preview.rows.filter(row=>!row.errors.length&&(!selected||selected.has(row.rowNumber)));if(!chosen.length)fail('No valid rows selected');
        const results=[],branchIds=new Map(),createdBranchIds=[],jobIds=new Map(),createdJobIds=[];db.exec('BEGIN IMMEDIATE');try{
          const proposedBranches=(preview.proposedBranches||[]).filter(branch=>chosen.some(row=>row.data.branchId===branch.provisionalId));
          for(const branch of proposedBranches){
            const matches=listRecords(db,'branches').filter(item=>[item.nameAr,item.nameEn,item.name].some(name=>normalizedBranchName(name)===normalizedBranchName(branch.sourceName)));
            if(matches.length>1)fail('A branch name became ambiguous after preview; review it in Settings',409);
            let branchId;
            if(matches.length){if(matches[0].status==='archived')fail('A matching branch was archived after preview; create a fresh preview',409);branchId=matches[0].id;}
            else{const saved=createRecord(db,'branches',{nameAr:branch.nameAr,nameEn:branch.nameEn,name:branch.name,status:'active',createdFromImportBatch:batch.id},{audit});branchId=saved.id;createdBranchIds.push(branchId);}
            branchIds.set(branch.provisionalId,branchId);
          }
          const proposedJobs=(preview.proposedJobs||[]).filter(job=>chosen.some(row=>row.data.jobTitleId===job.provisionalId));
          for(const job of proposedJobs){
            const official=occupationByCode(job.occupationCode);if(!official||official.nameAr!==job.nameAr)fail('An HRSD occupation changed after preview; create a fresh preview',409);
            const matches=listRecords(db,'jobs').filter(item=>item.occupationCode===official.code||item.nameAr===official.nameAr);
            if(matches.length>1)fail('An HRSD occupation became ambiguous after preview; review it in Settings',409);
            let jobId;
            if(matches.length){if(matches[0].status==='archived')fail('A matching job title was archived after preview; create a fresh preview',409);jobId=matches[0].id;}
            else{const saved=createRecord(db,'jobs',{nameAr:official.nameAr,nameEn:official.nameEn||'',occupationCode:official.code,status:'active',createdFromImportBatch:batch.id},{audit});jobId=saved.id;createdJobIds.push(jobId);}
            jobIds.set(job.provisionalId,jobId);
          }
          for(const field of preview.proposedCustomFields||[]){
            const existing=listRecords(db,'customFields').find(item=>item.key===field.key);
            if(existing){const sameHeader=String(existing.sourceHeader||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()===String(field.sourceHeader||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();if(!sameHeader||existing.type!=='text')fail('An import field changed after preview; create a fresh preview',409);if(existing.status==='archived')updateRecord(db,'customFields',existing.id,{...existing,status:'active',version:existing.version},{audit});continue;}
            createRecord(db,'customFields',{...field,createdFromImportBatch:batch.id},{audit});
          }
          for(const row of chosen){const data={...row.data,branchId:branchIds.get(row.data.branchId)||row.data.branchId,jobTitleId:jobIds.get(row.data.jobTitleId)||row.data.jobTitleId};const result=row.action==='update'?updateRecord(db,'employees',row.existingId,{...data,version:row.existingVersion},{audit}):createRecord(db,'employees',data,{audit});results.push({rowNumber:row.rowNumber,id:result.id,version:result.version,action:row.action});}const outcome={id:batch.id,committed:results.length,rows:results,createdBranchIds,createdJobIds};db.prepare("UPDATE import_batches SET status='committed',result=? WHERE id=?").run(JSON.stringify(outcome),batch.id);audit({action:'import.committed',entity:'imports',recordId:batch.id,details:{count:results.length,customFields:(preview.proposedCustomFields||[]).map(field=>field.key),createdBranches:createdBranchIds.length,createdJobs:createdJobIds.length}});db.exec('COMMIT');return respond(outcome);}catch(error){db.exec('ROLLBACK');throw error;}
      }
      if(/^\/api\/imports\/[^/]+\/errors\.csv$/.test(pathname)&&method==='GET'){admin(user);const batch=db.prepare('SELECT preview FROM import_batches WHERE id=?').get(pathname.split('/')[3]);if(!batch)fail('Import not found',404);return respond(csv([['Row','Errors'],...JSON.parse(batch.preview).rows.filter(r=>r.errors.length).map(r=>[r.rowNumber,r.errors.join('; ')])]),200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="import-errors.csv"'},true);}
      if(/^\/api\/imports\/[^/]+\/rollback$/.test(pathname)&&method==='POST'){
        admin(user);if(!body.reason)fail('Rollback reason is required');const batchId=pathname.split('/')[3];if(isTrashed(db,'imports',batchId))fail('Import batch is in the recycle bin',404);const batch=db.prepare('SELECT * FROM import_batches WHERE id=?').get(batchId);if(!batch||batch.status!=='committed')fail('Only a committed, unused import can be rolled back',409);const outcome=JSON.parse(batch.result),preview=JSON.parse(batch.preview);db.exec('BEGIN IMMEDIATE');try{
          for(const row of outcome.rows){const current=listRecords(db,'employees').find(e=>e.id===row.id);if(!current||current.version!==row.version)fail('An imported record changed after this batch; rollback is blocked',409);if(row.action==='create'){for(const table of ['contracts','documents','attendance','shift_assignments','leave_records','advances','deductions','issued_documents','finance_ledger','leave_ledger','files','privacy_requests','notifications'])if(db.prepare(`SELECT id FROM ${table} WHERE employee_id=? LIMIT 1`).get(row.id))fail('An imported employee has dependent records; rollback is blocked',409);updateRecord(db,'employees',row.id,{version:current.version,status:'archived',reason:body.reason},{audit});}else{const prior=preview.rows.find(p=>p.rowNumber===row.rowNumber)?.existingSnapshot;if(!prior)fail('Original values are not available for this historical batch',409);updateRecord(db,'employees',row.id,{...prior,version:current.version,effectiveDate:new Date().toISOString().slice(0,10),reason:body.reason},{audit});}}
          const importedEmployeeIds=new Set(outcome.rows.map(row=>row.id));for(const branchId of outcome.createdBranchIds||[]){const branch=listRecords(db,'branches').find(item=>item.id===branchId);if(!branch||branch.status==='archived')continue;let used=false;for(const collection of Object.keys(collections)){if(collection==='branches')continue;if(listRecords(db,collection).some(record=>record.branchId===branchId&&!(collection==='employees'&&importedEmployeeIds.has(record.id))&&record.status!=='archived')){used=true;break;}}if(!used)updateRecord(db,'branches',branch.id,{...branch,status:'archived',reason:body.reason,version:branch.version},{audit});}for(const jobId of outcome.createdJobIds||[]){const job=listRecords(db,'jobs').find(item=>item.id===jobId);if(!job||job.status==='archived')continue;const used=listRecords(db,'employees').some(employee=>employee.jobTitleId===jobId&&!importedEmployeeIds.has(employee.id)&&employee.status!=='archived');if(!used)updateRecord(db,'jobs',job.id,{...job,status:'archived',reason:body.reason,version:job.version},{audit});}
          db.prepare("UPDATE import_batches SET status='rolled_back' WHERE id=?").run(batch.id);audit({action:'import.rolled-back',entity:'imports',recordId:batch.id,reason:body.reason});db.exec('COMMIT');return respond({id:batch.id,status:'rolled_back'});
        }catch(error){db.exec('ROLLBACK');throw error;}
      }
      if(pathname==='/api/imports'&&method==='GET'){admin(user);return respond(db.prepare("SELECT b.id,b.filename,b.created_at,b.status,b.result FROM import_batches b WHERE NOT EXISTS(SELECT 1 FROM trash_items t WHERE t.collection='imports' AND t.record_id=b.id) ORDER BY b.created_at DESC").all());}
      if(pathname==='/api/trash'&&method==='GET'){admin(user);return respond(listTrash(db));}
      if(pathname==='/api/trash'&&method==='POST'){
        admin(user);db.exec('BEGIN IMMEDIATE');try{const result=moveToTrash(db,{collection:body.collection,recordId:body.recordId,userId:user.id,reason:body.reason,audit});db.exec('COMMIT');return respond(result,201);}catch(error){db.exec('ROLLBACK');throw error;}
      }
      if(pathname==='/api/trash/purge'&&method==='POST'){
        admin(user);
        const ids=Array.isArray(body.ids)?body.ids.filter(id=>typeof id==='string'):[];
        if(!ids.length)fail('Select the items to delete',400);
        const reason=typeof body.reason==='string'&&body.reason.trim()?body.reason.trim():'Permanent deletion from the recycle bin';
        const results=[],failed=[];
        for(const trashId of ids){
          db.exec('BEGIN IMMEDIATE');
          try{results.push(permanentlyDeleteFromTrash(db,{id:trashId,userId:user.id,reason,audit}));db.exec('COMMIT');}
          catch(error){db.exec('ROLLBACK');failed.push({id:trashId,message:localizeError(error.message,requestLang(req)),status:error.status||400});}
        }
        for(const result of results){if(result.cleanupPath){try{unlinkSync(result.cleanupPath);}catch(error){console.error('Unable to remove purged encrypted attachment:',error.code||'unknown');}delete result.cleanupPath;}}
        return respond({deleted:results.length,failed});
      }
      const trashAction=pathname.match(/^\/api\/trash\/([^/]+)\/(restore|purge)$/);
      if(trashAction&&method==='POST'){
        admin(user);const [,trashId,action]=trashAction;const trashReason=typeof body.reason==='string'&&body.reason.trim()?body.reason.trim():'Permanent deletion from the recycle bin';db.exec('BEGIN IMMEDIATE');let result;try{result=action==='restore'?restoreFromTrash(db,{id:trashId,userId:user.id,reason:body.reason,audit}):permanentlyDeleteFromTrash(db,{id:trashId,userId:user.id,reason:trashReason,audit});db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}if(result.cleanupPath){try{unlinkSync(result.cleanupPath);}catch(error){console.error('Unable to remove purged encrypted attachment from storage:',error.code||'unknown');}delete result.cleanupPath;}return respond(result);
      }
      if(pathname==='/api/files'&&method==='POST'){
        const input=z.object({name:z.string().min(1).max(200),mime:z.enum(['application/pdf','image/png','image/jpeg']),content:z.string(),employeeId:z.string().optional(),classification:z.enum(['general','identity','medical','bank']).default('general')}).parse(body);const content=Buffer.from(input.content,'base64');if(!content.length||content.length>5*1024*1024)fail('Upload limit is 5 MB');const valid=input.mime==='application/pdf'?content.subarray(0,5).toString()==='%PDF-':input.mime==='image/png'?content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):content[0]===255&&content[1]===216&&content[2]===255;if(!valid)fail('File contents do not match the declared file type');if(input.employeeId&&!listRecords(db,'employees').some(e=>e.id===input.employeeId))fail('Employee not found',404);
        const id=randomUUID(),filename=path.resolve(process.env.STORAGE_PATH||'storage',id+'.enc');writeFileSync(filename,encrypt(content),{flag:'wx',mode:0o600});db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,input.employeeId||null,input.name,input.mime,content.length,input.classification,filename,createHash('sha256').update(content).digest('hex'),user.id,new Date().toISOString());audit({action:'file.uploaded',entity:'files',recordId:id,details:{classification:input.classification,size:content.length}});return respond({id,name:input.name,mime:input.mime,size:content.length},201);
      }
      if(/^\/api\/files\/[^/]+$/.test(pathname)&&method==='GET'){
        const fileId=pathname.split('/')[3];if(isTrashed(db,'files',fileId))fail('File is in the recycle bin',404);const file=db.prepare('SELECT * FROM files WHERE id=?').get(fileId);if(!file)fail('File not found',404);if(!user.permissions.attachments||!user.permissions.exports||file.classification!=='general'&&!user.permissions[file.classification])fail('File download not permitted',403);checkRecordScope(db,user,'documents',{employeeId:file.employee_id});audit({action:'file.downloaded',entity:'files',recordId:file.id});const inline=url.searchParams.get('inline')==='1';return respond(decrypt(readFileSync(file.path)),200,{'Content-Type':file.mime,'Content-Disposition':`${inline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`},true);
      }
      if(pathname==='/api/candidate-documents'&&method==='POST'){
        admin(user);
        const input=z.object({candidateId:z.string().min(1),name:z.string().min(1).max(200),mime:z.string().min(3).max(120),content:z.string().min(1),kind:z.enum(['resume','certificate','other']).default('resume')}).parse(body);
        if(!listRecords(db,'candidates').some(candidate=>candidate.id===input.candidateId))fail('Candidate not found / المرشح غير موجود',404);
        const buffer=Buffer.from(input.content,'base64');
        if(!buffer.length)fail('The uploaded file is empty / الملف فارغ',400);
        if(buffer.length>15*1024*1024)fail('Upload limit is 15 MB / الحد الأقصى للرفع ١٥ ميغابايت',413);
        if(!detectResumeKind(input.mime,buffer))fail('File contents do not match the declared file type / محتوى الملف لا يطابق نوعه',400);
        const sha256=createHash('sha256').update(buffer).digest('hex');
        if(listRecords(db,'candidateDocuments').some(document=>document.candidateId===input.candidateId&&document.sha256===sha256))fail('This file is already attached to the candidate / هذا الملف مرفق بالمرشح بالفعل',409);
        const id=randomUUID(),filename=path.resolve(process.env.STORAGE_PATH||'storage',id+'.enc');
        writeFileSync(filename,encrypt(buffer),{flag:'wx',mode:0o600});
        const record=createRecord(db,'candidateDocuments',{candidateId:input.candidateId,name:input.name,mime:input.mime,size:buffer.length,sha256,kind:input.kind,storedName:id+'.enc',parseStatus:'pending'},{audit});
        setTimeout(()=>void drainResumeQueue(),0).unref();
        return respond({...record,queued:true},201);
      }
      if(pathname==='/api/recruitment/intake'&&method==='POST'){
        admin(user);
        if(!canModule(user,'candidates'))fail('Not permitted / غير مصرح',403);
        const input=z.object({name:z.string().min(1).max(200),mime:z.string().min(3).max(120),content:z.string().min(1)}).parse(body);
        const buffer=Buffer.from(input.content,'base64');
        if(!buffer.length)fail('The uploaded file is empty / الملف فارغ',400);
        if(buffer.length>15*1024*1024)fail('Upload limit is 15 MB / الحد الأقصى للرفع ١٥ ميغابايت',413);
        if(!detectResumeKind(input.mime,buffer))fail('File contents do not match the declared file type / محتوى الملف لا يطابق نوعه',400);
        const sha256=createHash('sha256').update(buffer).digest('hex');
        if(listRecords(db,'candidateDocuments').some(document=>document.sha256===sha256))fail('This resume is already in the system / هذه السيرة موجودة في النظام بالفعل',409);
        const raw=provisionalCandidateName(input.name),arabic=/[\u0600-\u06FF]/.test(raw),provisional=raw||'مرشح جديد',nameField=raw&&!arabic?'nameEn':'nameAr';
        const candidate=createRecord(db,'candidates',{[nameField]:provisional,source:'resume-upload',intakeStatus:'pending',intakeNameField:nameField,intakeFileName:input.name},{audit});
        const id=randomUUID(),filename=path.resolve(process.env.STORAGE_PATH||'storage',id+'.enc');
        writeFileSync(filename,encrypt(buffer),{flag:'wx',mode:0o600});
        const document=createRecord(db,'candidateDocuments',{candidateId:candidate.id,name:input.name,mime:input.mime,size:buffer.length,sha256,kind:'resume',storedName:id+'.enc',parseStatus:'pending'},{audit});
        const saved=updateRecord(db,'candidates',candidate.id,{intakeDocumentId:document.id},{internal:true,audit});
        setTimeout(()=>void drainResumeQueue(),0).unref();
        return respond({candidate:saved,document:{...document,queued:true}},201);
      }
      if(/^\/api\/candidate-documents\/[^/]+\/text$/.test(pathname)&&method==='GET'){
        if(!canModule(user,'candidates'))fail('Not permitted / غير مصرح',403);
        const documentId=pathname.split('/')[3],document=listRecords(db,'candidateDocuments').find(item=>item.id===documentId);
        if(!document)fail('Document not found / الملف غير موجود',404);
        return respond({id:document.id,parseStatus:document.parseStatus,text:String(document.text||'')});
      }
      if(/^\/api\/candidate-documents\/[^/]+\/file$/.test(pathname)&&method==='GET'){
        if(!canModule(user,'candidates'))fail('Not permitted / غير مصرح',403);
        const documentId=pathname.split('/')[3],document=listRecords(db,'candidateDocuments').find(item=>item.id===documentId);
        if(!document)fail('Document not found / الملف غير موجود',404);
        const stored=path.resolve(process.env.STORAGE_PATH||'storage',document.storedName||document.id+'.enc');
        if(!existsSync(stored))fail('Stored file is missing / الملف المخزن غير موجود',404);
        audit({action:'file.downloaded',entity:'candidateDocuments',recordId:document.id});
        return respond(decrypt(readFileSync(stored)),200,{'Content-Type':document.mime||'application/octet-stream','Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(document.name||'resume')}`},true);
      }
      if(/^\/api\/reports\/[^/]+\.(csv|xlsx|html|pdf)$/.test(pathname)&&method==='GET'){
        const format=pathname.split('.').at(-1);if(!user.permissions.reports||((format==='csv'||format==='xlsx')&&!user.permissions.exports)||(format==='html'&&!user.permissions.print)||(format==='pdf'&&(!user.permissions.print||!user.permissions.exports)))fail('Report output permission is required / يتطلب صلاحية إخراج التقرير',403);const collection=pathname.split('/')[3].replace(/\.(csv|xlsx|html|pdf)$/,'');if(!canModule(user,collection))fail('Report not permitted',403);if(['audit','privacyRequests','processingPurposes'].includes(collection))admin(user);const records=['privacyRequests','processingPurposes'].includes(collection)?listPrivacy(db,collection):collection==='audit'?db.prepare('SELECT * FROM audit_events ORDER BY rowid DESC').all():project(db,user,listRecords(db,collection),collection);const requestedBranch=url.searchParams.get('branchId')||url.searchParams.get('branch'),branch=requestedBranch==='all'?null:requestedBranch;let filtered=branch?records.filter(r=>r.branchId===branch||listRecords(db,'employees').some(e=>e.id===r.employeeId&&e.branchId===branch)):records;
        const customField=url.searchParams.get('customField'),customValue=url.searchParams.get('customValue');if(customField&&customValue)filtered=filtered.filter(row=>String(row.customValues?.[customField]??'').toLowerCase().includes(customValue.toLowerCase()));const sponsorship=url.searchParams.get('sponsorship');if(sponsorship&&collection==='employees')filtered=filtered.filter(r=>{const transfer=String(r.servicesTransfer??'').replace(/[\u2700-\u27BF\uFE0F\u2600-\u26FF]/g,'').replace(/\s+/g,' ').trim(),saudi=/سعود/.test(String(r.nationality??'')),under=!saudi&&(transfer==='تحت الكفالة'||transfer==='مكتمل');return sponsorship==='under'?under:!under;});const selectedIds=url.searchParams.get('ids');if(selectedIds){const ids=new Set(selectedIds.split(','));filtered=filtered.filter(r=>ids.has(r.id));}const search=url.searchParams.get('search')?.toLowerCase();if(search)filtered=filtered.filter(r=>JSON.stringify(r).toLowerCase().includes(search));const period=url.searchParams.get('period')||url.searchParams.get('month'),dateRange=validateReportRange(url.searchParams.get('fromDate'),url.searchParams.get('toDate'));if(dateRange){if(collection!=='attendance'||period)fail('Choose an attendance date range or a calendar month, not both / اختر فترة حضور أو شهراً واحداً');filtered=filtered.filter(r=>inAttendancePeriod(r,dateRange));}if(period){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))fail('Invalid report month');filtered=filtered.filter(r=>collection==='employees'?(!r.joinDate||r.joinDate<=period+'-31')&&(!r.endDate||r.endDate>=period+'-01'):collection==='leave'?r.startDate<=period+'-31'&&r.endDate>=period+'-01':String(r.period||r.workDate||r.businessDate||r.requestDate||r.expiryDate||r.at||r.createdAt||'').startsWith(period));}
        const company=getSetting(db,'company'),report=prepareReport({records:filtered,collection,company,language:url.searchParams.get('lang')||user.language,branch,period:dateRange?dateRange.fromDate+' — '+dateRange.toDate:period,employees:project(db,user,listRecords(db,'employees'),'employees'),branches:project(db,user,listRecords(db,'branches'),'branches'),departments:listRecords(db,'departments'),jobs:listRecords(db,'jobs'),customFields:project(db,user,listRecords(db,'customFields'),'customFields')});audit({action:'report.exported',entity:collection,details:{rows:filtered.length,format}});if(format==='csv')return respond(report.csv,200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${collection}-${new Date().toISOString().slice(0,10)}.csv"`},true);if(format==='xlsx'){const buffer=await reportXlsx(report,company);return respond(Buffer.from(buffer),200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${collection}-${new Date().toISOString().slice(0,10)}.xlsx"`},true);}const {renderIssued,createPdf}=await import('./printing.mjs'),html=renderIssued(reportDocument(report,company),company);return respond(format==='pdf'?await createPdf(html):html,200,{'Content-Type':format==='pdf'?'application/pdf':'text/html; charset=utf-8'},true);
      }
      if(pathname==='/api/attendance/export.xlsx'&&method==='GET'){
        // Attendance export for a chosen period and set of employees. The same
        // filters the screen uses, but written as one workbook instead of a table.
        if(!user.permissions.exports)fail('Export permission is required / يتطلب صلاحية التصدير',403);
        if(!canModule(user,'attendance'))fail('Module access denied / لا يوجد وصول لوحدة الحضور',403);
        const fromDate=url.searchParams.get('fromDate'),toDate=url.searchParams.get('toDate');
        const range=validateReportRange(fromDate,toDate);
        if(!range)fail('Choose the export period / اختر فترة التصدير');
        const ids=(url.searchParams.get('ids')||'').split(',').map(value=>value.trim()).filter(Boolean);
        const language=url.searchParams.get('lang')==='en'?'en':'ar';
        const branches=listRecords(db,'branches');
        const {collectAttendanceExport,attendanceExportWorkbook,attendanceExportFilename}=await import('./attendance-export.mjs');
        const rows=collectAttendanceExport(db,{
          ...range,
          employeeIds:ids,
          employees:project(db,user,listRecords(db,'employees'),'employees'),
          lang:language,
          branchName:id=>{const found=branches.find(branch=>branch.id===id);return found?(language==='en'?found.nameEn||found.nameAr:found.nameAr||found.nameEn)||'':'';},
        });
        if(!rows.length)fail('No attendance records in that period / لا توجد سجلات حضور في هذه الفترة',404);
        const buffer=await attendanceExportWorkbook(rows,{...range,lang:language,company:getSetting(db,'company')});
        const filename=attendanceExportFilename(range.fromDate,range.toDate);
        audit({action:'attendance.exported',entity:'attendance',details:{fromDate:range.fromDate,toDate:range.toDate,employees:ids.length||'all',rows:rows.length}});
        return respond(buffer,200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,'Cache-Control':'private, no-store'},true);
      }
      if(/^\/api\/templates\/[^/]+\/word-pdf$/.test(pathname)&&method==='POST'){
        if(!user.permissions.print||!user.permissions.exports)fail('Document output permission is required / يتطلب صلاحية إخراج المستند',403);
        const id=pathname.split('/')[3],template=listRecords(db,'templates').find(record=>record.id===id);
        if(!template)fail('Template not found',404);
        const employee=body.employeeId?listRecords(db,'employees').find(record=>record.id===body.employeeId):null;
        if(body.employeeId&&!employee)fail('Employee not found',404);
        // While the dialog fills, the same sheet is asked for repeatedly; Word
        // conversion is slow, so identical answers reuse the last PDF.
        const wordPdfCache=globalThis.__wordPdfCache||(globalThis.__wordPdfCache=new Map());
        const isPreview=url.searchParams.get('preview')==='1';
        const cacheKey=[id,String(template.version||''),String(body.employeeId||''),JSON.stringify(body.inputs||{})].join('|');
        const cached=wordPdfCache.get(cacheKey);
        if(cached&&Date.now()-cached.at<120000){
          if(wordPdfCache.get(cacheKey)!==cached){/* noop */}
          return respond(cached.pdf,200,{'Content-Type':'application/pdf'},true);
        }
        // Word automation takes about seven seconds per sheet, so only one runs
        // at a time; a preview that has already been superseded is dropped.
        const wordQueue=globalThis.__wordPdfQueue||(globalThis.__wordPdfQueue={busy:false,latest:new Map()});
        const requestToken={};
        if(isPreview)wordQueue.latest.set(id,requestToken);
        while(wordQueue.busy)await new Promise(resolve=>setTimeout(resolve,60));
        if(isPreview&&wordQueue.latest.get(id)!==requestToken)return respond(Buffer.alloc(0),204,{'Content-Type':'text/plain'},true);
        wordQueue.busy=true;

        const word=await filledWordFile(db,template,employee,body,user);
        const {docxToPdf}=await import('./word-pdf.mjs');
        let pdf;
        try{
          pdf=await docxToPdf(word);
          if(!isPreview)audit({action:'template.pdf-exported',entity:'templates',recordId:id});
        }catch(wordError){
          // Word automation can be refused while Word is busy or showing a dialog
          // (RPC_E_CALL_REJECTED). Fall back to the same rendered text through
          // Chromium so printing never fails because of the Office engine.
          const preview=previewTemplate(db,template,employee,null,body,user),company=getSetting(db,'company')||{};
          const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
          const html=`<!doctype html><html dir="${template.language==='en'?'ltr':'rtl'}"><head><meta charset="utf-8"><style>@page{size:A4;margin:18mm}body{font-family:'Noto Sans Arabic','Segoe UI',Arial,sans-serif;font-size:12pt;line-height:2;color:#111}h1{font-size:14pt;text-align:center;margin:0 0 3pt}h2{font-size:12.5pt;text-align:center;margin:0 0 14pt;font-weight:600}.content{white-space:pre-wrap}</style></head><body><h1>${escape(company.nameAr||'')}</h1><h2>${escape(template.nameAr||template.nameEn||'')}</h2><div class="content">${escape(preview.content||'')}</div></body></html>`;
          const {createPdf}=await import('./printing.mjs');
          try{
            pdf=await createPdf(html);
          }catch(fallbackError){
            // Neither the Office engine nor a Chromium build answered: say what
            // the operator has to install instead of a generic failure.
            throw Object.assign(new Error(`PDF printing is not available on this server. Word conversion failed (${String(wordError.message).slice(0,120)}) and the Chromium fallback failed (${String(fallbackError.message).slice(0,120)}). Install LibreOffice (libreoffice-writer) or set PDF_BROWSER_PATH.`),{status:503,expose:true});
          }
          audit({action:'template.pdf-exported',entity:'templates',recordId:id,details:{fallback:'html-to-pdf',wordError:String(wordError.message).slice(0,160)}});
        }finally{wordQueue.busy=false;}
        wordPdfCache.set(cacheKey,{pdf,at:Date.now()});
        while(wordPdfCache.size>8)wordPdfCache.delete(wordPdfCache.keys().next().value);
        return respond(pdf,200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${encodeURIComponent(template.nameAr||template.nameEn||'form')}.pdf"`},true);
      }
      if(/^\/api\/templates\/[^/]+\/print$/.test(pathname)&&method==='POST'){
        if(!user.permissions.print)fail('Document output permission is required / يتطلب صلاحية إخراج المستند',403);
        const id=pathname.split('/')[3],template=listRecords(db,'templates').find(record=>record.id===id);
        if(!template)fail('Template not found',404);
        const employee=body.employeeId?listRecords(db,'employees').find(record=>record.id===body.employeeId):null;
        if(body.employeeId&&!employee)fail('Employee not found',404);
        const preview=previewTemplate(db,template,employee,null,body,user);
        const {renderIssued}=await import('./printing.mjs');
        // Printed by the browser the user already has: the server host installs
        // no Chromium, so building a PDF here would only produce a failure.
        const printDocument={id:'preview',reference:'',nameAr:template.nameAr,nameEn:template.nameEn,language:template.language||'ar',layoutProfile:template.layoutProfile,content:preview.content,sourceLetterhead:template.sourceLetterhead,issuedAt:new Date().toISOString(),snapshot:{inputs:preview.inputs||{},layoutProfile:template.layoutProfile,template:{sourceLetterhead:template.sourceLetterhead}}};
        const printable=renderIssued(printDocument,getSetting(db,'company')||{});
        // Tightened so one form stays on a single A4 page, the way the owner's Word file prints.
        const sizing='<style>body.company-form{font-size:14px;line-height:1.2;padding-bottom:2.2cm}.company-form header.company-letterhead{padding:0 0 2px}.company-form h1{font-size:19px;margin:6px 0 6px}.company-form .form-table th,.company-form .form-table td{padding:2px 5px}</style>';
        const html=printable.replace('</head>',sizing+'</head>').replace('</body>','<script>addEventListener(\'load\',function(){setTimeout(function(){print()},250)})</script></body>');
        audit({action:'template.printed',entity:'templates',recordId:id});
        return respond(html,200,{'Content-Type':'text/html; charset=utf-8'},true);
      }
      if(/^\/api\/templates\/[^/]+\/word$/.test(pathname)&&method==='POST'){
        if(!user.permissions.print||!user.permissions.exports)fail('Document output permission is required / يتطلب صلاحية إخراج المستند',403);
        const id=pathname.split('/')[3],template=listRecords(db,'templates').find(record=>record.id===id);
        if(!template)fail('Template not found',404);
        if(!template.wordTemplate)fail('This form has no Word file',404);
        const employee=body.employeeId?listRecords(db,'employees').find(record=>record.id===body.employeeId):null;
        if(body.employeeId&&!employee)fail('Employee not found',404);
        const preview=previewTemplate(db,template,employee,null,body,user);
        const templatePath=path.resolve(ROOT,String(template.wordTemplate));
        if(!existsSync(templatePath))fail('The Word file for this form is missing on the server',409);
        const filled=await fillDocx(readFileSync(templatePath),docxFillValues(template,preview));
        audit({action:'template.word-filled',entity:'templates',recordId:id});
        const filename=encodeURIComponent(`${template.nameAr||template.nameEn}.docx`);
        return respond(filled,200,{'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':`attachment; filename*=UTF-8''${filename}`},true);
      }
      if(/^\/api\/issued\/[^/]+\/(html|pdf)$/.test(pathname)&&method==='GET'){
        const printingOnly=url.searchParams.get('print')==='1';if(!user.permissions.print||(pathname.endsWith('/pdf')&&!user.permissions.exports&&!printingOnly))fail('Document output permission is required',403);const id=pathname.split('/')[3],document=listRecords(db,'issued').find(r=>r.id===id);if(!document)fail('Document not found',404);if(!documentAllowed(db,user,document))fail('Document includes restricted fields',403);checkRecordScope(db,user,'issued',document);audit({action:'document.downloaded',entity:'issued',recordId:id});if(pathname.endsWith('/pdf')){const {readIssuedSheet,storeIssuedSheet}=await import('./issued-sheet.mjs');const frozen=readIssuedSheet(db,id);if(frozen)return respond(frozen.pdf,200,{'Content-Type':'application/pdf','Content-Disposition':`${url.searchParams.get('inline')==='1'?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(frozen.row.name)}`},true);  const disposition=url.searchParams.get('inline')==='1'?'inline':'attachment';  const template=listRecords(db,'templates').find(record=>record.id===document.templateId);  if(template&&template.wordTemplate){    try{      const employee=document.employeeId?listRecords(db,'employees').find(record=>record.id===document.employeeId):null;      const word=await filledWordFile(db,template,employee,{inputs:document.snapshot?.inputs||{}},user);      const {docxToPdf}=await import('./word-pdf.mjs');      const pdf=await docxToPdf(word);try{storeIssuedSheet(db,{issued:document,pdf});}catch(storeError){console.error('Issued sheet could not be kept:',storeError.message);}return respond(pdf,200,{'Content-Type':'application/pdf','Content-Disposition':`${disposition}; filename="${id}.pdf"`},true);    }catch(error){ if(error.status&&error.status<500)throw error; }  }  const {renderIssued,createPdf}=await import('./printing.mjs');  return respond(await createPdf(renderIssued(document,getSetting(db,'company'))),200,{'Content-Type':'application/pdf','Content-Disposition':`${disposition}; filename="${id}.pdf"`},true);}const {renderIssued:render}=await import('./printing.mjs');return respond(render(document,getSetting(db,'company')),200,{'Content-Type':'text/html; charset=utf-8'},true);
      }
      if(pathname==='/api/employees/archive-all'&&method==='POST'){
        admin(user);if(body.confirmPhrase!=='ARCHIVE ALL EMPLOYEES')fail('Type the confirmation phrase exactly to continue');
        db.exec('BEGIN IMMEDIATE');try{
          const targets=listRecords(db,'employees').filter(employee=>employee.status!=='archived');
          if(!Number.isInteger(body.expectedCount)||body.expectedCount!==targets.length)fail('Employee count changed; refresh and review the warning again',409);
          for(const employee of targets)updateRecord(db,'employees',employee.id,{status:'archived',reason:'Bulk archive confirmed by administrator',version:employee.version},{audit});
          audit({action:'employees.bulk-archived',entity:'employees',details:{count:targets.length}});db.exec('COMMIT');return respond({archived:targets.length});
        }catch(error){db.exec('ROLLBACK');throw error;}
      }
      if(pathname==='/api/employees/trash-all'&&method==='POST'){
        admin(user);if(body.confirmPhrase!=='MOVE ALL EMPLOYEES TO TRASH')fail('Type the confirmation phrase exactly to continue');
        db.exec('BEGIN IMMEDIATE');try{const targets=listRecords(db,'employees').filter(employee=>employee.status!=='archived');if(!Number.isInteger(body.expectedCount)||body.expectedCount!==targets.length)fail('Employee count changed; refresh and review the warning again',409);for(const employee of targets)moveToTrash(db,{collection:'employees',recordId:employee.id,userId:user.id,reason:body.reason||'Bulk employee removal to recycle bin',audit});audit({action:'employees.bulk-trashed',entity:'employees',details:{count:targets.length}});db.exec('COMMIT');return respond({trashed:targets.length});}catch(error){db.exec('ROLLBACK');throw error;}
      }
      const privacyResult=handlePrivacy({db,user,method,path:pathname,body,audit});if(privacyResult)return respond(privacyResult.data,privacyResult.status||200);
      if(/^\/api\/candidate-documents\/[^/]+\/facts$/.test(pathname)&&method==='GET'){
        if(!canModule(user,'candidates'))fail('Not permitted / غير مصرح',403);
        const documentId=pathname.split('/')[3],document=listRecords(db,'candidateDocuments').find(item=>item.id===documentId);
        if(!document)fail('Document not found / الملف غير موجود',404);
        return respond({id:document.id,parseStatus:document.parseStatus,parseEngine:document.parseEngine||null,parseReason:document.parseReason||null,parserVersion:document.parserVersion||null,parsedAt:document.parsedAt||null,facts:document.parsed?.facts||null});
      }
      if(/^\/api\/applications\/[^/]+\/score$/.test(pathname)&&method==='POST'){
        admin(user);if(!canModule(user,'applications'))fail('Module access denied',403);
        const record=listRecords(db,'applications').find(item=>item.id===pathname.split('/')[3]);
        if(!record)fail('Application not found / الطلب غير موجود',404);
        const result=scoreOneApplication(record,audit);
        audit({action:'application.scored',entity:'applications',recordId:record.id,details:{score:result.score,documentId:result.documentId}});
        return respond(result);
      }
      if(/^\/api\/vacancies\/[^/]+\/score$/.test(pathname)&&method==='POST'){
        admin(user);if(!canModule(user,'vacancies'))fail('Module access denied',403);
        const vacancy=listRecords(db,'vacancies').find(item=>item.id===pathname.split('/')[3]);
        if(!vacancy)fail('Vacancy not found / الوظيفة غير موجودة',404);
        const runId=randomUUID(),startedAt=new Date().toISOString(),startedMs=Date.now();
        db.prepare('INSERT INTO job_runs(id,kind,status,started_at,data) VALUES(?,?,?,?,?)').run(runId,'match-score','running',startedAt,JSON.stringify({vacancyId:vacancy.id}));
        const applications=listRecords(db,'applications').filter(item=>item.vacancyId===vacancy.id);
        let scored=0,empty=0,failed=0;
        for(const application of applications){
          try{const result=scoreOneApplication(application,audit);if(result.score==null)empty++;else scored++;}
          catch(error){failed++;console.error('Application scoring failed:',error.message);}
        }
        db.prepare('UPDATE job_runs SET status=?,completed_at=?,data=? WHERE id=?').run('succeeded',new Date().toISOString(),JSON.stringify({vacancyId:vacancy.id,scored,empty,failed,ms:Date.now()-startedMs}),runId);
        audit({action:'vacancy.scored',entity:'vacancies',recordId:vacancy.id,details:{scored,empty,failed}});
        return respond({jobRunId:runId,scored,empty,failed,total:applications.length});
      }
      if(pathname==='/api/inspections/google-form/import'&&method==='POST'){
        const result=await importGoogleFormResponses({db,user,audit,now:new Date()});return respond(result.data,result.status||200);
      }
      const inspectionResult=await handleInspections({db,user,method,path:pathname,body,url,audit,now:new Date()});if(inspectionResult)return respond(inspectionResult.data,inspectionResult.status||200,inspectionResult.headers||{},!!inspectionResult.raw);
      const zktecoResult=await handleZkteco({db,user,method,path:pathname,body,url,audit});if(zktecoResult)return respond(zktecoResult.data,zktecoResult.status||200,zktecoResult.headers||{},!!zktecoResult.raw);
      const parts=pathname.split('/'),collection=parts[2];
      if(!['bootstrap','jobs','demo','calendar','eosb','payslips','violations'].includes(collection)){
        if(!canModule(user,collection))fail('Module access denied',403);
        if(['advances','deductions','payroll'].includes(collection)&&!user.permissions.salary)fail('Salary access denied',403);
        if(parts[3]){const record=listRecords(db,collection).find(r=>r.id===parts[3]);if(record){checkRecordScope(db,user,collection,record);if(collection==='customFields'&&user.role!=='administrator'){const classification=record.classification==='health'?'medical':record.classification||'general';if(classification!=='general'&&!user.permissions[classification])fail('Field access denied',403);}if(collection==='issued'&&!documentAllowed(db,user,record))fail('Document includes restricted fields',403);if(!medicalRecordAllowed(db,user,collection,record))fail('Document information is restricted / معلومات المستند مقيدة',403);}}
      }
      if(pathname==='/api/jobs/health')admin(user);
      const result=await handleBusiness({db,user,method,path:pathname,body,query:url.searchParams,audit,now:new Date()});
      if(result){let data=result.data??result;if(pathname==='/api/bootstrap'){
          data=project(db,user,data);if(Array.isArray(data.candidateDocuments))data.candidateDocuments=data.candidateDocuments.map(document=>{const {text,parsed,...rest}=document;return {...rest,textChars:rest.textChars??String(text||'').length};});if(user.role!=='administrator'){delete data.stats;delete data.jobHealth;data.stats={};delete data.audit;delete data.users;data.company={nameAr:data.company?.nameAr,nameEn:data.company?.nameEn,demo:data.company?.demo};data.payrollRules={periodStartDay:data.payrollRules?.periodStartDay||1};}
          if(user.role==='administrator'){data.users=db.prepare('SELECT * FROM users').all().map(safeUser);data.audit=db.prepare('SELECT * FROM audit_events ORDER BY rowid DESC LIMIT 100').all();data.backupStatus=getSetting(db,'backupStatus');data.privacyRequests=listPrivacy(db,'privacyRequests');data.processingPurposes=listPrivacy(db,'processingPurposes');data.trash=listTrash(db);data.files=db.prepare("SELECT id,name,mime,size,classification,employee_id AS employeeId,created_at AS createdAt FROM files WHERE NOT EXISTS(SELECT 1 FROM trash_items t WHERE t.collection='files' AND t.record_id=files.id) ORDER BY created_at DESC").all();}data.imports=user.role==='administrator'?db.prepare("SELECT id,filename,created_at,status FROM import_batches WHERE NOT EXISTS(SELECT 1 FROM trash_items t WHERE t.collection='imports' AND t.record_id=import_batches.id) ORDER BY created_at DESC").all():[];
        }else if(method==='GET'){data=project(db,user,data,collection);}return respond(data,result.status||200,result.headers||{},!!result.raw);}
      fail('Endpoint not found / الصفحة غير موجودة',404);
    }catch(error){
      const lang=requestLang(req);
      const status=error instanceof z.ZodError?400:clientErrorStatus(error.status,(/UNIQUE constraint/.test(error.message)?409:500));
      const message=error instanceof z.ZodError?error.issues.map(i=>zodIssueText(i,lang)).join('; '):localizeError(status<500||error.expose?error.message:'Unable to complete this request / تعذر إكمال الطلب',lang);
      if(status>=500)console.error('Request failed',method,pathname,error.stack);respond({error:message},status);
    }
  }
  const server=http.createServer(route);server.requestTimeout=30000;server.headersTimeout=10000;
  server.on('close',()=>{clearInterval(timer);if(!options.db)db.close();});
  return {server,db,job};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||4310);const {server,job}=createApplication();server.listen(port,host,()=>{console.log(`Deep HR System: http://${host}:${port}`);job();});
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
}
