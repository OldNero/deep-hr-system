/**
 * Values for the owner's printed Employee Final Settlement form
 * (`forms/word/end-of-service-settlement.docx`, rebuilt from the supplied
 * تصفية مستحقات موظف.docx by scripts/make-eosb-form.py).
 *
 * The form is one A4 page: the employee's register details, the salary split,
 * the payable lines and the total. The layout, letterhead and signature blocks
 * stay exactly as the owner supplied them; only the {{tokens}} in the value
 * cells are replaced.
 */

export const EOSB_FORM_TEMPLATE = 'forms/word/end-of-service-settlement.docx';

const moneyPattern = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Halalas to a printed amount; empty when the register has no such value. */
function money(value) {
  if (value === null || value === undefined || value === '') return '';
  return moneyPattern.format(Number(value || 0) / 100);
}

/** ISO date to the printed dd/mm/yyyy, empty when absent. */
function date(value) {
  const text = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  return `${text.slice(8, 10)}/${text.slice(5, 7)}/${text.slice(0, 4)}`;
}

/**
 * The form prints one amount per row. The salary split comes from the employee
 * register; the payable lines are the amounts entered in the settlement sheet,
 * so the printed total is annual leave + salary + service benefit − other
 * deductions − custody − advance (the same arithmetic the calculator applies).
 */
export function settlementFormValues(record, { jobTitle = '', department = '', employee: fullEmployee = null } = {}) {
  // The settlement's own employee summary carries only the fields the
  // calculator needs, so callers pass the full register row when they have it.
  const employee = fullEmployee || record.employee || {};
  const exitReasonAr = record.exitReasonAr || '';
  const exitReasonEn = record.exitReasonEn || '';
  const benefitType = exitReasonAr && exitReasonEn ? `${exitReasonAr} / ${exitReasonEn}` : exitReasonAr || exitReasonEn;
  const deductions = Number(record.deductionsAmount || 0);
  const details = record.settlementDetails && typeof record.settlementDetails === 'object' ? record.settlementDetails : {};

  // Legacy rows carry only a monthly total; the form still needs the split, so
  // the total stands in as the basic when no component is recorded.
  const salaryBasic = Number(employee.basicSalaryHalala) || 0;
  const salaryHousing = Number(employee.housingAllowanceHalala) || 0;
  const salaryTransport = Number(employee.transportAllowanceHalala) || 0;
  const salaryTotal = Number(employee.totalSalaryHalala) || salaryBasic + salaryHousing + salaryTransport;
  const salarySplit = !salaryBasic && !salaryHousing && !salaryTransport && salaryTotal > 0
    ? { basic: salaryTotal, housing: 0, transport: 0, total: salaryTotal }
    : { basic: salaryBasic, housing: salaryHousing, transport: salaryTransport, total: salaryTotal };

  return {
    employee_name: record.employeeNameAr || record.employeeNameEn || '',
    identity_number: record.employeeIqamaNumber || '',
    nationality: employee.nationality || '',
    joining_date: date(record.hireDate),
    last_working_day: date(record.lastWorkingDay),
    // The register records iqama/work-permit/passport expiries, not the last
    // visa return date, so this line is left for the signing parties unless the
    // employee record carries one.
    visa_return_date: date(employee.visaReturnDate),
    health_certificate_expiry: date(employee.healthCertificateExpiry),
    position: jobTitle,
    department,
    benefit_type: benefitType,
    basic_salary: money(salarySplit.basic),
    housing_allowance: money(salarySplit.housing),
    transport_allowance: money(salarySplit.transport),
    total_salary: money(salarySplit.total),
    annual_leave: money(record.unusedLeaveAmount),
    salary: money(record.unpaidSalaryAmount),
    other_deductions: deductions > 0 ? `−${money(deductions)}` : money(0),
    service_benefit: money(record.netEosb),
    custody: money(record.custodyAmount),
    advance: money(record.advanceAmount),
    total_payable: money(record.finalNetPayout),
    // The wide middle column of each settlement row prints the wording the user
    // typed in the settlement sheet, beside the amount in the narrow left column.
    annual_leave_details: details.annual_leave || '',
    salary_details: details.salary || '',
    other_deductions_details: details.other_deductions || '',
    service_benefit_details: details.service_benefit || '',
    custody_details: details.custody || '',
    advance_details: details.advance || '',
  };
}
