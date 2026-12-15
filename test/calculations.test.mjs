import test from 'node:test';
import assert from 'node:assert/strict';
import {moneyToHalalas,halalasToDecimal,annualEntitlement,annualAccrual,dailyLeaveAccrual,sickPayBands,attendanceSummary,validateDeductions,hijriToGregorian,gregorianToHijri,calendarDate,inclusiveDays} from '../server/calculations.mjs';

test('decimal money remains exact and normalizes Arabic digits',()=>{
  assert.equal(moneyToHalalas('٠٫١٠'),10);assert.equal(moneyToHalalas('12.35'),1235);assert.equal(moneyToHalalas('-0.01'),-1);assert.equal(halalasToDecimal(1235),'12.35');
  assert.equal(moneyToHalalas('0.10')+moneyToHalalas('0.20'),30);
  assert.equal(moneyToHalalas('1,500.00'),150000);assert.equal(moneyToHalalas('١٬٥٠٠٫٠٠'),150000);
  for(const bad of ['1.005','1e3','15,00.00','', 'NaN','999999999999999999999'])assert.throws(()=>moneyToHalalas(bad));
});
test('annual leave service threshold is exact and pre-employment earns none',()=>{
  assert.equal(annualEntitlement('2021-11-07','2026-11-06'),21);assert.equal(annualEntitlement('2021-11-07','2026-11-07'),30);assert.equal(annualEntitlement('2027-01-01','2026-11-07'),0);
  const r=annualAccrual('2021-07-01','2026-01-01','2026-12-31');assert.equal(r.breakdown.length,2);assert.equal(r.breakdown[0].annualEntitlement,21);assert.equal(r.breakdown[1].annualEntitlement,30);assert.equal(r.milliDays,25537);assert.equal(r.reviewRequired,true);
  assert.equal(annualAccrual('2021-01-01','2026-01-01','2026-12-31').milliDays,30000);
});
test('leap-year accrual and invalid date validation',()=>{
  assert.equal(annualAccrual('2024-01-01','2024-01-01','2024-12-31').milliDays,21000);
  assert.equal(inclusiveDays('2024-02-28','2024-03-01'),3);assert.throws(()=>inclusiveDays('2025-02-29','2025-03-01'));assert.throws(()=>annualAccrual('2021-01-01','2026-02-02','2026-02-01'));
});
test('leave accrual credits every calendar day including partial months',()=>{
  assert.equal(dailyLeaveAccrual('2020-01-01','2026-01-01','2026-01-15').milliDays,1233);
  assert.equal(dailyLeaveAccrual('2026-01-01','2026-01-10','2026-01-19').milliDays,575);
  assert.equal(dailyLeaveAccrual('2020-01-01','2024-01-01','2024-12-31').milliDays,21000);
  const split=dailyLeaveAccrual('2021-07-01','2026-01-01','2026-12-31');
  assert.equal(split.milliDays,25537);
  assert.equal(split.convention,'actual-calendar-days');
});
test('sick leave uses prior sick-year usage and crosses all pay bands',()=>{
  assert.deepEqual(sickPayBands(29,3),{fullDays:1,threeQuarterDays:2,unpaidDays:0,excessDays:0,priorDays:29,newDays:3});
  const r=sickPayBands(88,35);assert.equal(r.threeQuarterDays,2);assert.equal(r.unpaidDays,30);assert.equal(r.excessDays,3);
  // Thirty days used before 1 January remain used; caller carries the anchored sick-year ledger.
  assert.equal(sickPayBands(30,inclusiveDays('2026-12-30','2027-01-02')).threeQuarterDays,4);
  assert.throws(()=>sickPayBands(-1,2));
});
test('overnight attendance belongs to the original work date',()=>{
  const r=attendanceSummary({workDate:'2026-11-07',scheduledStart:'22:00',scheduledEnd:'06:00',checkIn:'22:07',checkOut:'05:50',graceMinutes:5});
  assert.equal(r.scheduledMinutes,480);assert.equal(r.workedMinutes,463);assert.equal(r.rawLateMinutes,7);assert.equal(r.lateMinutes,7);assert.equal(r.earlyDepartureMinutes,10);assert.equal(r.automaticDeductionHalalas,0);
});
test('missing checkout is an exception and split shifts exclude gaps',()=>{
  assert.equal(attendanceSummary({workDate:'2026-11-07',scheduledStart:'09:00',scheduledEnd:'17:00',checkIn:'09:00'}).status,'missing_punch');
  const r=attendanceSummary({workDate:'2026-11-07',graceMinutes:5,segments:[{start:'10:00',end:'14:00',checkIn:'10:04',checkOut:'14:00'},{start:'18:00',end:'22:00',checkIn:'18:00',checkOut:'22:00'}]});
  assert.equal(r.scheduledMinutes,480);assert.equal(r.workedMinutes,476);assert.equal(r.rawLateMinutes,4);assert.equal(r.lateMinutes,0);
  assert.equal(attendanceSummary({workDate:'2026-11-07',scheduledStart:'09:00',scheduledEnd:'17:00',checkIn:'2026-11-07T10:00:00+03:00',checkOut:'2026-11-07T09:00:00+03:00'}).status,'invalid_sequence');
  assert.throws(()=>attendanceSummary({workDate:'2026-11-07',segments:[{start:'10:00',end:'14:00'},{start:'13:00',end:'17:00'}]}));
  const overnightSplit=attendanceSummary({workDate:'2026-11-07',segments:[{start:'22:00',end:'02:00',checkIn:'22:00',checkOut:'02:00'},{start:'03:00',end:'06:00',checkIn:'03:00',checkOut:'06:00'}]});assert.equal(overnightSplit.workedMinutes,420);assert.equal(overnightSplit.status,'present');
});
test('deductions reject unverified wage bases and enforce independent ceilings',()=>{
  assert.equal(validateDeductions({wagesHalalas:300000,loanHalalas:10000}).allowed,false);
  assert.equal(validateDeductions({wagesHalalas:300000,loanHalalas:30000,verified:true}).allowed,true);
  assert.equal(validateDeductions({wagesHalalas:300000,loanHalalas:30001,verified:true}).allowed,false);
  assert.equal(validateDeductions({wagesHalalas:300000,otherHalalas:150001,verified:true}).allowed,false);
  assert.equal(validateDeductions({wagesHalalas:300000,damageHalalas:50001,damageDailyWageHalalas:10000,verified:true}).allowed,false);
  assert.equal(validateDeductions({wagesHalalas:300000,damageHalalas:10000,verified:true}).allowed,false);
});
test('split schedule can resume after midnight when the first segment ended before midnight',()=>{
  const result=attendanceSummary({workDate:'2026-11-07',segments:[{start:'20:00',end:'23:00',checkIn:'20:00',checkOut:'23:00'},{start:'00:30',end:'03:00',checkIn:'00:30',checkOut:'03:00'}]});
  assert.equal(result.scheduledMinutes,330);assert.equal(result.workedMinutes,330);assert.equal(result.status,'present');
  assert.throws(()=>attendanceSummary({workDate:'2026-11-07',segments:[{start:'08:00',end:'12:00'},{start:'10:00',end:'14:00'}]}),/Overlapping/);
});
test('explicit Umm al-Qura dates round trip and preserve entered calendar',()=>{
  for(const date of ['2025-02-19','2026-11-07','2024-03-11','2030-12-31'])assert.equal(hijriToGregorian(gregorianToHijri(date)),date);
  assert.equal(gregorianToHijri('2025-02-19'),'1446-08-20');
  const r=calendarDate('١٤٤٦-٠٨-٢٠','hijri');assert.equal(r.gregorianDate,'2025-02-19');assert.equal(r.originalDate,'1446-08-20');assert.equal(r.calendar,'hijri');
  assert.throws(()=>hijriToGregorian('1446-13-01'));assert.throws(()=>calendarDate('01/02/2026'));assert.throws(()=>hijriToGregorian('1446-08-31'));
});
