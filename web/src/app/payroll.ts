export type Row = Record<string, any>;

export function payrollLineView(line: Row) {
  const a = line?.basis?.amounts || {}, d = line?.deductions || {}, num = (v: any) => Number(v || 0);
  return { gross: num(line?.grossHalala), additions: num(line?.additionsHalala ?? line?.additions?.totalHalala), absence: num(d.absenceHalala ?? a.absenceHalala) + num(d.unpaidLeaveHalala ?? a.unpaidLeaveHalala) + num(d.lateHalala ?? a.latenessHalala), sick: num(d.sickHalala ?? a.sickHalala ?? line?.sickPayAdjustmentHalala), violations: num(d.violationsHalala ?? a.violationsHalala), advances: num(d.advanceHalala ?? a.advanceHalala), gosi: num(d.gosiHalala ?? a.statutoryHalala), other: num(d.otherHalala ?? a.otherHalala), net: num(line?.netHalala) };
}
