import React from 'react';
import { CalendarDays, Eye, FileText, Globe2, History, Pencil, Plus, UserX, X } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge as UiBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PayslipsPanel } from '@/components/payslips-panel';
import { OpeningBalancePanel } from '@/components/opening-balance-panel';
import { ViolationsTracker } from '@/components/violations/violations-panel';
import { isSaudiCitizenEmployee } from '../validation';

type Row = Record<string, any>;
type ProfileProps = Record<string, any>;

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

function SummaryCard({ label, value, secondary, badge }: { label: string; value?: React.ReactNode; secondary?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <Card className="gap-1 py-4">
      <CardHeader className="px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-base" title={typeof value === 'string' ? value : undefined}>
          {badge ?? (value == null || value === '' ? '—' : value)}
        </CardTitle>
      </CardHeader>
      {secondary && <CardContent className="px-4"><p className="text-xs text-muted-foreground">{secondary}</p></CardContent>}
    </Card>
  );
}

export function EmployeeProfilePage(props: ProfileProps) {
  const {
    profile, data, t, lang, setLang, setProfile, initials, name, hasNewBadge,
    hasSupervisorBadge, can, checkNationalId, WarningBadge, branchName, Badge,
    isAdmin, openForm, openOffboarding, fmtDate, ageFrom, labelStatus, nationalityLabel,
    profileHistory, money, setDocumentPreview, configs, profileTab,
    setProfileTab, setDialog, setForm, dateToday, openVacationForm,
    attendanceProfileStatuses, ResourceTable, api, post, currentUserId, refresh,
  } = props;

  const employee = profile;
  const emp = safeRows(data.employees).find((row: any) => row.id === employee.id) || employee;
  const manager = emp.managerId ? safeRows(data.employees).find((row: any) => row.id === emp.managerId) : null;
  const isSaudiCitizen = isSaudiCitizenEmployee(emp);
  const contractStart = safeRows(data.contracts)
    .filter((row: Row) => row.employeeId === emp.id && row.startDate)
    .map((row: Row) => String(row.startDate))
    .sort()[0];
  const serviceStart = contractStart || emp.joinDate;
  const empAge = ageFrom(emp.dateOfBirth);
  const tenure = (() => {
    if (!serviceStart || !dateToday()) return null;
    const [startYear, startMonth, startDay] = String(serviceStart).split('-').map(Number);
    const [nowYear, nowMonth, nowDay] = String(dateToday()).split('-').map(Number);
    if (![startYear, startMonth, startDay, nowYear, nowMonth, nowDay].every(Number.isFinite)) return null;
    let years = nowYear - startYear;
    let months = nowMonth - startMonth;
    let days = nowDay - startDay;
    if (days < 0) {
      months -= 1;
      const previousMonth = nowMonth === 1 ? 12 : nowMonth - 1;
      const previousYear = nowMonth === 1 ? nowYear - 1 : nowYear;
      days += new Date(Date.UTC(previousYear, previousMonth, 0)).getUTCDate();
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    if (years < 0) return null;
    return t('y-m-d', [years, months, days]);
  })();

  const tabs: [string, string, string][] = [
    ['overview', 'نظرة عامة', 'Overview'],
    ['contracts', 'العقود', 'Contracts'],
    ['documents', 'الوثائق', 'Documents'],
    ['attendance', 'الحضور', 'Attendance'],
    ['violations', 'المخالفات', 'Violations'],
    ['leave', 'الإجازات', 'Leave'],
    ['advances', 'السلف', 'Advances'],
    ['deductions', 'الحسميات', 'Deductions'],
    ['shortages', 'عجز الصندوق', 'Shortages'],
    ['payslips', 'القسائم', 'Payslips'],
    ['issued', 'النماذج', 'Forms'],
    ['history', 'السجل', 'History'],
  ];

  const employeeFieldOptions = (key: string): Row[] => {
    const field = safeRows(configs?.employees?.fields).find((item: Row) => item.key === key);
    return safeRows(field?.options);
  };
  const optionLabel = (key: string, value: any): string => {
    if (value == null || value === '') return '';
    const option = employeeFieldOptions(key).find((item: Row) => String(item.value) === String(value));
    if (!option) return '';
    const [ar, en] = String(option.label).split(' · ');
    return lang === 'ar' ? ar : en || ar;
  };
  const departmentLabel = (() => {
    if (!emp.departmentId) return '';
    const department = safeRows(data.departments).find((row: Row) => row.id === emp.departmentId);
    return department ? (lang === 'ar' ? department.nameAr || department.nameEn : department.nameEn || department.nameAr) : '';
  })();
  const jobTitleLabel = (() => {
    if (emp.jobTitle) return emp.jobTitle;
    if (!emp.jobTitleId) return '';
    const job = safeRows(data.jobs).find((row: Row) => row.id === emp.jobTitleId);
    return job ? (lang === 'ar' ? job.nameAr || job.nameEn : job.nameEn || job.nameAr) : '';
  })();
  const moneyText = (value: any) => (value == null || value === '' ? '' : money(value));
  const customRows: [string, any][] = Object.entries(emp.customValues || {})
    .filter(([, value]) => value != null && value !== '' && !(Array.isArray(value) && !value.length))
    .map(([key, value]) => {
      const field = safeRows(data.customFields).find((item: Row) => item.key === key);
      const label = field ? (lang === 'ar' ? field.labelAr || field.labelEn : field.labelEn || field.labelAr) : key;
      const text = Array.isArray(value)
        ? value.join(lang === 'ar' ? '، ' : ', ')
        : typeof value === 'boolean'
          ? (value ? t('yes') : t('no-2'))
          : value;
      return [label, text] as [string, any];
    });

  const identityRows: [string, any][] = can('identity') ? [
    [isSaudiCitizen ? t('national-id') : t('id-number'), emp.iqamaNumber],
    ...(!isSaudiCitizen ? ([
      [t('iqama-status'), optionLabel('iqamaStatus', emp.iqamaStatus) || labelStatus(emp.iqamaStatus)],
      [t('iqama-expiry'), fmtDate(emp.iqamaExpiry)],
    ] as [string, any][]) : []),
    [t('national-address'), emp.nationalAddress],
  ] : [];

  const groups: { title: string; rows: [string, any][] }[] = [
    {
      title: t('personal-details'),
      rows: [
        [t('arabic-name'), emp.nameAr],
        [t('english-name'), emp.nameEn],
        ...identityRows,
        [t('nationality'), nationalityLabel(emp.nationality, lang)],
        [t('date-of-birth'), fmtDate(emp.dateOfBirth)],
        [t('age'), empAge == null ? '' : `${empAge} ${t('yrs')}`],
      ],
    },
    {
      title: t('contact-details'),
      rows: [
        [t('mobile-2'), emp.phone],
        [t('email-3'), emp.email],
        ...(can('medical') ? ([[t('medical-insurance'), emp.medicalInsurance]] as [string, any][]) : []),
        ...(can('bank') ? ([[t('iban-2'), emp.iban]] as [string, any][]) : []),
      ],
    },
    {
      title: t('employment-details'),
      rows: [
        [t('branch'), branchName(emp.branchId)],
        [t('department'), departmentLabel],
        [t('job-title-2'), jobTitleLabel],
        [t('start-date-2'), fmtDate(serviceStart)],
        [t('tenure'), tenure],
        [t('contract-end-date'), fmtDate(emp.contractEndDate)],
        [t('employee-status'), labelStatus(emp.status || 'active')],
        [t('worker-status'), optionLabel('workerStatus', emp.workerStatus) || (emp.workerStatus ? labelStatus(emp.workerStatus) : '')],
        [t('employee-badge'), optionLabel('workerBadge', emp.workerBadge)],
        ...(!isSaudiCitizen ? ([
          [t('work-permit'), optionLabel('workPermitStatus', emp.workPermitStatus)],
          [t('services-transfer'), optionLabel('servicesTransfer', emp.servicesTransfer) || emp.servicesTransfer],
          [t('transfer-count'), emp.transferCount],
        ] as [string, any][]) : []),
      ],
    },
    ...(can('salary')
      ? ([
          {
            title: t('salary-and-deductions'),
            rows: [
              [t('total-salary-3'), moneyText(emp.totalSalaryHalala)],
              [t('basic-65'), moneyText(emp.basicSalaryHalala)],
              [t('housing-25'), moneyText(emp.housingAllowanceHalala)],
              [t('transport-10'), moneyText(emp.transportAllowanceHalala)],
              [t('allowances'), moneyText(emp.allowancesHalala)],
              [t('gosi-deduction'), moneyText(emp.gosiDeductionHalala)],
            ],
          },
        ] as { title: string; rows: [string, any][] }[])
      : []),
    ...(customRows.length ? [{ title: t('custom-fields-2'), rows: customRows }] : []),
  ];

  const recordTabs = ['contracts', 'documents', 'attendance', 'leave', 'advances', 'deductions', 'shortages'];

  return (
    <Sheet open onOpenChange={(open) => { if (!open) setProfile(null); }}>
      <SheetContent side="right" showCloseButton={false} className="w-full overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[880px]">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-background/90 px-5 py-3 backdrop-blur">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('employee-profile')}
            </p>
            <p className="truncate text-sm text-muted-foreground">{t('every-detail-kept-together')}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={t('switch-profile-language')}>
              <Globe2 /> {lang === 'ar' ? 'English' : 'العربية'}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setProfile(null)} aria-label={t('close')}>
              <X />
            </Button>
          </div>
        </div>

        <div className="border-b bg-muted/30 px-5 py-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
            <Avatar className="size-14">
              <AvatarFallback className="text-lg">{initials(name(emp))}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-xl font-semibold tracking-tight">{name(emp)}</h2>
                {hasNewBadge(emp) && <UiBadge variant="secondary">{t('new')}</UiBadge>}
                {hasSupervisorBadge(emp) && <UiBadge variant="outline">{t('supervisor')}</UiBadge>}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">{lang === 'ar' ? emp.nameEn : emp.nameAr}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {can('identity') && (
                  <>
                    {isSaudiCitizen ? t('national-id') : t('national-id-iqama')}: <span dir="ltr">{emp.iqamaNumber || '—'}</span>
                    <WarningBadge issue={checkNationalId(emp.iqamaNumber)} lang={lang} /> ·{' '}
                  </>
                )}
                {branchName(emp.branchId)}
                {manager && <> · {t('field.managerId.reports-to')}: {name(manager)}</>}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge value={emp.status || 'active'} />
              {isAdmin && (
                <Button variant="outline" size="icon-sm" onClick={() => openForm('employees', emp)} aria-label={t('edit-employee')}>
                  <Pencil />
                </Button>
              )}
              {isAdmin && emp.workerStatus !== 'ended' && emp.status !== 'archived' && (
                <Button variant="outline" size="icon-sm" onClick={() => openOffboarding(emp)} aria-label={t('mark-as-left')} title={t('mark-as-left')}>
                  <UserX />
                </Button>
              )}
            </div>
          </div>
        </div>

        <Tabs value={profileTab} onValueChange={setProfileTab} className="px-5 py-4">
          <TabsList variant="line" className="mb-4 h-auto! w-full flex-nowrap justify-start gap-x-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map(([key, ar, en]) => (
              <TabsTrigger key={key} value={key} className="shrink-0 px-3 text-xs after:bottom-0">
                {t(ar, en)}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SummaryCard label={t('job-title-2')} value={jobTitleLabel} secondary={departmentLabel} />
              <SummaryCard label={t('branch')} value={branchName(emp.branchId)} />
              <SummaryCard
                label={t('joining-date')}
                value={fmtDate(serviceStart)}
                secondary={[empAge != null ? `${empAge} ${t('yrs')}` : '', tenure ? `${t('tenure')}: ${tenure}` : ''].filter(Boolean).join(' · ') || t('add-the-joining-date')}
              />
              <SummaryCard label={t('nationality')} value={nationalityLabel(emp.nationality, lang)} />
              <SummaryCard label={t('contract-end-date')} value={fmtDate(emp.contractEndDate)} />
              <SummaryCard
                label={t('employee-status')}
                badge={<UiBadge variant={emp.status === 'active' ? 'default' : 'secondary'}>{labelStatus(emp.status || 'active')}</UiBadge>}
                secondary={emp.workerStatus ? optionLabel('workerStatus', emp.workerStatus) || labelStatus(emp.workerStatus) : undefined}
              />
            </div>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{t('basic-information')}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-5">
                  {groups.map((group) => (
                    <div key={group.title}>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.title}</h4>
                      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                        {group.rows.map(([label, value], index) => (
                          <div key={`${group.title}-${index}`} className="min-w-0 border-b border-border/60 pb-3">
                            <dt className="text-xs text-muted-foreground">{label}</dt>
                            <dd className="mt-1 truncate text-sm" dir="auto" title={value == null || React.isValidElement(value) ? undefined : String(value)}>
                              {value == null || value === '' ? '—' : React.isValidElement(value) ? value : String(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {emp.leaveBalance != null && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarDays className="size-4 text-muted-foreground" />
                    {t('annual-leave-balance')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-6">
                    <div>
                      <p className="text-xs text-muted-foreground">{t('available')}</p>
                      <p className="text-xl font-semibold tabular-nums">{Number(emp.leaveBalance.availableDays ?? emp.leaveBalance).toFixed(2)} <span className="text-xs font-normal text-muted-foreground">{t('days-3')}</span></p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{t('used')}</p>
                      <p className="text-xl font-semibold tabular-nums">{Number(emp.leaveBalance.usedDays || 0).toFixed(2)} <span className="text-xs font-normal text-muted-foreground">{t('days-3')}</span></p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {emp.leaveBalance.accrualStartDate
                      ? (
                          <>
                            {emp.leaveBalance.accrualStartBasis === 'contract'
                              ? t('accrual-starts-from-the-contract-dated')
                              : t('accrual-starts-from-the-joining-date')}{' '}
                            <bdi>{fmtDate(emp.leaveBalance.accrualStartDate)}</bdi> · {t('21-days-yearly-accrued-daily-for-the-first-five-years')}
                          </>
                        )
                      : t('add-a-contract-or-joining-date-to-calculate-leave')}
                  </p>
                </CardContent>
              </Card>
            )}

            {emp.notes && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{t('notes')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{emp.notes}</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="history">
            {profileHistory.length ? (
              <div className="relative space-y-4 border-s border-border ps-5">
                {profileHistory.map((entry: any, index: any) => (
                  <article key={index} className="relative">
                    <span className="absolute -start-[26px] top-1.5 size-2 rounded-full border-2 border-background bg-primary" />
                    <p className="text-sm font-medium">{t('saved-version')} {entry.version || ''}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{entry.data?.reason || entry.reason || t('employee-details-at-the-time-of-saving')}</p>
                    {can('salary') && entry.data?.basicSalaryHalala != null && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t('basic-salary')}: {money(entry.data.basicSalaryHalala)} · {t('effective-from-2')}: {fmtDate(entry.data.effectiveDate || entry.data.joinDate)}
                      </p>
                    )}
                    <small className="mt-1 block text-xs text-muted-foreground">{fmtDate(entry.created_at || entry.effectiveFrom || entry.at || entry.createdAt)}</small>
                  </article>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                  <History className="size-6 text-muted-foreground" />
                  <p className="font-medium">{t('history-is-kept-in-the-audit-trail')}</p>
                  <p className="text-sm text-muted-foreground">{t('see-the-audit-trail-for-recorded-changes')}</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="violations">
            <ViolationsTracker
              employeeId={emp.id}
              api={api}
              t={t}
              money={money}
              fmtDate={fmtDate}
              isAdmin={isAdmin}
            />
          </TabsContent>

          <TabsContent value="payslips">
            <PayslipsPanel employeeId={emp.id} api={api} post={post} t={t} money={money} fmtDate={fmtDate} />
          </TabsContent>

          <TabsContent value="issued">
            {safeRows(data.issued).filter((row: any) => row.employeeId === emp.id).length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {safeRows(data.issued).filter((row: any) => row.employeeId === emp.id).map((row: any) => (
                  <Button
                    key={row.id}
                    variant="outline"
                    className="h-auto justify-start gap-3 p-3 text-start"
                    onClick={() => setDocumentPreview(row)}
                  >
                    <FileText className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{row.reference || row.id}</span>
                      <span className="block text-xs text-muted-foreground">{fmtDate(row.issueDate || row.createdAt)}</span>
                    </span>
                    <Eye className="size-4 shrink-0 text-muted-foreground" />
                  </Button>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                  <FileText className="size-6 text-muted-foreground" />
                  <p className="font-medium">{t('no-issued-forms')}</p>
                  <p className="text-sm text-muted-foreground">{t('issued-forms-for-this-employee-will-appear-here')}</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {recordTabs.map((key) => (
            <TabsContent key={key} value={key} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{configs[key]?.labelKey ? t(configs[key].labelKey) : ''}</h3>
                {isAdmin && (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => {
                        if (key === 'leave') { openVacationForm(emp.id); return; }
                        openForm(key);
                        setForm((current: any) => ({ ...current, employeeId: emp.id }));
                      }}
                    >
                      <Plus /> {t('add-record')}
                    </Button>
                  </div>
                )}
              </div>
              {key === 'leave' && (
                <OpeningBalancePanel
                  employeeId={emp.id}
                  isAdmin={isAdmin}
                  currentUserId={currentUserId}
                  api={api}
                  post={post}
                  t={t}
                  fmtDate={fmtDate}
                  onChanged={refresh}
                  onImportOpening={() => { setDialog({ kind: 'leave-opening', record: emp }); setForm({ asOf: dateToday(), days: '0', reference: '', reason: '' }); }}
                />
              )}
              {ResourceTable({
                compact: true,
                collection: key,
                records: safeRows(data[key]).filter((row: any) => row.employeeId === emp.id && (key !== 'attendance' || attendanceProfileStatuses.includes(String(row.status)))),
              })}
            </TabsContent>
          ))}
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
