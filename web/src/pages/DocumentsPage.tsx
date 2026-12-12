import {type Translator} from '../i18n';
import React from 'react';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Props = {
  tab: string;
  setTab: (value: string) => void;
  openForm: (collection: string) => void;
  configs: Record<string, any>;
  scoped: (collection: string) => any[];
  t: Translator;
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
        description={t('protected-documents-preserved-contracts-and-clear')}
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
            <Upload /> {t('upload-attachment')}
          </Button>
        ) : null}
      />

      <Tabs value={collection} onValueChange={setTab} className="mb-4">
        <TabsList variant="line" className="h-auto! w-full flex-wrap justify-start gap-x-1 gap-y-2 group-data-horizontal/tabs:h-auto">
          <TabsTrigger value="documents" className="flex-none gap-2 px-3 after:bottom-0">
            {t('documents')}
            <Badge variant="secondary" className="px-1.5 tabular-nums">{scoped('documents').length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="contracts" className="flex-none gap-2 px-3 after:bottom-0">
            {t('employment-contracts')}
            <Badge variant="secondary" className="px-1.5 tabular-nums">{scoped('contracts').length}</Badge>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <ResourceTable collection={collection} />
    </>
  );
}
