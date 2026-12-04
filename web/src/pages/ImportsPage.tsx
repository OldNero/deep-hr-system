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
  t: (ar: string, en: string) => string;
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
      setError(t('الحد الأقصى 5 ميغابايت', 'Maximum file size is 5 MB'));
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
        description={t('من ملف الموظفين إلى سجلات منظّمة، مع مراجعة كل خطوة قبل الحفظ.', 'From your employee file to structured records, with a review before anything is saved.')}
        extra={can('exports') ? (
          <Button asChild variant="outline">
            <a href={`/api/imports/template.csv?lang=${lang}`}>
              <Download /> {t('تنزيل نموذج الاستيراد', 'Download import template')}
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
                <h2 className="text-base font-semibold">{t('ارفع ملف بيانات الموظفين', 'Upload your employee file')}</h2>
                <p className="text-sm text-muted-foreground">{t('ملف Excel (.xlsx) أو CSV بترميز UTF-8', 'Excel (.xlsx) or UTF-8 CSV file')}</p>

                <label className={`inline-flex ${!isAdmin ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                  <Button asChild variant={importFile ? 'secondary' : 'default'}>
                    <span>
                      {importFile ? <FileSpreadsheet /> : <Plus />}
                      {importFile ? importFile.name : t('اختيار ملف', 'Choose a file')}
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
                  {t('لا تتغير سجلات الشركة قبل موافقتك على الحفظ.', 'Company records stay unchanged until you commit the preview.')}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t('خيارات القراءة', 'Read options')}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('ورقة الموظفين داخل Excel (اختياري)', 'Employee worksheet in Excel (optional)')}</span>
                <Input
                  value={importOptions.worksheet || ''}
                  placeholder={t('مثال: قاعدة بيانات الموظفين', 'For example: Employees')}
                  onChange={(event) => setImportOptions(({ mapping, ...rest }: Row) => ({ ...rest, worksheet: event.target.value || undefined }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('رقم صف عناوين الأعمدة', 'Column header row')}</span>
                <Input
                  type="number"
                  min={1}
                  max={5000}
                  value={importOptions.headerRow || 1}
                  onChange={(event) => setImportOptions(({ mapping, ...rest }: Row) => ({ ...rest, headerRow: Number(event.target.value) }))}
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('تنسيق التاريخ', 'Date format')}</span>
                <Select value={importOptions.dateFormat} onValueChange={(value) => setImportOptions({ ...importOptions, dateFormat: value })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="iso">YYYY-MM-DD</SelectItem>
                    <SelectItem value="excel_serial">{t('تسلسل Excel الرقمي', 'Excel date serial')}</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            </CardContent>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4" />
                {t('تُقرأ الملفات كبيانات فقط، دون تشغيل معادلات أو وحدات ماكرو.', 'Files are read as data, without running formulas or macros.')}
              </span>
              <Button disabled={!importFile || !isAdmin || busy} onClick={previewImport}>
                {t('مطابقة ومعاينة', 'Map & preview')} <ArrowLeft />
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
              <div>
                <CardTitle className="text-base">{t('الأعمدة المطابقة', 'Matched columns')}</CardTitle>
                <p className="text-sm text-muted-foreground">{importFile?.name}</p>
              </div>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setImportPreview(null)}>
                {t('تغيير الملف', 'Change file')}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {JSON.stringify(importOptions) !== validatedImportOptions && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                  {t('تغيّرت المطابقة. أعد التحقق لمراجعة النتائج قبل الحفظ.', 'Mapping changed. Revalidate to review the current results before committing.')}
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
                      {importPreview.mapping?.[index] ? importFieldLabel(importPreview.mapping[index], lang) : t('غير مستورد', 'Not imported')}
                    </p>
                  </div>
                )) : <p className="text-sm text-muted-foreground">{t('تم التعرف على أعمدة الملف', 'File columns detected')}</p>}
              </div>
            </CardContent>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">{t('تُطابق الأعمدة بأسمائها العربية، والناس برقم الهوية.', 'Columns are matched by their Arabic header, people by identity number.')}</span>
              <Button variant="outline" size="sm" onClick={previewImport} disabled={busy}>
                <RefreshCw /> {t('إعادة التحقق', 'Revalidate')}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
              <div>
                <CardTitle className="text-base">{t('معاينة نتائج الاستيراد', 'Import preview')}</CardTitle>
                <p className="text-sm text-muted-foreground">{t('راجع الأخطاء والتحديثات المقترحة قبل الحفظ.', 'Review errors and proposed updates before committing.')}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge className="bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">{countText(validRows)} {t('صالح', 'valid')}</Badge>
                <Badge variant="destructive">{countText(errorRows)} {t('يحتاج تصحيح', 'with errors')}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {importPreview.alreadyCommitted && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                  {t('هذا الملف نفسه سبق استيراده. المتابعة ستحدّث الموظفين الموجودين بنفس رقم الهوية بدل إنشاء سجلات مكررة، دون تغيير من لم يتغير.', 'This exact workbook was imported before. Committing updates the existing employees that share an identity number instead of creating duplicates; rows that did not change stay as they are.')}
                </div>
              )}
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('السطر', 'Row')}</TableHead>
                      <TableHead>{t('رقم الهوية / الإقامة', 'National ID / iqama')}</TableHead>
                      <TableHead>{t('الاسم', 'Name')}</TableHead>
                      <TableHead>{t('الإجراء', 'Action')}</TableHead>
                      <TableHead>{t('الملاحظات', 'Validation')}</TableHead>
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
                          {({ create: t('إضافة', 'Create'), update: t('تحديث', 'Update'), skip: t('تخطي', 'Skip'), skipped: t('تخطي', 'Skip') } as Row)[row.action] || '—'}
                        </TableCell>
                        <TableCell className="max-w-80 text-xs">
                          {row.errors?.length ? (
                            <span className="text-destructive">{row.errors.map((item: any) => typeof item === 'string' ? item : item.message).join(' · ')}</span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">{t('صالح للاستيراد', 'Ready to import')}</span>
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
              <span className="text-xs text-muted-foreground">{t('تُحفظ الصفوف الصالحة فقط، مع حماية من تكرار الدفعة.', 'Only valid rows are committed, with batch retry protection.')}</span>
              <div className="flex flex-wrap gap-1.5">
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/imports/${importPreview.id}/errors.csv`}><Download /> {t('تقرير الأخطاء', 'Error report')}</a>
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
                  }, t('تم استيراد السجلات الصالحة', 'Valid records imported'))}
                >
                  <Check /> {t('حفظ الصفوف الصالحة', 'Commit valid rows')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="mt-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t('دفعات الاستيراد السابقة', 'Previous import batches')}</CardTitle>
        </CardHeader>
        <CardContent>
          {safeRows(data.imports).length ? (
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('الملف', 'File')}</TableHead>
                    <TableHead>{t('التاريخ', 'Date')}</TableHead>
                    <TableHead>{t('الحالة', 'Status')}</TableHead>
                    <TableHead>{t('النتائج', 'Results')}</TableHead>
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
                            <a href={`/api/imports/${row.id}/errors.csv`}>{t('تقرير الأخطاء', 'Error report')}</a>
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
                              {t('التراجع الآمن', 'Safe rollback')}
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
                              {t('نقل للسلة', 'Move to bin')}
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
            <p className="py-6 text-center text-sm text-muted-foreground">{t('لم يتم استيراد أي دفعة بعد.', 'No import batches yet.')}</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
