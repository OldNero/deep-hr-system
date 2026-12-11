import {type Translator} from '../i18n';
import React from 'react';
import {
  ArrowLeft, Check, Download, FileSpreadsheet, Plus, RefreshCw, ShieldCheck, Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';

type Row = Record<string, any>;

type Props = {
  data: any;
  t: Translator;
  lang: string;
  fmtDate: (value: any) => string;
  countText: (value: number) => string;
  can: (permission: string) => boolean;
  isAdmin: boolean;
  busy: boolean;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
  setError: (value: string) => void;
  setToast: (value: string) => void;
  setDialog: (value: any) => void;
  setForm: (value: any) => void;
  readFile: (file: File) => Promise<string>;
  previewImport: () => Promise<void>;
  importPreview: any;
  setImportPreview: (value: any) => void;
  importFile: any;
  setImportFile: (value: any) => void;
  importOptions: any;
  setImportOptions: (value: any) => void;
  selectedMapping: string;
  setSelectedMapping: (value: string) => void;
  validatedImportOptions: string;
  setValidatedImportOptions: (value: string) => void;
  defaultImportOptions: any;
  importFieldLabel: (value: string, lang: string) => string;
  canCommitImport: (...args: any[]) => boolean;
  checkNationalId: (value: any) => any;
  WarningBadge: React.ComponentType<any>;
  ImportRowChanges: (row: Row) => React.ReactNode;
  StatusBadge: React.ComponentType<{ value: any }>;
  PageHeading: React.ComponentType<any>;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);

export function ImportsPage(props: Props) {
  const {
    data, t, lang, fmtDate, countText, can, isAdmin, busy, run, post, refresh,
    setError, setToast, setDialog, setForm, readFile, previewImport,
    importPreview, setImportPreview, importFile, setImportFile, importOptions,
    setImportOptions, selectedMapping, setSelectedMapping, validatedImportOptions,
    setValidatedImportOptions, defaultImportOptions, importFieldLabel,
    canCommitImport, checkNationalId, WarningBadge, ImportRowChanges, StatusBadge,
    PageHeading,
  } = props;

  const steps: [number, string, string][] = [
    [1, 'رفع الملف', 'Upload file'],
    [2, 'مطابقة الأعمدة', 'Map columns'],
    [3, 'المراجعة والحفظ', 'Review & commit'],
  ];
  const step = importPreview ? 3 : 1;
  const headers: string[] = Array.isArray(importPreview?.headers) ? importPreview.headers : [];
  const validRows = safeRows(importPreview?.rows).filter((row) => !row.errors?.length).length;
  const errorRows = safeRows(importPreview?.rows).filter((row) => row.errors?.length).length;

  const chooseFile = async (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError(t('maximum-file-size-is-5-mb'));
      return;
    }
    setImportFile({ name: file.name, content: await readFile(file) });
    setImportPreview(null);
    setSelectedMapping('');
    setImportOptions(({ mapping, worksheet, ...options }: Row) => options);
    setValidatedImportOptions('');
  };

  return (
    <>
      <PageHeading
        description={t('from-your-employee-file-to-structured-records-with-a')}
        extra={can('exports') ? (
          <Button asChild variant="outline">
            <a href={`/api/imports/template.csv?lang=${lang}`}>
              <Download /> {t('download-import-template')}
            </a>
          </Button>
        ) : null}
      />

      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        {steps.map(([number, ar, en]) => {
          const active = number <= step;
          return (
            <div
              key={number}
              className={`flex items-center gap-3 rounded-lg border p-3 text-sm ${active ? 'border-primary/40 bg-primary/5' : 'border-border text-muted-foreground'}`}
            >
              <span className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold ${active ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                {number}
              </span>
              {t(ar, en)}
            </div>
          );
        })}
      </div>

      {!importPreview ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-5 py-10 text-center">
                <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Upload className="size-6" />
                </span>
                <h2 className="text-base font-semibold">{t('upload-your-employee-file')}</h2>
                <p className="text-sm text-muted-foreground">{t('excel-xlsx-or-utf-8-csv-file')}</p>

                <label className={`inline-flex ${!isAdmin ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                  <Button asChild variant={importFile ? 'secondary' : 'default'}>
                    <span>
                      {importFile ? <FileSpreadsheet /> : <Plus />}
                      {importFile ? importFile.name : t('choose-a-file')}
                    </span>
                  </Button>
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    className="sr-only"
                    disabled={!isAdmin || busy}
                    onChange={(event) => chooseFile(event.target.files?.[0])}
                  />
                </label>
                <span className="text-xs text-muted-foreground">
                  {t('company-records-stay-unchanged-until-you-commit-the')}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t('read-options')}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('employee-worksheet-in-excel-optional')}</span>
                <Input
                  value={importOptions.worksheet || ''}
                  placeholder={t('for-example-employees')}
                  onChange={(event) => setImportOptions(({ mapping, ...rest }: Row) => ({ ...rest, worksheet: event.target.value || undefined }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('column-header-row')}</span>
                <Input
                  type="number"
                  min={1}
                  max={5000}
                  value={importOptions.headerRow || 1}
                  onChange={(event) => setImportOptions(({ mapping, ...rest }: Row) => ({ ...rest, headerRow: Number(event.target.value) }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('date-format')}</span>
                <Select value={importOptions.dateFormat} onValueChange={(value) => setImportOptions({ ...importOptions, dateFormat: value })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="iso">YYYY-MM-DD</SelectItem>
                    <SelectItem value="excel_serial">{t('excel-date-serial')}</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            </CardContent>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4" />
                {t('files-are-read-as-data-without-running-formulas-or')}
              </span>
              <Button disabled={!importFile || !isAdmin || busy} onClick={previewImport}>
                {t('map-preview')} <ArrowLeft />
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
              <div>
                <CardTitle className="text-base">{t('matched-columns')}</CardTitle>
                <p className="text-sm text-muted-foreground">{importFile?.name}</p>
              </div>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setImportPreview(null)}>
                {t('change-file')}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {JSON.stringify(importOptions) !== validatedImportOptions && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                  {t('mapping-changed-revalidate-to-review-the-current')}
                </div>
              )}
              {importPreview.mappingErrors?.length > 0 && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {importPreview.mappingErrors.join(' · ')}
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {headers.length ? headers.map((header: string, index: number) => (
                  <div key={index} className="rounded-md border border-border px-3 py-2">
                    <p className="truncate text-xs text-muted-foreground">{header}</p>
                    <p className={`mt-0.5 text-sm ${importPreview.mapping?.[index] ? 'font-medium' : 'text-muted-foreground'}`}>
                      {importPreview.mapping?.[index] ? importFieldLabel(importPreview.mapping[index], lang) : t('not-imported')}
                    </p>
                  </div>
                )) : <p className="text-sm text-muted-foreground">{t('file-columns-detected')}</p>}
              </div>
            </CardContent>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">{t('columns-are-matched-by-their-arabic-header-people-by')}</span>
              <Button variant="outline" size="sm" onClick={previewImport} disabled={busy}>
                <RefreshCw /> {t('revalidate')}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
              <div>
                <CardTitle className="text-base">{t('import-preview')}</CardTitle>
                <p className="text-sm text-muted-foreground">{t('review-errors-and-proposed-updates-before-committing')}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge className="bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">{countText(validRows)} {t('valid-2')}</Badge>
                <Badge variant="destructive">{countText(errorRows)} {t('with-errors')}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {importPreview.alreadyCommitted && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                  {t('this-exact-workbook-was-imported-before-committing')}
                </div>
              )}
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('row')}</TableHead>
                      <TableHead>{t('national-id-iqama')}</TableHead>
                      <TableHead>{t('name')}</TableHead>
                      <TableHead>{t('action-2')}</TableHead>
                      <TableHead>{t('validation')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {safeRows(importPreview.rows).slice(0, 100).map((row: Row, index: number) => (
                      <TableRow key={index}>
                        <TableCell className="text-xs tabular-nums">{row.rowNumber || index + 2}</TableCell>
                        <TableCell dir="ltr" className="whitespace-nowrap text-xs">
                          {row.data?.iqamaNumber || '—'}
                          <WarningBadge issue={checkNationalId(row.data?.iqamaNumber)} lang={lang} />
                        </TableCell>
                        <TableCell className="text-sm">{row.data?.nameAr || row.data?.nameEn || '—'}</TableCell>
                        <TableCell className="text-sm">
                          {({ create: t('create'), update: t('update'), skip: t('skip'), skipped: t('skip') } as Row)[row.action] || '—'}
                        </TableCell>
                        <TableCell className="max-w-80 text-xs">
                          {row.errors?.length ? (
                            <span className="text-destructive">{row.errors.map((item: any) => typeof item === 'string' ? item : item.message).join(' · ')}</span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">{t('ready-to-import')}</span>
                          )}
                          {row.warnings?.length > 0 && <span className="mt-1 block text-amber-700 dark:text-amber-400">{row.warnings.join(' · ')}</span>}
                          {ImportRowChanges(row)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">{t('only-valid-rows-are-committed-with-batch-retry')}</span>
              <div className="flex flex-wrap gap-1.5">
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/imports/${importPreview.id}/errors.csv`}><Download /> {t('error-report')}</a>
                </Button>
                <Button
                  disabled={!canCommitImport(importPreview, isAdmin, busy, importOptions, validatedImportOptions)}
                  onClick={() => run(async () => {
                    await post(`/api/imports/${importPreview.id}/commit`, {});
                    await refresh();
                    setImportPreview(null);
                    setImportFile(null);
                    setSelectedMapping('');
                    setImportOptions({ ...defaultImportOptions });
                    setValidatedImportOptions('');
                  }, t('valid-records-imported'))}
                >
                  <Check /> {t('commit-valid-rows')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="mt-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t('previous-import-batches')}</CardTitle>
        </CardHeader>
        <CardContent>
          {safeRows(data.imports).length ? (
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('file')}</TableHead>
                    <TableHead>{t('date')}</TableHead>
                    <TableHead>{t('status')}</TableHead>
                    <TableHead>{t('results')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {safeRows(data.imports).map((row: Row) => (
                    <TableRow key={row.id}>
                      <TableCell className="text-sm">{row.filename}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(row.createdAt || row.created_at)}</TableCell>
                      <TableCell><StatusBadge value={row.status} /></TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button asChild variant="link" size="sm" className="h-auto px-0">
                            <a href={`/api/imports/${row.id}/errors.csv`}>{t('error-report')}</a>
                          </Button>
                          {isAdmin && row.status === 'committed' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDialog({ kind: 'import-rollback', record: row });
                                setForm({ reason: '' });
                              }}
                            >
                              {t('safe-rollback')}
                            </Button>
                          )}
                          {isAdmin && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDialog({ kind: 'trash-move', collection: 'imports', record: row });
                                setForm({ reason: '' });
                              }}
                            >
                              {t('move-to-bin-2')}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('no-import-batches-yet')}</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
