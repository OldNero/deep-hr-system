// Display rules for the attendance sheet. Manual (WhatsApp) branches never show
// a present tick: a day stays blank until it is late or absent. The office
// (fingerprint) keeps the full marks. Payroll is untouched and keeps its own
// convention where an un-reported scheduled day is still paid as present.
export type AttendanceRecordLike = {
  status?: string;
  attendanceMethod?: string;
  scheduleSnapshot?: { attendanceMethod?: string };
  policyLateMinutes?: number;
  lateMinutes?: number;
};

export type AttendanceKind = 'absent' | 'missing' | 'excused' | 'late' | 'present' | 'blank';

export const isManualAttendance = (record?: AttendanceRecordLike | null): boolean => (
  String(record?.attendanceMethod || record?.scheduleSnapshot?.attendanceMethod || '') === 'whatsapp'
);

export const attendanceKind = (record?: AttendanceRecordLike | null): AttendanceKind => {
  if (!record) return 'blank';
  const status = String(record.status || '');
  const late = Number(record.policyLateMinutes ?? record.lateMinutes ?? 0) || 0;
  if (status === 'absent' || status === 'unpaid') return 'absent';
  if (isManualAttendance(record)) {
    // A medical (sehaty) excuse is shown as absence for manual branches, and
    // pending or reported-present days stay blank instead of an attended tick.
    if (status === 'excused') return 'absent';
    if (late > 0) return 'late';
    return 'blank';
  }
  if (status === 'missing_punch') return 'missing';
  if (status === 'excused') return 'excused';
  if (late > 0) return 'late';
  return 'present';
};

export type AttendanceCounts = {
  present: number;
  absent: number;
  lateDays: number;
  lateMin: number;
  missing: number;
  excused: number;
  recorded: number;
};

export const attendanceCounts = (records: (AttendanceRecordLike | null | undefined)[]): AttendanceCounts => {
  const counts: AttendanceCounts = { present: 0, absent: 0, lateDays: 0, lateMin: 0, missing: 0, excused: 0, recorded: 0 };
  for (const record of records) {
    if (!record) continue;
    const status = String(record.status || '');
    const late = Number(record.policyLateMinutes ?? record.lateMinutes ?? 0) || 0;
    const manual = isManualAttendance(record);
    const outcome = ['present', 'late', 'absent', 'unpaid', 'excused', 'missing_punch'].includes(status);
    // An un-reported manual day has no outcome: it stays blank, out of the
    // totals and out of the attendance rate.
    if (!manual || outcome) counts.recorded += 1;
    if (status === 'absent' || status === 'unpaid') counts.absent += 1;
    else if (manual && status === 'excused') counts.absent += 1;
    else if (manual) {
      if (status === 'present' || status === 'late') counts.present += 1;
    }
    else if (status === 'missing_punch') { counts.missing += 1; counts.present += 1; }
    else if (status === 'excused') counts.excused += 1;
    else counts.present += 1;
    if (late > 0) { counts.lateDays += 1; counts.lateMin += late; }
  }
  return counts;
};
