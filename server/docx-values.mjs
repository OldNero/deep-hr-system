// Values handed to the company Word files. The stored answer is what the
// system recorded (ISO date, boolean, option value, integer halalas); the
// printed form needs what a person reads. Ticks are derived from dropdowns
// and booleans so a supplied Word file can stay free of drawings: the
// placeholder itself prints ☑ or ☐.
const TICKED='\u2611',UNTICKED='\u2610';

// The form cells are right-to-left, so a bare numeric date can be reordered by
// the bidi algorithm and print as 2026/11/24 instead of 24/11/2026. Wrapping the
// text in left-to-right marks keeps the day first wherever the cell sits.
export function printedDate(value){
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value??''));
  return match?`\u200E${match[3]}/${match[2]}/${match[1]}\u200E`:String(value??'');
}

function printedValue(template,field,value){
  const english=template.language==='en';
  switch(field.type){
    case 'money':return (Number(value)/100).toFixed(2);
    case 'boolean':return english?(value?'Yes':'No'):(value?'نعم':'لا');
    case 'dropdown':{const option=(field.options||[]).find(option=>option.value===value);return option?(english?option.labelEn||option.labelAr:option.labelAr||option.labelEn):String(value);}
    case 'date':return printedDate(value);
    default:return String(value);
  }
}

// Money that a computed field produces belongs to the record and the ledger; the
// paper the employee signs states the penalty in words («خصم أجر 10%»). The
// printed text comes from preview.formatted, so the cell is never a figure.
const RECORD_ONLY = new Set(['deduction_amount']);

// Both a raw value ({{leave_start_date}} -> 22/11/2026) and its tick siblings
// ({{leave_type__annual}} -> ☑, {{is_final__tick}} -> ☐) are available, so a
// form can print a filled value or a ticked option list.
export function docxFillValues(template,preview){
  const values={},raw=preview?.resolvedInputs||{},fields=preview?.fields||[];
  for(const [key,value]of Object.entries(raw))if(value!==undefined&&value!==null)values[key]=RECORD_ONLY.has(key)?'':String(value);
  for(const field of fields){
    const value=raw[field.key];
    if(value===undefined||value===null||value==='')continue;
    values[field.key]=RECORD_ONLY.has(field.key)?'':printedValue(template,field,value);
  }
  // Always define these keys: the Word file may print them, so the filler must
  // have something to put in the cell even when no schedule row was picked yet.
  for(const key of RECORD_ONLY){values[key]=String(preview?.formatted?.[key]??'');}
  for(const field of fields){
    const value=raw[field.key];
    if(field.type==='boolean'){values[`${field.key}__tick`]=value===true?TICKED:UNTICKED;continue;}
    if(field.type!=='dropdown')continue;
    for(const option of field.options||[])values[`${field.key}__${option.value}`]=value===option.value?TICKED:UNTICKED;
  }
  return values;
}

export {TICKED,UNTICKED};
