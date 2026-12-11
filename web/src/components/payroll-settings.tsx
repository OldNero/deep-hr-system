import {type Translator} from '../i18n';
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
  t: Translator;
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
    }, t('payroll-cycle-updated'));

  const saveOvertime = (checked: boolean) =>
    run(
      async () => {
        await api('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({ payrollRules: { overtime: checked } }),
        });
        await refresh();
      },
      t('payroll-calculation-updated'),
    );

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('payroll-cycle')}</CardTitle>
          <CardDescription>
            {t('choose-the-day-a-payroll-period-starts-each-period')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="payroll-start-day">{t('period-starts-on-day')}</Label>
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
              <Label htmlFor="payroll-current-period">{t('current-period')}</Label>
              <Input
                id="payroll-current-period"
                value={`${draftPeriod} · ${example.start} → ${example.end}`}
                dir="ltr"
                disabled
              />
            </div>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {t('for-example-21-october-through-20-november-is-the')}
          </p>
        </CardContent>
        <CardFooter className="justify-end border-t">
          <Button disabled={busy || Number(cycleDay) === payrollStartDay} onClick={saveCycle}>
            <Save className="size-4" />
            {t('save-cycle')}
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('payroll-calculation')}</CardTitle>
          <CardDescription>{t('choose-what-the-payroll-calculation-includes')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
            <Label htmlFor="payroll-overtime" className="text-sm font-normal">
              {t('pay-overtime')}
            </Label>
            <Switch
              id="payroll-overtime"
              checked={overtimeEnabled}
              disabled={busy}
              onCheckedChange={saveOvertime}
            />
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {t('when-off-the-default-minutes-worked-beyond-the-schedule')}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>{t('payroll-periods')}</CardTitle>
              <CardDescription>
                {t('add-a-payroll-period-for-a-new-month-or-change-a-period')}
              </CardDescription>
            </div>
            <Button size="sm" disabled={busy} onClick={() => openForm('payroll')}>
              <Plus className="size-4" />
              {t('add-period')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('payroll-month')}</TableHead>
                <TableHead>{t('branch')}</TableHead>
                <TableHead>{t('estimated-net')}</TableHead>
                <TableHead>{t('status')}</TableHead>
                <TableHead>{t('actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {periods.length ? (
                periods.map((row: Row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <strong dir="ltr">{String(row.period || '—')}</strong>
                    </TableCell>
                    <TableCell>{row.branchId ? branchName(row.branchId) : t('all-branches')}</TableCell>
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
                          title={canChange(row) ? '' : t('the-period-can-no-longer-be-changed-after-approval')}
                          onClick={() => openForm('payroll', row)}
                        >
                          {t('change')}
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
                          {t('open-payroll')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                    {t('no-payroll-periods-yet-add-the-first-one')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="border-t">
          <p className="text-xs text-muted-foreground">
            {t('calculation-approval-and-locking-are-performed-from-the')}
          </p>
        </CardFooter>
      </Card>
    </>
  );
}
