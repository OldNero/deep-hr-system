import {type Translator} from '../i18n';
import React from 'react';
import { Info, LockKeyhole, Plus, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Props = {
  tab: string;
  setTab: (tab: string) => void;
  setCurrentPage: (page: number) => void;
  setSearch: (search: string) => void;
  t: Translator;
  money: (value: any) => string;
  countText: (value: any) => string;
  scoped: (collection: string) => any[];
  openForm: (collection: string) => void;
  configs: any;
  heading: any;
  isAdmin: boolean;
  ResourceTable: React.ComponentType<{ collection: string }>;
};

const TABS: [string, string, string][] = [
  ['advances', 'السلف', 'Advances'],
  ['deductions', 'الحسميات', 'Deductions'],
  ['shortages', 'عجز الصندوق', 'Cash shortages'],
  ['payroll', 'مسير الرواتب', 'Payroll'],
];

export function FinancePage({
  tab, setTab, setCurrentPage, setSearch, t, money, countText, scoped,
  openForm, configs, heading, isAdmin, ResourceTable,
}: Props) {
  const collection = TABS.some(([key]) => key === tab) ? tab : 'advances';
  const records = scoped(collection);
  const singular = configs[collection]?.singular || ['سجل', 'record'];

  const metrics = collection === 'advances'
    ? [
        [t('disbursed-principal'), money(records.reduce((sum, row) => sum + Number(row.disbursedHalala || 0), 0))],
        [t('actually-repaid'), money(records.reduce((sum, row) => sum + Number(row.repaidHalala || 0), 0))],
        [t('outstanding-balance'), money(records.reduce((sum, row) => sum + Number(row.outstandingHalala || 0), 0))],
      ]
    : collection === 'shortages'
      ? [
          [t('reported-shortage'), money(records.reduce((sum, row) => sum + Math.max(0, -Number(row.varianceHalala || 0)), 0))],
          [t('under-investigation'), countText(records.filter((row) => ['reported', 'investigating'].includes(row.status)).length)],
          [t('actually-recovered'), money(records.reduce((sum, row) => sum + Number(row.recoveredHalala || 0), 0))],
        ]
      : [
          [t('total-records'), countText(records.length)],
          [t('awaiting-review'), countText(records.filter((row) => row.status === 'draft').length)],
          [t('approved-2'), countText(records.filter((row) => row.status === 'approved').length)],
        ];

  return (
    <div>
      <PageHeader
        title={t('financial-records')}
        description={t('track-claims-approvals-and-financial-postings-separately')}
        actions={(
          <Button onClick={() => openForm(collection)}>
            <Plus /> {t('إضافة ' + singular[0], 'Add ' + singular[1])}
          </Button>
        )}
      />

      <Tabs
        value={collection}
        onValueChange={(value) => {
          setTab(value);
          setCurrentPage(1);
          setSearch('');
        }}
      >
        <TabsList variant="line" className="mb-4 h-auto! w-full flex-nowrap justify-start gap-x-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map(([key, ar, en]) => (
            <TabsTrigger key={key} value={key} className="flex-none gap-2 px-3 after:bottom-0">
              {t(ar, en)}
              <Badge variant="secondary" className="px-1.5 tabular-nums">{scoped(key).length}</Badge>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {collection === 'shortages' && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>{t('a-cash-shortage-record-creates-neither-employee-debt')}</span>
        </div>
      )}
      {collection === 'payroll' && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/30 dark:text-amber-200">
          <LockKeyhole className="mt-0.5 size-4 shrink-0" />
          <span>{t('payroll-is-a-preparation-and-reconciliation-worksheet')}</span>
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {metrics.map(([label, value]) => (
          <Card key={String(label)} className="gap-0 py-0">
            <CardContent className="flex flex-col gap-1.5 px-4 py-3.5">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-semibold leading-none tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <ResourceTable collection={collection} />

      {collection === 'deductions' && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="size-3.5" />
          {t('deductions-apply-only-after-review-and-posting')}
        </p>
      )}
    </div>
  );
}
