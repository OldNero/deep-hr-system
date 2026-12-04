import React, { useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type Row = Record<string, any>;

type Props = {
  data: Row;
  payrollStartDay: number;
  busy: boolean;
  run: (task: () => Promise<any>, success?: string) => Promise<any>;
  api: (path: string, options?: RequestInit) => Promise<any>;
  refresh: () => Promise<any>;
  currentPayrollPeriod: (day: number) => string;
  payrollBounds: (period: string, day: number) => Row;
  openForm: (collection: string, record?: Row) => void;
  setPage: (page: string) => void;
  setTab: (tab: string) => void;
  setSearch: (search: string) => void;
  branchName: (id: string) => string;
  money: (value: number) => string;
  t: (ar: string, en: string) => string;
  StatusBadge: React.ComponentType<{ value: string }>;
};

export function PayrollSettings({
  data,
  payrollStartDay,
  busy,
  run,
  api,
  refresh,
  currentPayrollPeriod,
  payrollBounds,
  openForm,
  setPage,
  setTab,
  setSearch,
  branchName,
  money,
  t,
  StatusBadge,
}: Props) {
  const [cycleDay, setCycleDay] = useState(String(payrollStartDay));
  const overtimeEnabled = data.payrollRules?.overtime === true;
  const draftDay = Math.min(28, Math.max(1, Math.round(Number(cycleDay)) || 1));
  const draftPeriod = currentPayrollPeriod(draftDay);
  const example = payrollBounds(draftPeriod, draftDay);
  const periods = [...(data.payroll || [])].sort((a: Row, b: Row) =>
    String(b.period || '').localeCompare(String(a.period || '')),
  );
  const canChange = (row: Row) => ['draft', 'calculated', 'validated'].includes(String(row.status || 'draft'));

  const saveCycle = () =>
    run(async () => {
      const nextDay = Math.min(28, Math.max(1, Math.round(Number(cycleDay)) || 1));
      await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ payrollRules: { periodStartDay: nextDay } }),
      });
      setCycleDay(String(nextDay));
      await refresh();
    }, t('تم تحديث دورة الرواتب', 'Payroll cycle updated'));

  const saveOvertime = (checked: boolean) =>
    run(
      async () => {
        await api('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({ payrollRules: { overtime: checked } }),
        });
        await refresh();
      },
      t('تم تحديث احتساب الرواتب', 'Payroll calculation updated'),
    );

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('دورة الرواتب', 'Payroll cycle')}</CardTitle>
          <CardDescription>
            {t(
              'حدّد اليوم الذي تبدأ فيه فترة الرواتب، وتُسمّى الفترة باسم الشهر الذي تنتهي فيه.',
              'Choose the day a payroll period starts. Each period carries the name of the month it closes in.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="payroll-start-day">{t('تبدأ الفترة في اليوم', 'Period starts on day')}</Label>
              <Input
                id="payroll-start-day"
                type="number"
                min="1"
                max="28"
                value={cycleDay}
                onChange={(event) => setCycleDay(event.target.value)}
                className="w-full sm:w-40"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="payroll-current-period">{t('الفترة الحالية', 'Current period')}</Label>
              <Input
                id="payroll-current-period"
                value={`${draftPeriod} · ${example.start} → ${example.end}`}
                dir="ltr"
                disabled
              />
            </div>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {t(
              'مثال: من 21 أكتوبر إلى 20 نوفمبر تُسمّى رواتب نوفمبر.',
              'For example, 21 October through 20 November is the November payroll.',
            )}
          </p>
        </CardContent>
        <CardFooter className="justify-end border-t">
          <Button disabled={busy || Number(cycleDay) === payrollStartDay} onClick={saveCycle}>
            <Save className="size-4" />
            {t('حفظ الدورة', 'Save cycle')}
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('احتساب الرواتب', 'Payroll calculation')}</CardTitle>
          <CardDescription>{t('اختر ما يدخل في حساب أجر الفترة.', 'Choose what the payroll calculation includes.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
            <Label htmlFor="payroll-overtime" className="text-sm font-normal">
              {t('احتساب ساعات العمل الإضافي', 'Pay overtime')}
            </Label>
            <Switch
              id="payroll-overtime"
              checked={overtimeEnabled}
              disabled={busy}
              onCheckedChange={saveOvertime}
            />
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {t(
              'عند الإيقاف (وهو الافتراضي) تُسجَّل دقائق العمل الزائدة في السجل ولا تُضاف إلى الأجر.',
              'When off (the default), minutes worked beyond the schedule stay on the record but are not paid as additions.',
            )}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>{t('فترات الرواتب', 'Payroll periods')}</CardTitle>
              <CardDescription>
                {t(
                  'أضف فترة رواتب لشهر جديد أو غيّر فترة لم تُعتمد بعد.',
                  'Add a payroll period for a new month, or change a period that has not been approved yet.',
                )}
              </CardDescription>
            </div>
            <Button size="sm" disabled={busy} onClick={() => openForm('payroll')}>
              <Plus className="size-4" />
              {t('إضافة فترة', 'Add period')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('شهر الرواتب', 'Payroll month')}</TableHead>
                <TableHead>{t('الفرع', 'Branch')}</TableHead>
                <TableHead>{t('صافي تقديري', 'Estimated net')}</TableHead>
                <TableHead>{t('الحالة', 'Status')}</TableHead>
                <TableHead>{t('إجراءات', 'Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {periods.length ? (
                periods.map((row: Row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <strong dir="ltr">{String(row.period || '—')}</strong>
                    </TableCell>
                    <TableCell>{row.branchId ? branchName(row.branchId) : t('جميع الفروع', 'All branches')}</TableCell>
                    <TableCell>{money(row.totals?.netHalala || 0)}</TableCell>
                    <TableCell>
                      <StatusBadge value={String(row.status || 'draft')} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!canChange(row)}
                          title={canChange(row) ? '' : t('لا يمكن التغيير بعد اعتماد الفترة.', 'The period can no longer be changed after approval.')}
                          onClick={() => openForm('payroll', row)}
                        >
                          {t('تغيير', 'Change')}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setPage('finance');
                            setTab('payroll');
                            setSearch('');
                          }}
                        >
                          {t('فتح المسير', 'Open payroll')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                    {t('لا توجد فترات رواتب بعد. أضف الفترة الأولى.', 'No payroll periods yet. Add the first one.')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="border-t">
          <p className="text-xs text-muted-foreground">
            {t(
              'الاحتساب والاعتماد والإقفال تُنفَّذ من مسار الرواتب.',
              'Calculation, approval and locking are performed from the payroll run.',
            )}
          </p>
        </CardFooter>
      </Card>
    </>
  );
}
