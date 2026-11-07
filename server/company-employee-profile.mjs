/** Optional company worksheet references. These fields never drive payroll or leave ledgers. */
export const COMPANY_EMPLOYEE_PROFILE_VERSION = 1;
const reference = (key, labelAr, labelEn, type = 'text', classification = 'general', sourceHeader = '') => ({
  key, labelAr, labelEn, type, classification, sourceHeader,
  required: false, status: 'active', companyProfile: 'abu-mahal-employee-source',
  sourceReferenceOnly: true, reminders: false,
});
export const companyEmployeeFields = Object.freeze([
  reference('company_source_branch', 'الفرع في المصدر', 'Source branch', 'text', 'general', 'الفرع'),
  reference('company_source_job_title', 'المسمى الوظيفي في المصدر', 'Source job title', 'text', 'general', 'المسمى الوظيفي'),
  reference('company_national_address', 'العنوان الوطني', 'National address', 'multiline', 'identity', 'العنوان الوطني'),
  reference('company_gross_salary_reference', 'الراتب الإجمالي — مرجع المصدر', 'Gross salary — source reference', 'money', 'salary', 'الراتب الإجمالي'),
  reference('company_basic_salary_reference', 'الأساسي 65% — مرجع المصدر', 'Basic salary — source reference', 'money', 'salary', 'الأساسي 65%'),
  reference('company_housing_reference', 'السكن 25% — مرجع المصدر', 'Housing — source reference', 'money', 'salary', 'السكن 25%'),
  reference('company_transport_reference', 'النقل 10% — مرجع المصدر', 'Transport — source reference', 'money', 'salary', 'النقل 10%'),
  reference('company_medical_insurance', 'التأمين الطبي', 'Medical insurance', 'text', 'medical', 'التأمين الطبي'),
  reference('company_contract_expiry_reference', 'تاريخ انتهاء العقد — مرجع المصدر', 'Contract expiry — source reference', 'date', 'general', 'تاريخ انتهاء العقد'),
  reference('company_service_transfer_status', 'نقل الخدمات — مرجع المصدر', 'Service transfer — source reference', 'text', 'identity', 'نقل الخدمات'),
  reference('company_contract_alert_reference', 'تنبيه انتهاء عقد — مرجع المصدر', 'Contract alert — source reference', 'text', 'general', 'تنبيه انتهاء عقد'),
  reference('company_gosi_reference', 'استقطاع GOSI — مرجع غير مرحّل', 'GOSI — unposted source reference', 'text', 'salary', 'استقطاع gosi'),
  reference('company_residency_status_reference', 'حالة الإقامة — مرجع المصدر', 'Residency status — source reference', 'text', 'identity', 'حالة الإقامة'),
  reference('company_worker_status_reference', 'حالة العامل — مرجع المصدر', 'Worker status — source reference', 'text', 'identity', 'حالة العامل'),
  reference('company_transfer_count_reference', 'مرات النقل — مرجع المصدر', 'Transfer count — source reference', 'text', 'identity', 'مرات النقل'),
  reference('company_work_permit_reference', 'رخصة العمل — مرجع المصدر', 'Work permit — source reference', 'text', 'identity', 'رخصة العمل'),
  reference('company_leave_balance_reference', 'رصيد الإجازات — مرجع غير افتتاحي', 'Leave balance — reference only', 'text', 'salary', 'رصيد الاجازات'),
  reference('company_source_review', 'مراجعة بيانات المصدر', 'Source data review', 'multiline'),
  reference('company_source_provenance', 'مرجع نقل بيانات المصدر', 'Source transfer provenance', 'multiline', 'identity'),
]);

/** Install definitions only; preserve customized or archived fields and record conflicts. */
export function installCompanyEmployeeProfile(db, { createRecord, getSetting, setSetting }) {
  const prior = getSetting(db, 'companyEmployeeProfile', {});
  const existing = db.prepare('SELECT data FROM custom_fields').all().map(row => JSON.parse(row.data));
  const created = [], conflicts = [];
  for (const field of companyEmployeeFields) {
    const found = existing.find(item => item.key === field.key);
    if (!found) {
      createRecord(db, 'customFields', { ...field }, { internal: true });
      created.push(field.key);
    } else if (found.type !== field.type || found.classification !== field.classification || found.sourceReferenceOnly !== true || found.companyProfile !== field.companyProfile || found.status === 'archived') {
      conflicts.push({ key: field.key, reason: found.status === 'archived' ? 'archived' : 'definition_mismatch' });
    }
  }
  const result = {
    version: COMPANY_EMPLOYEE_PROFILE_VERSION,
    installedKeys: companyEmployeeFields.map(field => field.key).filter(key => !conflicts.some(item => item.key === key)),
    conflicts,
    referenceOnly: true,
    installedAt: prior.installedAt || new Date().toISOString(),
  };
  if (JSON.stringify(prior) !== JSON.stringify(result)) setSetting(db, 'companyEmployeeProfile', result);
  return { ...result, created };
}
