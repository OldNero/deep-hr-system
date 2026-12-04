import React from 'react';
import { Info } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Props = {
  tab: string;
  setTab: (value: string) => void;
  setCurrentPage: (value: number) => void;
  openForm: (collection: string) => void;
  configs: Record<string, any>;
  scoped: (collection: string) => any[];
  t: (ar: string, en: string) => string;
  ResourceTable: React.ComponentType<{ collection: string }>;
  PageHeading: React.ComponentType<any>;
};

export function ShiftsPage(props: Props) {
  const { tab, setTab, setCurrentPage, openForm, configs, scoped, t, ResourceTable, PageHeading } = props;
  const collection = tab === 'shiftAssignments' ? 'shiftAssignments' : 'shifts';
  const change = (value: string) => {
    setTab(value);
    setCurrentPage(1);
  };

  return (
    <>
      <PageHeading
        title={t('الورديات وتكليفات العمل', 'Shifts & work assignments')}
        description={t(
          'جداول واضحة، أيام عمل محددة، ودورات تناوب محفوظة.',
          'Clear shifts, explicit workdays and preserved rotation cycles.',
        )}
        action={() => openForm(collection)}
        actionLabel={t(`إضافة ${configs[collection].singular[0]}`, `Add ${configs[collection].singular[1]}`)}
      />

      <Tabs value={collection} onValueChange={change} className="mb-4">
        <TabsList className="h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="shifts">
            {t('تعريف الورديات', 'Shift definitions')}
            <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              {scoped('shifts').length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="shiftAssignments">
            {t('تكليفات الموظفين', 'Employee assignments')}
            <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              {scoped('shiftAssignments').length}
            </span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="mb-4">
        <CardContent className="flex items-start gap-3 p-4 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            {t(
              'يُربط الدوام الليلي بيوم العمل الذي يبدأ فيه. يمكن إضافة أجزاء متعددة للوردية؛ الاستراحات خارج أجزاء العمل.',
              'Overnight shifts belong to the day they begin. Add separate segments for split shifts; breaks sit outside the working segments.',
            )}
          </p>
        </CardContent>
      </Card>

      <ResourceTable collection={collection} />
    </>
  );
}
