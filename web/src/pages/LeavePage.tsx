import {type Translator} from '../i18n';
import React from 'react';
import { useState } from 'react';
import { CalendarCheck2, CalendarDays, Clock3, Users, ArrowRightLeft, HandCoins } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';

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
  isAdmin: boolean;
  post: (path: string, body?: Row) => Promise<any>;
  refresh: () => Promise<any>;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function LeavePage(props: Props) {
  const { employees, scoped, t, lang, name, dateToday, openForm, ResourceTable, PageHeading, isAdmin, post, refresh } = props;
  const records = scoped('leave');
  const today = dateToday();
  const pending = records.filter((row) => row.status === 'pending').length;
  const approved = records.filter((row) => row.status === 'approved').length;
  const onLeave = records.filter((row) => row.status === 'approved' && String(row.startDate || '') <= today && String(row.endDate || '') >= today).length;
  const totalDays = records.reduce((sum, row) => sum + (Number(row.days) || 0), 0);
  const balances = employees
    .filter((employee) => employee.status !== 'archived' && employee.leaveBalance)
    .sort((a, b) => Number(b.leaveBalance.availableDays || 0) - Number(a.leaveBalance.availableDays || 0));
  const [actionFor, setActionFor] = useState<{ employee: Row; kind: 'carryover' | 'settlement' } | null>(null);
  const [actionForm, setActionForm] = useState<Row>({ asOf: '', maxCarryoverDays: '', days: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const openAction = (employee: Row, kind: 'carryover' | 'settlement') => {
    setActionFor({ employee, kind });
    setActionForm({ asOf: today, maxCarryoverDays: '', days: '', reason: '' });
  };

  const submitAction = async () => {
    if (!actionFor) return;
    setBusy(true);
    try {
      const { employee, kind } = actionFor;
      const body = kind === 'carryover'
        ? { asOf: actionForm.asOf, maxCarryoverDays: Number(actionForm.maxCarryoverDays), reason: actionForm.reason }
        : { asOf: actionForm.asOf, days: Number(actionForm.days), reason: actionForm.reason };
      await post(`/api/employees/${employee.id}/${kind === 'carryover' ? 'leave-carryover' : 'leave-settlement'}`, body);
      setActionFor(null);
      await refresh();
      setMessage(t(kind === 'carryover' ? 'carryover-recorded' : 'settlement-requested'));
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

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

      {message && (
        <div className="mb-4 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">{message}</div>
      )}
      {ResourceTable({ collection: 'leave' })}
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
                  {isAdmin && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => openAction(employee, 'carryover')}>
                        <ArrowRightLeft /> {t('carryover-cap')}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openAction(employee, 'settlement')}>
                        <HandCoins /> {t('settle-leave')}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        {lang === 'ar' ? 'تُحدّث الأرصدة عند اعتماد الإجازة السنوية أو إلغائها.' : 'Balances update when annual leave is approved or cancelled.'}
      </p>

      {isAdmin && (
        <Card className="mt-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('leave-settlements')}</CardTitle>
            <p className="text-sm text-muted-foreground">{t('leave-settlement-payouts-pending-review')}</p>
          </CardHeader>
          <CardContent className="p-0">
          {ResourceTable({ collection: 'leaveSettlements' })}
          </CardContent>
        </Card>
      )}

      <Dialog open={!!actionFor} onOpenChange={open => { if (!open) setActionFor(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{actionFor?.kind === 'carryover' ? t('carryover-cap') : t('settle-leave')}</DialogTitle>
            <DialogDescription>{actionFor ? name(actionFor.employee) : ''}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field>
              <FieldLabel>{t('as-of-date')}</FieldLabel>
              <Input type="date" value={actionForm.asOf} onChange={event => setActionForm({ ...actionForm, asOf: event.target.value })} />
            </Field>
            {actionFor?.kind === 'carryover' ? (
              <Field>
                <FieldLabel>{t('max-carryover-days')}</FieldLabel>
                <Input type="number" min={0} max={366} value={actionForm.maxCarryoverDays} onChange={event => setActionForm({ ...actionForm, maxCarryoverDays: event.target.value })} />
              </Field>
            ) : (
              <Field>
                <FieldLabel>{t('settlement-days')}</FieldLabel>
                <Input type="number" min={1} max={366} value={actionForm.days} onChange={event => setActionForm({ ...actionForm, days: event.target.value })} />
              </Field>
            )}
            <Field>
              <FieldLabel>{t('notes')}</FieldLabel>
              <Textarea value={actionForm.reason} onChange={event => setActionForm({ ...actionForm, reason: event.target.value })} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActionFor(null)}>{t('cancel')}</Button>
            <Button
              disabled={busy || !actionForm.asOf || !actionForm.reason.trim() || (actionFor?.kind === 'carryover' ? actionForm.maxCarryoverDays === '' : !actionForm.days)}
              onClick={submitAction}
            >
              {t('confirm-action')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
