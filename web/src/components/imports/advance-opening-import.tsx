import * as React from 'react';
import { useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { type Translator } from '../../i18n';

type Row = Record<string, any>;

const MAPPING_FIELDS: [string, string, string][] = [
  ['employee', 'رقم الهوية / رقم الموظف', 'ID / Iqama or employee number'],
  ['amount', 'المبلغ', 'Amount'],
  ['date', 'التاريخ (اختياري)', 'Date (optional)'],
  ['reference', 'المرجع (اختياري)', 'Reference (optional)'],
];

/** Advance opening-balance import wizard: upload → map → preview → commit. */
export function AdvanceOpeningImport({
  api, refresh, t, lang,
}: {
  api: (path: string, options?: RequestInit) => Promise<any>;
  refresh: () => Promise<any>;
  t: Translator;
  lang: string;
}) {
  const [file, setFile] = useState<Row | null>(null);
  const [options, setOptions] = useState<Row>({ headerRow: 1, mapping: {} });
  const [preview, setPreview] = useState<Row | null>(null);
  const [validated, setValidated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const headers: string[] = Array.isArray(preview?.headers) ? preview.headers : [];
  const validRows = preview ? preview.rows.filter((row: Row) => !row.errors.length).length : 0;
  const canCommit = Boolean(preview?.id) && validated === JSON.stringify(options) && validRows > 0 && !busy;

  async function run(commit = false) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      if (commit) {
        const result = await api('/api/advances/import/commit', { method: 'POST', body: JSON.stringify({ previewId: preview?.id }) });
        setSuccess(`${t('imported-records')}${result.imported}`);
        setPreview(null);
        setFile(null);
        await refresh();
      } else if (file) {
        const result = await api('/api/advances/import/preview', { method: 'POST', body: JSON.stringify({ filename: file.name, content: file.content, ...options }) });
        setPreview(result);
        setValidated(JSON.stringify(options));
      }
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><FileSpreadsheet className="size-4" />{t('import-advance-opening-balances')}</CardTitle>
        <CardDescription>{t('import-advance-opening-balances-description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>{t('report-file')}</Label>
            <Input
              type="file"
              accept=".csv,.xlsx"
              disabled={busy}
              className="cursor-pointer file:me-3 file:rounded-md file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs"
              onChange={async event => {
                setPreview(null);
                setSuccess('');
                const selected = event.target.files?.[0];
                if (!selected) return;
                if (selected.size > 5 * 1024 * 1024) { setError(t('maximum-file-size')); return; }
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
            <Label>{t('header-row')}</Label>
            <Input type="number" min={1} value={options.headerRow} onChange={event => { setOptions({ ...options, headerRow: Number(event.target.value) }); setPreview(null); }} />
          </div>
        </div>

        {headers.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MAPPING_FIELDS.map(([key, ar, en]) => (
              <div key={key} className="space-y-1.5">
                <Label>{t(ar, en)}</Label>
                <Select
                  value={options.mapping?.[key] !== undefined ? String(options.mapping[key]) : 'auto'}
                  onValueChange={value => { setOptions({ ...options, mapping: { ...options.mapping, [key]: value === 'auto' ? undefined : Number(value) } }); setPreview(null); }}
                >
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">{t('auto-detect')}</SelectItem>
                    {headers.map((header, index) => <SelectItem key={index} value={String(index)}>{index + 1}. {header}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
        {success && <p className="text-sm text-emerald-600">{success}</p>}
        {preview && preview.mappingErrors && preview.mappingErrors.length > 0 && <p className="text-sm text-destructive">{t('mapping-errors')}: {preview.mappingErrors.join(', ')}</p>}

        {preview && preview.rows?.length > 0 && (
          <div className="max-h-72 overflow-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>{t('employee')}</TableHead>
                  <TableHead>{t('amount')}</TableHead>
                  <TableHead>{t('date-3')}</TableHead>
                  <TableHead>{t('status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((row: Row) => (
                  <TableRow key={row.rowNumber} className={row.errors.length ? 'bg-destructive/5' : ''}>
                    <TableCell className="text-xs">{row.rowNumber}</TableCell>
                    <TableCell className="text-xs">{row.employeeName || '—'}</TableCell>
                    <TableCell className="text-xs tabular-nums" dir="ltr">{row.amountHalala != null ? (row.amountHalala / 100).toFixed(2) : '—'}</TableCell>
                    <TableCell className="text-xs" dir="ltr">{row.workDate || '—'}</TableCell>
                    <TableCell className="text-xs">{row.errors.length ? row.errors.join('; ') : t('valid')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy || !file} onClick={() => run(false)}>
            <Upload /> {t('preview')}
          </Button>
          <Button disabled={!canCommit} onClick={() => run(true)}>{t('commit-import')}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
