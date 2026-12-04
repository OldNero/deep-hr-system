import { useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Row = Record<string, any>;

type Props = {
  canImport: boolean;
  shifts: Row[];
  lang: 'ar' | 'en';
  request: (path: string, body: Row) => Promise<Row>;
  onImported: () => Promise<void>;
};

const MAPPING_FIELDS: [string, string, string][] = [
  ['employee', 'رقم الهوية / الجهاز', 'ID / Iqama or device'],
  ['date', 'يوم العمل', 'Work date'],
  ['checkIn', 'الدخول', 'Check-in'],
  ['checkOut', 'الخروج', 'Check-out'],
];

export function AttendanceChannels({ shifts, lang, request, onImported, canImport }: Props) {
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [file, setFile] = useState<Row | null>(null);
  const [options, setOptions] = useState<Row>({ headerRow: 1, worksheet: '', shiftId: '', mapping: {} });
  const [preview, setPreview] = useState<Row | null>(null);
  const [validated, setValidated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function run(commit = false) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      if (commit) {
        const result = await request('/api/attendance/import/commit', { previewId: preview?.id });
        setSuccess(t('تم استيراد السجلات: ', 'Imported records: ') + result.imported);
        setPreview(null);
        setFile(null);
        await onImported();
      } else if (file) {
        const result = await request('/api/attendance/import/preview', { filename: file.name, content: file.content, ...options });
        setPreview(result);
        setValidated(JSON.stringify(options));
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const validRows = preview ? preview.rows.filter((row: Row) => !row.errors.length).length : 0;
  const canSave = Boolean(preview?.id) && validated === JSON.stringify(options) && validRows > 0 && !busy;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('طرق متابعة الحضور', 'Attendance methods')}</CardTitle>
        <CardDescription>
          {t(
            'المكتب: بصمة ZKTeco، 10 صباحاً–6 مساءً، سماح 15 دقيقة؛ 10:16 تُحسب 16 دقيقة تأخر. المعمل: 2 صباحاً–2 ظهراً. الفروع: 4 مساءً–4 صباح اليوم التالي.',
            'Office: ZKTeco, 10am–6pm, 15-minute allowance; 10:16 counts as 16 minutes late. Factory: 2am–2pm. Branches: 4pm–4am next day.'
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 text-sm text-muted-foreground lg:grid-cols-2">
          <p className="rounded-lg border border-border bg-muted/30 p-3">
            {t(
              'المعمل والفروع: سجّل نتيجة المتابعة اليدوية ومرجعها. اليوم غير المبلّغ عنه يبقى بانتظار التقرير؛ لا تُنشأ بصمات أو غيابات تلقائية. اربط الموظف بورديته وأيام عمله من صفحة الورديات.',
              'Factory and branches: record the manual outcome and reference. Unreported days await a report; no punches or absences are inferred. Assign employee shifts and workdays on Shift schedules.'
            )}
          </p>
          <p className="rounded-lg border border-border bg-muted/30 p-3">
            {t(
              'الغياب المبلّغ يُحتسب غياباً ما لم تراجع الموارد البشرية تقرير صحتي بصيغة PDF وتقبله. الإجازات المعتمدة تبقى في مسار الإجازات.',
              'Reported absences remain absent unless HR reviews and accepts a Sehaty PDF. Approved leave continues through the leave workflow.'
            )}
          </p>
        </div>

        {canImport && (
          <details className="group rounded-xl border border-border bg-card">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
              <FileSpreadsheet className="size-4 text-muted-foreground" />
              {t('استيراد تقرير ZKTeco اليومي (Excel / CSV)', 'Import ZKTeco daily report (Excel / CSV)')}
              <span className="ms-auto text-xs text-muted-foreground">{t('توسيع', 'Expand')}</span>
            </summary>
            <div className="space-y-4 border-t border-border p-4">
              <p className="text-sm text-muted-foreground">
                {t(
                  'اربط رقم الجهاز بالموظف من ملف الموظف أو استخدم رقم الهوية / الإقامة المطابق. تُراجع النتائج قبل الحفظ؛ الملفات ذات التنسيق المختلف تحتاج مطابقة الأعمدة.',
                  'Map device IDs in employee profiles or use the matching ID/Iqama number. Review before saving; map columns for your export format.'
                )}
              </p>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label>{t('وردية البصمة', 'Fingerprint shift')}</Label>
                  <Select
                    value={options.shiftId || undefined}
                    onValueChange={(value) => {
                      setOptions({ ...options, shiftId: value });
                      setPreview(null);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t('اختر…', 'Select…')} />
                    </SelectTrigger>
                    <SelectContent>
                      {shifts
                        .filter((shift) => shift.attendanceMethod === 'fingerprint' && shift.status !== 'archived')
                        .map((shift) => (
                          <SelectItem key={shift.id} value={shift.id}>
                            {lang === 'ar' ? shift.nameAr : shift.nameEn || shift.nameAr}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>{t('ملف التقرير', 'Report file')}</Label>
                  <Input
                    type="file"
                    accept=".csv,.xlsx"
                    disabled={busy}
                    className="cursor-pointer file:me-3 file:rounded-md file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs"
                    onChange={async (event) => {
                      setPreview(null);
                      setSuccess('');
                      const selected = event.target.files?.[0];
                      if (!selected) return;
                      if (selected.size > 5 * 1024 * 1024) {
                        setError('Maximum 5 MB');
                        return;
                      }
                      const content = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(String(reader.result).split(',')[1]);
                        reader.onerror = reject;
                        reader.readAsDataURL(selected);
                      });
                      setFile({ name: selected.name, content });
                      setOptions({ ...options, mapping: {} });
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>{t('صف العناوين', 'Header row')}</Label>
                  <Input
                    type="number"
                    min={1}
                    value={options.headerRow}
                    onChange={(event) => setOptions({ ...options, headerRow: Number(event.target.value) })}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>{t('اسم ورقة Excel (اختياري)', 'Excel worksheet (optional)')}</Label>
                  <Input value={options.worksheet} onChange={(event) => setOptions({ ...options, worksheet: event.target.value })} />
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">
                  <AlertCircle className="size-4" />
                  {error}
                </div>
              )}
              {success && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300" role="status">
                  <CheckCircle2 className="size-4" />
                  {success}
                </div>
              )}

              {preview && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {MAPPING_FIELDS.map(([key, ar, en]) => (
                      <div key={key} className="space-y-1.5">
                        <Label>{t(ar, en)}</Label>
                        <Select
                          value={String(options.mapping[key] ?? preview.mapping[key] ?? '') || undefined}
                          onValueChange={(value) =>
                            setOptions({ ...options, mapping: { ...preview.mapping, ...options.mapping, [key]: Number(value) } })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder={t('اختر العمود', 'Choose column')} />
                          </SelectTrigger>
                          <SelectContent>
                            {preview.headers.map((header: string, index: number) => (
                              <SelectItem key={index} value={String(index)}>
                                {header}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>

                  {preview.mappingErrors?.length > 0 && (
                    <p className="text-sm text-destructive">{t('طابق الأعمدة الأربعة ثم أعد المعاينة.', 'Map the four columns, then preview again.')}</p>
                  )}

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {validRows} {t('صالح', 'valid')} / {preview.rows.length}
                    </span>
                    <span className="text-xs text-muted-foreground">{t('تظهر أول 100 صف', 'First 100 rows shown')}</span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('السطر', 'Row')}</TableHead>
                          <TableHead>{t('الموظف', 'Employee')}</TableHead>
                          <TableHead>{t('اليوم', 'Date')}</TableHead>
                          <TableHead>{t('الملاحظات', 'Review')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.rows.slice(0, 100).map((row: Row) => (
                          <TableRow key={row.rowNumber}>
                            <TableCell className="tabular-nums text-muted-foreground">{row.rowNumber}</TableCell>
                            <TableCell dir="ltr">{row.employeeIqamaNumber || '—'}</TableCell>
                            <TableCell dir="ltr">{row.workDate || '—'}</TableCell>
                            <TableCell className={row.errors.length ? 'text-destructive' : 'text-muted-foreground'}>
                              {row.errors.join(' · ') || `${row.checkIn || '—'} → ${row.checkOut || '—'}`}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!file || !options.shiftId || busy}
                  onClick={() => run()}
                >
                  <Upload className="size-4" />
                  {t('معاينة / إعادة التحقق', 'Preview / revalidate')}
                </Button>
                <Button type="button" disabled={!canSave} onClick={() => run(true)}>
                  {t('حفظ الصفوف الصالحة', 'Save valid rows')}
                </Button>
                {busy && <span className="text-xs text-muted-foreground">{t('جارٍ المعالجة…', 'Working…')}</span>}
              </div>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
