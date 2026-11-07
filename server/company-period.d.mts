export type AttendanceRange = {fromDate: string; toDate: string};
export function attendancePeriod(month: string, mode?: 'company'|'calendar'): AttendanceRange;
export function validateReportRange(fromDate?: string|null, toDate?: string|null): AttendanceRange|null;
export function inAttendancePeriod(record: {workDate?: string}, range: AttendanceRange|null): boolean;
