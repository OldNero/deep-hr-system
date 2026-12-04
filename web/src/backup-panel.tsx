import React,{useCallback,useEffect,useState} from 'react';
import {Archive,CheckCircle2,Download,HardDriveDownload,RefreshCw,ShieldCheck,Trash2,Upload,AlertTriangle} from 'lucide-react';
import {Alert,AlertDescription} from './components/ui/alert';
import {Button} from './components/ui/button';
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from './components/ui/card';
import {Input} from './components/ui/input';
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from './components/ui/table';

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

  if(!data)return <Card><CardHeader><CardTitle>{t('النسخ الاحتياطية','Backups')}</CardTitle><CardDescription>{error||t('جارٍ التحميل…','Loading…')}</CardDescription></CardHeader></Card>;

  return <Card>
    <CardHeader className="flex flex-row items-start justify-between gap-4">
      <div className="space-y-1">
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5"/>{t('النسخ الاحتياطية','Backups')}</CardTitle>
        <CardDescription>{t('نسخة مشفّرة من قاعدة البيانات والمرفقات، مع إمكانية التنزيل والاستعادة.','Encrypted copies of the database and attachments, with download and restore.')}</CardDescription>
      </div>
    </CardHeader>
    <CardContent className="space-y-5">
      {error?<Alert variant="destructive"><AlertTriangle/><AlertDescription>{error}</AlertDescription></Alert>:null}
      {note?<Alert><CheckCircle2/><AlertDescription>{note}</AlertDescription></Alert>:null}

      <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/20 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">{t('آخر نسخة ناجحة','Last success')}</dt><dd className="font-medium">{when(data.status?.lastSuccess)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t('آخر محاولة فاشلة','Last failure')}</dt><dd className="font-medium">{when(data.status?.lastFailure)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t('النسخ التلقائي','Automatic backups')}</dt><dd className="font-medium">{data.scheduled?t('كل 24 ساعة','Every 24 hours'):t('غير مفعّل','Not enabled')}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t('مجلد النسخ','Backup folder')}</dt><dd className="break-all font-mono text-xs">{data.directory}</dd></div>
      </dl>

      {!data.passwordConfigured?<Alert><AlertTriangle/><AlertDescription>{t('لا توجد كلمة مرور للنسخ على الخادم. اكتب كلمة مرور هنا (16 حرفًا على الأقل) لإنشاء نسخة يمكنك تنزيلها، أو أضف BACKUP_PASSWORD في ملف .env لتفعيل النسخ التلقائي.','No backup passphrase is configured on the server. Type one here (16+ characters) to create a downloadable backup, or add BACKUP_PASSWORD to .env to enable automatic backups.')}</AlertDescription></Alert>:null}

      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-full sm:w-80" type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.currentTarget.value)} placeholder={data.passwordConfigured?t('كلمة المرور المستخدمة (اختياري)','Passphrase to use (optional)'):t('كلمة مرور النسخة (16 حرفًا على الأقل)','Backup passphrase (16+ characters)')}/>
        <Button type="button" onClick={create} disabled={(newPassword.length<16&&!data.passwordConfigured)||busy==='create'}>
          <HardDriveDownload/>{busy==='create'?t('جارٍ الإنشاء…','Creating…'):t('إنشاء نسخة الآن','Create a backup now')}
        </Button>
        <Button variant="outline" type="button" onClick={load}><RefreshCw/>{t('تحديث','Refresh')}</Button>
      </div>

      {data.pending?<div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
        <div className="space-y-1"><strong>{t('استعادة مجهّزة','A restore is staged')}</strong><span className="block text-muted-foreground">{t(`تم التحقق منها في ${when(data.pending.stagedAt)} وتحتوي ${data.pending.files} مرفقًا. ستُطبَّق عند إعادة تشغيل التطبيق، وتُحفظ البيانات الحالية جانبًا قبل الاستبدال.`,`Verified ${when(data.pending.stagedAt)} with ${data.pending.files} attachment(s). It applies on the next restart, and the current data is copied aside first.`)}</span></div>
        <Button variant="outline" type="button" onClick={cancel} disabled={busy==='cancel'}><Trash2/>{t('إلغاء الاستعادة','Cancel restore')}</Button>
      </div>:null}

      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader><TableRow><TableHead>{t('الملف','File')}</TableHead><TableHead>{t('التاريخ','Date')}</TableHead><TableHead>{t('الحجم','Size')}</TableHead><TableHead>{t('تنزيل','Download')}</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.items.length?data.items.map(item=><TableRow key={item.name}>
              <TableCell className="whitespace-nowrap font-mono text-xs"><Archive className="me-1 inline size-3.5"/>{item.name}</TableCell>
              <TableCell>{when(item.createdAt)}</TableCell>
              <TableCell>{readable(item.size)}</TableCell>
              <TableCell><Button asChild variant="outline" size="sm"><a href={`/api/backups/download?name=${encodeURIComponent(item.name)}`}><Download/>{t('تنزيل','Download')}</a></Button></TableCell>
            </TableRow>):<TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">{t('لا توجد نسخ بعد.','No backups yet.')}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>

      <div className="space-y-3 rounded-lg border border-border p-4">
        <div><h3 className="text-sm font-semibold">{t('استعادة من ملف','Restore from a file')}</h3><p className="mt-1 text-xs text-muted-foreground">{t('يُتحقَّق من الملف وكلمة المرور أولًا، ثم يُجهَّز للاستعادة عند إعادة التشغيل. لا تُستبدل البيانات الحالية قبل ذلك.','The file and passphrase are verified first, then staged for the next restart. Current data is not replaced before that.')}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-muted"><Upload className="size-4"/><span>{file?file.name:t('اختر ملف .amhr','Choose an .amhr file')}</span><input key={fileKey} className="sr-only" type="file" accept=".amhr" onChange={event=>setFile(event.currentTarget.files?.[0]||null)}/></label>
          <Input className="w-full sm:w-64" type="password" placeholder={data.passwordConfigured?t('كلمة مرور النسخ (اختياري)','Backup passphrase (optional)'):t('كلمة مرور النسخ','Backup passphrase')} value={password} onChange={event=>setPassword(event.currentTarget.value)} autoComplete="off"/>
          <Button variant="outline" type="button" onClick={stage} disabled={!file||busy==='restore'}><Upload/>{busy==='restore'?t('جارٍ التحقق…','Verifying…'):t('تحقق وجهّز','Verify and stage')}</Button>
        </div>
      </div>
    </CardContent>
  </Card>;
}
