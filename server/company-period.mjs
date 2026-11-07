const isoDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const invalid=message=>{throw Object.assign(new Error(message),{status:400});};

/** The workbook labels a cycle by the month in which its twentieth day falls. */
export function attendancePeriod(month,mode='company'){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month)))invalid('Invalid attendance month / شهر حضور غير صالح');
  if(!['company','calendar'].includes(mode))invalid('Invalid attendance period type');
  const first=new Date(month+'-01T00:00:00Z');
  if(mode==='company'){
    const previous=new Date(first);previous.setUTCMonth(previous.getUTCMonth()-1);
    return {fromDate:previous.toISOString().slice(0,7)+'-21',toDate:month+'-20'};
  }
  const last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
  return {fromDate:month+'-01',toDate:last.toISOString().slice(0,10)};
}

export function validateReportRange(fromDate,toDate){
  if(!fromDate&&!toDate)return null;
  if(!isoDate(fromDate)||!isoDate(toDate)||fromDate>toDate)invalid('Choose a valid start and end date / اختر بداية ونهاية صالحتين للفترة');
  return {fromDate,toDate};
}

export function inAttendancePeriod(record,range){
  return !range||typeof record.workDate==='string'&&record.workDate>=range.fromDate&&record.workDate<=range.toDate;
}
