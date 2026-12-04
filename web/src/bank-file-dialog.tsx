import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Save, X } from 'lucide-react';
import { Alert, AlertDescription } from './components/ui/alert';
import { Button } from './components/ui/button';
import { Dialog, DialogContent } from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table';

type Row = Record<string, any>;
type T = (ar: string, en: string) => string;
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
        if (live.current) setError(issue?.message || t('تعذّر بناء الملف','Could not build the file'));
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
      setSavedNotice(t('حُفظت بيانات الحساب لهذا الملف والملفات القادمة.','Account details saved for this and future files.'));
      onSaved();
    } catch (issue: any) {
      setSavedNotice(issue?.message || t('تعذّر الحفظ','Could not save'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open)=>{if(!open)onClose();}}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100vh-48px)] gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{t('ملف الأجور — الراجحي (WPS)','Salary file — Al Rajhi WPS')}</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('ملف .sif يطابق قالب الراجحي: سطر SCR ثم سطر لكل موظف. يُنزّل بترميز CSV UTF-8 بدون سطر عناوين، كما يطلب البنك.','A .sif file in Al Rajhi’s layout for employees under the company’s sponsorship (Saudis included): one SCR line, then one line per employee, downloaded as CSV UTF-8 without a header row.')}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('إغلاق','Close')}><X/></Button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('رقم المنشأة (700 / السجل التجاري)','Employer ID (700 / CR)')}</span><Input dir="ltr" inputMode="numeric" value={employerId} onChange={event => setEmployerId(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="7001234567"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('آيبان حساب الشركة المدينة','Company debit IBAN')}</span><Input dir="ltr" value={debitIban} onChange={event => setDebitIban(event.target.value.toUpperCase().replace(/\s+/g, '').slice(0, 24))} placeholder="SA0000000000000000000000"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('مرجع الدفعة','Payment reference')}</span><Input dir="ltr" value={reference} onChange={event => setReference(event.target.value.slice(0, 35))} placeholder="SAL-2026-11"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('تاريخ الإنشاء','Creation date')}</span><Input dir="ltr" type="date" value={date} onChange={event => setDate(event.target.value)}/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('وقت الإنشاء (HHMM)','Creation time (HHMM)')}</span><Input dir="ltr" inputMode="numeric" value={time} onChange={event => setTime(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1030"/></label>
            <label className="grid gap-2 text-sm"><span className="font-medium">{t('رمز بنك الشركة','Company bank code')}</span><Input dir="ltr" value="RJHI" readOnly aria-readonly="true" className="bg-muted text-muted-foreground"/></label>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/20 p-4 text-sm">
            <span><strong>{rows.length}</strong> {t('موظف','employees')}</span>
            <span><strong dir="ltr">{totalText}</strong> {t('ر.س. صافي التحويل','SAR total net')}</span>
            {excluded.length > 0 && <span className="text-muted-foreground"><strong>{excluded.length}</strong> {t('مستبعد (خارج الكفالة)','excluded (not under kafala)')}</span>}
            <span className={'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ' + (ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-destructive/10 text-destructive')}>
              {ok ? <CheckCircle2 className="size-4"/> : <AlertCircle className="size-4"/>}
              {ok ? (locked ? t('الملف جاهز للتنزيل','Ready to download') : t('اقفل المسير لتنزيل الملف','Lock the payroll to download')) : t(`${issues.length} مشكلة تمنع التنزيل`, `${issues.length} issue(s) block the download`)}
            </span>
            {loading && <span className="text-xs text-muted-foreground">{t('جارٍ الحساب…','Calculating…')}</span>}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 rounded border-input" checked={excludeInvalid} onChange={event => setExcludeInvalid(event.target.checked)}/>
            <span>{t('استثناء الموظفين غير المؤهلين من الملف','Leave out employees with blocking issues')}{blocked.length > 0 && <small className="text-muted-foreground"> ({blocked.length})</small>}</span>
          </label>

          {error && <Alert variant="destructive"><AlertCircle/><AlertDescription>{error}</AlertDescription></Alert>}

          {issues.length > 0 && <Alert variant="destructive"><AlertCircle/><AlertDescription>{issues.slice(0, 4).map((issue, index) => <div key={index}>{issue.message}</div>)}{issues.length > 4 && <div>{t(`و${issues.length - 4} مشكلة أخرى…`, `and ${issues.length - 4} more…`)}</div>}</AlertDescription></Alert>}
          {excluded.length > 0 && <details className="rounded-lg border border-border bg-muted/20 p-3 text-sm"><summary className="cursor-pointer font-medium">{t(`${excluded.length} موظف مستبعد: خارج كفالة الشركة أو حالتها غير مسجّلة`, `${excluded.length} employee(s) left out: not under this company’s sponsorship, or status unrecorded`)}</summary><ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-muted-foreground">{excluded.map((row, index) => <li key={index}>{row.name}{row.reason === 'unknown_sponsorship' ? t(' — حالة الكفالة غير مسجّلة',' — sponsorship status not recorded') : ''}</li>)}</ul></details>}
          {warnings.length > 0 && <details className="rounded-lg border border-border bg-muted/20 p-3 text-sm"><summary className="cursor-pointer font-medium">{t(`${warnings.length} تنبيه غير مانع`, `${warnings.length} non-blocking warning(s)`)}</summary><ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-muted-foreground">{warnings.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul></details>}
          {ok && !locked && <Alert><AlertCircle/><AlertDescription>{t('هذه معاينة فقط. اقفل مسير الرواتب أولاً قبل تنزيل ملف التحويل.','Preview only. Lock the payroll before downloading the transfer file.')}</AlertDescription></Alert>}

          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader><TableRow><TableHead>{t('الموظف','Employee')}</TableHead><TableHead>{t('الهوية','ID')}</TableHead><TableHead>{t('البنك','Bank')}</TableHead><TableHead>{t('الآيبان','IBAN')}</TableHead><TableHead>{t('الأساسي','Basic')}</TableHead><TableHead>{t('السكن','Housing')}</TableHead><TableHead>{t('بدلات أخرى','Other')}</TableHead><TableHead>{t('الاستقطاعات','Deductions')}</TableHead><TableHead>{t('الصافي','Net')}</TableHead><TableHead>{t('أيام','Days')}</TableHead></TableRow></TableHeader>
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
                {!rows.length && !loading && <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">{t('لا توجد بنود في هذا المسير.','This payroll has no lines.')}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">{t('يُنزّل الملف باسم ','The file downloads as ')}<bdi dir="ltr">{fileName}</bdi>{t(' — ارفعه في الراجحي: إدارة النقد ← حماية الأجور ← رفع ملف.',' — upload it in Al Rajhi: Cash Management → Wage Protection → Upload file.')}</p>
          {savedNotice && <p className="text-xs leading-relaxed text-muted-foreground">{savedNotice}</p>}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
          <Button variant="outline" onClick={onClose}>{t('إغلاق','Close')}</Button>
          <Button variant="outline" onClick={saveCompany} disabled={saving}><Save/>{t('حفظ بيانات الحساب','Save account details')}</Button>
          <Button onClick={download} disabled={!downloadable}><Download/>{t('تنزيل .sif','Download .sif')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );

}
