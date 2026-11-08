import {readFileSync} from 'node:fs';
const catalog=JSON.parse(readFileSync(new URL('../web/public/occupations/hrsd.json',import.meta.url),'utf8'));
const byCode=new Map(catalog.occupations.map(item=>[item.code,item]));
const byArabicName=new Map();for(const item of catalog.occupations){const key=String(item.nameAr||'').normalize('NFKC').trim().replace(/\s+/g,' ');if(!key)continue;const matches=byArabicName.get(key)||[];matches.push(item);byArabicName.set(key,matches);}
export function occupationByCode(code){return byCode.get(String(code));}
export function occupationByArabicName(name){const key=String(name||'').normalize('NFKC').trim().replace(/\s+/g,' '),matches=byArabicName.get(key)||[];return matches.length===1?matches[0]:undefined;}
export const occupationSource=catalog.source;
export const occupationRetrievedAt=catalog.retrievedAt;
