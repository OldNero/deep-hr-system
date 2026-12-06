import {
  ArrowUpRight, Bell, Building2, CalendarClock, CalendarDays, CheckCircle2,
  ChevronLeft, Clock3, Coins, FileText, Info, ShieldCheck, Upload, Users, Wallet,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui/card';

type Row = Record<string, any>;

export type DashboardPageProps = {
  data: Row;
  user: Row | null;
  lang: 'ar' | 'en';
  t: (ar: string, en: string) => string;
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
  const firstName = String(user?.name || user?.adminName || t('مدير النظام', 'Administrator')).split(' ')[0];
  const countText = (value: number) => new Intl.NumberFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB').format(value);

  const todayAttendance = scoped('attendance').filter(row => row.workDate === today);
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
    date.setTime(date.getTime() - 86_400_000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  })();
  const yesterdayAttendance = scoped('attendance').filter(row => row.workDate === yesterday);
  const presentYesterday = new Set(yesterdayAttendance.filter(row => hasCheckIn(row) && row.status !== 'invalid_sequence').map(row => row.employeeId));
  const onLeaveYesterday = new Set(scoped('leave').filter(row => row.status === 'approved' && row.startDate <= yesterday && row.endDate >= yesterday).map(row => row.employeeId));
  const absentYesterdayIds = new Set<string>([...scheduledIds(yesterday)].filter(id => !onLeaveYesterday.has(id) && !presentYesterday.has(id)));
  for (const row of yesterdayAttendance) if (['absent', 'unpaid', 'excused'].includes(String(row.status)) && !presentYesterday.has(row.employeeId)) absentYesterdayIds.add(row.employeeId);
  const absentYesterday = [...absentYesterdayIds].map(id => findEmployee(id)).filter(employee => employee?.id);
  // Late is reported for the previous day only, once that day has ended (closing punch or shift end);
  // today's still-running shift reports zero lateness until it settles.
  const lateYesterday = yesterdayAttendance.filter(row => row.status !== 'invalid_sequence'
    && hasCheckIn(row)
    && !['scheduled', 'awaiting_punch', 'in_progress'].includes(String(row.status))
    && Number(row.lateMinutes) > 0);
  const lateYesterdayMinutes = lateYesterday.reduce((sum, row) => sum + Number(row.lateMinutes || 0), 0);
  const onLeaveToday = new Set(onLeave.map(row => row.employeeId)).size;

  const daysLeft = (value: string) => {
    if (!value) return null;
    const diff = Math.round((Date.parse(`${value}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
    return Number.isFinite(diff) ? diff : null;
  };
  const dayWord = (count: number) => lang === 'ar'
    ? (count === 1 ? 'يوم' : count === 2 ? 'يومان' : count <= 10 ? 'أيام' : 'يوماً')
    : (count === 1 ? 'day' : 'days');
  const expiring: Row[] = [];
  for (const employee of activeEmployees) {
    for (const [key, label] of [['iqamaExpiry', t('الإقامة', 'Iqama')], ['contractEndDate', t('العقد', 'Contract')]] as [string, string][]) {
      const days = daysLeft(String(employee[key] || ''));
      if (days !== null && days <= 90) expiring.push({ employee, kind: label, date: employee[key], days });
    }
  }
  expiring.sort((a, b) => Number(a.days) - Number(b.days));

  const pendingLeave = scoped('leave').filter(row => ['pending', 'draft'].includes(row.status));
  const openAdvances = scoped('advances').filter(row => Number(row.outstandingHalala) > 0);
  const outstanding = openAdvances.reduce((sum, row) => sum + Number(row.outstandingHalala || 0), 0);
  const payroll = rows(data.payroll)
    .filter(period => period.period === month)
    .sort((a, b) => String(b.calculatedAt || b.updatedAt || '').localeCompare(String(a.calculatedAt || a.updatedAt || '')))[0];
  const payrollLines = rows(payroll?.lines);
  const payrollOpen = payrollLines.filter(line => line.calculationStatus !== 'complete').length;
  const payrollStatus: Row = {
    draft: t('مسودة', 'Draft'), calculated: t('محسوب', 'Calculated'), validated: t('مُتحقَّق', 'Validated'),
    approved: t('معتمد', 'Approved'), locked: t('مقفل', 'Locked'), settled: t('مُصرَّف', 'Settled'),
  };

  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${today}T12:00:00+03:00`);
    date.setDate(date.getDate() - 6 + index);
    const key = date.toISOString().slice(0, 10);
    const dayScheduled = scheduledIds(key);
    return {
      key,
      label: new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { weekday: 'short' }).format(date),
      count: new Set(scoped('attendance').filter(row => row.workDate === key && hasCheckIn(row) && row.status !== 'invalid_sequence' && dayScheduled.has(row.employeeId)).map(row => row.employeeId)).size,
      scheduled: dayScheduled.size,
    };
  });
  const weekMax = Math.max(1, ...week.map(day => Math.max(day.count, day.scheduled)));
  const gaps: Row[] = gapDefinitions.map(gap => ({ ...gap, label: t(gap.ar, gap.en), count: activeEmployees.filter(employee => matchesGap(employee, gap.key)).length })).filter(gap => gap.count > 0);
  const expiringSoon = expiring.filter(item => Number(item.days) <= 30).length;

  const quick = [
    { label: t('تسجيل حضور', 'Record attendance'), icon: Clock3, onClick: () => setAttEditor({}) },
    { label: t('طلب إجازة', 'New leave request'), icon: CalendarClock, onClick: () => openForm('leave') },
    { label: t('سلفة جديدة', 'New advance'), icon: Coins, onClick: () => openForm('advances') },
    { label: t('إصدار نموذج', 'Issue a company form'), icon: FileText, onClick: () => setPage('templates') },
    { label: t('مسير الرواتب', 'Payroll run'), icon: Wallet, onClick: () => { setPage('finance'); setTab('payroll'); } },
    { label: t('استيراد ملف', 'Import a file'), icon: Upload, onClick: () => setPage('imports') },
  ];

  const stat = (label: string, value: React.ReactNode, foot: React.ReactNode, onClick: () => void) => (
    <Card
      size="sm"
      role="button"
      tabIndex={0}
      className="cursor-pointer transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick(); } }}
    >
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
        <span className="text-xs leading-relaxed text-muted-foreground">{foot}</span>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{dayLabel}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {t('أهلاً بك،', 'Welcome back,')} {firstName}
            <span className="ms-2 inline-block size-2 rounded-full bg-primary align-middle" />
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {t('ما يحتاج قرارك اليوم، وما ينتهي قريباً، وروابط سريعة لبقية يومك.', 'What needs your decision today, what expires soon, and fast links for the rest of your day.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => openForm('attendance')}><Clock3 />{t('تسجيل حضور', 'Record attendance')}</Button>
          <Button variant="outline" onClick={() => setPage('templates')}><FileText />{t('إصدار نموذج', 'Issue a form')}</Button>
        </div>
      </div>

      {data.company?.demo && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          <Info className="size-4 shrink-0" />
          {t('مساحة بيانات تجريبية — جميع الأسماء والسجلات وهمية.', 'Demonstration workspace — all names and records are fictional.')}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {stat(t('الموظفون النشطون', 'Active employees'), countText(activeEmployees.length),
          rows(data.branches).filter(branch => branch.status !== 'archived').length
            ? t(`على ${countText(rows(data.branches).filter(branch => branch.status !== 'archived').length)} فروع`, `Across ${rows(data.branches).filter(branch => branch.status !== 'archived').length} branches`)
            : t('أضف الفروع لتنظيم الفريق', 'Add branches to organise the team'),
          () => { setGap(''); setPage('employees'); })}
        {stat(t('حضروا اليوم', 'Present today'), <>{countText(presentCount)}{expected.length ? <span className="text-base font-normal text-muted-foreground"> / {countText(expected.length)}</span> : null}</>,
          rate === null ? t('لا توجد ورديات مجدولة اليوم', 'No shifts scheduled today') : t(`${countText(rate)}% من المتوقع حضورهم`, `${rate}% of staff expected`),
          () => setPage('attendance'))}
        {stat(t('غياب أمس', 'Absent yesterday'), countText(absentYesterday.length),
          absentYesterday.length ? t(`لم يُسجّل حضورهم في ${fmtDate(yesterday)}`, `No check-in on ${fmtDate(yesterday)}`) : t('لا غياب مسجّل أمس', 'No absences yesterday'),
          () => setPage('attendance'))}
        {stat(t('في إجازة اليوم', 'On leave today'), countText(onLeaveToday),
          pendingLeave.length ? t(`${countText(pendingLeave.length)} طلب بانتظار قرارك`, `${pendingLeave.length} awaiting your decision`) : t('لا طلبات معلّقة', 'No pending requests'),
          () => setPage('leave'))}
        {stat(t('تأخير أمس', 'Late yesterday'), countText(new Set(lateYesterday.map(row => row.employeeId)).size),
          lateYesterday.length
            ? t(`${countText(lateYesterdayMinutes)} دقيقة تأخير في ${fmtDate(yesterday)}`, `${lateYesterdayMinutes} minutes late on ${fmtDate(yesterday)}`)
            : t('لا تأخير مسجّل أمس', 'No late arrivals yesterday'),
          () => setPage('attendance'))}
        {stat(t('تنتهي خلال 30 يوماً', 'Expiring within 30 days'), countText(expiringSoon),
          t('إقامات وعقود تحتاج تجديداً', 'Iqamas and contracts to renew'),
          () => { setGap(''); setPage('employees'); })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card size="sm" role="button" tabIndex={0} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => setPage('leave')}>
          <CardContent className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sky-500/10 text-sky-700 dark:text-sky-300"><CalendarClock className="size-5" /></span>
            <div className="min-w-0 flex-1"><p className="text-xl font-semibold tabular-nums">{countText(pendingLeave.length)}</p><p className="truncate text-xs text-muted-foreground">{t('طلب إجازة بانتظار قرارك', 'Leave requests awaiting you')}</p></div>
            <ChevronLeft className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card size="sm" role="button" tabIndex={0} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => { setPage('finance'); setTab('payroll'); }}>
          <CardContent className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300"><Wallet className="size-5" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{payroll ? payrollStatus[payroll.status] || payroll.status : t('لم يبدأ', 'Not started')}</p><p className="truncate text-xs text-muted-foreground">{payroll ? t(`رواتب ${month} · ${countText(payrollLines.length)} موظف`, `${month} payroll · ${payrollLines.length} staff`) : t(`لا يوجد مسير لشهر ${month}`, `No payroll for ${month}`)}{payrollOpen > 0 ? t(` · ${countText(payrollOpen)} للمراجعة`, ` · ${payrollOpen} to review`) : ''}</p></div>
            <ChevronLeft className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card size="sm" role="button" tabIndex={0} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => { setPage('finance'); setTab('advances'); }}>
          <CardContent className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300"><Coins className="size-5" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold tabular-nums">{money(outstanding)}</p><p className="truncate text-xs text-muted-foreground">{openAdvances.length ? t(`متبقٍ على ${countText(openAdvances.length)} سلفة قائمة`, `Outstanding on ${openAdvances.length} open advances`) : t('لا سلف قائمة', 'No open advances')}</p></div>
            <ChevronLeft className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card size="sm" role="button" tabIndex={0} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => setPage('notifications')}>
          <CardContent className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><Bell className="size-5" /></span>
            <div className="min-w-0 flex-1"><p className="text-xl font-semibold tabular-nums">{countText(notifications.length)}</p><p className="truncate text-xs text-muted-foreground">{notifications.length ? t('تنبيه مفتوح — وثائق ومواعيد تستدعي الانتباه', 'Open alerts — documents and deadlines to watch') : t('لا تنبيهات مفتوحة', 'No open alerts')}</p></div>
            <ChevronLeft className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle>{t('الحضور اليوم', 'Today’s attendance')}</CardTitle>
            <CardDescription>{scheduled.length ? t(`${countText(missingStaff.length)} موظف مجدول لم يُسجّل حضورهم بعد`, `${missingStaff.length} scheduled staff have no check-in yet`) : t('لم تُسند ورديات لهذا اليوم', 'No shifts are assigned for today')}</CardDescription>
            <CardAction><Button variant="ghost" size="sm" onClick={() => setPage('attendance')}>{t('فتح الحضور', 'Open attendance')}<ChevronLeft /></Button></CardAction>
          </CardHeader>
          <CardContent>
            {missingStaff.length ? (
              <div className="divide-y">
                {missingStaff.slice(0, 6).map(employee => (
                  <div className="flex items-center justify-between gap-3 py-2.5" key={employee.id}>
                    <button className="flex min-w-0 items-center gap-3 text-start" onClick={() => { setProfile(employee); setProfileTab('overview'); }}>
                      <Avatar className="size-9"><AvatarFallback>{initials(name(employee))}</AvatarFallback></Avatar>
                      <span className="min-w-0"><span className="block truncate text-sm font-medium">{name(employee)}</span><span className="block truncate text-xs text-muted-foreground">{branchName(employee.branchId) || t('بلا فرع', 'No branch')} · <bdi dir="ltr">{employee.iqamaNumber || '—'}</bdi></span></span>
                    </button>
                    <Button variant="outline" size="sm" onClick={() => openForm('attendance')}>{t('تسجيل', 'Record')}</Button>
                  </div>
                ))}
                {missingStaff.length > 6 && <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setPage('attendance')}>{t(`و${countText(missingStaff.length - 6)} موظفين آخرين`, `${missingStaff.length - 6} more staff`)}<ChevronLeft /></Button>}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
                <p className="max-w-sm text-sm text-muted-foreground">{scheduled.length ? t('كل الموظفين المجدولين سُجّل حضورهم اليوم.', 'Everyone scheduled today has a recorded check-in.') : t('أسند وردية لكل موظف لتبدأ متابعة الحضور والغياب تلقائياً.', 'Assign a shift to each employee so attendance can be tracked automatically.')}</p>
                {!scheduled.length && <Button size="sm" onClick={() => setPage('shifts')}>{t('إسناد الورديات', 'Assign shifts')}</Button>}
              </div>
            )}
            <div className="mt-4 grid grid-cols-7 gap-2 border-t border-border pt-4">
              {week.map(day => (
                <div className="flex flex-col items-center gap-2" key={day.key}>
                  <span className="text-[11px] text-muted-foreground">{day.label}</span>
                  <div className="flex h-20 w-full items-end rounded-md bg-muted">
                    <div className="w-full rounded-md bg-primary transition-[height]" style={{ height: `${Math.max(4, Math.round(day.count / weekMax * 100))}%` }} />
                  </div>
                  <span className="text-xs font-medium tabular-nums">{countText(day.count)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle>{t('تنتهي قريباً', 'Expiring soon')}</CardTitle>
            <CardDescription>{t('إقامات وعقود خلال 90 يوماً', 'Iqamas and contracts within 90 days')}</CardDescription>
            <CardAction><Button variant="ghost" size="sm" onClick={() => { setGap(''); setPage('employees'); }}>{t('الموظفون', 'Employees')}<ChevronLeft /></Button></CardAction>
          </CardHeader>
          <CardContent>
            {expiring.length ? (
              <div className="divide-y">
                {expiring.slice(0, 5).map(item => (
                  <div className="flex items-center justify-between gap-3 py-2.5" key={`${item.employee.id}-${item.kind}`}>
                    <button className="flex min-w-0 items-center gap-3 text-start" onClick={() => { setProfile(item.employee); setProfileTab('overview'); }}>
                      <Avatar className="size-9"><AvatarFallback>{initials(name(item.employee))}</AvatarFallback></Avatar>
                      <span className="min-w-0"><span className="block truncate text-sm font-medium">{name(item.employee)}</span><span className="block truncate text-xs text-muted-foreground">{item.kind} · <bdi dir="ltr">{fmtDate(item.date)}</bdi></span></span>
                    </button>
                    <Badge variant={Number(item.days) < 0 ? 'destructive' : Number(item.days) <= 30 ? 'secondary' : 'outline'} className="shrink-0 whitespace-nowrap">
                      {Number(item.days) < 0 ? t(`منتهٍ منذ ${countText(Math.abs(Number(item.days)))} ${dayWord(Math.abs(Number(item.days)))}`, `expired ${Math.abs(Number(item.days))} ${dayWord(Math.abs(Number(item.days)))} ago`) : Number(item.days) === 0 ? t('ينتهي اليوم', 'ends today') : t(`باقٍ ${countText(Number(item.days))} ${dayWord(Number(item.days))}`, `${item.days} ${dayWord(Number(item.days))} left`)}
                    </Badge>
                  </div>
                ))}
                {expiring.length > 5 && <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => { setGap(''); setPage('employees'); }}>{t(`و${countText(expiring.length - 5)} مستندات أخرى`, `${expiring.length - 5} more documents`)}<ChevronLeft /></Button>}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <ShieldCheck className="size-6 text-emerald-600 dark:text-emerald-400" />
                <p className="text-sm text-muted-foreground">{t('لا إقامات أو عقود تنتهي خلال 90 يوماً.', 'No iqamas or contracts expire within 90 days.')}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle>{t('إجراءات سريعة', 'Quick actions')}</CardTitle>
            <CardDescription>{t('المهام اليومية، بخطوات أقل', 'Everyday tasks, a little easier')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quick.map(item => (
                <button key={item.label} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-card p-3 text-center text-xs font-medium transition-colors hover:bg-muted/50" onClick={item.onClick}>
                  <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><item.icon className="size-4" /></span>
                  {item.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle>{t('نواقص البيانات', 'Data to complete')}</CardTitle>
            <CardDescription>{t('حقول يحتاجها مسير الرواتب والمتابعة', 'Fields payroll and follow-up depend on')}</CardDescription>
          </CardHeader>
          <CardContent>
            {gaps.length ? (
              <div className="divide-y">
                {gaps.map(gap => (
                  <button key={gap.label} className="flex w-full items-center justify-between gap-3 py-3 text-start text-sm transition-colors hover:text-primary" onClick={() => applyGapFilter(gap.key)}>
                    <span className="flex items-center gap-2"><gap.icon className="size-4 text-muted-foreground" />{gap.label}</span>
                    <span className="text-sm font-semibold tabular-nums">{countText(gap.count)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
                <p className="text-sm text-muted-foreground">{t('كل الملفات مكتملة — لا حقول ناقصة.', 'All files are complete — nothing missing.')}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Info className="size-3.5" />
        {t('تُحدَّث الأرقام مباشرة من السجلات، والتنبيهات الكاملة في صفحة التنبيهات.', 'Figures update live from your records; the full alert list lives on the reminders page.')}
        <button className="text-primary underline-offset-4 hover:underline" onClick={() => setPage('notifications')}>{t('التنبيهات', 'Reminders')} ({countText(notifications.length)})</button>
      </div>
    </div>
  );
}
