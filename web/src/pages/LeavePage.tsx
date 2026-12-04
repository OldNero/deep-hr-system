import React from 'react';
import { CalendarCheck2, CalendarDays, Clock3, Users } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

type Row = Record<string, any>;

type Props = {
  employees: Row[];
  scoped: (collection: string) => Row[];
  t: (ar: string, en: string) => string;
  lang: string;
  name: (employee: Row) => string;
  dateToday: () => string;
  openForm: (collection: string) => void;
  ResourceTable: React.ComponentType<{ collection: string }>;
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
        title={t('الإجازات', 'Leave')}
        description={t('طلبات واضحة، أرصدة محدّثة، وسجل إجازات محفوظ.', 'Clear requests, live balances and a preserved leave record.')}
        action={() => openForm('leave')}
        actionLabel={t('إضافة إجازة', 'Add leave')}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stat(t('طلبات قيد المراجعة', 'Pending requests'), pending, t('بانتظار القرار', 'awaiting a decision'), <Clock3 className="size-4" />)}
        {stat(t('إجازات معتمدة', 'Approved'), approved, t('في السجل الحالي', 'in the current record'), <CalendarCheck2 className="size-4" />)}
        {stat(t('على إجازة اليوم', 'On leave today'), onLeave, today, <CalendarDays className="size-4" />)}
        {stat(t('إجمالي الأيام', 'Total days'), totalDays, t('لكل الطلبات المعروضة', 'across the shown requests'), <Users className="size-4" />)}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t('الإجازة السنوية وحدها تُخصم من الرصيد بعد الاعتماد. الطلبات المعلّقة لا تحجز أياماً.', 'Only approved annual leave deducts from the balance. Pending requests do not reserve days.')}
        </p>
      </div>

      <ResourceTable collection="leave" />

      {balances.length > 0 && (
        <Card className="mt-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('أرصدة الإجازة السنوية', 'Annual leave balances')}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {t('الرصيد المتاح بعد خصم الإجازات المعتمدة.', 'Available balance after approved annual leave.')}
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
                      {available.toFixed(2)} <span className="text-xs text-muted-foreground">{t('يوم', 'days')}</span>
                    </p>
                  </div>
                  <Progress className="mt-2 h-1.5" value={Math.min(100, Math.round((used / total) * 100))} />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {t('مستخدم', 'Used')}: {used.toFixed(2)} · {t('متاح', 'Available')}: {available.toFixed(2)}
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
