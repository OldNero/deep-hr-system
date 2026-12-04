import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Coins, Download, FileSpreadsheet, FileText, LoaderCircle, Plus, Receipt, RefreshCw, Save, Users, Wallet } from 'lucide-react';

type Row = Record<string, any>;

const EXIT_REASONS = [
  { value: 'employer_termination', ar: 'إنهاء من صاحب العمل', en: 'Employer termination' },
  { value: 'contract_expiration', ar: 'انتهاء العقد', en: 'Contract expiration' },
  { value: 'resignation', ar: 'استقالة', en: 'Resignation' },
  { value: 'article_81_valid_cause', ar: 'إنهاء لعذر مشروع (المادة 81)', en: 'Article 81 valid cause' },
  { value: 'force_majeure', ar: 'قوة قاهرة', en: 'Force majeure' },
  { value: 'marriage_or_maternity_exit', ar: 'زواج أو وضع (المادة 87)', en: 'Marriage or maternity exit' },
] as const;

const STATUS_LABELS: Record<string, [string, string]> = {
  draft: ['مسودة', 'Draft'],
  approved: ['معتمد', 'Approved'],
  paid: ['مدفوع', 'Paid'],
};

function todayRiyadh(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function sarToHalalas(value: string | number): number {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function daysValue(value: string | number): number {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : 0;
}

function legalHint(reason: string, t: (ar: string, en: string) => string): string {
  if (reason === 'resignation') {
    return t(
      'المادة 85: أقل من سنتين 0%، من سنتين إلى أقل من 5 سنوات 33.3%، من 5 إلى أقل من 10 سنوات 66.7%، 10 سنوات فأكثر 100%.',
      'Article 85: under 2 years 0%, 2 to under 5 years 33.3%, 5 to under 10 years 66.7%, 10 years or more 100%.',
    );
  }
  if (reason === 'marriage_or_maternity_exit') {
    return t(
      'المادة 87: تستحق المكافأة كاملة عند ترك العمل بسبب الزواج أو الوضع خلال 6 أشهر من تاريخ العقد.',
      'Article 87: full benefit applies when leaving for marriage or childbirth within 6 months of the contract.',
    );
  }
  if (reason === 'article_81_valid_cause') {
    return t(
      'المادة 81: إنهاء العقد لعذر مشروع مع إشعار، وتستحق المكافأة كاملة وفق المادة 84.',
      'Article 81: termination for a valid cause with notice; the Article 84 benefit is payable in full.',
    );
  }
  if (reason === 'force_majeure') {
    return t('قوة قاهرة: تستحق المكافأة كاملة وفق المادة 84.', 'Force majeure: the Article 84 benefit is payable in full.');
  }
  return t(
    'المادة 84: نصف شهر عن كل سنة من السنوات الخمس الأولى، وشهر كامل عن كل سنة تالية، وتستحق كاملة عند إنهاء صاحب العمل أو انتهاء العقد.',
    'Article 84: half a month for each of the first five years and a full month for each later year; paid in full on employer termination or contract expiry.',
  );
}

function CalculationCard({ preview, t, money, lang }: { preview: Row | null; t: (ar: string, en: string) => string; money: (value: any) => string; lang: string }) {
  if (!preview) {
    return (
      <div className="eosb-card eosb-summary eosb-summary-empty">
        <span className="eosb-summary-icon"><Wallet size={26} /></span>
        <h3>{t('أدخل بيانات التسوية لعرض الحساب', 'Enter the settlement details to preview')}</h3>
        <p>{t('سيظهر هنا تفصيل مكافأة نهاية الخدمة والراتب والإجازات والخصومات فوراً.', 'The EOSB, unpaid salary, leave and deductions breakdown appears here immediately.')}</p>
      </div>
    );
  }
  const rows: Array<[string, string, boolean?]> = [
    [t('مدة الخدمة', 'Service period'), t(`${preview.tenureYears} سنة، ${preview.tenureMonths} شهر، ${preview.tenureDays} يوم`, `${preview.tenureYears}y ${preview.tenureMonths}m ${preview.tenureDays}d`)],
    [t('أول 5 سنوات (المادة 84)', 'First 5 years (Article 84)'), money(preview.first5YearsEosb)],
    [t('ما بعد 5 سنوات (المادة 84)', 'Beyond 5 years (Article 84)'), money(preview.beyond5YearsEosb)],
    [t('إجمالي المكافأة قبل النسبة', 'Gross EOSB before multiplier'), money(preview.grossEosb)],
    [t('نسبة الاستحقاق (المادتان 85 و87)', 'Applied percentage (Articles 85 & 87)'), `${Number(preview.eosbPercent).toFixed(1)}%`],
    [t('صافي مكافأة نهاية الخدمة', 'Net EOSB'), money(preview.netEosb)],
    [t(`راتب غير مدفوع (${preview.unpaidSalaryDays} يوم)`, `Unpaid salary (${preview.unpaidSalaryDays} days)`), money(preview.unpaidSalaryAmount)],
    [t(`إجازة غير مستخدمة (${preview.unusedLeaveDays} يوم)`, `Unused leave (${preview.unusedLeaveDays} days)`), money(preview.unusedLeaveAmount)],
    [t('إجمالي التسوية', 'Total gross settlement'), money(preview.totalGrossSettlement)],
    [t('الخصومات (المادة 88)', 'Deductions (Article 88)'), `− ${money(preview.deductionsAmount)}`],
  ];
  return (
    <div className="eosb-card eosb-summary">
      <div className="eosb-summary-head">
        <div>
          <span className="eyebrow">{t('المستحق النهائي', 'Final entitlement')}</span>
          <strong className="eosb-net">{money(preview.finalNetPayout)}</strong>
        </div>
        <span className={`badge status-${preview.eosbMultiplier >= 1 ? 'approved' : 'draft'} eosb-percent`}>{Number(preview.eosbPercent).toFixed(1)}%</span>
      </div>
      <div className="eosb-breakdown">
        {rows.map(([label, value, strong]) => (
          <div className={strong ? 'eosb-row eosb-row-strong' : 'eosb-row'} key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="eosb-deadline">
        <Receipt size={18} />
        <span>
          {t(`آخر موعد للسداد: ${preview.payoutDeadlineDate}`, `Payout deadline: ${preview.payoutDeadlineDate}`)}
          <b>{t(` (${preview.deadlineDays} يوماً)`, ` (${preview.deadlineDays} days)`)}</b>
        </span>
      </div>
      <small className="eosb-hint">
        {lang === 'ar'
          ? 'تُحسب المكافأة على أساس آخر راتب شهري ومدة الخدمة الفعلية، ثم تُطبق نسبة المادة 85 للاستقالة.'
          : 'The benefit uses the last monthly wage and actual service, then the Article 85 resignation percentage.'}
      </small>
    </div>
  );
}

function statusLabel(status: string, t: (ar: string, en: string) => string): string {
  const labels = STATUS_LABELS[status] || [status, status];
  return t(labels[0], labels[1]);
}

export function EosbPage({ data, api, t, money, showToast, fmtDate, lang }: {
  data: Row;
  api: (path: string, options?: RequestInit) => Promise<any>;
  t: (ar: string, en: string) => string;
  money: (value: any) => string;
  showToast: (message: string) => void;
  fmtDate: (value: any) => string;
  lang: string;
}) {
  const employees = useMemo(
    () => (Array.isArray(data?.employees) ? data.employees : []).filter((employee: Row) => employee.status !== 'archived' && employee.workerStatus !== 'ended'),
    [data?.employees],
  );
  const [form, setForm] = useState<Row>({
    employeeId: '',
    hireDate: '',
    lastWorkingDay: todayRiyadh(),
    exitReason: 'resignation',
    lastMonthlyWage: '',
    unpaidSalaryDays: '0',
    unusedLeaveDays: '0',
    deductionsAmount: '0',
    deductionsNotes: '',
  });
  const [preview, setPreview] = useState<Row | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [busy, setBusy] = useState(false);
  const [records, setRecords] = useState<Row[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');

  const selectedEmployee = employees.find((employee: Row) => employee.id === form.employeeId);

  async function loadRecords(filter = statusFilter) {
    setListLoading(true);
    try {
      const rows = await api(`/api/eosb${filter ? `?status=${encodeURIComponent(filter)}` : ''}`);
      setRecords(Array.isArray(rows) ? rows : []);
    } catch (error: any) {
      showToast(error.message || t('تعذر تحميل التسويات', 'Unable to load settlements'));
    } finally {
      setListLoading(false);
    }
  }

  useEffect(() => { loadRecords(); }, [statusFilter]);

  useEffect(() => {
    if (!form.employeeId && employees.length) chooseEmployee(employees[0]);
  }, [employees.length]);

  async function chooseEmployee(employee: Row) {
    const total = Number(employee.totalSalaryHalala) || 0;
    const fallback = (Number(employee.basicSalaryHalala) || 0) + (Number(employee.allowancesHalala) || 0);
    const wage = total || fallback;
    setForm(current => ({
      ...current,
      employeeId: employee.id,
      hireDate: employee.joinDate || '',
      lastMonthlyWage: wage ? (wage / 100).toFixed(2) : '',
      unpaidSalaryDays: '0',
      unusedLeaveDays: '0',
      deductionsAmount: '0',
      deductionsNotes: '',
    }));
    try {
      const detail = await api(`/api/employees/${employee.id}`);
      const available = Number(detail?.leaveBalance?.availableDays);
      if (Number.isFinite(available) && available >= 0) {
        setForm(current => current.employeeId === employee.id ? { ...current, unusedLeaveDays: available.toFixed(2) } : current);
      }
    } catch {
      // Leave balance is optional; the settlement can still be previewed.
    }
  }

  const payload = useMemo(() => ({
    employeeId: form.employeeId,
    hireDate: form.hireDate,
    lastWorkingDay: form.lastWorkingDay,
    exitReason: form.exitReason,
    lastMonthlyWage: sarToHalalas(form.lastMonthlyWage),
    unpaidSalaryDays: daysValue(form.unpaidSalaryDays),
    unusedLeaveDays: daysValue(form.unusedLeaveDays),
    deductionsAmount: sarToHalalas(form.deductionsAmount),
    deductionsNotes: form.deductionsNotes || '',
  }), [form]);

  useEffect(() => {
    if (!payload.employeeId || !payload.hireDate || !payload.lastWorkingDay || payload.lastMonthlyWage <= 0) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await api('/api/eosb/preview', { method: 'POST', body: JSON.stringify(payload) });
        if (!cancelled) {
          setPreview(result);
          setPreviewError('');
        }
      } catch (error: any) {
        if (!cancelled) {
          setPreview(null);
          setPreviewError(error.message || t('تعذر حساب التسوية', 'Unable to calculate the settlement'));
        }
      }
    }, 260);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [payload]);

  async function saveDraft() {
    if (!form.employeeId) return showToast(t('اختر موظفاً أولاً', 'Select an employee first'));
    if (!form.lastWorkingDay) return showToast(t('أدخل آخر يوم عمل', 'Enter the last working day'));
    setBusy(true);
    try {
      const created = await api('/api/eosb', { method: 'POST', body: JSON.stringify(payload) });
      setRecords(current => [created, ...current]);
      showToast(t('تم حفظ التسوية كمسودة', 'Settlement saved as a draft'));
    } catch (error: any) {
      showToast(error.message || t('تعذر حفظ التسوية', 'Unable to save the settlement'));
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(record: Row, status: 'approved' | 'paid') {
    let markEmployeeEnded = false;
    if (status === 'approved') {
      markEmployeeEnded = window.confirm(t(
        'هل تريد اعتماد التسوية وتحويل الموظف إلى منتهي الخدمة؟',
        'Approve the settlement and mark the employee as ended?',
      ));
    }
    setBusy(true);
    try {
      const updated = await api(`/api/eosb/${record.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, version: record.version, markEmployeeEnded, reason: '' }),
      });
      setRecords(current => current.map(item => item.id === updated.id ? updated : item));
      showToast(status === 'approved' ? t('تم اعتماد التسوية', 'Settlement approved') : t('تم تسجيل الدفع', 'Payment recorded'));
    } catch (error: any) {
      showToast(error.message || t('تعذر تحديث الحالة', 'Unable to update the status'));
    } finally {
      setBusy(false);
    }
  }

  function resetForm() {
    const first = employees[0];
    if (first) chooseEmployee(first);
    else setForm({ employeeId: '', hireDate: '', lastWorkingDay: todayRiyadh(), exitReason: 'resignation', lastMonthlyWage: '', unpaidSalaryDays: '0', unusedLeaveDays: '0', deductionsAmount: '0', deductionsNotes: '' });
  }

  return (
    <div className="eosb-page">
      <section className="eosb-hero eosb-card">
        <div>
          <span className="eyebrow"><Coins size={14} /> {t('الموارد البشرية', 'Human resources')}</span>
          <h2>{t('تصفية نهاية الخدمة', 'End-of-service settlement')}</h2>
          <p>{t('احسب مكافأة نهاية الخدمة والمستحقات النهائية وفق المواد 84 و85 و87 و88، ثم اطبع المخالصة النهائية.', 'Calculate the end-of-service benefit and final pay under Articles 84, 85, 87 and 88, then print the final clearance.')}</p>
        </div>
        <div className="eosb-hero-actions">
          <button className="button secondary" onClick={() => loadRecords()} disabled={listLoading}>
            <RefreshCw size={16} /> {t('تحديث', 'Refresh')}
          </button>
          <a className="button secondary" href={`/api/eosb/export/xlsx${statusFilter ? `?status=${statusFilter}` : ''}`}>
            <FileSpreadsheet size={16} /> {t('تصدير Excel', 'Export Excel')}
          </a>
        </div>
      </section>

      <div className="eosb-grid">
        <section className="eosb-card">
          <div className="eosb-card-head">
            <div>
              <h3>{t('بيانات التسوية', 'Settlement details')}</h3>
              <p>{t('اختر الموظف ثم راجع بياناته قبل الحساب.', 'Choose the employee, then review the details before calculating.')}</p>
            </div>
            <button className="text-button" onClick={resetForm}><Plus size={15} /> {t('تسوية جديدة', 'New settlement')}</button>
          </div>

          <div className="form-grid">
            <label className="full">
              <span>{t('الموظف', 'Employee')}</span>
              <select value={form.employeeId} onChange={event => { const employee = employees.find((item: Row) => item.id === event.target.value); if (employee) chooseEmployee(employee); }}>
                <option value="">{t('اختر موظفاً', 'Select an employee')}</option>
                {employees.map((employee: Row) => (
                  <option key={employee.id} value={employee.id}>{employee.nameAr || employee.nameEn}{employee.iqamaNumber ? ` — ${employee.iqamaNumber}` : ''}</option>
                ))}
              </select>
            </label>
            <label>
              <span>{t('تاريخ المباشرة', 'Hire date')}</span>
              <input value={form.hireDate} readOnly className="eosb-readonly" />
            </label>
            <label>
              <span>{t('آخر يوم عمل', 'Last working day')}</span>
              <input type="date" value={form.lastWorkingDay} onChange={event => setForm({ ...form, lastWorkingDay: event.target.value })} />
            </label>
            <label>
              <span>{t('سبب انتهاء العلاقة', 'Exit reason')}</span>
              <select value={form.exitReason} onChange={event => setForm({ ...form, exitReason: event.target.value })}>
                {EXIT_REASONS.map(reason => <option key={reason.value} value={reason.value}>{lang === 'ar' ? reason.ar : reason.en}</option>)}
              </select>
            </label>
            <label>
              <span>{t('الراتب الشهري الأخير (ريال)', 'Last monthly wage (SAR)')}</span>
              <input type="number" min="0" step="0.01" value={form.lastMonthlyWage} onChange={event => setForm({ ...form, lastMonthlyWage: event.target.value })} />
            </label>
            <label>
              <span>{t('أيام راتب غير مدفوعة', 'Unpaid salary days')}</span>
              <input type="number" min="0" step="0.01" value={form.unpaidSalaryDays} onChange={event => setForm({ ...form, unpaidSalaryDays: event.target.value })} />
            </label>
            <label>
              <span>{t('أيام إجازة غير مستخدمة', 'Unused leave days')}</span>
              <input type="number" min="0" step="0.01" value={form.unusedLeaveDays} onChange={event => setForm({ ...form, unusedLeaveDays: event.target.value })} />
            </label>
            <label>
              <span>{t('مبلغ الخصومات (ريال)', 'Deductions (SAR)')}</span>
              <input type="number" min="0" step="0.01" value={form.deductionsAmount} onChange={event => setForm({ ...form, deductionsAmount: event.target.value })} />
            </label>
            <label className="full">
              <span>{t('ملاحظات الخصومات (اختياري)', 'Deduction notes (optional)')}</span>
              <textarea rows={2} value={form.deductionsNotes} onChange={event => setForm({ ...form, deductionsNotes: event.target.value })} placeholder={t('مثال: سلفة أو عهدة غير مسددة', 'Example: outstanding advance or custody')} />
            </label>
          </div>
          <div className="eosb-hint-box">
            <Receipt size={16} />
            <span>{legalHint(form.exitReason, t)}</span>
          </div>
          {previewError && <div className="notice danger">{previewError}</div>}
          <div className="eosb-form-actions">
            <button className="button primary" onClick={saveDraft} disabled={busy || !form.employeeId}>
              {busy ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />} {t('حفظ كمسودة', 'Save draft')}
            </button>
            <small>{t('يمكن اعتماد التسوية بعد الحفظ، ثم تسجيل الدفع.', 'After saving, approve the settlement and then record payment.')}</small>
          </div>
        </section>

        <CalculationCard preview={preview} t={t} money={money} lang={lang} />
      </div>

      <section className="eosb-card eosb-list">
        <div className="eosb-card-head">
          <div>
            <h3>{t('التسويات المحفوظة', 'Saved settlements')}</h3>
            <p>{t('اعتمد التسوية ثم سجّل الدفع، وحمّل المخالصة الرسمية.', 'Approve a settlement, record payment, and download the official clearance.')}</p>
          </div>
          <select className="eosb-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value="">{t('كل الحالات', 'All statuses')}</option>
            <option value="draft">{t('مسودة', 'Draft')}</option>
            <option value="approved">{t('معتمد', 'Approved')}</option>
            <option value="paid">{t('مدفوع', 'Paid')}</option>
          </select>
        </div>
        {listLoading ? (
          <div className="eosb-empty"><LoaderCircle size={22} className="spin" /> {t('جارٍ التحميل…', 'Loading…')}</div>
        ) : records.length === 0 ? (
          <div className="eosb-empty">
            <span className="eosb-summary-icon"><Users size={24} /></span>
            <h3>{t('لا توجد تسويات بعد', 'No settlements yet')}</h3>
            <p>{t('أنشئ تسوية جديدة من النموذج أعلاه.', 'Create a new settlement from the form above.')}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('الموظف', 'Employee')}</th>
                  <th>{t('آخر يوم عمل', 'Last working day')}</th>
                  <th>{t('سبب الانتهاء', 'Exit reason')}</th>
                  <th>{t('مدة الخدمة', 'Service')}</th>
                  <th>{t('إجمالي التسوية', 'Gross')}</th>
                  <th>{t('صافي المستحق', 'Net payout')}</th>
                  <th>{t('آخر موعد للسداد', 'Deadline')}</th>
                  <th>{t('الحالة', 'Status')}</th>
                  <th>{t('إجراءات', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record: Row) => (
                  <tr key={record.id}>
                    <td><strong>{lang === 'ar' ? record.employeeNameAr : (record.employeeNameEn || record.employeeNameAr)}</strong><small>{record.employeeIqamaNumber}</small></td>
                    <td>{fmtDate(record.lastWorkingDay)}</td>
                    <td>{lang === 'ar' ? record.exitReasonAr : record.exitReasonEn}</td>
                    <td>{t(`${record.tenureYears}س ${record.tenureMonths}ش ${record.tenureDays}ي`, `${record.tenureYears}y ${record.tenureMonths}m ${record.tenureDays}d`)}</td>
                    <td>{money(record.totalGrossSettlement)}</td>
                    <td><strong>{money(record.finalNetPayout)}</strong></td>
                    <td>{fmtDate(record.payoutDeadlineDate)}</td>
                    <td><span className={`badge status-${record.status}`}>{statusLabel(record.status, t)}</span></td>
                    <td>
                      <div className="eosb-actions">
                        {record.status === 'draft' && (
                          <button className="button small secondary" onClick={() => changeStatus(record, 'approved')} disabled={busy}>
                            <CheckCircle2 size={14} /> {t('اعتماد', 'Approve')}
                          </button>
                        )}
                        {record.status === 'approved' && (
                          <button className="button small primary" onClick={() => changeStatus(record, 'paid')} disabled={busy}>
                            <CheckCircle2 size={14} /> {t('تسجيل الدفع', 'Mark paid')}
                          </button>
                        )}
                        <a className="button small secondary" href={`/api/eosb/${record.id}/export/docx`} title={t('تحميل Word', 'Download Word')}><FileText size={14} /> DOCX</a>
                        <a className="button small secondary" href={`/api/eosb/${record.id}/export/pdf`} title={t('تحميل PDF', 'Download PDF')}><Download size={14} /> PDF</a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

