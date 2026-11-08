import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openDatabase} from '../server/db.mjs';
import {initBusiness,createRecord,updateRecord} from '../server/business.mjs';
import {occupationByCode} from '../server/occupations.mjs';
test('official HRSD catalog is complete across ten groups with unique original codes',()=>{
 const catalog=JSON.parse(readFileSync('web/public/occupations/hrsd.json'));
 assert.equal(catalog.groups.length,10);assert.equal(catalog.occupations.length,2046);assert.equal(new Set(catalog.occupations.map(o=>o.code)).size,2046);
 assert.equal(catalog.groups.reduce((n,g)=>n+g.count,0),2046);
 assert.equal(occupationByCode('541402').nameAr,'حارس أمن');
 assert.equal(occupationByCode('512001').nameAr,'طاهي');
});
test('official titles validate code/name and preserve existing employee job references',()=>{
 const db=openDatabase(':memory:');try{initBusiness(db);const existing=createRecord(db,'jobs',{nameAr:'مسمى الشركة',nameEn:'Company title'});
 const source=occupationByCode('541402');const added=createRecord(db,'jobs',{nameAr:source.nameAr,occupationCode:source.code});
 assert.equal(added.occupationSource,'https://www.hrsd.gov.sa/skills-occupations/occupations');
 assert.throws(()=>createRecord(db,'jobs',{nameAr:'اسم خاطئ',occupationCode:source.code}),e=>e.status===400);
 assert.throws(()=>createRecord(db,'jobs',{nameAr:'غير معروف',occupationCode:'99999999'}),e=>e.status===400);
 const updated=updateRecord(db,'jobs',existing.id,{version:existing.version,nameAr:source.nameAr,occupationCode:source.code});assert.equal(updated.id,existing.id);
 }finally{db.close();}
});
