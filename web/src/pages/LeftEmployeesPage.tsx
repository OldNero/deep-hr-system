import {type Translator} from '../i18n';
import React, {useMemo, useState} from 'react';
import {Eye, Search, UserX} from 'lucide-react';
import {PageHeader} from '@/components/page-header';
import {Avatar, AvatarFallback} from '@/components/ui/avatar';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Card, CardContent} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table';

type Row = Record<string, any>;
type Props = {
  data: any;
  branch: string;
  lang: 'ar' | 'en';
  t: Translator;
  fmtDate: (value: any) => string;
  name: (employee: any) => string;
  initials: (value: string) => string;
  branchName: (id: any) => string;
  setProfile: (employee: any) => void;
  setProfileTab: (tab: string) => void;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function LeftEmployeesPage({data, branch, lang, t, fmtDate, name, initials, branchName, setProfile, setProfileTab}: Props) {
  const [search, setSearch] = useState('');
  const jobs = useMemo(() => new Map<string, any>(safeRows(data.jobs).map((job: Row) => [job.id, job])), [data.jobs]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return safeRows(data.employees)
      .filter((employee) => employee.status !== 'archived' && (employee.status === 'ended' || employee.workerStatus === 'ended'))
      .filter((employee) => branch === 'all' || employee.branchId === branch)
      .filter((employee) => {
        if (!term) return true;
        const job = jobs.get(employee.jobTitleId);
        return [name(employee), employee.nameAr, employee.nameEn, employee.iqamaNumber, employee.leftReason, employee.reason, job?.nameAr, job?.nameEn]
          .filter(Boolean).join(' ').toLowerCase().includes(term);
      });
  }, [data.employees, data.jobs, branch, search, jobs, name]);

  const openProfile = (employee: Row) => {
    setProfile(employee);
    setProfileTab('overview');
  };

  return (
    <div>
      <PageHeader title={t('left-the-company')} description={t('former-employees-description')} />
      <div className="relative mb-4 max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="ps-9"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('search-employees')}
          aria-label={t('search-employees')}
        />
      </div>
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {!rows.length ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UserX className="size-6" />
              </span>
              <div>
                <p className="font-medium">{search ? t('no-matching-results') : t('no-former-employees')}</p>
                {search && <p className="mt-1 text-sm text-muted-foreground">{t('try-another-search-or-update-the-filters')}</p>}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-56">{t('employee')}</TableHead>
                    <TableHead>{t('branch')}</TableHead>
                    <TableHead>{t('job-title-2')}</TableHead>
                    <TableHead>{t('field.endDate.end-date')}</TableHead>
                    <TableHead>{t('reason')}</TableHead>
                    <TableHead className="w-24 text-end">{t('actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((employee) => {
                    const job = jobs.get(employee.jobTitleId);
                    return (
                      <TableRow key={employee.id}>
                        <TableCell>
                          <button type="button" className="flex items-center gap-3 text-start" onClick={() => openProfile(employee)}>
                            <Avatar className="size-9">
                              <AvatarFallback className="text-xs">{initials(name(employee))}</AvatarFallback>
                            </Avatar>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate font-medium">{name(employee) || '—'}</span>
                                <Badge variant="outline" className="h-5 px-1.5 text-[10px]">{t('left-the-company')}</Badge>
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{employee.phone || employee.email || '—'}</span>
                            </span>
                          </button>
                        </TableCell>
                        <TableCell>{branchName(employee.branchId) || '—'}</TableCell>
                        <TableCell>{(lang === 'ar' ? job?.nameAr : job?.nameEn || job?.nameAr) || '—'}</TableCell>
                        <TableCell className="tabular-nums">{fmtDate(employee.endDate)}</TableCell>
                        <TableCell>{employee.leftReason || employee.reason || '—'}</TableCell>
                        <TableCell className="text-end">
                          <Button variant="ghost" size="icon-sm" aria-label={t('employee-profile')} onClick={() => openProfile(employee)}>
                            <Eye />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">{t('employees-3', [rows.length])}</div>
      </Card>
    </div>
  );
}
