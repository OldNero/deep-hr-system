/** Pure, deterministic calculations. Money is integer halalas; dates are calendar dates. */
const DAY = 86_400_000;
export function normalizeDigits(value) {
  return String(value).replace(/[٠-٩]/g, c => String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c => String(c.charCodeAt(0)-1776));
}
export function normalizeSaudiIban(value) {
  return String(normalizeDigits(String(value??'').normalize('NFKC'))).replace(/[\s\u200B-\u200D\uFEFF-]/g,'').toUpperCase();
}
export function moneyToHalalas(value) {
  const grouped=normalizeDigits(value).trim().replace(/٫/g,'.').replace(/٬/g,',');
  if(grouped.includes(',')&&!/^-?(?:[1-9]\d{0,2}(?:,\d{3})+|0)(?:\.\d{1,2})?$/.test(grouped)) throw new Error('Enter a decimal amount with valid thousands separators and at most two decimal places / أدخل مبلغاً صحيحاً بمنزلتين عشريتين كحد أقصى');
  const s=grouped.replaceAll(',','');
  if(!/^-?(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(s)) throw new Error('Enter a decimal amount with at most two decimal places / أدخل مبلغاً بمنزلتين عشريتين كحد أقصى');
  const negative=s.startsWith('-'); const [whole,fraction='']=s.replace(/^-/,'').split('.');
  const result=(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')))*(negative?-1n:1n);
  if(result>BigInt(Number.MAX_SAFE_INTEGER)||result<BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('Amount is out of range');
  return Number(result);
}
export function halalasToDecimal(value) {
  if(!Number.isSafeInteger(value)) throw new Error('Money must be safe integer halalas');
  const v=BigInt(value); const a=v<0n?-v:v;
  return `${v<0n?'-':''}${a/100n}.${String(a%100n).padStart(2,'0')}`;
}
export function dateEpoch(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Use an explicit YYYY-MM-DD calendar date');
  const n=Date.parse(`${value}T00:00:00Z`);
  if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value) throw new Error('Invalid calendar date');
  return n;
}
export function inclusiveDays(start,end) { const days=(dateEpoch(end)-dateEpoch(start))/DAY+1; if(days<1) throw new Error('End date precedes start date'); return days; }
function iso(n){return new Date(n).toISOString().slice(0,10);}
function anniversary(joinDate,years){
  dateEpoch(joinDate); const [y,m,d]=joinDate.split('-').map(Number); const targetYear=y+years;
  const last=new Date(Date.UTC(targetYear,m,0)).getUTCDate();
  return `${targetYear}-${String(m).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`;
}
export function annualEntitlement(serviceStartDate,asOf) {
  if(dateEpoch(asOf)<dateEpoch(serviceStartDate)) return 0;
  return asOf>=anniversary(serviceStartDate,5)?30:21;
}
function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
/** Credits annual leave for every calendar day in range (inclusive): 21 days/year for the first five years, then 30 days/year, using each Gregorian calendar year's actual length. */
export function dailyLeaveAccrual(serviceStartDate,startDate,endDate) {
  const start=Math.max(dateEpoch(serviceStartDate),dateEpoch(startDate)); const end=dateEpoch(endDate);
  if(end<dateEpoch(startDate)) throw new Error('End date precedes start date');
  let numerator=0n,denominator=1n; const breakdown=[]; let cursor=start;
  const threshold=dateEpoch(anniversary(serviceStartDate,5));
  while(cursor<=end){
    const y=new Date(cursor).getUTCFullYear(); const yearEnd=Date.UTC(y+1,0,1)-DAY;
    const stop=Math.min(end,yearEnd,cursor<threshold?threshold-DAY:Infinity);
    const days=(stop-cursor)/DAY+1; const entitlement=cursor<threshold?21:30;
    const yearDays=(Date.UTC(y+1,0,1)-Date.UTC(y,0,1))/DAY;
    const n=BigInt(days*entitlement),d=BigInt(yearDays);
    numerator=numerator*d+n*denominator; denominator*=d;
    const g=gcd(numerator,denominator); numerator/=g; denominator/=g;
    breakdown.push({startDate:iso(cursor),endDate:iso(stop),calendarDays:days,annualEntitlement:entitlement,yearDays,numerator:String(n),denominator:String(d)});
    cursor=stop+DAY;
  }
  const milliDays=Number((numerator*1000n+denominator/2n)/denominator);
  return {earnedDays:Number(numerator)/Number(denominator),accrualDays:Number(numerator)/Number(denominator),milliDays,numerator:String(numerator),denominator:String(denominator),breakdown,convention:'actual-calendar-days',reviewRequired:false};
}
/** Legacy name retained for existing callers; accrual is now calendar-day based. */
export function monthlyLeaveAccrual(serviceStartDate,startDate,endDate) {
  return dailyLeaveAccrual(serviceStartDate,startDate,endDate);
}
/** Legacy calendar-year prorating helper retained for compatibility. */
export function annualAccrual(serviceStartDate,startDate,endDate) {
  return {...dailyLeaveAccrual(serviceStartDate,startDate,endDate),convention:'actual-gregorian-calendar-year',reviewRequired:true};
}
export function sickPayBands(priorDays,newDays) {
  if(!Number.isInteger(priorDays)||!Number.isInteger(newDays)||priorDays<0||newDays<0) throw new Error('Sick leave days must be nonnegative integers');
  const overlap=(a,b)=>Math.max(0,Math.min(priorDays+newDays,b)-Math.max(priorDays,a));
  return {fullDays:overlap(0,30),threeQuarterDays:overlap(30,90),unpaidDays:overlap(90,120),excessDays:Math.max(0,priorDays+newDays-Math.max(priorDays,120)),priorDays,newDays};
}
function minutes(value,workDate,relativeTo) {
  if(value==null||value==='') return null;
  if(/^\d{2}:\d{2}$/.test(value)){
    const [h,m]=value.split(':').map(Number); if(h>23||m>59) throw new Error('Invalid time');
    let n=dateEpoch(workDate)/60000+h*60+m-180;
    if(relativeTo!=null&&n<relativeTo) n+=1440;
    return n;
  }
  if(!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw new Error('Timestamp requires explicit timezone');
  const n=Date.parse(value)/60000; if(!Number.isFinite(n)) throw new Error('Invalid timestamp');return n;
}
/** Current behaviour: minutes within grace are waived, otherwise every minute counts. */
export const LATE_FULL_AFTER_GRACE='waive-within-grace-otherwise-full-lateness';
/** Alternative: only the minutes beyond the grace period count as lateness. */
export const LATE_BEYOND_GRACE='deduct-only-beyond-grace';
export const LATE_TREATMENTS=Object.freeze([LATE_FULL_AFTER_GRACE,LATE_BEYOND_GRACE]);
export function normalizeLateTreatment(value){if(value===undefined||value===null||value==='')return LATE_FULL_AFTER_GRACE;if(!LATE_TREATMENTS.includes(value))throw new Error(`Unsupported lateness treatment / أسلوب احتساب التأخير غير مدعوم: ${value}`);return value;}
export function applyLateTreatment(rawLateMinutes,graceMinutes,treatment=LATE_FULL_AFTER_GRACE){const raw=Math.max(0,Math.round(Number(rawLateMinutes)||0)),grace=Math.max(0,Math.round(Number(graceMinutes)||0)),mode=normalizeLateTreatment(treatment);return mode===LATE_BEYOND_GRACE?Math.max(0,raw-grace):raw<=grace?0:raw;}
export function attendanceSummary(input) {
  dateEpoch(input.workDate); const grace=Number(input.graceMinutes??0);
  if(!Number.isInteger(grace)||grace<0||grace>240) throw new Error('Invalid grace period');
  const lateTreatment=normalizeLateTreatment(input.lateTreatment);
  const segments=input.segments?.length?input.segments:[input]; let previousEnd=null; let firstStart=null;
  const workBase=dateEpoch(input.workDate)/60000-180;
  const results=segments.map(segment=>{
    const startValue=segment.scheduledStart??segment.start;
    let start=minutes(startValue,input.workDate);
    if(previousEnd!=null&&start!=null&&start<previousEnd&&/^\d{2}:\d{2}$/.test(startValue)&&(previousEnd>=workBase+1440||start<firstStart)) start+=1440;
    const end=minutes(segment.scheduledEnd??segment.end,input.workDate,start);
    if(start==null||end==null||end<=start||end-start>1440) throw new Error('Invalid scheduled segment');
    if(previousEnd!=null&&start<previousEnd) throw new Error('Overlapping scheduled segments');
    firstStart??=start;
    if(end-firstStart>1440) throw new Error('Schedule exceeds one designated work date');
    previousEnd=end;
    let checkIn=minutes(segment.checkIn,input.workDate);
    if(checkIn!=null&&/^\d{2}:\d{2}$/.test(segment.checkIn)&&checkIn<start-720) checkIn+=1440;
    const checkOut=minutes(segment.checkOut,input.workDate,checkIn);
    const missingPunches=Number(checkIn==null)+Number(checkOut==null);
    const impossible=checkIn!=null&&checkOut!=null&&(checkOut<=checkIn||checkOut-checkIn>1440);
    const rawLateMinutes=checkIn==null?0:Math.max(0,Math.round(checkIn-start));
    const adjustedLateMinutes=applyLateTreatment(rawLateMinutes,grace,lateTreatment);
    return {scheduledMinutes:end-start,workedMinutes:missingPunches||impossible?0:Math.round(checkOut-checkIn),rawLateMinutes,lateMinutes:adjustedLateMinutes,policyLateMinutes:adjustedLateMinutes,earlyDepartureMinutes:checkOut==null?0:Math.max(0,Math.round(end-checkOut)),missingPunches,status:impossible?'invalid_sequence':missingPunches===2?'absent':missingPunches?'missing_punch':adjustedLateMinutes?'late':'present',graceTreatment:lateTreatment,lateTreatment};
  });
  const sum=k=>results.reduce((a,s)=>a+s[k],0);
  const status=results.some(s=>s.status==='invalid_sequence')?'invalid_sequence':results.some(s=>s.status==='missing_punch')?'missing_punch':results.every(s=>s.status==='absent')?'absent':results.some(s=>s.status==='absent')?'exception':sum('lateMinutes')?'late':'present';
  return {scheduledMinutes:sum('scheduledMinutes'),workedMinutes:sum('workedMinutes'),rawLateMinutes:sum('rawLateMinutes'),lateMinutes:sum('lateMinutes'),policyLateMinutes:sum('policyLateMinutes'),earlyDepartureMinutes:sum('earlyDepartureMinutes'),missingPunches:sum('missingPunches'),status,exception:['missing_punch','invalid_sequence','exception'].includes(status),segments:results,automaticDeductionHalalas:0,lateTreatment};
}
export function validateDeductions({wagesHalalas,loanHalalas=0,damageHalalas=0,otherHalalas=0,statutoryHalalas=0,damageDailyWageHalalas,verified=false}) {
  const values=[wagesHalalas,loanHalalas,damageHalalas,otherHalalas,statutoryHalalas]; const errors=[];
  if(values.some(v=>!Number.isSafeInteger(v)||v<0)) errors.push('Amounts and wage basis must be nonnegative integer halalas');
  const limits={loanHalalas:Number.isSafeInteger(wagesHalalas)?Math.floor(wagesHalalas/10):0,aggregateHalalas:Number.isSafeInteger(wagesHalalas)?Math.floor(wagesHalalas/2):0,damageHalalas:Number.isSafeInteger(damageDailyWageHalalas)&&damageDailyWageHalalas>0?damageDailyWageHalalas*5:null};
  if(verified!==true) errors.push('Posting blocked: applicable rule version, wage basis and lawful category require review');
  if(loanHalalas>limits.loanHalalas) errors.push('Employer loan recovery exceeds the Article 92 ten-percent ceiling');
  if(loanHalalas+damageHalalas+otherHalalas>limits.aggregateHalalas) errors.push('Aggregate deductions exceed the ordinary Article 93 half-wage ceiling');
  if(damageHalalas>0&&limits.damageHalalas==null) errors.push('Article 91 damage daily wage basis is unresolved');
  if(damageHalalas>0&&limits.damageHalalas!=null&&damageHalalas>limits.damageHalalas) errors.push('Article 91 damage recovery exceeds five days wages per month');
  // Statutory shares (GOSI) are not Article 93 deductions: they are excluded from the half-wage ceiling and reported separately.
  return {allowed:errors.length===0,errors,limits,totalHalalas:loanHalalas+damageHalalas+otherHalalas,statutoryHalalas,ruleReferences:['SA-LAB-91','SA-LAB-92','SA-LAB-93']};
}
const hijriFormat=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura-nu-latn',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit'});
function hijriParts(epoch){const p=Object.fromEntries(hijriFormat.formatToParts(new Date(epoch)).map(p=>[p.type,p.value]));return [Number(p.year),Number(p.month),Number(p.day)];}
export function gregorianToHijri(value){const p=hijriParts(dateEpoch(value));if(p[0]<1356||p[0]>1500)throw new Error('Umm al-Qura conversion supported for years 1356–1500 AH');return `${p[0]}-${String(p[1]).padStart(2,'0')}-${String(p[2]).padStart(2,'0')}`;}
export function hijriToGregorian(value){
  const s=normalizeDigits(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw new Error('Use YYYY-MM-DD with explicit Hijri calendar');
  const target=s.split('-').map(Number);if(target[0]<1356||target[0]>1500||target[1]<1||target[1]>12||target[2]<1||target[2]>30)throw new Error('Invalid or unsupported Hijri date');
  const key=p=>p[0]*10000+p[1]*100+p[2];const targetKey=key(target);let low=Math.floor(Date.UTC(1937,0,1)/DAY),high=Math.floor(Date.UTC(2078,0,1)/DAY);
  while(low<=high){const mid=Math.floor((low+high)/2);const current=key(hijriParts(mid*DAY));if(current===targetKey)return iso(mid*DAY);if(current<targetKey)low=mid+1;else high=mid-1;}
  throw new Error('Invalid Umm al-Qura date');
}
export function calendarDate(value,calendar='gregorian') {const originalDate=normalizeDigits(value);if(!['gregorian','hijri'].includes(calendar))throw new Error('Choose Gregorian or Hijri calendar');const gregorianDate=calendar==='hijri'?hijriToGregorian(originalDate):(dateEpoch(originalDate),originalDate);return {gregorianDate,originalDate,calendar,conversion:calendar==='hijri'?'ICU islamic-umalqura':'none'};}
