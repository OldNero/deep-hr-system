import {type Translator} from './i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Save, X } from 'lucide-react';
import { Alert, AlertDescription } from './components/ui/alert';
import { Button } from './components/ui/button';
import { Dialog, DialogContent } from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Spinner } from './components/ui/spinner';
import { TableSkeleton } from './components/page-skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table';

type Row = Record<string, any>;
type T = Translator;
type Api = (path: string, options?: RequestInit) => Promise<any>;

type Props = {
  record: Row;
  company: Row | null;
  lang: 'ar' | 'en';
  t: T;
  api: Api;
  onClose: () => void;
  onSaved: () => void;
};

const sar = (halala: unknown) => (Math.round(Number(halala) || 0) / 100).toFixed(2);

function riyadhNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find(part => part.type === type)?.value || '';
  return { date: `${pick('year')}-${pick('month')}-${pick('day')}`, time: `${pick('hour')}${pick('minute')}` };
}

export function BankFileDialog({ record, company, lang, t, api, onClose, onSaved }: Props) {
  const saved = (company?.bankFile || {}) as Row;
  const clock = useMemo(riyadhNow, []);
  const period = String(record.period || record.periodKey || '').trim();
  const [employerId, setEmployerId] = useState(String(saved.employerId || ''));
  const [debitIban, setDebitIban] = useState(String(saved.debitIban || ''));
  const [reference, setReference] = useState(String(saved.reference || (period ? `SAL-${period}` : '')));
  const [date, setDate] = useState(clock.date);
  const [time, setTime] = useState(clock.time);
  const [preview, setPreview] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [excludeInvalid, setExcludeInvalid] = useState(false);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    const timer = setTimeout(async () => {
      try {
        const body = await api(`/api/payroll/${record.id}/bank-file`, {
          method: 'POST',
          body: JSON.stringify({ employerId, debitIban, reference, date, time, excludeInvalid })
        });
        if (live.current) {
          setPreview(body?.data ?? body);
          setError('');
        }
      } catch (issue: any) {
        if (live.current) setError(issue?.message || t('could-not-build-the-file'));
      } finally {
        if (live.current) setLoading(false);
      }
    }, 350);
    return () => { live.current = false; clearTimeout(timer); };
  }, [employerId, debitIban, reference, date, time, excludeInvalid, record.id]);

  const rows: Row[] = preview?.rows || [];
  const issues: Row[] = preview?.issues || [];
  const warnings: Row[] = preview?.warnings || [];
  const ok = Boolean(preview?.ok);
  const blocked: Row[] = preview?.blocked || [];
  const excluded: Row[] = preview?.excluded || [];
  const totalText = Number((preview?.header?.totalNetHalala || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const locked = Boolean(preview?.locked);
  const downloadable = ok && locked;
  const fileName = `PAYROLL_${(period || 'SALARY').replace(/[^0-9A-Za-z-]/g, '_')}.sif`;

  const download = () => {
    if (!downloadable) return;
    const text = String(preview?.text || '');
    if (!text) return;
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const saveCompany = async () => {
    setSaving(true);
    setSavedNotice('');
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ company: { ...(company || {}), bankFile: { employerId, debitIban, reference } } })
      });
      setSavedNotice(t('account-details-saved-for-this-and-future-files'));
      onSaved();
    } catch (issue: any) {
      setSavedNotice(issue?.message || t('could-not-save'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open)=>{if(!open)onClose();}}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100vh-48px)] gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{t('salary-file-al-rajhi-wps')}</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('a-sif-file-in-al-rajhis-layout-for-employees-under-the')}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('close')}><X/></Button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('employer-id-700-cr')}</span><Input dir="ltr" inputMode="numeric" value={employerId} onChange={event => setEmployerId(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="7001234567"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('company-debit-iban')}</span><Input dir="ltr" value={debitIban} onChange={event => setDebitIban(event.target.value.toUpperCase().replace(/\s+/g, '').slice(0, 24))} placeholder="SA0000000000000000000000"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('payment-reference')}</span><Input dir="ltr" value={reference} onChange={event => setReference(event.target.value.slice(0, 35))} placeholder="SAL-2026-11"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('creation-date')}</span><Input dir="ltr" type="date" value={date} onChange={event => setDate(event.target.value)}/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('creation-time-hhmm')}</span><Input dir="ltr" inputMode="numeric" value={time} onChange={event => setTime(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1030"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('company-bank-code')}</span><Input dir="ltr" value="RJHI" readOnly aria-readonly="true" className="bg-muted text-muted-foreground"/></label>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/20 p-4 text-sm">
            <span><strong>{rows.length}</strong> {t('employees-2')}</span>
            <span><strong dir="ltr">{totalText}</strong> {t('sar-total-net')}</span>
            {excluded.length > 0 && <span className="text-muted-foreground"><strong>{excluded.length}</strong> {t('excluded-not-under-kafala')}</span>}
            <span className={'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ' + (ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-destructive/10 text-destructive')}>
              {ok ? <CheckCircle2 className="size-4"/> : <AlertCircle className="size-4"/>}
              {ok ? (locked ? t('ready-to-download') : t('lock-the-payroll-to-download')) : t('issue-s-block-the-download', [issues.length])}
            </span>
            {loading && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Spinner className="size-3.5" />{t('calculating')}</span>}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 rounded border-input" checked={excludeInvalid} onChange={event => setExcludeInvalid(event.target.checked)}/>
            <span>{t('leave-out-employees-with-blocking-issues')}{blocked.length > 0 && <small className="text-muted-foreground"> ({blocked.length})</small>}</span>
          </label>

          {error && <Alert variant="destructive"><AlertCircle/><AlertDescription>{error}</AlertDescription></Alert>}

          {issues.length > 0 && <Alert variant="destructive"><AlertCircle/><AlertDescription>{issues.slice(0, 4).map((issue, index) => <div key={index}>{issue.message}</div>)}{issues.length > 4 && <div>{t('and-more', [issues.length - 4])}</div>}</AlertDescription></Alert>}
          {excluded.length > 0 && <details className="rounded-lg border border-border bg-muted/20 p-3 text-sm"><summary className="cursor-pointer font-medium">{t('employee-s-left-out-not-under-this-companys-sponsorship', [excluded.length])}</summary><ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-muted-foreground">{excluded.map((row, index) => <li key={index}>{row.name}{row.reason === 'unknown_sponsorship' ? t('sponsorship-status-not-recorded') : ''}</li>)}</ul></details>}
          {warnings.length > 0 && <details className="rounded-lg border border-border bg-muted/20 p-3 text-sm"><summary className="cursor-pointer font-medium">{t('non-blocking-warning-s', [warnings.length])}</summary><ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-muted-foreground">{warnings.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul></details>}
          {ok && !locked && <Alert><AlertCircle/><AlertDescription>{t('preview-only-lock-the-payroll-before-downloading-the')}</AlertDescription></Alert>}

          {loading && rows.length === 0 ? (
            <div className="overflow-hidden rounded-lg border border-border">
              <TableSkeleton rows={5} columns={10} />
            </div>
          ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader><TableRow><TableHead>{t('employee')}</TableHead><TableHead>{t('id')}</TableHead><TableHead>{t('bank')}</TableHead><TableHead>{t('iban')}</TableHead><TableHead>{t('basic')}</TableHead><TableHead>{t('housing')}</TableHead><TableHead>{t('other-2')}</TableHead><TableHead>{t('deductions')}</TableHead><TableHead>{t('net')}</TableHead><TableHead>{t('days')}</TableHead></TableRow></TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row.employeeId} className={row.issues?.some((issue: Row) => issue.level === 'error') ? 'bg-destructive/5' : ''}>
                    <TableCell>{lang === 'ar' ? row.nameAr || row.name : row.name}</TableCell>
                    <TableCell><span dir="ltr">{row.idNumber || '—'}</span></TableCell>
                    <TableCell><span dir="ltr">{row.bankCode || '—'}</span></TableCell>
                    <TableCell><span dir="ltr" className="font-mono text-xs">{row.iban || '—'}</span></TableCell>
                    <TableCell className="tabular-nums" dir="ltr">{sar(row.basicHalala)}</TableCell>
                    <TableCell className="tabular-nums" dir="ltr">{sar(row.housingHalala)}</TableCell>
                    <TableCell className="tabular-nums" dir="ltr">{sar(row.otherHalala)}</TableCell>
                    <TableCell className="tabular-nums" dir="ltr">{sar(row.deductionsHalala)}</TableCell>
                    <TableCell className="tabular-nums" dir="ltr">{sar(row.netHalala)}</TableCell>
                    <TableCell className="tabular-nums" dir="ltr">{row.workingDays}</TableCell>
                  </TableRow>
                ))}
                {!rows.length && !loading && <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">{t('this-payroll-has-no-lines')}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">{t('the-file-downloads-as')}<bdi dir="ltr">{fileName}</bdi>{t('upload-it-in-al-rajhi-cash-management-wage-protection')}</p>
          {savedNotice && <p className="text-xs leading-relaxed text-muted-foreground">{savedNotice}</p>}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
          <Button variant="outline" onClick={onClose}>{t('close')}</Button>
          <Button variant="outline" onClick={saveCompany} disabled={saving}>{saving ? <Spinner /> : <Save/>}{t('save-account-details')}</Button>
          <Button onClick={download} disabled={!downloadable}><Download/>{t('download-sif')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );

}
