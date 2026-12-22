import {type Translator} from '../i18n';
import {nationalityLabel} from '../nationalities';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Filter, Pencil, Plus, Printer, Search, ShieldCheck, Trash2, UserX, Users } from 'lucide-react';
import { PageHeader, PageToolbar } from '@/components/page-header';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SavedViewsControl } from '@/components/resource-table/saved-views';

type Props = {
  data: any;
  employees: any[];
  branch: string;
  isAdmin: boolean;
  openOffboarding: (employee: any) => void;
  lang: 'ar' | 'en';
  t: Translator;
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
  views: any[];
  activeView: string;
  appliedView: any;
  onSaveView: (snapshot?: any) => void;
  onApplyView: (view: any) => void;
  onDeleteView: () => void;
};

const PAGE_SIZE = 12;

export function EmployeesPage({
  data, employees, branch, isAdmin, openOffboarding, lang, t, money, fmtDate, name, initials, branchName,
  hasNewBadge, hasSupervisorBadge, isUnderSponsorship, gapDefinitions, matchesGap,
  gap, setGap, setProfile, setProfileTab, openForm, setDialog, setPage, can,
  views, activeView, appliedView, onSaveView, onApplyView, onDeleteView,
}: Props) {
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'all' | 'active' | 'pending'>('all');
  const [sponsorship, setSponsorship] = useState<'all' | 'under' | 'not'>('all');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!appliedView) return;
    const value = appliedView.data || {};
    setSearch(value.search || '');
    setView(value.status === 'pending' || value.status === 'active' ? value.status : 'all');
    setSponsorship(value.sponsorship === 'under' || value.sponsorship === 'not' ? value.sponsorship : 'all');
    setCurrentPage(1);
    // Only re-apply when a different saved view is chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedView?.id]);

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
      <PageHeader
        title={t('employees')}
        description={t('employee-records-identity-and-contract-details')}
        actions={<>
          {can('reports') && can('print') && (
            <Button variant="outline" asChild>
              <a
                target="_blank"
                href={`/api/reports/employees.html?branch=${encodeURIComponent(branch)}&lang=${lang}&search=${encodeURIComponent(search)}&sponsorship=${sponsorship === 'under' ? 'under' : sponsorship === 'not' ? 'not' : ''}`}
              >
                <Printer /> {t('print')}
              </a>
            </Button>
          )}
          {can('reports') && can('exports') && (
            <Button variant="outline" asChild>
              <a href={`/api/reports/employees.csv?branch=${encodeURIComponent(branch)}&lang=${lang}&search=${encodeURIComponent(search)}&sponsorship=${sponsorship === 'under' ? 'under' : sponsorship === 'not' ? 'not' : ''}`}>
                <Download /> {t('export')}
              </a>
            </Button>
          )}
          {can('employees') && (
            <Button onClick={() => openForm('employees')}>
              <Plus /> {t('add-employee')}
            </Button>
          )}
        </>}
      />

      <PageToolbar>
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="ps-9"
            value={search}
            onChange={(event) => { setSearch(event.target.value); setCurrentPage(1); }}
            placeholder={t('search-name-id-iqama-number-mobile')}
            aria-label={t('search-employees')}
          />
        </div>

        <Select value={view} onValueChange={(value: any) => { setView(value); setCurrentPage(1); }}>
          <SelectTrigger className="w-36" aria-label={t('employee-status')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('all')}</SelectItem>
            <SelectItem value="active">{t('active-2')}</SelectItem>
            <SelectItem value="pending">{t('pending-3')}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={sponsorship} onValueChange={(value: any) => { setSponsorship(value); setCurrentPage(1); }}>
          <SelectTrigger className="w-40" aria-label={t('sponsorship')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('all-sponsorship')}</SelectItem>
            <SelectItem value="under">{t('company-sponsorship')}</SelectItem>
            <SelectItem value="not">{t('not-company-sponsored')}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={gap || 'none'} onValueChange={(value) => { setGap(value === 'none' ? '' : value); setCurrentPage(1); }}>
          <SelectTrigger className="w-44" aria-label={t('missing-data-filter')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('no-missing-data-filter')}</SelectItem>
            {gapDefinitions.map((definition) => (
              <SelectItem key={definition.key} value={definition.key}>
                {t(definition.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <SavedViewsControl
          views={views}
          collection="employees"
          activeView={activeView}
          onSave={() => onSaveView({ search, status: view, sponsorship, branch, gap })}
          onApply={onApplyView}
          onDelete={onDeleteView}
          t={t}
        />

        {activeGap && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
            <Filter className="size-4 text-muted-foreground" />
            <span>{t('missing-data-filter')}: {t(activeGap.labelKey)}</span>
            <Button variant="link" size="sm" className="h-auto px-1" onClick={() => setGap('')}>
              {t('clear-filter')}
            </Button>
          </div>
        )}
      </PageToolbar>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {!visible.length ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Users className="size-6" />
              </span>
              <div>
                <p className="font-medium">{search ? t('no-matching-results') : t('no-employees-yet')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {search ? t('try-another-search-or-update-the-filters') : t('add-the-first-employee-from-the-new-employee-form')}
                </p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-56">{t('employee')}</TableHead>
                    <TableHead>{t('id-iqama')}</TableHead>
                    <TableHead>{t('branch')}</TableHead>
                    <TableHead>{t('job-title-2')}</TableHead>
                    <TableHead>{t('nationality')}</TableHead>
                    <TableHead>{t('start-date')}</TableHead>
                    <TableHead>{t('salary')}</TableHead>
                    <TableHead>{t('iqama-expiry')}</TableHead>
                    <TableHead>{t('status')}</TableHead>
                    <TableHead className="w-24 text-end">{t('actions')}</TableHead>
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
                                {hasNewBadge(employee) && <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{t('new')}</Badge>}
                                {hasSupervisorBadge(employee) && <Badge variant="outline" className="h-5 px-1.5 text-[10px]">{t('supervisor')}</Badge>}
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
                        <TableCell>{nationalityLabel(employee.nationality, lang) || '—'}</TableCell>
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
                            <Button variant="ghost" size="icon-sm" aria-label={t('edit')} onClick={() => openForm('employees', employee)}>
                              <Pencil />
                            </Button>
                            {isAdmin && employee.workerStatus !== 'ended' && employee.status !== 'archived' && (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('mark-as-left')}
                                title={t('mark-as-left')}
                                onClick={() => openOffboarding(employee)}
                              >
                                <UserX />
                              </Button>
                            )}
                            {can('trash') && (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-destructive"
                                aria-label={t('move-to-recycle-bin')}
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
          <span>{t('employees-3', [rows.length])}</span>
          <div className="flex items-center gap-2">
            <span className="tabular-nums" dir="ltr">{page} / {pageCount}</span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="icon-sm" aria-label={t('previous')} disabled={page <= 1} onClick={() => setCurrentPage((value) => Math.max(1, value - 1))}>
                <ChevronRight className="rtl:rotate-180" />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label={t('next')} disabled={page >= pageCount} onClick={() => setCurrentPage((value) => Math.min(pageCount, value + 1))}>
                <ChevronLeft className="rtl:rotate-180" />
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
