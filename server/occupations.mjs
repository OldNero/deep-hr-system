import {readFileSync} from 'node:fs';
const catalog=JSON.parse(readFileSync(new URL('../web/public/occupations/hrsd.json',import.meta.url),'utf8'));
const byCode=new Map(catalog.occupations.map(item=>[item.code,item]));
export function occupationByCode(code){return byCode.get(String(code));}
export const occupationSource=catalog.source;
export const occupationRetrievedAt=catalog.retrievedAt;
