import {renderSafeContent} from './template-layout.mjs';
import { chromium } from 'playwright-core';
import { readFileSync,existsSync,writeFileSync,mkdtempSync,rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { which } from './word-pdf.mjs';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function companyFormLayout(html,document,company){
  const letterhead=document.snapshot?.template?.sourceLetterhead||document.sourceLetterhead||{},nameAr=letterhead.nameAr||company.nameAr,nameEn=letterhead.nameEn||company.nameEn;
  const logoSource=letterhead.logo?path.join('web','public',String(letterhead.logo).replace(/^\/+/,'')):'web/public/logo.png';
  const logoPath=existsSync(logoSource)?logoSource:'web/public/logo.png';
  const logoExt=logoPath.split('.').pop().toLowerCase();
  const logoMime=logoExt==='jpg'||logoExt==='jpeg'?'image/jpeg':logoExt==='svg'?'image/svg+xml':'image/png';
  const logo=readFileSync(logoPath).toString('base64');
  // The corporate letterhead, reproduced from the supplied documents: English
  // name at the start edge, the round company mark centred, Arabic name at the
  // end edge. Nothing else is added to it.
  const header=`<header class="company-letterhead"><strong class="letterhead-name-en" dir="ltr">${escape(nameEn||'')}</strong><img src="data:${logoMime};base64,${logo}" alt=""><strong class="letterhead-name-ar" dir="rtl">${escape(nameAr||'')}</strong></header>`;
  const primaryTitle=document.language==='en'?document.nameEn:document.nameAr,secondaryTitle=document.language==='en'?document.nameAr:document.nameEn;
  const title=`<h1>${escape(primaryTitle||secondaryTitle)}${primaryTitle&&secondaryTitle&&secondaryTitle!==primaryTitle?`<span class="form-title-subtitle" dir="${document.language==='en'?'rtl':'ltr'}">${escape(secondaryTitle)}</span>`:''}</h1>`;
  // Corporate footer: address block, commercial registration, e-mail. No
  // reference, date or page number is added, so it stays identical on every form.
  const addressLines=String(letterhead.addressEn||letterhead.addressAr||'').split('·').map(line=>line.trim()).filter(Boolean);
  const footer=`<footer class="company-form-footer">${addressLines.length?`<div class="footer-address">${addressLines.map(line=>`<div>${escape(line)}</div>`).join('')}</div>`:''}${letterhead.commercialRegistration?`<div class="footer-cr">C.R${escape(letterhead.commercialRegistration)}</div>`:''}${letterhead.email?`<div class="footer-email">E-mail : ${escape(letterhead.email)}</div>`:''}</footer>`;
  const style=`@page{size:A4;margin:12.7mm}body.company-form{font-family:Arial,Arabic,sans-serif;font-size:15.5px;line-height:1.32;padding-bottom:3cm}.company-form header.company-letterhead{display:grid;grid-template-columns:1fr auto 1fr;direction:ltr;align-items:center;border:0;padding:0 0 4px;gap:10px}.company-form .letterhead-name-en{font-family:Arial,sans-serif;font-size:12pt;font-weight:700;text-align:center;line-height:1.3}.company-form .letterhead-name-ar{font-family:Arial,sans-serif;font-size:20pt;font-weight:700;text-align:center;line-height:1.3}.company-form .company-letterhead img{width:2.25cm;height:2.25cm;object-fit:contain;justify-self:center}.company-form h1{color:#111;font-size:22px;margin:10px 0 10px;text-align:center}.company-form .content{line-height:1.32}.company-form .paragraph{margin:0 0 7px;break-inside:auto;orphans:3;widows:3}.company-form .form-table{margin:7px 0;table-layout:fixed;break-inside:avoid}.company-form .form-table thead{display:table-header-group}.company-form .form-table th,.company-form .form-table td{border:1px solid #333;padding:4px 6px;vertical-align:top;overflow-wrap:anywhere}.company-form .form-table th{background:#e8e8e8;font-weight:bold}.company-form .content h2{font-size:17px;margin:12px 0 7px}.company-form .manual-signature{margin-top:20px}.company-form footer.company-form-footer{position:fixed;bottom:0;left:0;right:0;display:grid;grid-template-columns:1fr auto 1fr;align-items:start;gap:10px;border:0;margin:0;padding:0;font-family:Arial,sans-serif;font-size:13pt;font-weight:700;line-height:1.25;direction:ltr;break-inside:avoid;text-align:initial}.company-form .footer-address{text-align:left}.company-form .footer-cr{text-align:center}.company-form .footer-email{text-align:center}`;
  return html.replace('</style>',style+'.company-form .form-title-subtitle{display:block;font-size:15px;font-weight:normal;margin-top:2px}'+'</style>').replace('<body>','<body class="company-form">').replace(/<header>[\s\S]*?<\/header>/,header).replace(/<div class="meta">[\s\S]*?<\/div>/,'').replace(/<h1>[\s\S]*?<\/h1>/,title).replace(/<div class="signatures">[\s\S]*?<\/div><\/div>/,'').replace(/<footer>[\s\S]*?<\/footer>/,footer);
}
export function renderIssued(document,company={}){
  const snapshotCompany=document.snapshot?.company||company;
  const rtl=document.language!=='en';const logo=readFileSync('web/public/logo.png').toString('base64');
  const fontPath='node_modules/@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-400-normal.woff2';const font=existsSync(fontPath)?`@font-face{font-family:Arabic;src:url(data:font/woff2;base64,${readFileSync(fontPath).toString('base64')}) format('woff2');font-weight:400;}`:'';
  const profile=document.layoutProfile||document.snapshot?.layoutProfile||document.snapshot?.template?.layoutProfile;
  const html=`<!doctype html><html lang="${rtl?'ar':'en'}" dir="${rtl?'rtl':'ltr'}"><head><meta charset="utf-8"><title>${escape(document.reference)}</title><style>${font}@page{size:A4;margin:19mm 18mm}*{box-sizing:border-box}body{font-family:Arabic,'Arial',sans-serif;color:#171717;font-size:13px;line-height:2}header{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #243fae;padding-bottom:18px;gap:20px}header img{width:130px;object-fit:contain}header p{margin:0;font-size:12px}.meta{display:flex;justify-content:space-between;color:#666;font-size:11px;margin:20px 0}h1{text-align:center;font-size:22px;margin:36px 0 30px}.content{overflow-wrap:anywhere;line-height:2.3}.paragraph{margin:0 0 20px;break-inside:avoid}.page-break{break-before:page}.manual-signature{margin-top:50px;break-inside:avoid}.form-table{border-collapse:collapse;width:100%;margin:20px 0;break-inside:auto}.form-table th,.form-table td{border:1px solid #aaa;padding:8px}.form-table tr{break-inside:avoid}.content h2{font-size:17px;break-after:avoid}.signatures{display:flex;justify-content:space-between;gap:40px;margin-top:70px;break-inside:avoid}.signatures div{width:44%;border-top:1px solid #999;padding-top:12px;min-height:80px}footer{margin-top:35px;border-top:1px solid #ddd;padding-top:10px;font-size:10px;color:#666}bdi{unicode-bidi:isolate}</style></head><body><header><div><strong>${escape(snapshotCompany.nameAr)}</strong><p dir="ltr">${escape(snapshotCompany.nameEn)}</p><p>${escape(snapshotCompany.addressAr||snapshotCompany.addressEn||'')}</p></div><img src="data:image/png;base64,${logo}" alt="Deep HR"></header><div class="meta"><bdi>${escape(document.reference)}</bdi><span>${escape(String(document.issuedAt||'').slice(0,10))} · Asia/Riyadh</span></div><h1>${escape(rtl?document.nameAr:document.nameEn)}</h1><div class="content">${renderSafeContent(document.content,{layoutProfile:profile})}</div><div class="signatures"><div>الموظف / Employee<br>${escape(document.snapshot?.employee?.nameAr||'')}</div><div>المفوض / Authorized signatory<br>${escape(snapshotCompany.signatory||'')}</div></div><footer>${escape(document.reference)} · نموذج صادر من نظام ديب للموارد البشرية / Issued by Deep HR System<br>Signature spaces are for manual execution; this file does not certify an electronic signature.</footer></body></html>`;
  return profile==='company_form_v1'?companyFormLayout(html,document,snapshotCompany):html;
}
// A synchronous child process reports its exit code as `status`, which is not an
// HTTP status. Turn any LibreOffice failure into a retryable 503 here so a
// foreign numeric code can never reach writeHead.
export function pdfFailure(error){
  const reason=error?.signal?`stopped by ${error.signal}`:Number.isInteger(error?.status)?`exit code ${error.status}`:'could not start';
  return Object.assign(new Error(`PDF conversion failed (${reason}) / تعذر إنشاء ملف PDF`),{status:503,expose:true,cause:error});
}
async function createPdfWithLibreOffice(html){
  const office=process.env.SOFFICE_PATH||which('soffice')||which('libreoffice');
  if(!office)throw Object.assign(new Error('Configure PDF_BROWSER_PATH with an installed Chromium browser, or install LibreOffice / يلزم إعداد متصفح أو LibreOffice لإنشاء PDF'),{status:503,expose:true});
  const directory=mkdtempSync(path.join(tmpdir(),'hr-pdf-'));
  const source=path.join(directory,'document.html');
  try{
    writeFileSync(source,html,'utf8');
    // A private user profile per conversion: LibreOffice fails with exit code 1
    // when two exports race on the same profile lock.
    execFileSync(office,['--headless',`-env:UserInstallation=file://${path.join(directory,'profile')}`,'--convert-to','pdf','--outdir',directory,source],{timeout:120000,stdio:'ignore'});
    const output=path.join(directory,'document.pdf');
    if(!existsSync(output))throw Object.assign(new Error('LibreOffice did not produce a PDF / لم ينشئ LibreOffice ملف PDF'),{status:503,expose:true});
    return readFileSync(output);
  }catch(error){
    throw error?.expose?error:pdfFailure(error);
  }finally{
    rmSync(directory,{recursive:true,force:true});
  }
}
export async function createPdf(html){
  if(process.env.PDF_ENGINE==='libreoffice')return createPdfWithLibreOffice(html);
  const candidates=[process.env.PDF_BROWSER_PATH,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].filter(Boolean);const executablePath=candidates.find(p=>existsSync(p));if(!executablePath)return createPdfWithLibreOffice(html);
  const browser=await chromium.launch({headless:true,executablePath,args:['--disable-background-networking','--disable-component-update','--no-first-run']});
  try{const page=await browser.newPage();await page.route('**/*',route=>route.request().url().startsWith('data:')?route.continue():route.abort());await page.setContent(html,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);return await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false});}finally{await browser.close();}
}
