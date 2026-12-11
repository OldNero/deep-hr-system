import {type Translator} from '../i18n';
import React from 'react';
import { Info, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Props = {
  tab: string;
  setTab: (value: string) => void;
  setCurrentPage: (value: number) => void;
  openForm: (collection: string) => void;
  onBulkAssign: () => void;
  configs: Record<string, any>;
  scoped: (collection: string) => any[];
  t: Translator;
  ResourceTable: React.ComponentType<{ collection: string }>;
  PageHeading: React.ComponentType<any>;
};

export function ShiftsPage(props: Props) {
  const { tab, setTab, setCurrentPage, openForm, onBulkAssign, configs, scoped, t, ResourceTable, PageHeading } = props;
  const collection = tab === 'shiftAssignments' ? 'shiftAssignments' : 'shifts';
  const change = (value: string) => {
    setTab(value);
    setCurrentPage(1);
  };

  return (
    <>
      <PageHeading
        title={t('shifts-work-assignments')}
        description={t('clear-shifts-explicit-workdays-and-preserved-rotation')}
        action={() => openForm(collection)}
        actionLabel={t(`إضافة ${configs[collection].singular[0]}`, `Add ${configs[collection].singular[1]}`)}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={collection} onValueChange={change}>
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="shifts">
              {t('shift-definitions')}
              <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                {scoped('shifts').length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="shiftAssignments">
              {t('employee-assignments')}
              <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                {scoped('shiftAssignments').length}
              </span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Button type="button" variant="outline" onClick={onBulkAssign}>
          <Users className="size-4" />
          {t('bulk-assign')}
        </Button>
      </div>

      <Card className="mb-4">
        <CardContent className="flex items-start gap-3 p-4 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            {t('overnight-shifts-belong-to-the-day-they-begin-add')}
          </p>
        </CardContent>
      </Card>

      <ResourceTable collection={collection} />
    </>
  );
}
