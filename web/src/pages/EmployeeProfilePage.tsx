import React from 'react';
import { CalendarDays, Eye, FileText, Globe2, History, Pencil, Plus, X } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge as UiBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PayslipsPanel } from '@/components/payslips-panel';

type Row = Record<string, any>;
type ProfileProps = Record<string, any>;

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function EmployeeProfilePage(props: ProfileProps) {
  const {
    profile, data, t, lang, setLang, setProfile, initials, name, hasNewBadge,
    hasSupervisorBadge, can, checkNationalId, WarningBadge, branchName, Badge,
    isAdmin, openForm, fmtDate, ageFrom, monthsSince, labelStatus, nationalityLabel,
    profileHistory, money, setDocumentPreview, configs, profileTab,
    setProfileTab, setDialog, setForm, dateToday, openVacationForm,
    attendanceProfileStatuses, ResourceTable, api, post,
  } = props;

  const employee = profile;
  const emp = safeRows(data.employees).find((row: any) => row.id === employee.id) || employee;
  const contractStart = safeRows(data.contracts)
    .filter((row: Row) => row.employeeId === emp.id && row.startDate)
    .map((row: Row) => String(row.startDate))
    .sort()[0];
  const serviceStart = contractStart || emp.joinDate;
  const empAge = ageFrom(emp.dateOfBirth);
  const empMonths = monthsSince(emp.joinDate);
  const tenure = empMonths == null
    ? null
    : ([
        Math.floor(empMonths / 12) ? t(`${Math.floor(empMonths / 12)} سنة`, `${Math.floor(empMonths / 12)} yr`) : '',
        empMonths % 12 ? t(`${empMonths % 12} شهر`, `${empMonths % 12} mo`) : '',
      ].filter(Boolean).join(' ') || null);

  const tabs: [string, string, string][] = [
    ['overview', 'نظرة عامة', 'Overview'],
    ['contracts', 'العقود', 'Contracts'],
    ['documents', 'الوثائق', 'Documents'],
    ['attendance', 'الحضور', 'Attendance'],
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
          ? (value ? t('نعم', 'Yes') : t('لا', 'No'))
          : value;
      return [label, text] as [string, any];
    });

  const groups: { title: string; rows: [string, any][] }[] = [
    {
      title: t('البيانات الشخصية', 'Personal details'),
      rows: [
        [t('الاسم بالعربية', 'Arabic name'), emp.nameAr],
        [t('الاسم بالإنجليزية', 'English name'), emp.nameEn],
        ...(can('identity')
          ? ([
              [t('رقم الهوية / الإقامة', 'ID number'), emp.iqamaNumber],
              [t('حالة الإقامة', 'Iqama status'), optionLabel('iqamaStatus', emp.iqamaStatus) || labelStatus(emp.iqamaStatus)],
              [t('انتهاء الإقامة', 'Iqama expiry'), fmtDate(emp.iqamaExpiry)],
              [t('العنوان الوطني', 'National address'), emp.nationalAddress],
            ] as [string, any][])
          : []),
        [t('الجنسية', 'Nationality'), nationalityLabel(emp.nationality, lang)],
        [t('تاريخ الميلاد', 'Date of birth'), fmtDate(emp.dateOfBirth)],
        [t('السن', 'Age'), empAge == null ? '' : `${empAge} ${t('سنة', 'yrs')}`],
      ],
    },
    {
      title: t('بيانات الاتصال', 'Contact details'),
      rows: [
        [t('رقم الجوال', 'Mobile'), emp.phone],
        [t('البريد الإلكتروني', 'Email'), emp.email],
        ...(can('medical') ? ([[t('التأمين الطبي', 'Medical insurance'), emp.medicalInsurance]] as [string, any][]) : []),
        ...(can('bank') ? ([[t('رقم الآيبان', 'IBAN'), emp.iban]] as [string, any][]) : []),
      ],
    },
    {
      title: t('بيانات التوظيف', 'Employment details'),
      rows: [
        [t('الفرع', 'Branch'), branchName(emp.branchId)],
        [t('القسم', 'Department'), departmentLabel],
        [t('المسمى الوظيفي', 'Job title'), jobTitleLabel],
        [t('تاريخ المباشرة', 'Start date'), fmtDate(serviceStart)],
        [t('مدة الخدمة', 'Tenure'), tenure],
        [t('تاريخ انتهاء العقد', 'Contract end date'), fmtDate(emp.contractEndDate)],
        [t('حالة الموظف', 'Employee status'), labelStatus(emp.status || 'active')],
        [t('حالة العامل', 'Worker status'), optionLabel('workerStatus', emp.workerStatus) || (emp.workerStatus ? labelStatus(emp.workerStatus) : '')],
        [t('شارة الموظف', 'Employee badge'), optionLabel('workerBadge', emp.workerBadge)],
        [t('رخصة العمل', 'Work permit'), optionLabel('workPermitStatus', emp.workPermitStatus)],
        [t('نقل الخدمات', 'Services transfer'), optionLabel('servicesTransfer', emp.servicesTransfer) || emp.servicesTransfer],
        [t('مرات النقل', 'Transfer count'), emp.transferCount],
      ],
    },
    ...(can('salary')
      ? ([
          {
            title: t('الراتب والاستقطاعات', 'Salary and deductions'),
            rows: [
              [t('الراتب الإجمالي', 'Total salary'), moneyText(emp.totalSalaryHalala)],
              [t('الأساسي 65%', 'Basic 65%'), moneyText(emp.basicSalaryHalala)],
              [t('السكن 25%', 'Housing 25%'), moneyText(emp.housingAllowanceHalala)],
              [t('النقل 10%', 'Transport 10%'), moneyText(emp.transportAllowanceHalala)],
              [t('البدلات', 'Allowances'), moneyText(emp.allowancesHalala)],
              [t('استقطاع gosi', 'GOSI deduction'), moneyText(emp.gosiDeductionHalala)],
            ],
          },
        ] as { title: string; rows: [string, any][] }[])
      : []),
    ...(customRows.length ? [{ title: t('حقول مخصصة', 'Custom fields'), rows: customRows }] : []),
  ];

  const stat = (label: string, value: React.ReactNode, foot?: React.ReactNode) => (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="mt-1 text-lg font-semibold">{value}</div>
        {foot && <p className="mt-1 text-xs text-muted-foreground">{foot}</p>}
      </CardContent>
    </Card>
  );

  const recordTabs = ['contracts', 'documents', 'attendance', 'leave', 'advances', 'deductions', 'shortages'];

  return (
    <Sheet open onOpenChange={(open) => { if (!open) setProfile(null); }}>
      <SheetContent side="right" showCloseButton={false} className="w-full overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[880px]">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background px-5 py-3.5">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {t('ملف الموظف', 'EMPLOYEE PROFILE')}
            </p>
            <p className="text-sm text-muted-foreground">{t('كل التفاصيل، محفوظة', 'Every detail, kept together')}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={t('تبديل لغة ملف الموظف', 'Switch profile language')}>
              <Globe2 /> {lang === 'ar' ? 'English' : 'العربية'}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setProfile(null)} aria-label={t('إغلاق', 'Close')}>
              <X />
            </Button>
          </div>
        </div>

        <div className="border-b border-border bg-card px-5 py-5">
          <div className="flex items-start gap-4">
            <Avatar className="size-14">
              <AvatarFallback className="text-lg">{initials(name(emp))}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-semibold">{name(emp)}</h2>
                {hasNewBadge(emp) && <UiBadge variant="secondary">{t('جديد', 'New')}</UiBadge>}
                {hasSupervisorBadge(emp) && <UiBadge variant="outline">{t('مشرف فرع', 'Supervisor')}</UiBadge>}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">{lang === 'ar' ? emp.nameEn : emp.nameAr}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {can('identity') && (
                  <>
                    {t('رقم الهوية / الإقامة', 'National ID / iqama')}: <span dir="ltr">{emp.iqamaNumber || '—'}</span>
                    <WarningBadge issue={checkNationalId(emp.iqamaNumber)} lang={lang} /> ·{' '}
                  </>
                )}
                {branchName(emp.branchId)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge value={emp.status || 'active'} />
              {isAdmin && (
                <Button variant="outline" size="icon-sm" onClick={() => openForm('employees', emp)} aria-label={t('تعديل الموظف', 'Edit employee')}>
                  <Pencil />
                </Button>
              )}
            </div>
          </div>
        </div>

        <Tabs value={profileTab} onValueChange={setProfileTab} className="px-5 py-4">
          <TabsList className="mb-5 h-auto w-full flex-wrap justify-start gap-1">
            {tabs.map(([key, ar, en]) => (
              <TabsTrigger key={key} value={key} className="px-2.5 text-xs">
                {t(ar, en)}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2">
              {stat(t('تاريخ الالتحاق', 'Joining date'), fmtDate(emp.joinDate), tenure ? t('مدة الخدمة', 'Tenure') + ': ' + tenure : t('أضف تاريخ الالتحاق', 'Add the joining date'))}
              {stat(t('السن', 'Age'), empAge == null ? '—' : `${empAge} ${t('سنة', 'yrs')}`, emp.dateOfBirth ? fmtDate(emp.dateOfBirth) : t('أضف تاريخ الميلاد', 'Add the date of birth'))}
              {stat(t('الفرع', 'Branch'), branchName(emp.branchId), emp.jobTitle || t('بدون مسمى وظيفي', 'No job title'))}
              {stat(t('الحالة', 'Status'), labelStatus(emp.status || 'active'), emp.workerStatus ? labelStatus(emp.workerStatus) : nationalityLabel(emp.nationality, lang))}
            </div>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{t('المعلومات الأساسية', 'Basic information')}</CardTitle>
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
                    {t('رصيد الإجازة السنوية', 'Annual leave balance')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-6">
                    <div>
                      <p className="text-xs text-muted-foreground">{t('المتاح', 'Available')}</p>
                      <p className="text-xl font-semibold tabular-nums">{Number(emp.leaveBalance.availableDays ?? emp.leaveBalance).toFixed(2)} <span className="text-xs font-normal text-muted-foreground">{t('يوم', 'days')}</span></p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{t('مستخدم', 'Used')}</p>
                      <p className="text-xl font-semibold tabular-nums">{Number(emp.leaveBalance.usedDays || 0).toFixed(2)} <span className="text-xs font-normal text-muted-foreground">{t('يوم', 'days')}</span></p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {emp.leaveBalance.accrualStartDate
                      ? (
                          <>
                            {emp.leaveBalance.accrualStartBasis === 'contract'
                              ? t('يبدأ الاحتساب من العقد بتاريخ', 'Accrual starts from the contract dated')
                              : t('يبدأ الاحتساب من تاريخ المباشرة', 'Accrual starts from the joining date')}{' '}
                            <bdi>{fmtDate(emp.leaveBalance.accrualStartDate)}</bdi> · {t('1.75 يوم لكل شهر مكتمل حتى خمس سنوات، ثم 2.5 يوم لكل شهر مكتمل.', '1.75 days per completed month for the first five years, then 2.5 days per completed month.')}
                          </>
                        )
                      : t('أضف تاريخ العقد أو المباشرة لحساب رصيد الإجازة.', 'Add a contract or joining date to calculate leave balance.')}
                  </p>
                </CardContent>
              </Card>
            )}

            {emp.notes && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{t('ملاحظات', 'Notes')}</CardTitle>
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
                    <p className="text-sm font-medium">{t('نسخة محفوظة', 'Saved version')} {entry.version || ''}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{entry.data?.reason || entry.reason || t('بيانات الموظف كما كانت وقت الحفظ', 'Employee details at the time of saving')}</p>
                    {can('salary') && entry.data?.basicSalaryHalala != null && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t('راتب أساسي', 'Basic salary')}: {money(entry.data.basicSalaryHalala)} · {t('ساري من', 'Effective from')}: {fmtDate(entry.data.effectiveDate || entry.data.joinDate)}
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
                  <p className="font-medium">{t('تاريخ محفوظ في سجل النشاط', 'History is kept in the audit trail')}</p>
                  <p className="text-sm text-muted-foreground">{t('راجع سجل النشاط للتعديلات الموثّقة.', 'See the audit trail for recorded changes.')}</p>
                </CardContent>
              </Card>
            )}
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
                  <p className="font-medium">{t('لا توجد نماذج صادرة', 'No issued forms')}</p>
                  <p className="text-sm text-muted-foreground">{t('ستظهر النماذج الصادرة لهذا الموظف هنا.', 'Issued forms for this employee will appear here.')}</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {recordTabs.map((key) => (
            <TabsContent key={key} value={key} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{t(configs[key]?.ar || '', configs[key]?.en || '')}</h3>
                {isAdmin && (
                  <div className="flex gap-1.5">
                    {key === 'leave' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => { setDialog({ kind: 'leave-opening', record: emp }); setForm({ asOf: dateToday(), days: '0', reference: '', reason: '' }); }}
                      >
                        {t('رصيد افتتاحي', 'Opening balance')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => {
                        if (key === 'leave') { openVacationForm(emp.id); return; }
                        openForm(key);
                        setForm((current: any) => ({ ...current, employeeId: emp.id }));
                      }}
                    >
                      <Plus /> {t('إضافة سجل', 'Add record')}
                    </Button>
                  </div>
                )}
              </div>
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
