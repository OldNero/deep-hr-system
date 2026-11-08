import {mkdirSync,writeFileSync} from 'node:fs';
const origin='https://www.hrsd.gov.sa';
const source=origin+'/skills-occupations/occupations';
async function get(url){const response=await fetch(url,{signal:AbortSignal.timeout(45000)});if(!response.ok)throw new Error('HRSD response '+response.status);return response;}
const html=await (await get(source)).text();
const groups=[...new Set([...html.matchAll(/href="(\/skills-taxonomy\/occupations\/[^"?#]+)"/g)].map(m=>m[1]))];
if(groups.length!==10)throw new Error('Expected ten official occupation groups; catalog was not replaced.');
async function page(group,page){const url=new URL('/api/proxy',origin);Object.entries({path:'/api/v1/stelios/view/occupations_content/occupations_content_compiled',page:String(page),langcode:'ar',view_args:group.id}).forEach(([k,v])=>url.searchParams.set(k,v));const json=await(await get(url)).json();const view=json.commands?.find(c=>c.command==='update-view')?.data;if(!view)throw new Error('Unexpected ministry response');return view;}
function records(view,group){return (view.rows?.[0]?.rows||[]).map(row=>{const code=row.columns?.code?.content?.[0]?.field_output?.['#markup'];const nameAr=row.columns?.name_localized?.content?.[0]?.field_output?.['#markup'];if(!/^\d{5,6}$/.test(code)||!nameAr||/[<>]/.test(nameAr))throw new Error('Invalid occupation record '+JSON.stringify({code,nameAr,row}));return {code,nameAr,group:group.name,url:origin+group.path};});}
const occupations=[],metadata=[];
for(const path of groups){
 const html=await(await get(origin+path)).text();
 const match=html.match(/\\"id\\":\\"occupations_content\\",\\"display_id\\":\\"occupations_content_compiled\\"[\s\S]*?\\"view_args\\":\\"(\d+)\\"/);
 if(!match)throw new Error('Missing group identifier: '+path);
 const name=html.match(/<title>(.*?)\s*\|/)?.[1]?.trim();if(!name)throw new Error('Missing group name');
 const group={path,id:match[1],name};const first=await page(group,0);const last=first.pager?.items?.last?.href;const lastPage=last?Number(new URL(last,origin).searchParams.get('page')):0;
 const all=[...records(first,group)];let next=1;
 await Promise.all(Array.from({length:3},async()=>{while(next<=lastPage){const index=next++;const data=await page(group,index);all.push(...records(data,group));}}));
 if(new Set(all.map(r=>r.code)).size!==all.length)throw new Error('Repeated pagination records');
 occupations.push(...all);metadata.push({name,url:origin+path,count:all.length});console.log(name+': '+all.length);
}
if(new Set(occupations.map(r=>r.code)).size!==occupations.length||occupations.length<2000)throw new Error('Incomplete or duplicate catalog; old file retained');
occupations.sort((a,b)=>a.code.localeCompare(b.code));
mkdirSync('web/public/occupations',{recursive:true});
writeFileSync('web/public/occupations/hrsd.json',JSON.stringify({source,retrievedAt:new Date().toISOString(),descriptionAr:'دليل المهن المنشور من وزارة الموارد البشرية والتنمية الاجتماعية',groups:metadata,occupations},null,2)+'\n');
console.log('Saved '+occupations.length+' official occupations.');
