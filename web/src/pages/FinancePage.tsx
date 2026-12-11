import {type Translator} from '../i18n';
import React from 'react';
import { Info, LockKeyhole, ShieldCheck } from 'lucide-react';
import { PageHeading } from '@/components/page-heading';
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
      <PageHeading
        title={t('financial-records')}
        description={t('track-claims-approvals-and-financial-postings-separately')}
        action={() => openForm(collection)}
        actionLabel={t('إضافة ' + singular[0], 'Add ' + singular[1])}
        heading={heading}
        isAdmin={isAdmin}
        t={t}
      />

      <Tabs
        value={collection}
        onValueChange={(value) => {
          setTab(value);
          setCurrentPage(1);
          setSearch('');
        }}
      >
        <TabsList className="mb-4 w-full justify-start overflow-x-auto">
          {TABS.map(([key, ar, en]) => (
            <TabsTrigger key={key} value={key} className="gap-2">
              {t(ar, en)}
              <span className="rounded-full bg-muted px-1.5 text-[10px] tabular-nums text-muted-foreground">
                {scoped(key).length}
              </span>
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
          <Card key={String(label)}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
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
