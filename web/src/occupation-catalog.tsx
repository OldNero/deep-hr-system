import {useEffect,useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {Button} from './components/ui/button';
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from './components/ui/card';
import {Input} from './components/ui/input';
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from './components/ui/table';
type Occupation={code:string;nameAr:string;group:string;url:string};
type Catalog={source:string;retrievedAt:string;occupations:Occupation[];groups:{name:string}[]};
export function OccupationCatalog({jobs,onChoose,lang,busy}:{jobs:Record<string,any>[];onChoose:(item:Occupation,date:string)=>Promise<unknown>;lang:'ar'|'en';busy:boolean}){
 const [catalog,setCatalog]=useState<Catalog|null>(null),[query,setQuery]=useState(''),[group,setGroup]=useState(''),[page,setPage]=useState(0),[error,setError]=useState('');
 const t=(ar:string,en:string)=>lang==='ar'?ar:en;
 useEffect(()=>{let live=true;fetch('/occupations/hrsd.json').then(r=>{if(!r.ok)throw new Error(t('تعذر تحميل دليل المهن','Unable to load occupation catalog'));return r.json()}).then(d=>{if(live)setCatalog(d)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[]);
 const normalize=(s:string)=>s.replace(/[أإآ]/g,'ا').replace(/[ى]/g,'ي').replace(/[ً-ْ]/g,'').toLowerCase();
 const needle=normalize(query.trim());const rows=(catalog?.occupations||[]).filter(item=>(!group||item.group===group)&&normalize(item.nameAr+' '+item.code).includes(needle));
 return <Card className="mb-6">
  <CardHeader className="flex flex-row items-start justify-between gap-4">
   <div className="space-y-1"><CardTitle>{t('دليل المهن الرسمي — وزارة الموارد البشرية','Official HRSD occupation catalog')}</CardTitle><CardDescription>{t('اختر المهنة لإضافتها إلى مسميات الشركة. لا يغيّر الاختيار مهن الموظفين تلقائياً.','Add an official occupation to company job titles. Employee assignments are updated separately.')}</CardDescription></div>
   <Button asChild variant="outline" size="sm"><a href="https://www.hrsd.gov.sa/skills-occupations/occupations" target="_blank" rel="noreferrer"><ExternalLink/>{t('المصدر الرسمي','Official source')}</a></Button>
  </CardHeader>
  <CardContent className="space-y-4">
   {error?<p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>:!catalog?<p className="py-6 text-center text-sm text-muted-foreground">{t('جارٍ تحميل المهن…','Loading occupations…')}</p>:<>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
     <label className="grid flex-1 gap-2 text-sm"><span className="font-medium">{t('بحث بالاسم أو الرمز المهني','Search name or occupation code')}</span><Input value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
     <label className="grid gap-2 text-sm sm:w-64"><span className="font-medium">{t('المجموعة المهنية','Occupation group')}</span><select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={group} onChange={e=>{setGroup(e.target.value);setPage(0)}}><option value="">{t('كل المجموعات','All groups')}</option>{catalog.groups.map(g=><option key={g.name}>{g.name}</option>)}</select></label>
    </div>
    <p className="text-xs text-muted-foreground">{rows.length} {t('مهنة · تاريخ جلب البيانات:','occupations · Retrieved:')} <bdi>{catalog.retrievedAt.slice(0,10)}</bdi></p>
    <div className="overflow-x-auto rounded-lg border border-border">
     <Table>
      <TableHeader><TableRow><TableHead>{t('الرمز المهني','Code')}</TableHead><TableHead>{t('المسمى الرسمي بالعربية','Official Arabic title')}</TableHead><TableHead>{t('المجموعة','Group')}</TableHead><TableHead/></TableRow></TableHeader>
      <TableBody>{rows.slice(page*12,page*12+12).map(item=>{const added=jobs.some(j=>j.occupationCode===item.code);return <TableRow key={item.code}><TableCell dir="ltr" className="font-mono text-xs">{item.code}</TableCell><TableCell>{item.nameAr}</TableCell><TableCell className="text-muted-foreground">{item.group}</TableCell><TableCell><Button variant="outline" size="sm" disabled={busy||added} onClick={()=>onChoose(item,catalog.retrievedAt)}>{added?t('مضاف','Added'):t('إضافة لمسميات الشركة','Add to company titles')}</Button></TableCell></TableRow>})}</TableBody>
     </Table>
    </div>
    <div className="flex items-center justify-between text-sm"><span>{page+1} / {Math.max(1,Math.ceil(rows.length/12))}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={!page} onClick={()=>setPage(page-1)}>{t('السابق','Previous')}</Button><Button variant="outline" size="sm" disabled={(page+1)*12>=rows.length} onClick={()=>setPage(page+1)}>{t('التالي','Next')}</Button></div></div>
   </>}
  </CardContent>
 </Card>;
}
