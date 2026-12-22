import {type Translator} from '../i18n';
import React from 'react';
import { LockKeyhole, Plus } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type Props = {
  t: Translator;
  money: (value: any) => string;
  countText: (value: any) => string;
  scoped: (collection: string) => any[];
  openForm: (collection: string) => void;
  isAdmin: boolean;
  ResourceTable: (props: { collection: string }) => React.ReactNode;
};

export function PayrollPage({ t, money, countText, scoped, openForm, isAdmin, ResourceTable }: Props) {
  const records = scoped('payroll');
  const total = (pick: (row: any) => number) => records.reduce((sum, row) => sum + Number(pick(row) || 0), 0);
  const open = records.filter(row => ['draft', 'validated'].includes(row.status)).length;

  const metrics = [
    [t('total-salary'), money(total(row => row.totals?.grossHalala))],
    [t('total-deductions'), money(total(row => row.totals?.deductionHalala))],
    [t('net-pay'), money(total(row => row.totals?.netHalala))],
    [t('awaiting-review'), countText(open)],
  ];

  return (
    <div>
      <PageHeader
        title={t('payroll')}
        description={t('review-lock-and-issue-each-payroll-month')}
        actions={(
          <Button onClick={() => openForm('payroll')}>
            <Plus /> {t('add-payroll')}
          </Button>
        )}
      />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/30 dark:text-amber-200">
        <LockKeyhole className="mt-0.5 size-4 shrink-0" />
        <span>{t('payroll-is-a-preparation-and-reconciliation-worksheet')}</span>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(([label, value]) => (
          <Card key={String(label)} className="gap-0 py-0">
            <CardContent className="flex flex-col gap-1.5 px-4 py-3.5">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold leading-none tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {ResourceTable({ collection: "payroll" })}
    </div>
  );
}
