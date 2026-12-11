import {createT} from './i18n';
import {useState} from 'react';
type Row=Record<string,any>;
export function SehatyReportFields({employeeId,values,onChange,request,lang}:{employeeId:string;values:Row;onChange:(patch:Row)=>void;request:(url:string,body:Row)=>Promise<Row>;lang:'ar'|'en'}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const t=createT(lang);
 return <section className="source-box"><h3>{t('sehaty-medical-report')}</h3><p>{t('review-the-pdf-its-sehaty-origin-and-coverage-of-the')}</p>
 <label><span>{t('employee-pdf-report-up-to-5-mb')}</span><input type="file" accept="application/pdf,.pdf" disabled={!employeeId||busy} onChange={async event=>{const file=event.target.files?.[0];if(!file)return;setError('');if(!/\.pdf$/i.test(file.name)||file.size>5*1024*1024){setError(t('choose-a-pdf-up-to-5-mb'));return}onChange({medicalReportReviewed:false,medicalReportAccepted:false});setBusy(true);try{const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)});const result=await request('/api/files',{name:file.name,mime:'application/pdf',classification:'medical',employeeId,content});onChange({medicalReportFileId:result.id,medicalReportProvider:'sehaty',medicalReportReviewed:false,medicalReportAccepted:false});}catch(e:any){setError(e.message)}finally{setBusy(false)}}}/></label>
 {values.medicalReportFileId&&<a className="text-button" href={'/api/files/'+values.medicalReportFileId} target="_blank" rel="noreferrer">{t('open-protected-report-for-review')}</a>}
 <label><span>{t('absence-date-covered-by-the-report')}</span><input required type="date" value={values.medicalReportDate||''} onChange={e=>onChange({medicalReportDate:e.target.value,medicalReportReviewed:false})}/></label>
 <label className="checkbox-label"><input type="checkbox" required disabled={!values.medicalReportFileId||busy} checked={!!values.medicalReportReviewed} onChange={e=>onChange({medicalReportReviewed:e.target.checked,medicalReportProvider:'sehaty'})}/><span>{t('i-reviewed-and-accepted-the-sehaty-report-as-medical')}</span></label>{error&&<div className="error-banner" role="alert">{error}</div>}
 </section>;
}
