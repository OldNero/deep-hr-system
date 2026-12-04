import React from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AttendanceChannels } from '@/attendance-channels';

type Row = Record<string, any>;

type Props = {
  data: any;
  branch: string;
  findEmployee: (id: string) => any;
  lang: string;
  t: (ar: string, en: string) => string;
  name: (employee: any) => string;
  dateToday: () => string;
  scopedEmployees: Row[];
  attMonth: string;
  setAttMonth: (value: string) => void;
  attWeekStart: string;
  setAttWeekStart: (value: string) => void;
  attView: string;
  setAttView: (value: string) => void;
  attShowAll: boolean;
  setAttShowAll: (value: boolean) => void;
  setAttEditor: (value: any) => void;
  isAdmin: boolean;
  setDialog: (value: any) => void;
  setForm: (value: any) => void;
  refresh: () => void;
  post: (path: string, body?: any) => Promise<any>;
  payrollStartDay: number;
  payrollBounds: (period: string) => { start: string; end: string };
  currentPayrollPeriod: () => string;
  payrollPeriodDayList: (period: string) => string[];
  dayShift: (date: string, days: number) => string;
  dayDate: (date: string) => Date;
  AR_DAYS: string[];
  EN_DAYS: string[];
  AR_MONTHS: string[];
  EN_MONTHS: string[];
  branchName: (id: string) => string;
  ResourceTable: React.ComponentType<{ collection: string }>;
  PageHeading: React.ComponentType<any>;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function AttendancePage(props: Props) {
  const {
    data, branch, findEmployee, lang, t, name, dateToday, scopedEmployees,
    attMonth, setAttMonth, attWeekStart, setAttWeekStart, attView, setAttView,
    attShowAll, setAttShowAll, setAttEditor, isAdmin, setDialog, setForm,
    refresh, post, payrollStartDay, payrollBounds, currentPayrollPeriod,
    payrollPeriodDayList, dayShift, dayDate, AR_DAYS, EN_DAYS, AR_MONTHS,
    EN_MONTHS, branchName, ResourceTable, PageHeading,
  } = props;

  const today = dateToday();
  const attendanceRows = safeRows(data.attendance).filter(
    (row: Row) => row.status !== 'archived' && (branch === 'all' || findEmployee(row.employeeId)?.branchId === branch),
  );

  const statusRank = (row: Row) => (
    { absent: 5, unpaid: 5, exception: 4, missing_punch: 3, late: 2, excused: 1, present: 0 } as Row
  )[String(row.status || '')] ?? 0;

  const dayIndex: Map<string, Map<string, Row>> = (() => {
    const out = new Map<string, Map<string, Row>>();
    for (const row of attendanceRows) {
      const date = String(row.workDate || '').slice(0, 10);
      if (!date) continue;
      let per = out.get(row.employeeId);
      if (!per) { per = new Map(); out.set(row.employeeId, per); }
      const previous = per.get(date);
      const late = (item: Row) => Number(item.policyLateMinutes ?? item.lateMinutes ?? 0) || 0;
      if (!previous || statusRank(row) > statusRank(previous) || (statusRank(row) === statusRank(previous) && late(row) > late(previous))) {
        per.set(date, row);
      }
    }
    return out;
  })();

  const monthDays = payrollPeriodDayList(attMonth);
  const weekDays = Array.from({ length: 7 }, (_, index) => dayShift(attWeekStart, index));
  const sheetRows = (days: string[]) => scopedEmployees
    .map((employee: Row) => ({
      emp: employee,
      days: days.map((date) => (dayIndex.get(employee.id) || new Map()).get(date) as Row | undefined),
    }))
    .filter((row: Row) => attShowAll || row.days.some(Boolean))
    .sort((a: Row, b: Row) => String(name(a.emp)).localeCompare(String(name(b.emp)), 'ar'));

  const cellOf = (record?: Row) => {
    if (!record) return { cls: 'text-muted-foreground', text: '·', title: t('لا سجل', 'No record') };
    const status = String(record.status || '');
    const late = Number(record.policyLateMinutes ?? record.lateMinutes ?? 0) || 0;
    if (status === 'absent' || status === 'unpaid') return { cls: 'bg-destructive/10 text-destructive', text: t('غ', 'A'), title: t('غياب', 'Absent') };
    if (status === 'missing_punch') return { cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-400', text: t('ن', 'M'), title: t('بصمة ناقصة', 'Missing punch') };
    if (status === 'excused') return { cls: 'bg-violet-500/10 text-violet-700 dark:text-violet-400', text: t('ع', 'E'), title: t('عذر طبي', 'Medical excuse') };
    if (late > 0) return { cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', text: String(late), title: t(`تأخير ${late} دقيقة`, `${late} min late`) };
    return { cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', text: '✓', title: t('حاضر', 'Present') };
  };

  const dayLabel = (date: string) => t(AR_DAYS[dayDate(date).getUTCDay()], EN_DAYS[dayDate(date).getUTCDay()]);

  const periodRows = (days: string[]) => sheetRows(days).map((row: Row) => {
    let present = 0; let absent = 0; let lateDays = 0; let lateMin = 0; let missing = 0; let excused = 0;
    for (const record of row.days) {
      if (!record) continue;
      const status = String(record.status || '');
      const late = Number(record.policyLateMinutes ?? record.lateMinutes ?? 0) || 0;
      if (status === 'absent' || status === 'unpaid') absent += 1;
      else if (status === 'missing_punch') { missing += 1; present += 1; }
      else if (status === 'excused') { excused += 1; }
      else { present += 1; }
      if (late > 0) { lateDays += 1; lateMin += late; }
    }
    return { ...row, present, absent, lateDays, lateMin, missing, excused, recorded: row.days.filter(Boolean).length };
  });

  const editAttendance = (employeeId: string, workDate: string, record?: Row) => {
    if (!isAdmin) return;
    setAttEditor({ employeeId, workDate, record: record || null });
  };

  const periodStats = (days: string[]) => {
    const rows = periodRows(days);
    const present = rows.reduce((sum: number, row: Row) => sum + row.present, 0);
    const absent = rows.reduce((sum: number, row: Row) => sum + row.absent, 0);
    const lateMin = rows.reduce((sum: number, row: Row) => sum + row.lateMin, 0);
    const lateDays = rows.reduce((sum: number, row: Row) => sum + row.lateDays, 0);
    const recorded = rows.reduce((sum: number, row: Row) => sum + row.recorded, 0);
    const rate = recorded ? Math.round((present / recorded) * 100) : null;
    return { employees: rows.length, present, absent, lateMin, lateDays, recorded, rate };
  };

  const monthStats = periodStats(monthDays);
  const weekStats = periodStats(weekDays);
  const stats = attView === 'week' ? weekStats : monthStats;
  const monthTitle = (() => {
    const label = lang === 'ar'
      ? `${AR_MONTHS[Number(attMonth.slice(5, 7)) - 1]} ${attMonth.slice(0, 4)}`
      : `${EN_MONTHS[Number(attMonth.slice(5, 7)) - 1]} ${attMonth.slice(0, 4)}`;
    if (payrollStartDay === 1) return label;
    const range = payrollBounds(attMonth);
    return `${label} · ${range.start} → ${range.end}`;
  })();
  const weekTitle = `${attWeekStart} → ${dayShift(attWeekStart, 6)}`;

  const views: [string, string, string][] = [
    ['calendar', t('التقويم', 'Calendar'), 'calendar'],
    ['week', t('أسبوعي', 'Weekly'), 'week'],
    ['month', t('شهري', 'Monthly'), 'month'],
    ['records', t('السجلات', 'Records'), 'records'],
  ];

  const statCard = (label: string, value: React.ReactNode, foot?: string) => (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
        {foot && <p className="mt-1 text-[11px] text-muted-foreground">{foot}</p>}
      </CardContent>
    </Card>
  );

  const AttSheet = ({ days }: { days: string[] }) => {
    const rows = periodRows(days);
    const dayTotals = days.map((_, index) => rows.reduce((sum: number, row: Row) => sum + (row.days[index] ? 1 : 0), 0));
    if (!rows.length) {
      return (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <CalendarDays className="size-6 text-muted-foreground" />
            <p className="font-medium">{t('لا توجد سجلات حضور لهذه الفترة', 'No attendance in this period')}</p>
            <p className="text-sm text-muted-foreground">{t('غيّر الفترة أو أضف سجلاً جديداً.', 'Change the period or add a record.')}</p>
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className="overflow-hidden">
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full min-w-[720px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur">
              <tr>
                <th className="sticky start-0 z-20 min-w-40 border-b border-border bg-muted/95 px-3 py-2 text-start font-medium">
                  {t('الموظف', 'Employee')}
                </th>
                {days.map((date) => {
                  const friday = dayDate(date).getUTCDay() === 5;
                  return (
                    <th key={date} className={`min-w-10 border-b border-border px-1 py-2 text-center font-medium ${friday ? 'text-muted-foreground/60' : ''} ${date === today ? 'bg-primary/10' : ''}`}>
                      <span className="block text-[11px] tabular-nums">{date.slice(8)}</span>
                      <span className="block text-[10px] font-normal text-muted-foreground">{dayLabel(date)}</span>
                    </th>
                  );
                })}
                <th className="border-b border-border px-2 py-2 text-center">{t('غياب', 'Absent')}</th>
                <th className="border-b border-border px-2 py-2 text-center">{t('تأخير (د)', 'Late (m)')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: Row) => (
                <tr key={row.emp.id} className="border-b border-border/60">
                  <th className="sticky start-0 z-10 max-w-48 truncate border-e border-border/60 bg-background px-3 py-2 text-start font-medium" title={name(row.emp)}>
                    {name(row.emp)}
                  </th>
                  {days.map((date, index) => {
                    const friday = dayDate(date).getUTCDay() === 5;
                    const cell = cellOf(row.days[index]);
                    return (
                      <td key={date} className="p-0.5 text-center">
                        <button
                          type="button"
                          disabled={!isAdmin}
                          onClick={() => editAttendance(row.emp.id, date, row.days[index])}
                          title={`${date} · ${cell.title}`}
                          className={`flex h-9 w-full items-center justify-center rounded-md text-[11px] font-medium transition-colors ${cell.cls} ${friday ? 'opacity-50' : ''} ${date === today ? 'ring-1 ring-primary/30' : ''} ${isAdmin ? 'cursor-pointer hover:brightness-95 dark:hover:brightness-110' : 'cursor-default'}`}
                        >
                          {cell.text}
                        </button>
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-center tabular-nums">{row.absent || '—'}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.lateMin || '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted/40">
              <tr>
                <td className="sticky start-0 z-10 bg-muted/70 px-3 py-2 font-medium">{t('الإجمالي', 'Total')}</td>
                {days.map((date, index) => (
                  <td key={date} className="px-1 py-2 text-center tabular-nums">{dayTotals[index] || '—'}</td>
                ))}
                <td className="px-2 py-2 text-center tabular-nums">{rows.reduce((sum: number, row: Row) => sum + row.absent, 0) || '—'}</td>
                <td className="px-2 py-2 text-center tabular-nums">{rows.reduce((sum: number, row: Row) => sum + row.lateMin, 0) || '—'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    );
  };

  return (
    <>
      <PageHeading
        title={t('الحضور والانصراف', 'Attendance')}
        description={t('نظرة يومية وأسبوعية وشهرية على الحضور، والغياب، ودقائق التأخير.', 'Daily, weekly and monthly view of presence, absence and late minutes.')}
        action={() => setAttEditor({})}
        actionLabel={t('إضافة سجل حضور', 'Add attendance record')}
        extra={isAdmin ? (
          <Button variant="outline" onClick={() => { setDialog({ kind: 'recalculate' }); setForm({ fromDate: dateToday(), toDate: dateToday(), reason: '' }); }}>
            <RefreshCw /> {t('إعادة احتساب', 'Recalculate')}
          </Button>
        ) : null}
      />

      <Tabs value={attView} onValueChange={setAttView} className="mb-4">
        <TabsList className="h-auto w-full flex-wrap justify-start">
          {views.map(([key, label]) => (
            <TabsTrigger key={key} value={key}>
              {label}
              {key === 'records' && (
                <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                  {attendanceRows.length}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {attView !== 'records' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="flex items-center gap-1.5">
                {attView === 'week' ? (
                  <>
                    <Button variant="outline" size="icon-sm" aria-label={t('الأسبوع السابق', 'Previous week')} onClick={() => setAttWeekStart(dayShift(attWeekStart, -7))}><ChevronRight /></Button>
                    <strong className="min-w-44 text-center text-sm" dir="ltr">{weekTitle}</strong>
                    <Button variant="outline" size="icon-sm" aria-label={t('الأسبوع التالي', 'Next week')} onClick={() => setAttWeekStart(dayShift(attWeekStart, 7))}><ChevronLeft /></Button>
                    <Button variant="ghost" size="sm" onClick={() => { const date = dayDate(dateToday()); setAttWeekStart(dayShift(dateToday(), -((date.getUTCDay() + 1) % 7))); }}>
                      {t('هذا الأسبوع', 'This week')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={payrollStartDay > 1 ? t('فترة الرواتب السابقة', 'Previous payroll period') : t('الشهر السابق', 'Previous month')}
                      onClick={() => { const [year, month] = attMonth.split('-').map(Number); const date = new Date(Date.UTC(year, month - 2, 1)); setAttMonth(date.toISOString().slice(0, 7)); }}
                    >
                      <ChevronRight />
                    </Button>
                    <strong className="min-w-44 text-center text-sm">{monthTitle}</strong>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={payrollStartDay > 1 ? t('فترة الرواتب التالية', 'Next payroll period') : t('الشهر التالي', 'Next month')}
                      onClick={() => { const [year, month] = attMonth.split('-').map(Number); const date = new Date(Date.UTC(year, month, 1)); setAttMonth(date.toISOString().slice(0, 7)); }}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setAttMonth(currentPayrollPeriod())}>
                      {payrollStartDay > 1 ? t('الفترة الحالية', 'Current period') : t('هذا الشهر', 'This month')}
                    </Button>
                  </>
                )}
                {attView !== 'week' && (
                  <Input
                    type="month"
                    className="w-36"
                    aria-label={payrollStartDay > 1 ? t('شهر فترة الرواتب', 'Payroll period month') : t('الشهر', 'Month')}
                    value={attMonth}
                    onChange={(event) => { if (event.target.value) setAttMonth(event.target.value); }}
                  />
                )}
              </div>
              <Badge variant="outline">
                {t('الفرع', 'Branch')}: {branch === 'all' ? t('الكل', 'All') : branchName(branch)}
              </Badge>
            </CardContent>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {statCard(t('الموظفون', 'Employees'), stats.employees, t('لديهم سجلات في الفترة', 'with records in the period'))}
            {statCard(t('أيام حضور', 'Present days'), stats.present, t('بما فيها البصمة الناقصة', 'including missing punches'))}
            {statCard(t('أيام غياب', 'Absent days'), stats.absent, t('بدون عذر مسجّل', 'without a recorded excuse'))}
            {statCard(t('دقائق التأخير', 'Late minutes'), stats.lateMin, t(`على ${stats.lateDays} يوماً`, `across ${stats.lateDays} days`))}
            {statCard(t('نسبة الحضور', 'Attendance rate'), stats.rate == null ? '—' : `${stats.rate}%`, t('من الأيام المسجّلة', 'of recorded days'))}
          </div>

          {isAdmin && (
            <div className="flex flex-col gap-1.5">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={attShowAll} onCheckedChange={(value) => setAttShowAll(value === true)} />
                <span>{t('اعرض كل الموظفين، بما فيهم من لا سجل له في هذه الفترة', 'Show every employee, including those with no record in this period')}</span>
              </label>
              <p className="text-xs text-muted-foreground">
                {t('اضغط على أي خلية لتعديل سجل ذلك اليوم، أو لإضافته إن لم يكن موجوداً.', 'Click any cell to edit that day’s record, or to add one if none exists.')}
              </p>
            </div>
          )}

          <AttSheet days={attView === 'week' ? weekDays : monthDays} />

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-destructive/20" />{t('غياب', 'Absent')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-amber-500/30" />{t('تأخير بالدقائق', 'Late minutes')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-emerald-500/20" />{t('حاضر', 'Present')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-sky-500/20" />{t('بصمة ناقصة', 'Missing punch')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-violet-500/20" />{t('عذر طبي', 'Medical excuse')}</span>
            <span>{t('أيام الجمعة غير دوام.', 'Fridays are off days.')}</span>
          </div>

          {attView === 'month' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {payrollStartDay > 1 ? t('ملخّص فترة الرواتب', 'Payroll period summary') : t('ملخّص الشهر', 'Monthly summary')}
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {payrollStartDay > 1
                    ? t('حضور وغياب وتأخير كل موظف خلال فترة الرواتب المحددة.', 'Presence, absence and lateness per employee for the selected payroll period.')
                    : t('حضور وغياب وتأخير كل موظف خلال الشهر المحدد.', 'Presence, absence and lateness per employee for the selected month.')}
                </p>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="px-2 py-2 text-start font-medium">{t('الموظف', 'Employee')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('أيام مسجّلة', 'Recorded')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('حضور', 'Present')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('غياب', 'Absent')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('أيام تأخير', 'Late days')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('دقائق التأخير', 'Late minutes')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('متوسط التأخير', 'Avg per late day')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('نسبة الحضور', 'Attendance rate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const rows = periodRows(monthDays);
                      if (!rows.length) {
                        return (
                          <tr>
                            <td colSpan={8} className="px-2 py-8 text-center text-muted-foreground">
                              {payrollStartDay > 1 ? t('لا توجد سجلات في هذه الفترة.', 'No records in this period.') : t('لا توجد سجلات في هذا الشهر.', 'No records this month.')}
                            </td>
                          </tr>
                        );
                      }
                      return rows.map((row: Row) => {
                        const rate = row.recorded ? Math.round((row.present / row.recorded) * 100) : 0;
                        return (
                          <tr key={row.emp.id} className="border-b border-border/60">
                            <td className="px-2 py-2">{name(row.emp)}</td>
                            <td className="px-2 py-2 text-center tabular-nums">{row.recorded}</td>
                            <td className="px-2 py-2 text-center tabular-nums">{row.present}</td>
                            <td className="px-2 py-2 text-center tabular-nums">{row.absent || '—'}</td>
                            <td className="px-2 py-2 text-center tabular-nums">{row.lateDays || '—'}</td>
                            <td className="px-2 py-2 text-center tabular-nums">{row.lateMin || '—'}</td>
                            <td className="px-2 py-2 text-center tabular-nums">{row.lateDays ? Math.round(row.lateMin / row.lateDays) : '—'}</td>
                            <td className="px-2 py-2">
                              <span className="flex items-center justify-center gap-2">
                                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                  <i className="block h-full rounded-full bg-primary" style={{ width: `${rate}%` }} />
                                </span>
                                <span className="tabular-nums">{rate}%</span>
                              </span>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                  <tfoot className="border-t border-border bg-muted/40 font-medium">
                    <tr>
                      <td className="px-2 py-2">{t('الإجمالي', 'Total')}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.recorded}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.present}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.absent}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.lateDays}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.lateMin}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.lateDays ? Math.round(monthStats.lateMin / monthStats.lateDays) : '—'}</td>
                      <td className="px-2 py-2 text-center tabular-nums">{monthStats.rate == null ? '—' : `${monthStats.rate}%`}</td>
                    </tr>
                  </tfoot>
                </table>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {attView === 'records' && (
        <>
          <ResourceTable collection="attendance" />
          <div className="mt-4">
            <AttendanceChannels canImport={isAdmin} shifts={safeRows(data.shifts)} lang={lang as 'ar' | 'en'} request={post} onImported={async () => { refresh(); }} />
          </div>
        </>
      )}
    </>
  );
}
