import React, { useMemo, useState } from 'react';
import { Download, Filter, Pencil, Plus, Printer, Search, ShieldCheck, Trash2, Users } from 'lucide-react';
import { PageHeading } from '@/components/page-heading';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Props = {
  data: any;
  employees: any[];
  branch: string;
  lang: 'ar' | 'en';
  t: (ar: string, en: string) => string;
  money: (value: any) => string;
  fmtDate: (value: any) => string;
  name: (employee: any) => string;
  initials: (value: any) => string;
  branchName: (id: any) => string;
  hasNewBadge: (employee: any) => boolean;
  hasSupervisorBadge: (employee: any) => boolean;
  isUnderSponsorship: (employee: any) => boolean;
  gapDefinitions: any[];
  matchesGap: (employee: any, gap: string) => boolean;
  gap: string;
  setGap: (gap: string) => void;
  setProfile: (employee: any) => void;
  setProfileTab: (tab: string) => void;
  openForm: (collection: string, record?: any) => void;
  setDialog: (dialog: any) => void;
  setPage: (page: string) => void;
  can: (permission: string) => boolean;
};

const PAGE_SIZE = 12;

export function EmployeesPage({
  data, employees, branch, lang, t, money, fmtDate, name, initials, branchName,
  hasNewBadge, hasSupervisorBadge, isUnderSponsorship, gapDefinitions, matchesGap,
  gap, setGap, setProfile, setProfileTab, openForm, setDialog, setPage, can,
}: Props) {
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'all' | 'active' | 'pending'>('all');
  const [sponsorship, setSponsorship] = useState<'all' | 'under' | 'not'>('all');
  const [currentPage, setCurrentPage] = useState(1);

  const jobs = useMemo(() => new Map<string, any>((data.jobs || []).map((job: any) => [job.id, job])), [data.jobs]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return employees.filter((employee) => {
      if (view === 'active' && employee.status !== 'active') return false;
      if (view === 'pending' && !['pending', 'draft', 'reported'].includes(employee.status)) return false;
      if (sponsorship === 'under' && !isUnderSponsorship(employee)) return false;
      if (sponsorship === 'not' && isUnderSponsorship(employee)) return false;
      if (gap && !matchesGap(employee, gap)) return false;
      if (!term) return true;
      const haystack = [
        name(employee), employee.nameAr, employee.nameEn, employee.iqamaNumber,
        employee.phone, employee.email, employee.nationality,
        jobs.get(employee.jobTitleId)?.nameAr, jobs.get(employee.jobTitleId)?.nameEn,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(term);
    });
  }, [employees, view, sponsorship, gap, search, isUnderSponsorship, matchesGap, name, jobs]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(currentPage, pageCount);
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const activeGap = gapDefinitions.find((definition) => definition.key === gap);

  const statusLabel = (value: string) => {
    const labels: Record<string, [string, string]> = {
      active: ['على رأس العمل', 'Active'],
      pending: ['قيد المراجعة', 'Pending'],
      vacation: ['في إجازة', 'On leave'],
      suspended: ['موقوف', 'Suspended'],
      ended: ['منتهي', 'Ended'],
      draft: ['مسودة', 'Draft'],
      reported: ['مُبلّغ', 'Reported'],
    };
    const label = labels[value] || [value || '—', value || '—'];
    return t(label[0], label[1]);
  };

  return (
    <div>
      <PageHeading
        title={t('الموظفون', 'Employees')}
        description={t('بيانات الموظفين والهوية والإقامة والتعاقد.', 'Employee records, identity and contract details.')}
        action={can('employees') ? () => setPage('templates') : undefined}
        actionLabel={t('إضافة موظف', 'Add employee')}
        isAdmin={can('employees')}
        t={t}
      />

      <Card className="overflow-hidden">
        <CardHeader className="gap-3 border-b border-border">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-60 flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="ps-9"
                value={search}
                onChange={(event) => { setSearch(event.target.value); setCurrentPage(1); }}
                placeholder={t('ابحث بالاسم، رقم الهوية / الإقامة، الجوال...', 'Search name, ID/Iqama number, mobile…')}
                aria-label={t('بحث في الموظفين', 'Search employees')}
              />
            </div>

            <Select value={view} onValueChange={(value: any) => { setView(value); setCurrentPage(1); }}>
              <SelectTrigger className="w-36" aria-label={t('حالة الموظف', 'Employee status')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('الكل', 'All')}</SelectItem>
                <SelectItem value="active">{t('على رأس العمل', 'Active')}</SelectItem>
                <SelectItem value="pending">{t('قيد المتابعة', 'Pending')}</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sponsorship} onValueChange={(value: any) => { setSponsorship(value); setCurrentPage(1); }}>
              <SelectTrigger className="w-40" aria-label={t('الكفالة', 'Sponsorship')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('كل الكفالات', 'All sponsorship')}</SelectItem>
                <SelectItem value="under">{t('تحت كفالة الشركة', 'Company sponsorship')}</SelectItem>
                <SelectItem value="not">{t('ليست تحت الكفالة', 'Not company sponsored')}</SelectItem>
              </SelectContent>
            </Select>

            <Select value={gap || 'none'} onValueChange={(value) => { setGap(value === 'none' ? '' : value); setCurrentPage(1); }}>
              <SelectTrigger className="w-44" aria-label={t('مرشّح النواقص', 'Missing-data filter')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('بدون مرشّح نواقص', 'No missing-data filter')}</SelectItem>
                {gapDefinitions.map((definition) => (
                  <SelectItem key={definition.key} value={definition.key}>
                    {lang === 'ar' ? definition.ar : definition.en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="ms-auto flex items-center gap-1.5">
              {can('reports') && can('print') && (
                <Button variant="outline" size="sm" asChild>
                  <a
                    target="_blank"
                    href={`/api/reports/employees.html?branch=${encodeURIComponent(branch)}&lang=${lang}&search=${encodeURIComponent(search)}&sponsorship=${sponsorship === 'under' ? 'under' : sponsorship === 'not' ? 'not' : ''}`}
                  >
                    <Printer /> {t('طباعة', 'Print')}
                  </a>
                </Button>
              )}
              {can('reports') && can('exports') && (
                <Button variant="outline" size="sm" asChild>
                  <a href={`/api/reports/employees.csv?branch=${encodeURIComponent(branch)}&lang=${lang}&search=${encodeURIComponent(search)}&sponsorship=${sponsorship === 'under' ? 'under' : sponsorship === 'not' ? 'not' : ''}`}>
                    <Download /> {t('تصدير', 'Export')}
                  </a>
                </Button>
              )}
              {can('employees') && (
                <Button size="sm" onClick={() => openForm('employees')}>
                  <Plus /> {t('إضافة موظف', 'Add employee')}
                </Button>
              )}
            </div>
          </div>

          {activeGap && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
              <Filter className="size-4 text-muted-foreground" />
              <span>{t('مرشّح النواقص', 'Missing-data filter')}: {lang === 'ar' ? activeGap.ar : activeGap.en}</span>
              <Button variant="link" size="sm" className="h-auto px-1" onClick={() => setGap('')}>
                {t('مسح المرشح', 'Clear filter')}
              </Button>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {!visible.length ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Users className="size-6" />
              </span>
              <div>
                <p className="font-medium">{search ? t('لا توجد نتائج مطابقة', 'No matching results') : t('لا يوجد موظفون حتى الآن', 'No employees yet')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {search ? t('جرّب كلمات أخرى أو غيّر المرشحات.', 'Try another search or update the filters.') : t('أضف أول موظف من نموذج مباشرة موظف جديد.', 'Add the first employee from the New Employee form.')}
                </p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-56">{t('الموظف', 'Employee')}</TableHead>
                    <TableHead>{t('رقم الهوية / الإقامة', 'ID / Iqama')}</TableHead>
                    <TableHead>{t('الفرع', 'Branch')}</TableHead>
                    <TableHead>{t('المسمى الوظيفي', 'Job title')}</TableHead>
                    <TableHead>{t('الجنسية', 'Nationality')}</TableHead>
                    <TableHead>{t('المباشرة', 'Start date')}</TableHead>
                    <TableHead>{t('الراتب', 'Salary')}</TableHead>
                    <TableHead>{t('انتهاء الإقامة', 'Iqama expiry')}</TableHead>
                    <TableHead>{t('الحالة', 'Status')}</TableHead>
                    <TableHead className="w-24 text-end">{t('إجراءات', 'Actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((employee) => {
                    const job = jobs.get(employee.jobTitleId);
                    return (
                      <TableRow key={employee.id}>
                        <TableCell>
                          <button
                            type="button"
                            className="flex items-center gap-3 text-start"
                            onClick={() => { setProfile(employee); setProfileTab('overview'); }}
                          >
                            <Avatar className="size-9">
                              <AvatarFallback className="text-xs">{initials(name(employee))}</AvatarFallback>
                            </Avatar>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate font-medium">{name(employee) || '—'}</span>
                                {hasNewBadge(employee) && <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{t('جديد', 'New')}</Badge>}
                                {hasSupervisorBadge(employee) && <Badge variant="outline" className="h-5 px-1.5 text-[10px]">{t('مشرف فرع', 'Supervisor')}</Badge>}
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                {employee.phone || employee.email || '—'}
                              </span>
                            </span>
                          </button>
                        </TableCell>
                        <TableCell className="tabular-nums" dir="ltr">{employee.iqamaNumber || '—'}</TableCell>
                        <TableCell>{branchName(employee.branchId) || '—'}</TableCell>
                        <TableCell>{(lang === 'ar' ? job?.nameAr : job?.nameEn || job?.nameAr) || '—'}</TableCell>
                        <TableCell>{employee.nationality || '—'}</TableCell>
                        <TableCell className="tabular-nums">{fmtDate(employee.joinDate)}</TableCell>
                        <TableCell className="tabular-nums">{money(employee.totalSalaryHalala)}</TableCell>
                        <TableCell className="tabular-nums">{fmtDate(employee.iqamaExpiry)}</TableCell>
                        <TableCell>
                          <Badge variant={employee.workerStatus === 'active' || !employee.workerStatus ? 'secondary' : 'outline'}>
                            {statusLabel(employee.workerStatus || employee.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon-sm" aria-label={t('تعديل', 'Edit')} onClick={() => openForm('employees', employee)}>
                              <Pencil />
                            </Button>
                            {can('trash') && (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-destructive"
                                aria-label={t('نقل إلى سلة المحذوفات', 'Move to recycle bin')}
                                onClick={() => setDialog({ kind: 'trash-move', collection: 'employees', record: employee })}
                              >
                                <Trash2 />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
          <span>{t(`${rows.length} موظف`, `${rows.length} employees`)}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setCurrentPage((value) => Math.max(1, value - 1))}>
              {t('السابق', 'Previous')}
            </Button>
            <span className="tabular-nums">{page} / {pageCount}</span>
            <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setCurrentPage((value) => Math.min(pageCount, value + 1))}>
              {t('التالي', 'Next')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
