import {type Translator} from '../i18n';
import React from 'react';
import { AttendanceViolations } from '@/components/violations/attendance-violations';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { Download } from 'lucide-react';
import { AttendanceExportDialog } from '@/components/attendance-export-dialog';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AttendanceChannels } from '@/attendance-channels';
import { attendanceCounts, attendanceKind, isManualAttendance, type AttendanceRecordLike } from '@/attendance-view';

type Row = Record<string, any>;

type Props = {
  data: any;
  branch: string;
  findEmployee: (id: string) => any;
  lang: string;
  t: Translator;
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
    EN_MONTHS, branchName, ResourceTable,
  } = props;

  const today = dateToday();
  const [exportOpen, setExportOpen] = React.useState(false);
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
    const kind = attendanceKind(record as AttendanceRecordLike | undefined);
    if (kind === 'blank') {
      return { cls: 'text-muted-foreground', text: '·', title: record && String(record.status) === 'present' ? t('present-2') : t('no-record') };
    }
    if (kind === 'absent') {
      const medical = Boolean(record) && isManualAttendance(record as AttendanceRecordLike) && String(record?.status) === 'excused';
      return { cls: 'bg-destructive/10 text-destructive', text: t('a'), title: medical ? t('medical-excuse') : t('absent-3') };
    }
    if (kind === 'missing') return { cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-400', text: t('m'), title: t('missing-punch') };
    if (kind === 'excused') return { cls: 'bg-violet-500/10 text-violet-700 dark:text-violet-400', text: t('e'), title: t('medical-excuse') };
    const late = Number(record?.policyLateMinutes ?? record?.lateMinutes ?? 0) || 0;
    if (kind === 'late') return { cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', text: String(late), title: t('min-late', [late]) };
    return { cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', text: '✓', title: t('present-2') };
  };

  const dayLabel = (date: string) => t(AR_DAYS[dayDate(date).getUTCDay()], EN_DAYS[dayDate(date).getUTCDay()]);

  const periodRows = (days: string[]) => sheetRows(days)
    .map((row: Row) => ({ ...row, ...attendanceCounts(row.days) }));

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
    ['calendar', t('calendar'), 'calendar'],
    ['week', t('weekly'), 'week'],
    ['month', t('monthly'), 'month'],
    ['records', t('records'), 'records'],
  ];

  const statCard = (label: string, value: React.ReactNode, foot?: string) => (
    <Card className="gap-0 py-0">
      <CardContent className="flex flex-col gap-1.5 px-4 py-3.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums leading-none">{value}</p>
        {foot && <p className="text-[11px] text-muted-foreground">{foot}</p>}
      </CardContent>
    </Card>
  );

  const AttSheet = ({ days }: { days: string[] }) => {
    const rows = periodRows(days);
    const dayTotals = days.map((_, index) => rows.reduce((sum: number, row: Row) => sum + attendanceCounts([row.days[index]]).recorded, 0));
    if (!rows.length) {
      return (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <CalendarDays className="size-6 text-muted-foreground" />
            <p className="font-medium">{t('no-attendance-in-this-period')}</p>
            <p className="text-sm text-muted-foreground">{t('change-the-period-or-add-a-record')}</p>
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
                  {t('employee')}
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
                <th className="border-b border-border px-2 py-2 text-center">{t('absent-3')}</th>
                <th className="border-b border-border px-2 py-2 text-center">{t('late-m')}</th>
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
                <td className="sticky start-0 z-10 bg-muted/70 px-3 py-2 font-medium">{t('total')}</td>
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
      <PageHeader
        title={t('attendance-2')}
        description={t('daily-weekly-and-monthly-view-of-presence-absence-and')}
        actions={(
          <>
            {isAdmin && (
              <Button variant="outline" onClick={() => setExportOpen(true)}>
                <Download /> {t('export-excel')}
              </Button>
            )}
            {isAdmin && (
              <Button variant="outline" onClick={() => { setDialog({ kind: 'recalculate' }); setForm({ fromDate: dateToday(), toDate: dateToday(), reason: '' }); }}>
                <RefreshCw /> {t('recalculate')}
              </Button>
            )}
            <Button onClick={() => setAttEditor({})}>
              <Plus /> {t('add-attendance-record')}
            </Button>
          </>
        )}
      />
      {exportOpen && (
        <AttendanceExportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          employees={scopedEmployees.map((row: Row) => ({
            id: String(row.id),
            nameAr: row.nameAr,
            nameEn: row.nameEn,
            iqamaNumber: row.iqamaNumber,
          }))}
          lang={lang}
          t={t}
          today={dateToday()}
        />
      )}

      <Tabs value={attView} onValueChange={setAttView} className="mb-4">
        <TabsList variant="line" className="mb-0 h-auto! w-full flex-nowrap justify-start gap-x-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {views.map(([key, label]) => (
            <TabsTrigger key={key} value={key} className="flex-none gap-1.5 px-3 after:bottom-0">
              {label}
              {key === 'records' && (
                <Badge variant="secondary" className="px-1.5 tabular-nums">{attendanceRows.length}</Badge>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {attView !== 'records' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {attView === 'week' ? (
                  <>
                    <Button variant="outline" size="icon-sm" aria-label={t('previous-week')} onClick={() => setAttWeekStart(dayShift(attWeekStart, -7))}><ChevronRight /></Button>
                    <strong className="min-w-44 text-center text-sm" dir="ltr">{weekTitle}</strong>
                    <Button variant="outline" size="icon-sm" aria-label={t('next-week')} onClick={() => setAttWeekStart(dayShift(attWeekStart, 7))}><ChevronLeft /></Button>
                    <Button variant="ghost" size="sm" onClick={() => { const date = dayDate(dateToday()); setAttWeekStart(dayShift(dateToday(), -((date.getUTCDay() + 1) % 7))); }}>
                      {t('this-week')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={payrollStartDay > 1 ? t('previous-payroll-period') : t('previous-month')}
                      onClick={() => { const [year, month] = attMonth.split('-').map(Number); const date = new Date(Date.UTC(year, month - 2, 1)); setAttMonth(date.toISOString().slice(0, 7)); }}
                    >
                      <ChevronRight />
                    </Button>
                    <strong className="min-w-44 text-center text-sm">{monthTitle}</strong>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={payrollStartDay > 1 ? t('next-payroll-period') : t('next-month')}
                      onClick={() => { const [year, month] = attMonth.split('-').map(Number); const date = new Date(Date.UTC(year, month, 1)); setAttMonth(date.toISOString().slice(0, 7)); }}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setAttMonth(currentPayrollPeriod())}>
                      {payrollStartDay > 1 ? t('current-period') : t('this-month')}
                    </Button>
                  </>
                )}
                {attView !== 'week' && (
                  <Input
                    type="month"
                    className="w-36"
                    aria-label={payrollStartDay > 1 ? t('payroll-period-month') : t('month')}
                    value={attMonth}
                    onChange={(event) => { if (event.target.value) setAttMonth(event.target.value); }}
                  />
                )}
              </div>
              <Badge variant="secondary">
                {t('branch')}: {branch === 'all' ? t('all') : branchName(branch)}
              </Badge>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
            {statCard(t('employees'), stats.employees, t('with-records-in-the-period'))}
            {statCard(t('present-days'), stats.present, t('including-missing-punches'))}
            {statCard(t('absent-days-2'), stats.absent, t('without-a-recorded-excuse'))}
            {statCard(t('late-minutes-2'), stats.lateMin, t('across-days', [stats.lateDays]))}
            {statCard(t('attendance-rate'), stats.rate == null ? '—' : `${stats.rate}%`, t('of-recorded-days'))}
          </div>

          <AttendanceViolations
            from={payrollBounds(attMonth).start}
            to={payrollBounds(attMonth).end}
            t={t as any}
            employeeName={(id: string) => { const employee = findEmployee(id); return employee ? name(employee) : id; }}
            isAdmin={isAdmin}
            post={post}
            refresh={refresh}
          />

          {isAdmin && (
            <div className="flex flex-col gap-1.5">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={attShowAll} onCheckedChange={(value) => setAttShowAll(value === true)} />
                <span>{t('show-every-employee-including-those-with-no-record-in')}</span>
              </label>
              <p className="text-xs text-muted-foreground">
                {t('click-any-cell-to-edit-that-days-record-or-to-add-one')}
              </p>
            </div>
          )}

          <AttSheet days={attView === 'week' ? weekDays : monthDays} />

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-destructive/20" />{t('absent-3')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-amber-500/30" />{t('late-minutes')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-emerald-500/20" />{t('present-2')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-sky-500/20" />{t('missing-punch')}</span>
            <span className="flex items-center gap-1.5"><i className="inline-block size-3 rounded bg-violet-500/20" />{t('medical-excuse')}</span>
            <span>{t('fridays-are-off-days')}</span>
          </div>

          {attView === 'month' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {payrollStartDay > 1 ? t('payroll-period-summary') : t('monthly-summary')}
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {payrollStartDay > 1
                    ? t('presence-absence-and-lateness-per-employee-for-the-2')
                    : t('presence-absence-and-lateness-per-employee-for-the')}
                </p>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="px-2 py-2 text-start font-medium">{t('employee')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('recorded')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('present-3')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('absent-3')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('late-days')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('late-minutes-2')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('avg-per-late-day')}</th>
                      <th className="px-2 py-2 text-center font-medium">{t('attendance-rate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const rows = periodRows(monthDays);
                      if (!rows.length) {
                        return (
                          <tr>
                            <td colSpan={8} className="px-2 py-8 text-center text-muted-foreground">
                              {payrollStartDay > 1 ? t('no-records-in-this-period') : t('no-records-this-month')}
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
                      <td className="px-2 py-2">{t('total')}</td>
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
