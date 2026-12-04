import React from 'react';
import { Building2, CalendarClock, ChartPie, ShieldCheck, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Row = Record<string, any>;

type Props = {
  activeEmployees: Row[];
  nationalities: { ar: string; en: string }[];
  t: (ar: string, en: string) => string;
  lang: string;
  transferText: (employee: Row) => string;
  hasNewBadge: (employee: Row) => boolean;
  hasSupervisorBadge: (employee: Row) => boolean;
  dateToday: () => string;
  countText: (value: number) => string;
  branch: string;
  branchName: (id: string) => string;
  PageHeading: React.ComponentType<any>;
};

const SEGMENTS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5'];

function SegmentedBar({ items }: { items: { value: number; className: string }[] }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
      {items.map((item, index) => (
        <span key={index} className={item.className} style={{ width: `${Math.max(0, item.value)}%` }} />
      ))}
    </div>
  );
}

function MeterRow({ label, value, base, tone = 'bg-primary' }: { label: string; value: number; base: number; tone?: string }) {
  const width = base ? Math.min(100, (value / base) * 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <strong className="tabular-nums text-foreground">{value.toLocaleString()}</strong>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export function StatsPage({
  activeEmployees,
  nationalities,
  t,
  lang,
  transferText,
  hasNewBadge,
  hasSupervisorBadge,
  dateToday,
  countText,
  branch,
  branchName,
  PageHeading,
}: Props) {
  const total = activeEmployees.length;
  const idDigit = (employee: Row) => String(employee.iqamaNumber ?? '').trim().slice(0, 1);
  const isSaudi = (employee: Row) => idDigit(employee) === '1';
  const saudis = activeEmployees.filter(isSaudi);
  const nonSaudis = activeEmployees.filter((employee) => idDigit(employee) === '2');
  const unknownIds = activeEmployees.filter((employee) => !['1', '2'].includes(idDigit(employee)));
  const pct = (value: number, base: number) => (base ? Math.round((value / base) * 1000) / 10 : 0);
  const pctText = (value: number, base: number) => `${pct(value, base)}%`;
  const adjectives: Row = { سعودي: 'Saudi Arabia', مصري: 'Egypt', يمني: 'Yemen', سوداني: 'Sudan', باكستاني: 'Pakistan', بنغلاديشي: 'Bangladesh' };

  const countryOf = (employee: Row) => {
    if (isSaudi(employee)) return 'Saudi Arabia';
    const raw = String(employee.nationality ?? '').trim();
    if (!raw) return '';
    if (/سعود|saudi/i.test(raw)) return 'Saudi Arabia';
    const exactAr = nationalities.find((item) => item.ar === raw);
    if (exactAr) return exactAr.en;
    const exactEn = nationalities.find((item) => item.en.toLowerCase() === raw.toLowerCase());
    if (exactEn) return exactEn.en;
    if (adjectives[raw]) return adjectives[raw];
    const loose = nationalities.find((item) => raw.length >= 3 && (raw.startsWith(item.ar) || item.ar.startsWith(raw) || raw.toLowerCase().startsWith(item.en.toLowerCase())));
    return loose ? loose.en : raw;
  };

  const countryLabel = (english: string) => {
    if (!english) return t('غير مسجل', 'Not recorded');
    const found = nationalities.find((item) => item.en === english);
    return found ? (lang === 'ar' ? found.ar : found.en) : english;
  };

  const countryMap = new Map<string, { total: number; saudi: number; nonSaudi: number }>();
  for (const employee of activeEmployees) {
    const key = countryOf(employee);
    const item = countryMap.get(key) || { total: 0, saudi: 0, nonSaudi: 0 };
    item.total += 1;
    if (isSaudi(employee)) item.saudi += 1;
    else item.nonSaudi += 1;
    countryMap.set(key, item);
  }
  const countries = [...countryMap.entries()].sort((a, b) => b[1].total - a[1].total);

  const sponsorOf = (employee: Row) => {
    const value = transferText(employee);
    return value === 'تحت الكفالة' || value === 'مكتمل' ? 'under' : value === 'ليس على الكفالة' ? 'not' : 'unknown';
  };
  const sponsorCounts = {
    under: nonSaudis.filter((employee) => sponsorOf(employee) === 'under').length,
    not: nonSaudis.filter((employee) => sponsorOf(employee) === 'not').length,
    unknown: nonSaudis.filter((employee) => sponsorOf(employee) === 'unknown').length,
  };

  const newWorkers = activeEmployees.filter(hasNewBadge).length;
  const supervisors = activeEmployees.filter(hasSupervisorBadge).length;
  const fullTime = activeEmployees.filter((employee) => employee.workerStatus === 'active' && !hasNewBadge(employee)).length;
  const otherStatus = total - fullTime - newWorkers;

  const iqamaCounts = {
    valid: nonSaudis.filter((employee) => employee.iqamaStatus === 'valid').length,
    expired: nonSaudis.filter((employee) => employee.iqamaStatus === 'expired').length,
    other: nonSaudis.filter((employee) => !['valid', 'expired'].includes(String(employee.iqamaStatus ?? ''))).length,
  };

  const today = dateToday();
  const daysFrom = (date: string) => {
    const diff = Date.parse(today) - Date.parse(date);
    return Number.isFinite(diff) ? Math.round(diff / 86400000) : NaN;
  };

  const contractCounts = { expired: 0, d30: 0, d60: 0, d90: 0, later: 0, none: 0 };
  for (const employee of activeEmployees) {
    if (!employee.contractEndDate) {
      contractCounts.none += 1;
      continue;
    }
    const days = daysFrom(employee.contractEndDate);
    if (days < 0) contractCounts.expired += 1;
    else if (days <= 30) contractCounts.d30 += 1;
    else if (days <= 60) contractCounts.d60 += 1;
    else if (days <= 90) contractCounts.d90 += 1;
    else contractCounts.later += 1;
  }

  const newJoiners = {
    d30: activeEmployees.filter((employee) => employee.joinDate && daysFrom(employee.joinDate) >= 0 && daysFrom(employee.joinDate) <= 30).length,
    d90: activeEmployees.filter((employee) => employee.joinDate && daysFrom(employee.joinDate) >= 0 && daysFrom(employee.joinDate) <= 90).length,
    missing: activeEmployees.filter((employee) => !employee.joinDate).length,
  };

  const branchMap = new Map<string, number>();
  for (const employee of activeEmployees) {
    const key = employee.branchId || '';
    branchMap.set(key, (branchMap.get(key) || 0) + 1);
  }
  const branches = [...branchMap.entries()].sort((a, b) => b[1] - a[1]);
  const branchMax = Math.max(1, ...branches.map(([, value]) => value));

  if (!total) {
    return (
      <>
        <PageHeading
          title={t('الإحصاءات', 'Workforce statistics')}
          description={t('لا توجد بيانات كافية في هذا النطاق لعرض الإحصاءات.', 'There is not enough data in this scope to show statistics.')}
        />
        <Card>
          <CardContent className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <ChartPie className="size-7" />
            </span>
            <div>
              <p className="font-medium text-foreground">{t('لا توجد بيانات', 'No data')}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t('أضف موظفين أو غيّر الفرع لعرض التكوين.', 'Add employees or change the branch to see the composition.')}</p>
            </div>
          </CardContent>
        </Card>
      </>
    );
  }

  const kpis = [
    { label: t('الموظفون النشطون', 'Active employees'), value: countText(total), foot: t('بعد استثناء المؤرشفين', 'Archived excluded') },
    { label: t('سعوديون', 'Saudi'), value: countText(saudis.length), foot: t('رقم الهوية يبدأ بـ 1', 'ID starts with 1'), percent: pctText(saudis.length, total) },
    { label: t('غير سعوديين', 'Non-Saudi'), value: countText(nonSaudis.length), foot: t('رقم الهوية يبدأ بـ 2', 'ID starts with 2'), percent: pctText(nonSaudis.length, total) },
    { label: t('تحت كفالة الشركة', 'On company kafala'), value: countText(sponsorCounts.under), foot: t('من غير السعوديين', 'of non-Saudis'), percent: pctText(sponsorCounts.under, nonSaudis.length) },
    { label: t('موظفون جدد', 'New employees'), value: countText(newWorkers), foot: t('شارة الموظف: جديد', 'Employee badge: new'), percent: pctText(newWorkers, total) },
  ];

  return (
    <>
      <PageHeading
        title={t('الإحصاءات', 'Workforce statistics')}
        description={t('تكوين القوى العاملة حسب الجنسية والكفالة وشارة الموظف، مع تفصيل لكل بلد وفرع.', 'Workforce composition by nationality, sponsorship and employee badge, with country and branch detail.')}
        extra={
          <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">
            <Building2 className="size-4" />
            {branch === 'all' ? t('جميع الفروع', 'All branches') : branchName(branch)}
            <strong className="tabular-nums text-foreground">{countText(total)}</strong>
            {t('موظفاً نشطاً', 'active employees')}
          </span>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((item) => (
          <Card key={item.label}>
            <CardHeader className="pb-2">
              <CardDescription>{item.label}</CardDescription>
              <CardTitle className="flex items-baseline gap-2 text-2xl tabular-nums">
                {item.value}
                {item.percent && <span className="text-xs font-normal text-muted-foreground">{item.percent}</span>}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">{item.foot}</CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-4 text-muted-foreground" />
              {t('السعوديون وغير السعوديين', 'Saudi vs non-Saudi')}
            </CardTitle>
            <CardDescription>{t('يُستدل على الجنسية من أول رقم في الهوية: 1 سعودي، 2 غير سعودي.', 'Nationality is inferred from the first ID digit: 1 Saudi, 2 non-Saudi.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <span className="text-xs text-muted-foreground">{t('سعوديون', 'Saudi')}</span>
                <strong className="mt-1 block text-2xl tabular-nums">{countText(saudis.length)}</strong>
                <span className="text-xs text-muted-foreground">{pctText(saudis.length, total)} {t('من الإجمالي', 'of total')}</span>
              </div>
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <span className="text-xs text-muted-foreground">{t('غير سعوديين', 'Non-Saudi')}</span>
                <strong className="mt-1 block text-2xl tabular-nums">{countText(nonSaudis.length)}</strong>
                <span className="text-xs text-muted-foreground">{pctText(nonSaudis.length, total)} {t('من الإجمالي', 'of total')}</span>
              </div>
              {unknownIds.length > 0 && (
                <div className="rounded-xl border border-border bg-muted/30 p-4">
                  <span className="text-xs text-muted-foreground">{t('هوية غير محددة', 'Unknown ID')}</span>
                  <strong className="mt-1 block text-2xl tabular-nums">{countText(unknownIds.length)}</strong>
                  <span className="text-xs text-muted-foreground">{pctText(unknownIds.length, total)}</span>
                </div>
              )}
            </div>

            <SegmentedBar
              items={[
                { value: pct(saudis.length, total), className: SEGMENTS[0] },
                { value: pct(nonSaudis.length, total), className: SEGMENTS[1] },
                ...(unknownIds.length > 0 ? [{ value: pct(unknownIds.length, total), className: SEGMENTS[2] }] : []),
              ]}
            />

            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm bg-chart-1" />{t('سعوديون', 'Saudi')}</span>
              <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm bg-chart-2" />{t('غير سعوديين', 'Non-Saudi')}</span>
              {unknownIds.length > 0 && <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm bg-chart-3" />{t('غير محدد', 'Unknown')}</span>}
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">{t('التفصيل حسب البلد', 'Breakdown by country')}</h3>
              <span className="text-xs text-muted-foreground">{t('الإجمالي', 'Total')}: {countText(total)}</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('البلد', 'Country')}</TableHead>
                    <TableHead>{t('الإجمالي', 'Total')}</TableHead>
                    <TableHead>{t('سعوديون', 'Saudi')}</TableHead>
                    <TableHead>{t('غير سعوديين', 'Non-Saudi')}</TableHead>
                    <TableHead>{t('النسبة', 'Share')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {countries.map(([key, item]) => (
                    <TableRow key={key || 'none'}>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <i className={`size-2 rounded-sm ${key === 'Saudi Arabia' ? SEGMENTS[0] : SEGMENTS[1]}`} />
                          {countryLabel(key)}
                        </span>
                      </TableCell>
                      <TableCell className="font-medium tabular-nums">{countText(item.total)}</TableCell>
                      <TableCell className="tabular-nums">{countText(item.saudi)}</TableCell>
                      <TableCell className="tabular-nums">{countText(item.nonSaudi)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct(item.total, total)}%` }} />
                          </div>
                          <span className="text-xs text-muted-foreground">{pctText(item.total, total)}</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-muted-foreground" />
              {t('كفالة الشركة', 'Company kafala')}
            </CardTitle>
            <CardDescription>{t('بين غير السعوديين فقط؛ السعودي لا يكون على كفالة.', 'Among non-Saudis only; Saudis are never sponsored.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {nonSaudis.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t('لا ينطبق هذا التفصيل على النطاق الحالي.', 'This breakdown does not apply to the current scope.')}</p>
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <strong className="text-3xl tabular-nums">{countText(sponsorCounts.under)}</strong>
                  <span className="text-xs text-muted-foreground">{t('تحت كفالة الشركة', 'on company kafala')} · {pctText(sponsorCounts.under, nonSaudis.length)}</span>
                </div>
                <SegmentedBar
                  items={[
                    { value: pct(sponsorCounts.under, nonSaudis.length), className: SEGMENTS[0] },
                    { value: pct(sponsorCounts.not, nonSaudis.length), className: SEGMENTS[1] },
                    { value: pct(sponsorCounts.unknown, nonSaudis.length), className: SEGMENTS[2] },
                  ]}
                />
                <div className="space-y-3">
                  <MeterRow label={t('تحت كفالة الشركة', 'On company kafala')} value={sponsorCounts.under} base={nonSaudis.length} tone={SEGMENTS[0]} />
                  <MeterRow label={t('ليس على الكفالة', 'Not on company kafala')} value={sponsorCounts.not} base={nonSaudis.length} tone={SEGMENTS[1]} />
                  <MeterRow label={t('غير مسجل / لم يكتمل', 'Not recorded / incomplete')} value={sponsorCounts.unknown} base={nonSaudis.length} tone={SEGMENTS[2]} />
                </div>
                <p className="text-xs leading-5 text-muted-foreground">{t('من حقل نقل الخدمات: تحت الكفالة أو مكتمل = على كفالة الشركة. السعوديون مستثنون.', 'From services transfer: under sponsorship or completed = company kafala. Saudis are excluded.')}</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-4 text-muted-foreground" />
              {t('شارة الموظف', 'Employee badge')}
            </CardTitle>
            <CardDescription>{t('الموظفون الجدد ومشرفو الفروع مقابل بقية الموظفين.', 'New employees and branch supervisors versus the rest of the team.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <SegmentedBar
              items={[
                { value: pct(fullTime, total), className: SEGMENTS[0] },
                { value: pct(newWorkers, total), className: SEGMENTS[1] },
                { value: pct(otherStatus, total), className: SEGMENTS[2] },
              ]}
            />
            <div className="space-y-3">
              <MeterRow label={t('على رأس العمل — بدون شارة جديدة', 'Active — no new badge')} value={fullTime} base={total} tone={SEGMENTS[0]} />
              <MeterRow label={t('موظف جديد — شارة', 'New employee — badge')} value={newWorkers} base={total} tone={SEGMENTS[1]} />
              <MeterRow label={t('غير مسجل / حالات أخرى', 'Not recorded / other')} value={otherStatus} base={total} tone={SEGMENTS[2]} />
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {t(`شارة «موظف جديد» و«مشرف فرع» تُدار من قائمة شارة الموظف في نموذج الموظف. مشرفو الفروع: ${countText(supervisors)}. لا توجد صفحة فرعية للموظفين الجدد.`, `The “New employee” and “Branch supervisor” badges are set from the employee badge dropdown on the employee form. Branch supervisors: ${countText(supervisors)}. There is no separate new-employee sub-page.`)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-muted-foreground" />
              {t('حالة الإقامة', 'Iqama status')}
            </CardTitle>
            <CardDescription>{t('لغير السعوديين فقط، حسب تاريخ انتهاء الإقامة.', 'For non-Saudis only, based on iqama expiry.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {nonSaudis.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('لا ينطبق هذا التفصيل على النطاق الحالي.', 'This breakdown does not apply to the current scope.')}</p>
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <strong className="text-3xl tabular-nums">{countText(iqamaCounts.valid)}</strong>
                  <span className="text-xs text-muted-foreground">{t('إقامات سارية', 'valid iqamas')} · {pctText(iqamaCounts.valid, nonSaudis.length)}</span>
                </div>
                <SegmentedBar
                  items={[
                    { value: pct(iqamaCounts.valid, nonSaudis.length), className: SEGMENTS[0] },
                    { value: pct(iqamaCounts.expired, nonSaudis.length), className: SEGMENTS[1] },
                    { value: pct(iqamaCounts.other, nonSaudis.length), className: SEGMENTS[2] },
                  ]}
                />
                <div className="space-y-3">
                  <MeterRow label={t('سارية', 'Valid')} value={iqamaCounts.valid} base={nonSaudis.length} tone={SEGMENTS[0]} />
                  <MeterRow label={t('منتهية', 'Expired')} value={iqamaCounts.expired} base={nonSaudis.length} tone={SEGMENTS[1]} />
                  <MeterRow label={t('غير مسجلة / أخرى', 'Not recorded / other')} value={iqamaCounts.other} base={nonSaudis.length} tone={SEGMENTS[2]} />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-muted-foreground" />
              {t('انتهاء العقود', 'Contract expiry')}
            </CardTitle>
            <CardDescription>{t('الموظفون النشطون حسب الأيام المتبقية حتى نهاية العقد.', 'Active employees by days remaining on their contract.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <MeterRow label={t('منتهي', 'Expired')} value={contractCounts.expired} base={total} tone={SEGMENTS[1]} />
            <MeterRow label={t('خلال 30 يوماً', 'Within 30 days')} value={contractCounts.d30} base={total} tone={SEGMENTS[3]} />
            <MeterRow label={t('خلال 60 يوماً', 'Within 60 days')} value={contractCounts.d60} base={total} tone={SEGMENTS[3]} />
            <MeterRow label={t('خلال 90 يوماً', 'Within 90 days')} value={contractCounts.d90} base={total} tone={SEGMENTS[4]} />
            <MeterRow label={t('لاحقاً', 'Later')} value={contractCounts.later} base={total} tone={SEGMENTS[0]} />
            <MeterRow label={t('بدون تاريخ عقد', 'No contract end date')} value={contractCounts.none} base={total} tone={SEGMENTS[2]} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-muted-foreground" />
              {t('التوزيع على الفروع', 'Branch distribution')}
            </CardTitle>
            <CardDescription>{t('أكبر الفروع بعدد الموظفين النشطين في النطاق الحالي.', 'Branches with the most active employees in the current scope.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {branches.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('لا توجد بيانات فروع في النطاق الحالي.', 'There is no branch data in the current scope.')}</p>
            ) : (
              branches.slice(0, 8).map(([id, value]) => (
                <MeterRow key={id || 'none'} label={id ? branchName(id) : t('بدون فرع', 'No branch')} value={value} base={branchMax} tone={SEGMENTS[4]} />
              ))
            )}
            {branches.length > 8 && <p className="text-xs text-muted-foreground">{t('تظهر أكبر 8 فروع؛ استخدم مرشح الفرع لعرض بقية الفروع.', 'Top 8 branches shown; use the branch filter to inspect the rest.')}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-muted-foreground" />
              {t('الموظفون الجدد', 'New joiners')}
            </CardTitle>
            <CardDescription>{t('من تاريخ المباشرة، ضمن الموظفين النشطين.', 'By join date, among active employees.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-border p-3">
                <span className="block text-xs text-muted-foreground">{t('آخر 30 يوماً', 'Last 30 days')}</span>
                <strong className="mt-1 block text-xl tabular-nums">{countText(newJoiners.d30)}</strong>
              </div>
              <div className="rounded-lg border border-border p-3">
                <span className="block text-xs text-muted-foreground">{t('آخر 90 يوماً', 'Last 90 days')}</span>
                <strong className="mt-1 block text-xl tabular-nums">{countText(newJoiners.d90)}</strong>
              </div>
              <div className="rounded-lg border border-border p-3">
                <span className="block text-xs text-muted-foreground">{t('بدون تاريخ مباشرة', 'No join date')}</span>
                <strong className="mt-1 block text-xl tabular-nums">{countText(newJoiners.missing)}</strong>
              </div>
            </div>
            <MeterRow label={t('آخر 30 يوماً', 'Last 30 days')} value={newJoiners.d30} base={total} tone={SEGMENTS[0]} />
            <MeterRow label={t('آخر 90 يوماً', 'Last 90 days')} value={newJoiners.d90} base={total} tone={SEGMENTS[4]} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
