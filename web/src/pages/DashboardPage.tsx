import {type Translator} from '../i18n';
import * as React from 'react';
import {
  Bell, CalendarClock, Clock3, Coins, Download, FileText, Plus, Upload, Wallet,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui/card';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AreaChart } from '@/components/dashboard/chart-area';
import { DashboardTable, type DashboardRow } from '@/components/dashboard/dashboard-table';
import { SectionCards, type SectionCard } from '@/components/dashboard/section-cards';

type Row = Record<string, any>;

export type DashboardPageProps = {
  data: Row;
  user: Row | null;
  lang: 'ar' | 'en';
  t: Translator;
  scoped: (key: string) => Row[];
  activeEmployees: Row[];
  findEmployee: (id: string) => Row;
  dateToday: () => string;
  scheduledIds: (date: string) => Set<string>;
  hasCheckIn: (row: Row) => boolean;
  branchName: (id: string) => string;
  name: (row: Row) => string;
  initials: (value: string) => string;
  fmtDate: (value: any) => string;
  money: (value: any) => string;
  gapDefinitions: Row[];
  matchesGap: (employee: Row, key: string) => boolean;
  applyGapFilter: (key: string) => void;
  setGap: (key: string) => void;
  openForm: (collection: string) => void;
  setAttEditor: (value: Row) => void;
  setPage: (page: string) => void;
  setTab: (tab: string) => void;
  setProfile: (employee: Row) => void;
  setProfileTab: (tab: string) => void;
};

const rows = (value: any): Row[] => Array.isArray(value) ? value : [];
const DAY = 86_400_000;

export function DashboardPage(props: DashboardPageProps) {
  const {
    data, user, lang, t, scoped, activeEmployees, findEmployee, dateToday,
    scheduledIds, hasCheckIn, branchName, name, initials, fmtDate, money,
    gapDefinitions, matchesGap, applyGapFilter, setGap, openForm, setAttEditor, setPage,
    setTab, setProfile, setProfileTab,
  } = props;

  const today = dateToday();
  const month = today.slice(0, 7);
  const dayLabel = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(`${today}T12:00:00+03:00`));
  const firstName = String(user?.name || user?.adminName || t('administrator')).split(' ')[0];
  const countText = (value: number) => new Intl.NumberFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB').format(value);

  const [range, setRange] = React.useState('30');
  const [branch, setBranch] = React.useState('all');
  const [tableTab, setTableTab] = React.useState('expiring');

  const attendanceRows = scoped('attendance');
  const todayAttendance = attendanceRows.filter(row => row.workDate === today);
  const onLeave = scoped('leave').filter(row => row.status === 'approved' && row.startDate <= today && row.endDate >= today);
  const notifications = scoped('notifications').filter(row => !['resolved', 'archived'].includes(row.status));

  const onLeaveIds = new Set(onLeave.map(row => row.employeeId));
  const presentIds = new Set(todayAttendance.filter(row => hasCheckIn(row) && row.status !== 'invalid_sequence').map(row => row.employeeId));
  const scheduled = [...scheduledIds(today)];
  const expected = scheduled.filter(id => !onLeaveIds.has(id));
  const presentCount = expected.filter(id => presentIds.has(id)).length;
  const rate = expected.length ? Math.round(presentCount / expected.length * 100) : null;
  const missingStaff = (expected.length ? expected : scheduled).filter(id => !presentIds.has(id)).map(id => findEmployee(id)).filter(employee => employee?.id);

  const yesterday = (() => {
    const date = new Date(`${today}T12:00:00+03:00`);
    date.setTime(date.getTime() - DAY);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  })();
  const yesterdayAttendance = attendanceRows.filter(row => row.workDate === yesterday);
  const presentYesterday = new Set(yesterdayAttendance.filter(row => hasCheckIn(row) && row.status !== 'invalid_sequence').map(row => row.employeeId));
  const onLeaveYesterday = new Set(scoped('leave').filter(row => row.status === 'approved' && row.startDate <= yesterday && row.endDate >= yesterday).map(row => row.employeeId));
  const absentYesterdayIds = new Set<string>([...scheduledIds(yesterday)].filter(id => !onLeaveYesterday.has(id) && !presentYesterday.has(id)));
  for (const row of yesterdayAttendance) if (['absent', 'unpaid', 'excused'].includes(String(row.status)) && !presentYesterday.has(row.employeeId)) absentYesterdayIds.add(row.employeeId);
  const absentYesterday = [...absentYesterdayIds].map(id => findEmployee(id)).filter(employee => employee?.id);

  const lateYesterday = yesterdayAttendance.filter(row => row.status !== 'invalid_sequence'
    && hasCheckIn(row)
    && !['scheduled', 'awaiting_punch', 'in_progress'].includes(String(row.status))
    && Number(row.lateMinutes) > 0);
  const lateYesterdayMinutes = lateYesterday.reduce((sum, row) => sum + Number(row.lateMinutes || 0), 0);
  const onLeaveToday = new Set(onLeave.map(row => row.employeeId)).size;

  const daysLeft = (value: string) => {
    if (!value) return null;
    const diff = Math.round((Date.parse(`${value}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY);
    return Number.isFinite(diff) ? diff : null;
  };
  const dayWord = (count: number) => lang === 'ar'
    ? (count === 1 ? 'يوم' : count === 2 ? 'يومان' : count <= 10 ? 'أيام' : 'يوماً')
    : (count === 1 ? 'day' : 'days');

  const expiring: Row[] = [];
  for (const employee of activeEmployees) {
    for (const [key, label] of [['iqamaExpiry', t('iqama')], ['contractEndDate', t('contract')]] as [string, string][]) {
      const days = daysLeft(String(employee[key] || ''));
      if (days !== null && days <= 90) expiring.push({ employee, kind: label, date: employee[key], days });
    }
  }
  expiring.sort((a, b) => Number(a.days) - Number(b.days));

  const pendingLeave = scoped('leave').filter(row => ['pending', 'draft'].includes(row.status));
  const openAdvances = scoped('advances').filter(row => Number(row.outstandingHalala) > 0);
  const outstanding = openAdvances.reduce((sum, row) => sum + Number(row.outstandingHalika || row.outstandingHalala || 0), 0);
  const payroll = rows(data.payroll)
    .filter(period => period.period === month)
    .sort((a, b) => String(b.calculatedAt || b.updatedAt || '').localeCompare(String(a.calculatedAt || a.updatedAt || '')))[0];
  const payrollLines = rows(payroll?.lines);
  const expiringSoon = expiring.filter(item => Number(item.days) <= 30).length;

  // ---- attendance series -------------------------------------------------
  const branches = rows(data.branches).filter(item => item.status !== 'archived');
  const byDate = React.useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of attendanceRows) {
      const key = String(row.workDate || '');
      const bucket = map.get(key);
      if (bucket) bucket.push(row); else map.set(key, [row]);
    }
    return map;
  }, [attendanceRows]);

  const series = React.useMemo(() => {
    const days = Number(range);
    const out: { label: string; fullLabel: string; present: number; expected: number }[] = [];
    const formatter = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
    const long = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    for (let index = days - 1; index >= 0; index -= 1) {
      const date = new Date(`${today}T12:00:00+03:00`);
      date.setTime(date.getTime() - index * DAY);
      const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
      const scheduledSet = scheduledIds(key);
      const counts = new Map<string, number>();
      for (const row of byDate.get(key) || []) {
        const employee = findEmployee(row.employeeId);
        if (branch !== 'all' && String(employee?.branchId || '') !== branch) continue;
        if (!hasCheckIn(row) || row.status === 'invalid_sequence') continue;
        counts.set(row.employeeId, 1);
      }
      let expectedCount = 0;
      for (const id of scheduledSet) {
        if (branch !== 'all') {
          const employee = findEmployee(id);
          if (String(employee?.branchId || '') !== branch) continue;
        }
        if (onLeaveIds.has(id)) continue;
        expectedCount += 1;
      }
      out.push({ label: formatter.format(date), fullLabel: long.format(date), present: counts.size, expected: expectedCount });
    }
    return out;
  }, [range, branch, today, byDate, findEmployee, hasCheckIn, scheduledIds, onLeaveIds, lang]);

  const rangeTotal = series.reduce((sum, point) => sum + point.present, 0);
  const rangeExpected = series.reduce((sum, point) => sum + point.expected, 0);
  const rangeRate = rangeExpected ? Math.round(rangeTotal / rangeExpected * 100) : 0;

  // ---- cards -------------------------------------------------------------
  const cards: SectionCard[] = [
    {
      label: t('active-employees'),
      value: countText(activeEmployees.length),
      trend: 'up',
      badge: branches.length ? t(`+${countText(branches.length)} فروع`, `+${branches.length} branches`) : undefined,
      headline: t('team-active'),
      footnote: t('employees-active-across-branches'),
      onClick: () => { setGap(''); setPage('employees'); },
    },
    {
      label: t('present-today'),
      value: expected.length ? `${countText(presentCount)} / ${countText(expected.length)}` : countText(presentCount),
      trend: rate !== null && rate >= 90 ? 'up' : 'down',
      badge: rate === null ? undefined : `${countText(rate)}%`,
      headline: rate === null
        ? t('no-shifts-today')
        : rate >= 90 ? t('attendance-on-target') : t('attendance-needs-follow-up'),
      footnote: t('against-scheduled-today'),
      onClick: () => setPage('attendance'),
    },
    {
      label: t('absent-yesterday'),
      value: countText(absentYesterday.length),
      trend: absentYesterday.length ? 'down' : 'up',
      badge: lateYesterday.length ? t(`${countText(lateYesterdayMinutes)} د`, `${lateYesterdayMinutes}m late`) : undefined,
      headline: absentYesterday.length
        ? t('absence-needs-follow-up')
        : t('no-absences-yesterday'),
      footnote: absentYesterday.length
        ? t('staff-no-checkin-previous-day')
        : t('everyone-scheduled-checked-in'),
      onClick: () => setPage('attendance'),
    },
    {
      label: t('expiring-within-30-days'),
      value: countText(expiringSoon),
      trend: expiringSoon ? 'down' : 'up',
      badge: t(`${countText(expiring.length)} خلال 90 يوماً`, `${expiring.length} within 90 days`),
      headline: expiringSoon ? t('renewals-within-30-days') : t('nothing-expiring-soon'),
      footnote: t('iqamas-contracts-to-renew'),
      onClick: () => { setGap(''); setPage('employees'); },
    },
  ];

  // ---- table rows --------------------------------------------------------
  const statusBadge = (days: number) => {
    if (days < 0) return { label: t(`منتهٍ منذ ${countText(Math.abs(days))} ${dayWord(Math.abs(days))}`, `expired ${Math.abs(days)} ${dayWord(Math.abs(days))} ago`), variant: 'destructive' as const };
    if (days === 0) return { label: t('ends-expiring-today'), variant: 'destructive' as const };
    if (days <= 30) return { label: t(`باقٍ ${countText(days)} ${dayWord(days)}`, `${days} ${dayWord(days)} left`), variant: 'secondary' as const };
    return { label: t(`باقٍ ${countText(days)} ${dayWord(days)}`, `${days} ${dayWord(days)} left`), variant: 'outline' as const };
  };

  const tableRows: DashboardRow[] = (tableTab === 'expiring'
    ? expiring.map(item => ({
        id: `${item.employee.id}-${item.kind}`,
        title: name(item.employee),
        meta: branchName(item.employee.branchId) || t('no-branch-2'),
        avatar: <Avatar className="size-8"><AvatarFallback>{initials(name(item.employee))}</AvatarFallback></Avatar>,
        kind: item.kind,
        date: fmtDate(item.date),
        status: statusBadge(Number(item.days)),
        onOpen: () => { setProfile(item.employee); setProfileTab('overview'); },
        onAction: () => { setProfile(item.employee); setProfileTab('documents'); },
      }))
    : tableTab === 'missing'
      ? missingStaff.slice(0, 50).map(employee => ({
          id: String(employee.id),
          title: name(employee),
          meta: `${branchName(employee.branchId) || t('no-branch-2')} · ${employee.iqamaNumber || '—'}`,
          avatar: <Avatar className="size-8"><AvatarFallback>{initials(name(employee))}</AvatarFallback></Avatar>,
          kind: t('no-check-in-today'),
          date: fmtDate(today),
          status: { label: t('awaiting-punch'), variant: 'outline' as const },
          onOpen: () => { setProfile(employee); setProfileTab('overview'); },
          onAction: () => openForm('attendance'),
        }))
      : pendingLeave.map(row => {
          const employee = findEmployee(row.employeeId);
          return {
            id: String(row.id),
            title: employee?.id ? name(employee) : String(row.employeeId),
            meta: branchName(employee?.branchId) || t('no-branch-2'),
            avatar: <Avatar className="size-8"><AvatarFallback>{initials(employee?.id ? name(employee) : '?')}</AvatarFallback></Avatar>,
            kind: t('leave-request'),
            date: fmtDate(row.startDate),
            status: { label: t('awaiting-decision'), variant: 'secondary' as const },
            onOpen: () => { if (employee?.id) { setProfile(employee); setProfileTab('leave'); } },
            onAction: () => setPage('leave'),
          };
        }));

  const quick = [
    { label: t('record-attendance'), icon: Clock3, onClick: () => setAttEditor({}) },
    { label: t('new-leave-request'), icon: CalendarClock, onClick: () => openForm('leave') },
    { label: t('new-advance'), icon: Coins, onClick: () => openForm('advances') },
    { label: t('issue-a-company-form'), icon: FileText, onClick: () => setPage('templates') },
    { label: t('payroll-run'), icon: Wallet, onClick: () => { setPage('finance'); setTab('payroll'); } },
    { label: t('import-a-file'), icon: Upload, onClick: () => setPage('imports') },
  ];

  const gaps: Row[] = gapDefinitions
    .map(gap => ({ ...gap, label: t(gap.ar, gap.en), count: activeEmployees.filter(employee => matchesGap(employee, gap.key)).length }))
    .filter(gap => gap.count > 0);

  return (
    <div className="flex flex-col gap-4 @container/main px-0">
      <div className="flex flex-wrap items-start justify-between gap-4 px-0.5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{dayLabel}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {t('welcome-back-2')} {firstName}
            <span className="ms-2 inline-block size-2 rounded-full bg-primary align-middle" />
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {t('what-needs-your-decision-today-what-expires-soon-and')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => openForm('attendance')}><Clock3 />{t('record-attendance')}</Button>
          <Button variant="outline" onClick={() => setPage('templates')}><FileText />{t('issue-a-form')}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={t('data-to-complete')}><Plus /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>{t('data-to-complete')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {gaps.length === 0 && <DropdownMenuItem disabled>{t('no-matching-rows')}</DropdownMenuItem>}
              {gaps.length > 0 && <>
                {gaps.map(gap => (
                  <DropdownMenuItem key={gap.label} onSelect={() => applyGapFilter(gap.key)}>
                    <gap.icon />
                    {gap.label}
                    <span className="ms-auto text-xs tabular-nums text-muted-foreground">{countText(gap.count)}</span>
                  </DropdownMenuItem>
                ))}
              </>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {data.company?.demo && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          <Download className="size-4 shrink-0" />
          {t('demonstration-workspace-all-names-and-records-are')}
        </div>
      )}

      <Card>
        <CardHeader className="px-4">
          <CardTitle className="text-base">{t('quick-actions')}</CardTitle>
          <CardDescription>{t('new-leave-request')} · {t('record-attendance')} · {t('issue-a-company-form')}</CardDescription>
        </CardHeader>
        <CardContent className="px-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {quick.map(item => (
              <Button
                key={item.label}
                variant="outline"
                className="h-auto justify-start gap-3 px-3 py-3 text-start font-normal"
                onClick={item.onClick}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                  <item.icon className="size-4" />
                </span>
                <span className="text-sm leading-tight">{item.label}</span>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <SectionCards cards={cards} />

      <Card className="py-0">
        <CardHeader className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">{t('attendance-trend')}</CardTitle>
            <CardDescription>
              {t(`حضور ${countText(rangeTotal)} من ${countText(rangeExpected)} وردية · ${rangeRate}%`, `${rangeTotal} of ${rangeExpected} shifts present · ${rangeRate}%`)}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={branch} onValueChange={setBranch}>
              <SelectTrigger className="h-8 w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('all-branches')}</SelectItem>
                {branches.slice(0, 40).map(item => (
                  <SelectItem key={item.id} value={String(item.id)}>{name(item)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Tabs value={range} onValueChange={setRange}>
              <TabsList>
                <TabsTrigger value="7">{t('days-7')}</TabsTrigger>
                <TabsTrigger value="30">{t('days-30')}</TabsTrigger>
                <TabsTrigger value="90">{t('days-90')}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>
        <CardContent className="px-2 pb-2 pt-4 sm:px-6">
          <AreaChart
            points={series}
            series={[
              { key: 'expected', color: 'oklch(0.72 0 0)', fill: true },
              { key: 'present', color: 'oklch(0.205 0 0)', fill: true },
            ]}
            labels={{ a: t('expected'), b: t('present') }}
            format={value => countText(value)}
            height={280}
          />
        </CardContent>
      </Card>

      <DashboardTable
        tabs={[
          { value: 'expiring', label: t('expiring-soon'), count: expiring.length },
          { value: 'missing', label: t('no-check-in'), count: missingStaff.length },
          { value: 'leave', label: t('leave-requests'), count: pendingLeave.length },
        ]}
        active={tableTab}
        onActive={setTableTab}
        rows={tableRows}
        labels={{
          search: t('filter-rows'),
          columns: { employee: t('employee'), kind: t('type'), date: t('date'), status: t('status') },
          selected: (selected, total) => t(`تم تحديد ${countText(selected)} من ${countText(total)} صفاً`, `${selected} of ${total} row(s) selected`),
          rowsPerPage: t('rows-per-page'),
          page: (current, total) => t(`صفحة ${countText(current)} من ${countText(total)}`, `Page ${current} of ${total}`),
          previous: t('previous'), next: t('next'), open: t('open-file'), act: t('action'),
          empty: t('no-matching-rows'),
        }}
      />

      <div className="flex flex-wrap items-center gap-2 px-0.5 text-xs text-muted-foreground">
        <Bell className="size-3.5" />
        {t('figures-update-live-from-your-records-the-full-alert')}
        <button className="text-primary underline-offset-4 hover:underline" onClick={() => setPage('notifications')}>{t('reminders')} ({countText(notifications.length)})</button>
        <span className="ms-auto flex items-center gap-3">
          <span>{t('on-leave-today')}: <b className="font-medium text-foreground">{countText(onLeaveToday)}</b></span>
          <span>{t('open-advances')}: <b className="font-medium text-foreground">{money(outstanding)}</b></span>
          <span>{t('payroll-file')}: <b className="font-medium text-foreground">{payroll ? t('calculated') : t('not-started')}</b></span>
        </span>
      </div>
    </div>
  );
}

