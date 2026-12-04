import React from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Props = {
  tab: string;
  setTab: (value: string) => void;
  openForm: (collection: string) => void;
  configs: Record<string, any>;
  scoped: (collection: string) => any[];
  t: (ar: string, en: string) => string;
  ResourceTable: React.ComponentType<{ collection: string }>;
  PageHeading: React.ComponentType<any>;
  isAdmin: boolean;
  can: (permission: string) => boolean;
  setDialog: (value: any) => void;
  setForm: (value: any) => void;
};

export function DocumentsPage(props: Props) {
  const { tab, setTab, openForm, configs, scoped, t, ResourceTable, PageHeading, isAdmin, can, setDialog, setForm } = props;
  const collection = ['documents', 'contracts'].includes(tab) ? tab : 'documents';

  return (
    <>
      <PageHeading
        description={t(
          'وثائق محمية، عقود محفوظة، ومتابعة دقيقة لمواعيد الانتهاء.',
          'Protected documents, preserved contracts and clear expiry tracking.',
        )}
        action={() => openForm(collection)}
        actionLabel={t(`إضافة ${configs[collection].singular[0]}`, `Add ${configs[collection].singular[1]}`)}
        extra={isAdmin && can('attachments') ? (
          <Button
            variant="outline"
            onClick={() => {
              setDialog({ kind: 'upload' });
              setForm({ classification: 'general' });
            }}
          >
            <Upload /> {t('رفع مرفق', 'Upload attachment')}
          </Button>
        ) : null}
      />

      <Tabs value={collection} onValueChange={setTab} className="mb-4">
        <TabsList className="h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="documents">
            {t('الوثائق', 'Documents')}
            <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              {scoped('documents').length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="contracts">
            {t('عقود العمل', 'Employment contracts')}
            <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              {scoped('contracts').length}
            </span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <ResourceTable collection={collection} />
    </>
  );
}
