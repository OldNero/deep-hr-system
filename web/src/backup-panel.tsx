import React,{useCallback,useEffect,useState} from 'react';
import {Archive,CheckCircle2,Download,HardDriveDownload,RefreshCw,ShieldCheck,Trash2,Upload,AlertTriangle} from 'lucide-react';

type BackupItem={name:string;size:number;createdAt:string};
type Pending={stagedAt:string;files:number;source?:string|null};
type Status={lastSuccess?:string;lastFailure?:string;error?:string;filename?:string;files?:number};
type Payload={directory:string;passwordConfigured:boolean;scheduled:boolean;items:BackupItem[];pending:Pending|null;status:Status|null};

async function request(path:string,init:RequestInit={}){
  const response=await fetch(path,{credentials:'same-origin',...init});
  const text=await response.text();
  const data=text?(()=>{try{return JSON.parse(text);}catch{return {};}})():{};
  if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
  return data;
}

const readable=(bytes:number)=>{
  if(!Number.isFinite(bytes)||bytes<=0)return '—';
  if(bytes<1024)return `${bytes} B`;
  if(bytes<1024*1024)return `${(bytes/1024).toFixed(0)} KB`;
  return `${(bytes/1024/1024).toFixed(1)} MB`;
};

export default function BackupPanel({t,lang}:{t:(ar:string,en:string)=>string;lang:'ar'|'en'}){
  const [data,setData]=useState<Payload|null>(null);
  const [error,setError]=useState('');
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const [password,setPassword]=useState('');
  const [fileKey,setFileKey]=useState(0);
  const [newPassword,setNewPassword]=useState('');

  const load=useCallback(async()=>{
    try{setData(await request('/api/backups'));setError('');}catch(issue){setError((issue as Error).message);}
  },[]);

  useEffect(()=>{load();},[load]);

  const when=(value?:string)=>{
    if(!value)return '—';
    const date=new Date(value);
    if(Number.isNaN(date.getTime()))return '—';
    return new Intl.DateTimeFormat(lang==='ar'?'ar-SA-u-nu-latn':'en-GB',{dateStyle:'medium',timeStyle:'short'}).format(date);
  };

  const create=async()=>{
    setBusy('create');setNote('');
    try{
      await request('/api/backups',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:newPassword})});
      await load();
      setNote(t('أُنشئت نسخة احتياطية مشفّرة جديدة.','A new encrypted backup was created.'));
    }catch(issue){setError((issue as Error).message);}finally{setBusy('');}
  };

  const stage=async()=>{
    if(!file)return;
    setBusy('restore');setNote('');setError('');
    try{
      const buffer=await file.arrayBuffer();
      let binary='';
      const bytes=new Uint8Array(buffer);
      const chunk=0x8000;
      for(let index=0;index<bytes.length;index+=chunk)binary+=String.fromCharCode.apply(null,Array.from(bytes.subarray(index,index+chunk)));
      const base64=btoa(binary);
      await request('/api/backups/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file:base64,password,filename:file.name})});
      setFile(null);setPassword('');setFileKey(key=>key+1);
      await load();
      setNote(t('تم التحقق من النسخة وتجهيزها. ستُطبَّق عند إعادة تشغيل الخادم أو النشر التالي.','The backup was verified and staged. It is applied on the next server restart or deploy.'));
    }catch(issue){setError((issue as Error).message);}finally{setBusy('');}
  };

  const cancel=async()=>{
    setBusy('cancel');
    try{await request('/api/backups/restore',{method:'DELETE',headers:{'Content-Type':'application/json'},body:'{}'});await load();setNote(t('أُلغي التجهيز.','The staged restore was cancelled.'));}
    catch(issue){setError((issue as Error).message);}finally{setBusy('');}
  };

  if(!data)return <section className="card settings-card"><div className="card-head"><div><h2>{t('النسخ الاحتياطية','Backups')}</h2><p>{error||t('جارٍ التحميل…','Loading…')}</p></div></div></section>;

  return <section className="card settings-card">
    <div className="card-head"><div><h2>{t('النسخ الاحتياطية','Backups')}</h2><p>{t('نسخة مشفّرة من قاعدة البيانات والمرفقات، مع إمكانية التنزيل والاستعادة.','Encrypted copies of the database and attachments, with download and restore.')}</p></div><ShieldCheck size={20}/></div>

    {error?<div className="error-banner"><AlertTriangle size={16}/><span>{error}</span></div>:null}
    {note?<div className="backup-note"><CheckCircle2 size={16}/><span>{note}</span></div>:null}

    <dl className="backup-facts">
      <div><dt>{t('آخر نسخة ناجحة','Last success')}</dt><dd>{when(data.status?.lastSuccess)}</dd></div>
      <div><dt>{t('آخر محاولة فاشلة','Last failure')}</dt><dd>{when(data.status?.lastFailure)}</dd></div>
      <div><dt>{t('النسخ التلقائي','Automatic backups')}</dt><dd>{data.scheduled?t('كل ٢٤ ساعة','Every 24 hours'):t('غير مفعّل','Not enabled')}</dd></div>
      <div><dt>{t('مجلد النسخ','Backup folder')}</dt><dd className="backup-path">{data.directory}</dd></div>
    </dl>

    {!data.passwordConfigured?<div className="backup-warning"><AlertTriangle size={16}/><span>{t('لا توجد كلمة مرور للنسخ على الخادم. اكتب كلمة مرور هنا (١٦ حرفًا على الأقل) لإنشاء نسخة يمكنك تنزيلها، أو أضف BACKUP_PASSWORD في ملف .env لتفعيل النسخ التلقائي.','No backup passphrase is configured on the server. Type one here (16+ characters) to create a downloadable backup, or add BACKUP_PASSWORD to .env to enable automatic backups.')}</span></div>:null}

    <div className="backup-actions">
      <input className="backup-passphrase" type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.currentTarget.value)} placeholder={data.passwordConfigured?t('كلمة المرور المستخدمة (اختياري)','Passphrase to use (optional)'):t('كلمة مرور النسخة (١٦ حرفًا على الأقل)','Backup passphrase (16+ characters)')}/>
      <button className="button primary" type="button" onClick={create} disabled={(newPassword.length<16&&!data.passwordConfigured)||busy==='create'}>
        <HardDriveDownload size={16}/>{busy==='create'?t('جارٍ الإنشاء…','Creating…'):t('إنشاء نسخة الآن','Create a backup now')}
      </button>
      <button className="button" type="button" onClick={load}><RefreshCw size={16}/>{t('تحديث','Refresh')}</button>
    </div>

    {data.pending?<div className="backup-pending">
      <div><strong>{t('استعادة مجهّزة','A restore is staged')}</strong><span>{t(`تم التحقق منها في ${when(data.pending.stagedAt)} وتحتوي ${data.pending.files} مرفقًا. ستُطبَّق عند إعادة تشغيل التطبيق، وتُحفظ البيانات الحالية جانبًا قبل الاستبدال.`,`Verified ${when(data.pending.stagedAt)} with ${data.pending.files} attachment(s). It applies on the next restart, and the current data is copied aside first.`)}</span></div>
      <button className="button" type="button" onClick={cancel} disabled={busy==='cancel'}><Trash2 size={16}/>{t('إلغاء الاستعادة','Cancel restore')}</button>
    </div>:null}

    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>{t('الملف','File')}</th><th>{t('التاريخ','Date')}</th><th>{t('الحجم','Size')}</th><th>{t('تنزيل','Download')}</th></tr></thead>
        <tbody>
          {data.items.length?data.items.map(item=><tr key={item.name}>
            <td className="backup-path"><Archive size={14}/> {item.name}</td>
            <td>{when(item.createdAt)}</td>
            <td>{readable(item.size)}</td>
            <td><a className="button backup-download" href={`/api/backups/download?name=${encodeURIComponent(item.name)}`}><Download size={14}/>{t('تنزيل','Download')}</a></td>
          </tr>):<tr><td colSpan={4} className="backup-empty">{t('لا توجد نسخ بعد.','No backups yet.')}</td></tr>}
        </tbody>
      </table>
    </div>

    <div className="backup-restore">
      <h3>{t('استعادة من ملف','Restore from a file')}</h3>
      <p>{t('يُتحقَّق من الملف وكلمة المرور أولًا، ثم يُجهَّز للاستعادة عند إعادة التشغيل. لا تُستبدل البيانات الحالية قبل ذلك.','The file and passphrase are verified first, then staged for the next restart. Current data is not replaced before that.')}</p>
      <div className="backup-restore-row">
        <label className="file-field"><Upload size={16}/><span>{file?file.name:t('اختر ملف .amhr','Choose an .amhr file')}</span><input key={fileKey} type="file" accept=".amhr" onChange={event=>setFile(event.currentTarget.files?.[0]||null)}/></label>
        <input type="password" placeholder={data.passwordConfigured?t('كلمة مرور النسخ (اختياري)','Backup passphrase (optional)'):t('كلمة مرور النسخ','Backup passphrase')} value={password} onChange={event=>setPassword(event.currentTarget.value)} autoComplete="off"/>
        <button className="button" type="button" onClick={stage} disabled={!file||busy==='restore'}><Upload size={16}/>{busy==='restore'?t('جارٍ التحقق…','Verifying…'):t('تحقق وجهّز','Verify and stage')}</button>
      </div>
    </div>
  </section>;
}
