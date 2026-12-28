export type Row = Record<string, any>;
export type EmployeeEditField = { key: string; type?: string };
export type EmployeeEditTab = { id: string; labelKey: string; fields: string[] };

// Keep the employee editor sections independent: a save only submits the fields
// in the active tab, while the other tabs retain their unsaved form values.
export const employeeEditTabs: EmployeeEditTab[] = [
  {
    id: 'basic',
    labelKey: 'basic-information',
    fields: ['nameAr', 'nameEn', 'branchId', 'departmentId', 'jobTitleId', 'managerId', 'joinDate', 'contractEndDate'],
  },
  {
    id: 'contact',
    labelKey: 'contact-details',
    fields: ['nationalAddress', 'iban', 'phone', 'email', 'medicalInsurance'],
  },
  {
    id: 'salary',
    labelKey: 'salary-details',
    fields: ['totalSalaryHalala', 'basicSalaryHalala', 'housingAllowanceHalala', 'transportAllowanceHalala', 'gosiDeductionHalala'],
  },
  {
    id: 'employment',
    labelKey: 'employment-details',
    fields: ['iqamaNumber', 'nationality', 'dateOfBirth', 'servicesTransfer', 'iqamaStatus', 'workerStatus', 'workerBadge', 'iqamaExpiry', 'visaReturnDate', 'healthCertificateExpiry', 'transferCount', 'workPermitStatus', 'ramadanReducedHours'],
  },
  { id: 'additional', labelKey: 'additional-information', fields: [] },
];

export function employeeEditTab(id: string): EmployeeEditTab | undefined {
  return employeeEditTabs.find(tab => tab.id === id);
}

export function employeeEditSectionKeys(id: string): string[] {
  const tab = employeeEditTab(id);
  if (!tab) return [];
  return [...tab.fields, ...(id === 'additional' ? ['customValues', 'customValueOriginals', '__customMoneyDrafts'] : [])];
}

// Merge only the saved section back into the form. This is important when the
// user has already started editing another tab without saving it yet.
export function employeeEditFormPatch(record: Row, section: string, fields: EmployeeEditField[]): Row {
  const tab = employeeEditTab(section);
  const patch: Row = { reason: '', version: record.version };
  for (const key of tab?.fields || []) {
    if (!Object.hasOwn(record, key)) continue;
    const field = fields.find(item => item.key === key);
    const value = record[key];
    patch[key] = field?.type === 'money'
      ? value == null || value === '' ? '' : (Number(value) / 100).toFixed(2)
      : value ?? '';
  }
  if (section === 'additional') {
    patch.customValues = record.customValues || {};
    patch.customValueOriginals = {};
    patch.__customMoneyDrafts = {};
  }
  return patch;
}
