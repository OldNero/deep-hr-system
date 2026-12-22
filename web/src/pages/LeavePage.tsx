import {type Translator} from '../i18n';
import React from 'react';
import { CalendarCheck2, CalendarDays, Clock3, Users } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

type Row = Record<string, any>;

type Props = {
  employees: Row[];
  scoped: (collection: string) => Row[];
  t: Translator;
  lang: string;
  name: (employee: Row) => string;
  dateToday: () => string;
  openForm: (collection: string) => void;
  ResourceTable: (props: { collection: string }) => React.ReactNode;
  PageHeading: React.ComponentType<any>;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function LeavePage(props: Props) {
  const { employees, scoped, t, lang, name, dateToday, openForm, ResourceTable, PageHeading } = props;
  const records = scoped('leave');
  const today = dateToday();
  const pending = records.filter((row) => row.status === 'pending').length;
  const approved = records.filter((row) => row.status === 'approved').length;
  const onLeave = records.filter((row) => row.status === 'approved' && String(row.startDate || '') <= today && String(row.endDate || '') >= today).length;
  const totalDays = records.reduce((sum, row) => sum + (Number(row.days) || 0), 0);
  const balances = employees
    .filter((employee) => employee.status !== 'archived' && employee.leaveBalance)
    .sort((a, b) => Number(b.leaveBalance.availableDays || 0) - Number(a.leaveBalance.availableDays || 0));

  const stat = (label: string, value: React.ReactNode, foot: string, icon: React.ReactNode) => (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{foot}</p>
        </div>
        <span className="rounded-lg bg-muted p-2 text-muted-foreground">{icon}</span>
      </CardContent>
    </Card>
  );

  return (
    <>
      <PageHeading
        title={t('leave-2')}
        description={t('clear-requests-live-balances-and-a-preserved-leave')}
        action={() => openForm('leave')}
        actionLabel={t('add-leave')}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stat(t('pending-requests'), pending, t('awaiting-a-decision'), <Clock3 className="size-4" />)}
        {stat(t('approved'), approved, t('in-the-current-record'), <CalendarCheck2 className="size-4" />)}
        {stat(t('on-leave-today'), onLeave, today, <CalendarDays className="size-4" />)}
        {stat(t('total-days'), totalDays, t('across-the-shown-requests'), <Users className="size-4" />)}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t('only-approved-annual-leave-deducts-from-the-balance')}
        </p>
      </div>

      {ResourceTable({ collection: "leave" })}

      {balances.length > 0 && (
        <Card className="mt-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('annual-leave-balances')}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {t('available-balance-after-approved-annual-leave')}
            </p>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {balances.map((employee) => {
              const available = Number(employee.leaveBalance.availableDays || 0);
              const used = Number(employee.leaveBalance.usedDays || 0);
              const total = Math.max(available + used, 1);
              return (
                <div key={employee.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium">{name(employee)}</p>
                    <p className="text-sm tabular-nums">
                      {available.toFixed(2)} <span className="text-xs text-muted-foreground">{t('days-3')}</span>
                    </p>
                  </div>
                  <Progress className="mt-2 h-1.5" value={Math.min(100, Math.round((used / total) * 100))} />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {t('used')}: {used.toFixed(2)} · {t('available-2')}: {available.toFixed(2)}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        {lang === 'ar' ? 'تُحدّث الأرصدة عند اعتماد الإجازة السنوية أو إلغائها.' : 'Balances update when annual leave is approved or cancelled.'}
      </p>
    </>
  );
}
