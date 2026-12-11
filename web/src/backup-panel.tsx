import {type Translator} from './i18n';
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

export default function BackupPanel({t,lang}:{t:Translator;lang:'ar'|'en'}){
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
      setNote(t('a-new-encrypted-backup-was-created'));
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
      setNote(t('the-backup-was-verified-and-staged-it-is-applied-on-the'));
    }catch(issue){setError((issue as Error).message);}finally{setBusy('');}
  };

  const cancel=async()=>{
    setBusy('cancel');
    try{await request('/api/backups/restore',{method:'DELETE',headers:{'Content-Type':'application/json'},body:'{}'});await load();setNote(t('the-staged-restore-was-cancelled'));}
    catch(issue){setError((issue as Error).message);}finally{setBusy('');}
  };

  if(!data)return <Card><CardHeader><CardTitle>{t('backups')}</CardTitle><CardDescription>{error||t('loading')}</CardDescription></CardHeader></Card>;

  return <Card>
    <CardHeader className="flex flex-row items-start justify-between gap-4">
      <div className="space-y-1">
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5"/>{t('backups')}</CardTitle>
        <CardDescription>{t('encrypted-copies-of-the-database-and-attachments-with')}</CardDescription>
      </div>
    </CardHeader>
    <CardContent className="space-y-5">
      {error?<Alert variant="destructive"><AlertTriangle/><AlertDescription>{error}</AlertDescription></Alert>:null}
      {note?<Alert><CheckCircle2/><AlertDescription>{note}</AlertDescription></Alert>:null}

      <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/20 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">{t('last-success')}</dt><dd className="font-medium">{when(data.status?.lastSuccess)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t('last-failure')}</dt><dd className="font-medium">{when(data.status?.lastFailure)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t('automatic-backups')}</dt><dd className="font-medium">{data.scheduled?t('every-24-hours'):t('not-enabled')}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t('backup-folder')}</dt><dd className="break-all font-mono text-xs">{data.directory}</dd></div>
      </dl>

      {!data.passwordConfigured?<Alert><AlertTriangle/><AlertDescription>{t('no-backup-passphrase-is-configured-on-the-server-type')}</AlertDescription></Alert>:null}

      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-full sm:w-80" type="password" autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.currentTarget.value)} placeholder={data.passwordConfigured?t('passphrase-to-use-optional'):t('backup-passphrase-16-characters')}/>
        <Button type="button" onClick={create} disabled={(newPassword.length<16&&!data.passwordConfigured)||busy==='create'}>
          <HardDriveDownload/>{busy==='create'?t('creating'):t('create-a-backup-now')}
        </Button>
        <Button variant="outline" type="button" onClick={load}><RefreshCw/>{t('refresh')}</Button>
      </div>

      {data.pending?<div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
        <div className="space-y-1"><strong>{t('a-restore-is-staged')}</strong><span className="block text-muted-foreground">{t('verified-with-attachment-s-it-applies-on-the-next', [when(data.pending.stagedAt), data.pending.files])}</span></div>
        <Button variant="outline" type="button" onClick={cancel} disabled={busy==='cancel'}><Trash2/>{t('cancel-restore')}</Button>
      </div>:null}

      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader><TableRow><TableHead>{t('file')}</TableHead><TableHead>{t('date')}</TableHead><TableHead>{t('size')}</TableHead><TableHead>{t('download')}</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.items.length?data.items.map(item=><TableRow key={item.name}>
              <TableCell className="whitespace-nowrap font-mono text-xs"><Archive className="me-1 inline size-3.5"/>{item.name}</TableCell>
              <TableCell>{when(item.createdAt)}</TableCell>
              <TableCell>{readable(item.size)}</TableCell>
              <TableCell><Button asChild variant="outline" size="sm"><a href={`/api/backups/download?name=${encodeURIComponent(item.name)}`}><Download/>{t('download')}</a></Button></TableCell>
            </TableRow>):<TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">{t('no-backups-yet')}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>

      <div className="space-y-3 rounded-lg border border-border p-4">
        <div><h3 className="text-sm font-semibold">{t('restore-from-a-file')}</h3><p className="mt-1 text-xs text-muted-foreground">{t('the-file-and-passphrase-are-verified-first-then-staged')}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-muted"><Upload className="size-4"/><span>{file?file.name:t('choose-an-amhr-file')}</span><input key={fileKey} className="sr-only" type="file" accept=".amhr" onChange={event=>setFile(event.currentTarget.files?.[0]||null)}/></label>
          <Input className="w-full sm:w-64" type="password" placeholder={data.passwordConfigured?t('backup-passphrase-optional'):t('backup-passphrase')} value={password} onChange={event=>setPassword(event.currentTarget.value)} autoComplete="off"/>
          <Button variant="outline" type="button" onClick={stage} disabled={!file||busy==='restore'}><Upload/>{busy==='restore'?t('verifying'):t('verify-and-stage')}</Button>
        </div>
      </div>
    </CardContent>
  </Card>;
}
