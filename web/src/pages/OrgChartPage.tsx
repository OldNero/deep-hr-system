import {type Translator} from '../i18n';
import React, {useMemo, useState} from 'react';
import {ChevronDown, ChevronRight, Network, Users} from 'lucide-react';
import {PageHeader} from '@/components/page-header';
import {Avatar, AvatarFallback} from '@/components/ui/avatar';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Card, CardContent} from '@/components/ui/card';

type Row = Record<string, any>;
type Props = {
  data: any;
  branch: string;
  lang: 'ar' | 'en';
  t: Translator;
  name: (employee: any) => string;
  initials: (value: string) => string;
  branchName: (id: any) => string;
  setProfile: (employee: any) => void;
  setProfileTab: (tab: string) => void;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

function OrgNode({employee, depth, ctx}: {employee: Row; depth: number; ctx: any}) {
  const [open, setOpen] = useState(true);
  const {children, jobs, name, initials, branchName, t, setProfile, setProfileTab} = ctx;
  const kids = children.get(employee.id) || [];
  const job = jobs.get(employee.jobTitleId);
  return (
    <div>
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2" style={{marginInlineStart: depth * 28}}>
        {kids.length > 0 ? (
          <Button variant="ghost" size="icon-sm" onClick={() => setOpen(!open)} aria-label={open ? t('collapse') : t('expand')}>
            {open ? <ChevronDown /> : <ChevronRight className="rtl:rotate-180" />}
          </Button>
        ) : (
          <span className="w-8 shrink-0" />
        )}
        <button type="button" className="flex min-w-0 items-center gap-2 text-start" onClick={() => { setProfile(employee); setProfileTab('overview'); }}>
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="text-xs">{initials(name(employee))}</AvatarFallback>
          </Avatar>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{name(employee) || '—'}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {ctx.lang === 'ar' ? job?.nameAr : job?.nameEn || job?.nameAr || ''}{job || employee.branchId ? ' · ' : ''}{branchName(employee.branchId) || ''}
            </span>
          </span>
        </button>
        {kids.length > 0 && <Badge variant="outline" className="ms-auto shrink-0">{t('direct-reports', [kids.length])}</Badge>}
      </div>
      {open && kids.map((kid: Row) => <OrgNode key={kid.id} employee={kid} depth={depth + 1} ctx={ctx} />)}
    </div>
  );
}

export function OrgChartPage({data, branch, lang, t, name, initials, branchName, setProfile, setProfileTab}: Props) {
  const employees = useMemo(
    () => safeRows(data.employees).filter((e) => e.status !== 'archived' && e.status !== 'ended' && e.workerStatus !== 'ended' && (branch === 'all' || e.branchId === branch)),
    [data.employees, branch],
  );
  const byId = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const children = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const e of employees) {
      const key = e.managerId && byId.has(e.managerId) ? e.managerId : '__root';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    for (const list of map.values()) list.sort((a, b) => name(a).localeCompare(name(b)));
    return map;
  }, [employees, byId, name]);
  const jobs = useMemo(() => new Map(safeRows(data.jobs).map((j: Row) => [j.id, j])), [data.jobs]);
  const roots = children.get('__root') || [];
  const ctx = {children, jobs, name, initials, branchName, t, setProfile, setProfileTab, lang};

  return (
    <div>
      <PageHeader title={t('org-chart')} description={t('org-chart-description')} />
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          {!employees.length ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Users className="size-6" />
              </span>
              <p className="font-medium">{t('no-employees-yet')}</p>
            </div>
          ) : roots.length ? (
            <div className="space-y-1">
              {roots.map((e) => <OrgNode key={e.id} employee={e} depth={0} ctx={ctx} />)}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
              <Network className="size-8 text-muted-foreground" />
              <p className="font-medium">{t('no-reporting-lines')}</p>
              <p className="text-sm text-muted-foreground">{t('org-chart-description')}</p>
            </div>
          )}
        </CardContent>
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">{t('employees-3', [employees.length])}</div>
      </Card>
    </div>
  );
}
