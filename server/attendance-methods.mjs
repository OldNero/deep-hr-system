export const companyAttendanceShifts=[
 {builtinKey:'attendance.hq',nameAr:'المكتب الرئيسي — بصمة ZKTeco',nameEn:'HQ — ZKTeco fingerprint',startTime:'10:00',endTime:'18:00',graceMinutes:15,attendanceMethod:'fingerprint'},
 {builtinKey:'attendance.factory',nameAr:'المعمل — متابعة يدوية',nameEn:'Factory — manual reporting',startTime:'02:00',endTime:'14:00',graceMinutes:0,attendanceMethod:'whatsapp'},
 {builtinKey:'attendance.branches',nameAr:'الفروع — متابعة يدوية',nameEn:'Branches — manual reporting',startTime:'16:00',endTime:'04:00',graceMinutes:0,attendanceMethod:'whatsapp'},
 {builtinKey:'attendance.office_whatsapp',nameAr:'الإدارة — متابعة يدوية',nameEn:'Office — manual reporting',startTime:'10:00',endTime:'18:00',graceMinutes:15,attendanceMethod:'whatsapp'},
];
export function installAttendanceShifts(db,{createRecord,listRecords,updateRecord}){const existing=listRecords(db,'shifts');for(const shift of companyAttendanceShifts)if(!existing.some(s=>s.builtinKey===shift.builtinKey))createRecord(db,'shifts',{...shift,status:'active'},{internal:true});
 // Keep the preset labels free of the retired provider name on installations that were seeded earlier.
 if(updateRecord)for(const shift of companyAttendanceShifts){const row=listRecords(db,'shifts').find(s=>s.builtinKey===shift.builtinKey);if(row&&/whatsapp/i.test(`${row.nameAr||''} ${row.nameEn||''}`))updateRecord(db,'shifts',row.id,{version:row.version,nameAr:shift.nameAr,nameEn:shift.nameEn},{internal:true});}}
export function manualAttendance(record,schedule={}){
 const method=record.scheduleSnapshot?.attendanceMethod||schedule.scheduleSnapshot?.attendanceMethod||record.attendanceMethod||schedule.attendanceMethod;
 if(method!=='whatsapp')return null;
 if(record.checkIn||record.checkOut||record.segments?.some(s=>s.checkIn||s.checkOut))throw Object.assign(new Error('Manual reporting does not accept fingerprint punches / التسجيل اليدوي لا يستخدم أوقات بصمة'),{status:400});
 let status=record.manualStatus||null;const needsMedicalReview=status==='excused'&&!record.medicalReportAccepted;const pendingMedical=needsMedicalReview&&record.medicalReportPending===true;if(needsMedicalReview&&!pendingMedical)status='absent';
 if(status&&!['absent','present','excused'].includes(status))throw Object.assign(new Error('Choose a manual attendance outcome'),{status:400});

 const manualLate=status==='present'?Math.max(0,Math.min(1440,Number(record.manualLateMinutes)||0)):0;
 const onLeave=schedule.approvedLeave;
 const presence=status==='present'&&!onLeave;
 const effective=onLeave?(status&&status!=='excused'?'leave_conflict':'on_leave'):status==='excused'?'excused':status==='absent'?'absent':status?(manualLate>0?'late':'present'):'pending_manual';
 return {attendanceMethod:'whatsapp',status:effective,hasConfirmedPresence:presence,hasCheckIn:false,hasCheckOut:false,workedMinutes:null,lateMinutes:manualLate,rawLateMinutes:manualLate,policyLateMinutes:manualLate,manualLateMinutes:manualLate,earlyDepartureMinutes:0,missingPunches:0,exception:!!(pendingMedical||(onLeave&&status&&status!=='excused')),automaticDeductionHalalas:0,source:'whatsapp',medicalReviewRequired:needsMedicalReview||false,medicalReportPending:pendingMedical,manualStatus:status};
}

export function manualOverride(record,schedule={}){
 const method=record.scheduleSnapshot?.attendanceMethod||schedule.scheduleSnapshot?.attendanceMethod||record.attendanceMethod||schedule.attendanceMethod;
 if(method==='whatsapp')return null;
 const status=record.manualStatus;
 if(!['absent','present','excused'].includes(status))return null;
 const late=status==='present'?Math.max(0,Math.min(1440,Number(record.manualLateMinutes)||0)):0;
 return {status:status==='excused'?'excused':status==='absent'?'absent':late>0?'late':'present',manualStatus:status,manualOverride:true,manualLateMinutes:late,lateMinutes:late,rawLateMinutes:late,policyLateMinutes:late,hasConfirmedPresence:status==='present',earlyDepartureMinutes:status==='present'?Number(record.earlyDepartureMinutes)||0:0,missingPunches:0,exception:false,automaticDeductionHalalas:0,source:'manual'};
}
