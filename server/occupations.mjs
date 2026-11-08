import {readFileSync} from 'node:fs';
const catalog=JSON.parse(readFileSync(new URL('../web/public/occupations/hrsd.json',import.meta.url),'utf8'));
const byCode=new Map(catalog.occupations.map(item=>[item.code,item]));
const occupationNameKey=value=>String(value||'').normalize('NFKC').replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/\s*و\s*/g,'و').trim().replace(/\s+/g,' ');
const byArabicName=new Map();for(const item of catalog.occupations){const key=occupationNameKey(item.nameAr);if(!key)continue;const matches=byArabicName.get(key)||[];matches.push(item);byArabicName.set(key,matches);}
export function occupationByCode(code){return byCode.get(String(code));}
export function occupationByArabicName(name){const input=String(name||'').trim(),candidates=[input];if(input.includes('/'))candidates.unshift(...input.split('/').filter(part=>/[\u0600-\u06FF]/.test(part)));for(const candidate of candidates){const matches=byArabicName.get(occupationNameKey(candidate))||[];if(matches.length===1)return matches[0];if(matches.length>1)return undefined;}return undefined;}
export const occupationSource=catalog.source;
export const occupationRetrievedAt=catalog.retrievedAt;
