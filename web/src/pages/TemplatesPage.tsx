import {type Translator} from '../i18n';
import React from 'react';
import {
  Download, Eye, FileCheck2, FileText, Info, Pencil,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Row = Record<string, any>;

type Props = {
  data: any;
  t: Translator;
  lang: string;
  tab: string;
  setTab: (value: string) => void;
  isAdmin: boolean;
  fmtDate: (value: any) => string;
  name: (employee: Row | undefined) => string;
  findEmployee: (id: string) => Row | undefined;
  setDocumentPreview: (value: Row | null) => void;
  setDialog: (value: any) => void;
  setForm: (value: Row) => void;
  setTemplatePreview: (value: any) => void;
  openAction: (collection: string, record: Row, action: string) => void;
  Badge: React.ComponentType<{ value: any }>;
  Empty: React.ComponentType<any>;
  PageHeading: React.ComponentType<any>;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function TemplatesPage(props: Props) {
  const {
    data, t, lang, tab, setTab, isAdmin, fmtDate, name, findEmployee,
    setDocumentPreview, setDialog, setForm, setTemplatePreview, openAction,
    Badge, Empty, PageHeading,
  } = props;

  const templates = safeRows(data.templates)
    .filter((row) => row.status !== 'archived')
    .sort((a, b) => Number(b.layoutProfile === 'company_form_v1') - Number(a.layoutProfile === 'company_form_v1'));

  return (
    <>
      <PageHeading description={t('one-form-for-issuing-a-new-employee-commencement-in')} />

      <Tabs value={tab === 'issued' ? 'issued' : 'templates'} onValueChange={(value) => setTab(value === 'issued' ? 'issued' : 'templates')}>
        <TabsList className="mb-4">
          <TabsTrigger value="templates">
            {t('the-form')}
            <span className="ms-1.5 rounded-full bg-muted px-1.5 text-[11px] tabular-nums">{safeRows(data.templates).length}</span>
          </TabsTrigger>
          <TabsTrigger value="issued">
            {t('issued-documents')}
            <span className="ms-1.5 rounded-full bg-muted px-1.5 text-[11px] tabular-nums">{safeRows(data.issued).length}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="issued">
          <Card>
            <CardContent className="p-0">
              {safeRows(data.issued).length ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('reference')}</TableHead>
                        <TableHead>{t('employee')}</TableHead>
                        <TableHead>{t('issued-2')}</TableHead>
                        <TableHead>{t('document')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {safeRows(data.issued).map((document) => (
                        <TableRow key={document.id}>
                          <TableCell dir="ltr" className="text-xs">{document.reference || document.id.slice(0, 8)}</TableCell>
                          <TableCell className="text-sm">{name(findEmployee(document.employeeId))}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(document.issueDate || document.createdAt)}</TableCell>
                          <TableCell>
                            <Button size="sm" variant="outline" onClick={() => setDocumentPreview(document)}>
                              <Eye /> {t('view-frozen-copy')}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="p-6">
                  <Empty
                    icon={FileCheck2}
                    title={t('no-issued-documents')}
                    text={t('issued-documents-preserve-their-data-at-the-time-of')}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="templates">
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" />
            {t('review-and-approve-the-wording-before-official-issuance')}
          </div>

          {templates.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {templates.map((template) => (
                <Card key={template.id} className="gap-0">
                  <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
                    <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <FileText className="size-5" />
                    </span>
                    <Badge value={template.status || 'draft'} />
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <CardTitle className="text-base leading-snug">{lang === 'ar' ? template.nameAr : template.nameEn || template.nameAr}</CardTitle>
                      <p className="mt-0.5 text-sm text-muted-foreground">{lang === 'ar' ? template.nameEn : template.nameAr}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {template.layoutProfile === 'company_form_v1' && (
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">{t('abu-mahal-forms')}</span>
                      )}
                      <span>{template.language === 'ar' ? t('arabic') : template.language === 'en' ? t('english') : t('bilingual')}</span>
                      <span>· {t('version')} {template.version || 1}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDialog({ kind: 'issue', record: template });
                          setTemplatePreview(null);
                          setForm({ employeeId: '', issue: false, inputs: {} });
                        }}
                      >
                        <Eye /> {t('preview-fill')}
                      </Button>
                      {template.sourceDownload && (
                        <Button asChild size="sm" variant="outline">
                          <a href={template.sourceDownload} download><Download /> {t('original-form')}</a>
                        </Button>
                      )}
                      {isAdmin && template.status !== 'approved' && (
                        <Button size="sm" variant="ghost" onClick={() => openAction('templates', template, 'approve')}>
                          {t('approve-wording')}
                        </Button>
                      )}
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={t('edit-template-2')}
                          onClick={() => { setDialog({ kind: 'template', record: template }); setForm(template); }}
                        >
                          <Pencil />
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="p-6">
                <Empty
                  icon={FileText}
                  title={t('the-form-is-not-available')}
                  text={t('create-a-new-template-or-load-demonstration-data-to')}
                  action={isAdmin ? () => { setDialog({ kind: 'template' }); setForm({ language: lang, content: '' }); } : undefined}
                  actionText={t('create-template')}
                />
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </>
  );
}
