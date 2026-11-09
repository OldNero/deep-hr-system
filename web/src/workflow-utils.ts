const importFields = new Set([
  'number', 'nameAr', 'nameEn', 'iqamaNumber', 'phone', 'email', 'branchId',
  'nationality', 'basicSalary', 'allowances', 'jobTitle', 'jobTitleId',
  'departmentId', 'status', 'address', 'iban', 'joinDate', 'endDate',
  'dateOfBirth', 'iqamaExpiry', 'passportExpiry', 'workPermitExpiry',
  'healthCertificateExpiry', 'effectiveDate',
]);

export const defaultImportOptions = { dateFormat: 'iso', calendar: 'gregorian' };

/** Missing punches are allowed, but attendance always needs a working schedule. */
export function hasAttendanceSchedule(record: {
  shiftId?: string; scheduledStart?: string; scheduledEnd?: string;
  segments?: { scheduledStart?: string; scheduledEnd?: string; start?: string; end?: string }[];
}): boolean {
  if (record.segments?.length) {
    return record.segments.every(segment => !!(segment.scheduledStart || segment.start) && !!(segment.scheduledEnd || segment.end));
  }
  return !!record.shiftId || !!record.scheduledStart && !!record.scheduledEnd;
}

/** Import files contain decimal SAR, while employee records store halalas. */
export function importTargetKey(recordKey: string): string | undefined {
  const key = recordKey === 'basicSalaryHalala' ? 'basicSalary'
    : recordKey === 'allowancesHalala' ? 'allowances' : recordKey;
  return importFields.has(key) ? key : undefined;
}

/** Column positions remain distinct even when a file repeats a header. */
export function updateImportMapping(
  detected: Record<string, string>, draft: Record<string, string> | undefined,
  columnIndex: number, target: string,
): Record<string, string> {
  return { ...detected, ...draft, [columnIndex]: target };
}

/** Prevent committing a duplicate file or a preview invalidated by changed options. */
export function canCommitImport(
  preview: { mappingErrors?: unknown[]; alreadyCommitted?: string | null; rows?: { errors?: unknown[] }[] } | null | undefined,
  isAdmin: boolean, busy: boolean, currentOptions: unknown, validatedOptions: string,
): boolean {
  return !!preview && isAdmin && !busy && !preview.alreadyCommitted
    && JSON.stringify(currentOptions) === validatedOptions
    && !preview.mappingErrors?.length
    && !!preview.rows?.some(row => !row.errors?.length);
}

export type ImportPreviewChange = {
  key: string; custom: boolean; updated: boolean; before?: unknown; value: unknown;
};

/** Only present fields people can review; transport and date-conversion metadata stay hidden. */
export function importPreviewChanges(
  row: { action?: string; changes?: unknown; data?: Record<string, unknown> },
  recordFields: { key: string }[], customFields: { key: string }[],
): ImportPreviewChange[] {
  const changes = row.changes && typeof row.changes === 'object' ? row.changes : row.data || {};
  const fields = new Set(recordFields.map(field => field.key));
  const custom = new Set(customFields.map(field => field.key));
  const result: ImportPreviewChange[] = [];
  const unwrap = (change: unknown) => {
    if (row.action === 'update' && change && typeof change === 'object' && 'after' in change) {
      return { updated: true, before: 'before' in change ? change.before : undefined, value: change.after };
    }
    return { updated: false, value: change };
  };
  for (const [key, change] of Object.entries(changes)) {
    const entry = unwrap(change);
    if (key === 'customValues') {
      const before = entry.before && typeof entry.before === 'object' ? entry.before as Record<string, unknown> : {};
      const after = entry.value && typeof entry.value === 'object' ? entry.value as Record<string, unknown> : {};
      for (const customKey of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (!custom.has(customKey) || (entry.updated && JSON.stringify(before[customKey]) === JSON.stringify(after[customKey]))) continue;
        result.push({ key: customKey, custom: true, updated: entry.updated, before: before[customKey], value: after[customKey] });
      }
    } else if (fields.has(key) && !['number', 'nameAr', 'nameEn'].includes(key)) {
      result.push({ key, custom: false, ...entry });
    }
  }
  return result;
}

function nextDate(date: string): string {
  return new Date(Date.parse(date + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
}

function localDateTime(value: string, workDate: string): string {
  if (/^\d{2}:\d{2}$/.test(value)) return workDate + 'T' + value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** Keep the next-day meaning of legacy time-only overnight punches when editing. */
export function attendanceFormTimes(record: {
  workDate: string; checkIn?: string; checkOut?: string; scheduledStart?: string;
}): { checkIn?: string; checkOut?: string } {
  let checkIn = record.checkIn ? localDateTime(record.checkIn, record.workDate) : record.checkIn;
  let checkOut = record.checkOut ? localDateTime(record.checkOut, record.workDate) : record.checkOut;
  if (record.checkIn && /^\d{2}:\d{2}$/.test(record.checkIn) && record.scheduledStart && /^\d{2}:\d{2}$/.test(record.scheduledStart)) {
    const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    if (minutes(record.checkIn) < minutes(record.scheduledStart) - 720) checkIn = nextDate(record.workDate) + 'T' + record.checkIn;
  }
  if (record.checkOut && /^\d{2}:\d{2}$/.test(record.checkOut) && checkIn && checkOut && checkOut < checkIn) {
    checkOut = nextDate(record.workDate) + 'T' + record.checkOut;
  }
  return { checkIn, checkOut };
}
