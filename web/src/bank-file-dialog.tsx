import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Save, X } from 'lucide-react';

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
    <div className="modal-overlay">
      <section className="modal wide" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>{t('ملف الأجور — الراجحي (WPS)','Salary file — Al Rajhi WPS')}</h2>
            <p>{t('ملف .sif يطابق قالب الراجحي: سطر SCR ثم سطر لكل موظف. يُنزّل بترميز CSV UTF-8 بدون سطر عناوين، كما يطلب البنك.','A .sif file in Al Rajhi’s layout for employees under the company’s sponsorship (Saudis included): one SCR line, then one line per employee, downloaded as CSV UTF-8 without a header row.')}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label={t('إغلاق','Close')}><X size={20}/></button>
        </div>

        <div className="modal-body">
          <div className="form-grid">
            <label>
              <span>{t('رقم المنشأة (700 / السجل التجاري)','Employer ID (700 / CR)')}</span>
              <input dir="ltr" inputMode="numeric" value={employerId} onChange={event => setEmployerId(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="7001234567"/>
            </label>
            <label>
              <span>{t('آيبان حساب الشركة المدينة','Company debit IBAN')}</span>
              <input dir="ltr" value={debitIban} onChange={event => setDebitIban(event.target.value.toUpperCase().replace(/\s+/g, '').slice(0, 24))} placeholder="SA0000000000000000000000"/>
            </label>
            <label>
              <span>{t('مرجع الدفعة','Payment reference')}</span>
              <input dir="ltr" value={reference} onChange={event => setReference(event.target.value.slice(0, 35))} placeholder="SAL-2026-11"/>
            </label>
            <label>
              <span>{t('تاريخ الإنشاء','Creation date')}</span>
              <input dir="ltr" type="date" value={date} onChange={event => setDate(event.target.value)}/>
            </label>
            <label>
              <span>{t('وقت الإنشاء (HHMM)','Creation time (HHMM)')}</span>
              <input dir="ltr" inputMode="numeric" value={time} onChange={event => setTime(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1030"/>
            </label>
            <label>
              <span>{t('رمز بنك الشركة','Company bank code')}</span>
              <input dir="ltr" value="RJHI" readOnly aria-readonly="true" className="computed-field"/>
            </label>
          </div>

          <div className="bank-file-summary">
            <span className="bank-file-stat"><strong>{rows.length}</strong> {t('موظف','employees')}</span>
            <span className="bank-file-stat"><strong dir="ltr">{totalText}</strong> {t('ر.س. صافي التحويل','SAR total net')}</span>
            {excluded.length > 0 && <span className="bank-file-stat muted"><strong>{excluded.length}</strong> {t('مستبعد (خارج الكفالة)','excluded (not under kafala)')}</span>}
            <span className={'bank-file-state ' + (ok ? 'is-ok' : 'is-bad')}>
              {ok ? <CheckCircle2 size={16}/> : <AlertCircle size={16}/>}
              {ok ? (locked ? t('الملف جاهز للتنزيل','Ready to download') : t('اقفل المسير لتنزيل الملف','Lock the payroll to download')) : t(`${issues.length} مشكلة تمنع التنزيل`, `${issues.length} issue(s) block the download`)}
            </span>
            {loading && <span className="bank-file-state muted">{t('جارٍ الحساب…','Calculating…')}</span>}
          </div>

          <label className="bank-file-toggle">
            <input type="checkbox" checked={excludeInvalid} onChange={event => setExcludeInvalid(event.target.checked)}/>
            <span>{t('استثناء الموظفين غير المؤهلين من الملف','Leave out employees with blocking issues')}{blocked.length > 0 && <small> ({blocked.length})</small>}</span>
          </label>

          {error && <div className="notice danger" role="alert"><AlertCircle size={16}/><span>{error}</span></div>}

          {issues.length > 0 && <div className="notice danger bank-file-issues" role="alert"><AlertCircle size={17}/><span>{issues.slice(0, 4).map((issue, index) => <div key={index}>{issue.message}</div>)}{issues.length > 4 && <div>{t(`و${issues.length - 4} مشكلة أخرى…`, `and ${issues.length - 4} more…`)}</div>}</span></div>}
          {excluded.length > 0 && <details className="bank-file-warnings"><summary>{t(`${excluded.length} موظف مستبعد: خارج كفالة الشركة أو حالتها غير مسجّلة`, `${excluded.length} employee(s) left out: not under this company’s sponsorship, or status unrecorded`)}</summary><ul>{excluded.map((row, index) => <li key={index}>{row.name}{row.reason === 'unknown_sponsorship' ? t(' — حالة الكفالة غير مسجّلة',' — sponsorship status not recorded') : ''}</li>)}</ul></details>}
          {warnings.length > 0 && <details className="bank-file-warnings"><summary>{t(`${warnings.length} تنبيه غير مانع`, `${warnings.length} non-blocking warning(s)`)}</summary><ul>{warnings.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul></details>}
          {ok && !locked && <div className="notice" role="status"><AlertCircle size={16}/><span>{t('هذه معاينة فقط. اقفل مسير الرواتب أولاً قبل تنزيل ملف التحويل.','Preview only. Lock the payroll before downloading the transfer file.')}</span></div>}

          <div className="table-wrap bank-file-table">
            <table>
              <thead>
                <tr>
                  <th>{t('الموظف','Employee')}</th>
                  <th>{t('الهوية','ID')}</th>
                  <th>{t('البنك','Bank')}</th>
                  <th>{t('الآيبان','IBAN')}</th>
                  <th>{t('الأساسي','Basic')}</th>
                  <th>{t('السكن','Housing')}</th>
                  <th>{t('بدلات أخرى','Other')}</th>
                  <th>{t('الاستقطاعات','Deductions')}</th>
                  <th>{t('الصافي','Net')}</th>
                  <th>{t('أيام','Days')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.employeeId} className={row.issues?.some((issue: Row) => issue.level === 'error') ? 'is-blocked' : ''}>
                    <td>{lang === 'ar' ? row.nameAr || row.name : row.name}</td>
                    <td><span dir="ltr">{row.idNumber || '—'}</span></td>
                    <td><span dir="ltr">{row.bankCode || '—'}</span></td>
                    <td><span dir="ltr" className="bank-file-iban">{row.iban || '—'}</span></td>
                    <td className="tabular" dir="ltr">{sar(row.basicHalala)}</td>
                    <td className="tabular" dir="ltr">{sar(row.housingHalala)}</td>
                    <td className="tabular" dir="ltr">{sar(row.otherHalala)}</td>
                    <td className="tabular" dir="ltr">{sar(row.deductionsHalala)}</td>
                    <td className="tabular" dir="ltr">{sar(row.netHalala)}</td>
                    <td className="tabular" dir="ltr">{row.workingDays}</td>
                  </tr>
                ))}
                {!rows.length && !loading && <tr><td colSpan={10} className="muted">{t('لا توجد بنود في هذا المسير.','This payroll has no lines.')}</td></tr>}
              </tbody>
            </table>
          </div>

          <p className="dialog-note">{t('يُنزّل الملف باسم ','The file downloads as ')}<bdi dir="ltr">{fileName}</bdi>{t(' — ارفعه في الراجحي: إدارة النقد ← حماية الأجور ← رفع ملف.',' — upload it in Al Rajhi: Cash Management → Wage Protection → Upload file.')}</p>
          {savedNotice && <p className="dialog-note">{savedNotice}</p>}
        </div>

        <div className="modal-footer">
          <button className="button secondary" onClick={onClose}>{t('إغلاق','Close')}</button>
          <button className="button secondary" onClick={saveCompany} disabled={saving}><Save size={16}/>{t('حفظ بيانات الحساب','Save account details')}</button>
          <button className="button primary" onClick={download} disabled={!downloadable}><Download size={16}/>{t('تنزيل .sif','Download .sif')}</button>
        </div>
      </section>
    </div>
  );
}
