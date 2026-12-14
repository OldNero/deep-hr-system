import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type Translator } from '../i18n';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { MonthPicker } from '@/components/month-picker';
import { AttendanceViolations } from '@/components/violations/attendance-violations';

type Row = Record<string, any>;

type Props = {
  t: Translator;
  lang: string;
  findEmployee: (id: string) => Row | undefined;
  name: (employee: Row) => string;
  isAdmin: boolean;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
  payrollStartDay: number;
  payrollBounds: (period: string) => { start: string; end: string };
  currentPayrollPeriod: () => string;
};

export function ViolationsPage({
  t,
  lang,
  findEmployee,
  name,
  isAdmin,
  post,
  refresh,
  payrollStartDay,
  payrollBounds,
  currentPayrollPeriod,
}: Props) {
  const [month, setMonth] = useState(currentPayrollPeriod());
  const bounds = payrollBounds(month);

  const move = (delta: number) => {
    const [year, value] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, value - 1 + delta, 1));
    setMonth(date.toISOString().slice(0, 7));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('violations')}
        description={t('late-arrival-early-departure-and-absence-are-mapped-to-the-schedule-repe')}
      />
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={payrollStartDay > 1 ? t('previous-payroll-period') : t('previous-month')}
              onClick={() => move(-1)}
            >
              <ChevronRight />
            </Button>
            <strong className="min-w-44 text-center text-sm">{month}</strong>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={payrollStartDay > 1 ? t('next-payroll-period') : t('next-month')}
              onClick={() => move(1)}
            >
              <ChevronLeft />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setMonth(currentPayrollPeriod())}>
              {payrollStartDay > 1 ? t('current-period') : t('this-month')}
            </Button>
            <MonthPicker
              lang={lang}
              className="w-36"
              ariaLabel={payrollStartDay > 1 ? t('payroll-period-month') : t('month')}
              value={month}
              onChange={(value) => { if (value) setMonth(value); }}
            />
          </div>
          <span className="text-xs text-muted-foreground" dir="ltr">{bounds.start} — {bounds.end}</span>
        </CardContent>
      </Card>
      <AttendanceViolations
        from={bounds.start}
        to={bounds.end}
        t={t as any}
        employeeName={(id: string) => { const employee = findEmployee(id); return employee ? name(employee) : id; }}
        isAdmin={isAdmin}
        post={post}
        refresh={refresh}
      />
    </div>
  );
}
