import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Coins, Download, FileSpreadsheet, FileText, LoaderCircle, Pencil, Plus, Receipt, RefreshCw, Save, Users, Wallet, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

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

function statusLabel(status: string, t: (ar: string, en: string) => string): string {
  const labels = STATUS_LABELS[status] || [status, status];
  return t(labels[0], labels[1]);
}

function statusVariant(status: string): 'default' | 'secondary' | 'outline' {
  if (status === 'approved') return 'default';
  if (status === 'paid') return 'outline';
  return 'secondary';
}

function CalculationCard({ preview, t, money, lang }: { preview: Row | null; t: (ar: string, en: string) => string; money: (value: any) => string; lang: string }) {
  if (!preview) {
    return (
      <Card className="flex min-h-[420px] flex-col items-center justify-center text-center">
        <CardContent className="flex flex-col items-center gap-3 px-6">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Wallet className="size-6" />
          </span>
          <h3 className="font-medium">{t('أدخل بيانات التسوية لعرض الحساب', 'Enter the settlement details to preview')}</h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            {t('سيظهر هنا تفصيل مكافأة نهاية الخدمة والراتب والإجازات والخصومات فوراً.', 'The EOSB, unpaid salary, leave and deductions breakdown appears here immediately.')}
          </p>
        </CardContent>
      </Card>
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
    <Card className="h-fit">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('المستحق النهائي', 'Final entitlement')}</span>
            <CardTitle className="mt-1 text-3xl tabular-nums">{money(preview.finalNetPayout)}</CardTitle>
          </div>
          <Badge variant={Number(preview.eosbMultiplier) >= 1 ? 'default' : 'secondary'} className="tabular-nums">
            {Number(preview.eosbPercent).toFixed(1)}%
          </Badge>
        </div>
        <CardDescription>
          {t('محسوبة على أساس آخر راتب شهري ومدة الخدمة الفعلية.', 'Based on the last monthly wage and actual service.')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 border-b border-border/60 py-1.5 last:border-0">
            <span className="text-sm text-muted-foreground">{label}</span>
            <strong className="text-sm tabular-nums">{value}</strong>
          </div>
        ))}
        <Separator className="my-3" />
        <div className="flex items-center justify-between gap-4 rounded-lg bg-muted/40 px-3 py-3">
          <span className="text-sm font-medium">{t('صافي المستحق النهائي', 'Final net payout')}</span>
          <strong className="text-lg tabular-nums">{money(preview.finalNetPayout)}</strong>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
          <Receipt className="size-4 shrink-0" />
          <span>
            {t(`آخر موعد للسداد: ${preview.payoutDeadlineDate}`, `Payout deadline: ${preview.payoutDeadlineDate}`)}
            <b>{t(` (${preview.deadlineDays} يوماً)`, ` (${preview.deadlineDays} days)`)}</b>
          </span>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {lang === 'ar'
            ? 'تُحسب المكافأة على أساس آخر راتب شهري ومدة الخدمة الفعلية، ثم تُطبق نسبة المادة 85 للاستقالة.'
            : 'The benefit uses the last monthly wage and actual service, then the Article 85 resignation percentage.'}
        </p>
      </CardContent>
    </Card>
  );
}

export function EosbPage({
  data,
  api,
  t,
  money,
  showToast,
  fmtDate,
  lang,
  PageHeading,
}: {
  data: Row;
  api: (path: string, options?: RequestInit) => Promise<any>;
  t: (ar: string, en: string) => string;
  money: (value: any) => string;
  showToast: (message: string) => void;
  fmtDate: (value: any) => string;
  lang: string;
  PageHeading: React.ComponentType<any>;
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
  const [editing, setEditing] = useState<Row | null>(null);

  const employeeOptions = useMemo(() => {
    const rows = [...employees];
    if (editing?.employee && !rows.some((item: Row) => item.id === editing.employeeId)) {
      rows.unshift(editing.employee);
    }
    return rows;
  }, [employees, editing]);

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
      const body = editing ? { ...payload, version: editing.version } : payload;
      const saved = await api(editing ? `/api/eosb/${editing.id}` : '/api/eosb', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      });
      setRecords(current => editing
        ? current.map(item => item.id === saved.id ? saved : item)
        : [saved, ...current]);
      showToast(editing ? t('تم تحديث المسودة', 'Draft updated') : t('تم حفظ التسوية كمسودة', 'Settlement saved as a draft'));
      setEditing(null);
    } catch (error: any) {
      showToast(error.message || (editing ? t('تعذر تحديث التسوية', 'Unable to update the settlement') : t('تعذر حفظ التسوية', 'Unable to save the settlement')));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(record: Row) {
    setEditing(record);
    setForm({
      employeeId: record.employeeId,
      hireDate: record.hireDate || '',
      lastWorkingDay: record.lastWorkingDay || todayRiyadh(),
      exitReason: record.exitReason || 'resignation',
      lastMonthlyWage: (Number(record.lastMonthlyWage || 0) / 100).toFixed(2),
      unpaidSalaryDays: String(record.unpaidSalaryDays ?? 0),
      unusedLeaveDays: String(record.unusedLeaveDays ?? 0),
      deductionsAmount: (Number(record.deductionsAmount || 0) / 100).toFixed(2),
      deductionsNotes: record.deductionsNotes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditing(null);
    resetForm();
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
    setEditing(null);
    const first = employees[0];
    if (first) chooseEmployee(first);
    else setForm({ employeeId: '', hireDate: '', lastWorkingDay: todayRiyadh(), exitReason: 'resignation', lastMonthlyWage: '', unpaidSalaryDays: '0', unusedLeaveDays: '0', deductionsAmount: '0', deductionsNotes: '' });
  }

  return (
    <>
      <PageHeading
        title={t('تصفية نهاية الخدمة', 'End-of-service settlement')}
        description={t('احسب مكافأة نهاية الخدمة والمستحقات النهائية وفق المواد 84 و85 و87 و88، ثم اطبع المخالصة النهائية.', 'Calculate the end-of-service benefit and final pay under Articles 84, 85, 87 and 88, then print the final clearance.')}
        action={resetForm}
        actionLabel={t('تسوية جديدة', 'New settlement')}
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => loadRecords()} disabled={listLoading}>
              <RefreshCw className={listLoading ? 'animate-spin' : ''} />
              {t('تحديث', 'Refresh')}
            </Button>
            <Button asChild variant="outline">
              <a href={`/api/eosb/export/xlsx${statusFilter ? `?status=${statusFilter}` : ''}`}>
                <FileSpreadsheet /> {t('تصدير Excel', 'Export Excel')}
              </a>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_390px]">
        <Card>
          <CardHeader>
            <CardTitle>{editing ? t('تعديل مسودة التسوية', 'Edit settlement draft') : t('بيانات التسوية', 'Settlement details')}</CardTitle>
            <CardDescription>{editing ? t('عدّل بيانات التسوية ثم احفظ التعديلات؛ يُعاد الحساب تلقائياً.', 'Update the settlement details and save; the values are recalculated automatically.') : t('اختر الموظف ثم راجع بياناته قبل الحساب.', 'Choose the employee, then review the details before calculating.')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>{t('الموظف', 'Employee')}</Label>
                <Select
                  value={form.employeeId || undefined}
                  disabled={Boolean(editing)}
                  onValueChange={(value) => {
                    const employee = employeeOptions.find((item: Row) => item.id === value);
                    if (employee) chooseEmployee(employee);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t('اختر موظفاً', 'Select an employee')} />
                  </SelectTrigger>
                  <SelectContent>
                    {employeeOptions.map((employee: Row) => (
                      <SelectItem key={employee.id} value={employee.id}>
                        {employee.nameAr || employee.nameEn}
                        {employee.iqamaNumber ? ` — ${employee.iqamaNumber}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editing && (
                  <small className="text-xs text-muted-foreground">{t('لا يمكن تغيير الموظف في مسودة محفوظة.', 'The employee of a saved draft cannot be changed.')}</small>
                )}
              </div>

              <div className="space-y-2">
                <Label>{t('تاريخ المباشرة', 'Hire date')}</Label>
                <Input value={form.hireDate} readOnly className="bg-muted/40" />
              </div>

              <div className="space-y-2">
                <Label>{t('آخر يوم عمل', 'Last working day')}</Label>
                <Input type="date" value={form.lastWorkingDay} onChange={event => setForm({ ...form, lastWorkingDay: event.target.value })} />
              </div>

              <div className="space-y-2">
                <Label>{t('سبب انتهاء العلاقة', 'Exit reason')}</Label>
                <Select value={form.exitReason} onValueChange={(value) => setForm({ ...form, exitReason: value })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXIT_REASONS.map(reason => (
                      <SelectItem key={reason.value} value={reason.value}>
                        {lang === 'ar' ? reason.ar : reason.en}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{t('الراتب الشهري الأخير (ريال)', 'Last monthly wage (SAR)')}</Label>
                <Input type="number" min="0" step="0.01" value={form.lastMonthlyWage} onChange={event => setForm({ ...form, lastMonthlyWage: event.target.value })} />
              </div>

              <div className="space-y-2">
                <Label>{t('أيام راتب غير مدفوعة', 'Unpaid salary days')}</Label>
                <Input type="number" min="0" step="0.01" value={form.unpaidSalaryDays} onChange={event => setForm({ ...form, unpaidSalaryDays: event.target.value })} />
              </div>

              <div className="space-y-2">
                <Label>{t('أيام إجازة غير مستخدمة', 'Unused leave days')}</Label>
                <Input type="number" min="0" step="0.01" value={form.unusedLeaveDays} onChange={event => setForm({ ...form, unusedLeaveDays: event.target.value })} />
              </div>

              <div className="space-y-2">
                <Label>{t('مبلغ الخصومات (ريال)', 'Deductions (SAR)')}</Label>
                <Input type="number" min="0" step="0.01" value={form.deductionsAmount} onChange={event => setForm({ ...form, deductionsAmount: event.target.value })} />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label>{t('ملاحظات الخصومات (اختياري)', 'Deduction notes (optional)')}</Label>
                <Textarea
                  rows={2}
                  value={form.deductionsNotes}
                  onChange={event => setForm({ ...form, deductionsNotes: event.target.value })}
                  placeholder={t('مثال: سلفة أو عهدة غير مسددة', 'Example: outstanding advance or custody')}
                />
              </div>
            </div>

            <div className="flex gap-2 rounded-lg border border-border bg-muted/40 px-3 py-3 text-xs leading-5 text-muted-foreground">
              <Receipt className="mt-0.5 size-4 shrink-0" />
              <span>{legalHint(form.exitReason, t)}</span>
            </div>

            {previewError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">
                {previewError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={saveDraft} disabled={busy || !form.employeeId}>
                {busy ? <LoaderCircle className="animate-spin" /> : <Save />}
                {editing ? t('حفظ التعديلات', 'Update draft') : t('حفظ كمسودة', 'Save draft')}
              </Button>
              {editing && (
                <Button type="button" variant="outline" onClick={cancelEdit} disabled={busy}>
                  <X /> {t('إلغاء التعديل', 'Cancel edit')}
                </Button>
              )}
              <small className="text-xs text-muted-foreground">{editing ? t('سيُعاد حساب المكافأة وفق البيانات المعدّلة.', 'The benefit is recalculated from the edited details.') : t('يمكن اعتماد التسوية بعد الحفظ، ثم تسجيل الدفع.', 'After saving, approve the settlement and then record payment.')}</small>
            </div>
          </CardContent>
        </Card>

        <CalculationCard preview={preview} t={t} money={money} lang={lang} />
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>{t('التسويات المحفوظة', 'Saved settlements')}</CardTitle>
              <CardDescription>{t('اعتمد التسوية ثم سجّل الدفع، وحمّل المخالصة الرسمية.', 'Approve a settlement, record payment, and download the official clearance.')}</CardDescription>
            </div>
            <Select value={statusFilter || 'all'} onValueChange={(value) => setStatusFilter(value === 'all' ? '' : value)}>
              <SelectTrigger size="sm" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('كل الحالات', 'All statuses')}</SelectItem>
                <SelectItem value="draft">{t('مسودة', 'Draft')}</SelectItem>
                <SelectItem value="approved">{t('معتمد', 'Approved')}</SelectItem>
                <SelectItem value="paid">{t('مدفوع', 'Paid')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {listLoading ? (
            <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="animate-spin" /> {t('جارٍ التحميل…', 'Loading…')}
            </div>
          ) : records.length === 0 ? (
            <div className="flex min-h-52 flex-col items-center justify-center gap-3 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <Users className="size-5" />
              </span>
              <div>
                <p className="font-medium">{t('لا توجد تسويات بعد', 'No settlements yet')}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t('أنشئ تسوية جديدة من النموذج أعلاه.', 'Create a new settlement from the form above.')}</p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('الموظف', 'Employee')}</TableHead>
                    <TableHead>{t('آخر يوم عمل', 'Last working day')}</TableHead>
                    <TableHead>{t('سبب الانتهاء', 'Exit reason')}</TableHead>
                    <TableHead>{t('مدة الخدمة', 'Service')}</TableHead>
                    <TableHead>{t('إجمالي التسوية', 'Gross')}</TableHead>
                    <TableHead>{t('صافي المستحق', 'Net payout')}</TableHead>
                    <TableHead>{t('آخر موعد للسداد', 'Deadline')}</TableHead>
                    <TableHead>{t('الحالة', 'Status')}</TableHead>
                    <TableHead>{t('إجراءات', 'Actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.map((record: Row) => (
                    <TableRow key={record.id}>
                      <TableCell>
                        <strong className="block text-sm">{lang === 'ar' ? record.employeeNameAr : (record.employeeNameEn || record.employeeNameAr)}</strong>
                        <small className="text-xs text-muted-foreground" dir="ltr">{record.employeeIqamaNumber}</small>
                      </TableCell>
                      <TableCell>{fmtDate(record.lastWorkingDay)}</TableCell>
                      <TableCell>{lang === 'ar' ? record.exitReasonAr : record.exitReasonEn}</TableCell>
                      <TableCell>{t(`${record.tenureYears}س ${record.tenureMonths}ش ${record.tenureDays}ي`, `${record.tenureYears}y ${record.tenureMonths}m ${record.tenureDays}d`)}</TableCell>
                      <TableCell className="tabular-nums">{money(record.totalGrossSettlement)}</TableCell>
                      <TableCell className="font-medium tabular-nums">{money(record.finalNetPayout)}</TableCell>
                      <TableCell>{fmtDate(record.payoutDeadlineDate)}</TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(record.status)}>{statusLabel(record.status, t)}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {record.status === 'draft' && (
                            <Button type="button" size="sm" variant="outline" onClick={() => startEdit(record)} disabled={busy}>
                              <Pencil /> {t('تعديل', 'Edit')}
                            </Button>
                          )}
                          {record.status === 'draft' && (
                            <Button type="button" size="sm" variant="outline" onClick={() => changeStatus(record, 'approved')} disabled={busy}>
                              <CheckCircle2 /> {t('اعتماد', 'Approve')}
                            </Button>
                          )}
                          {record.status === 'approved' && (
                            <Button type="button" size="sm" onClick={() => changeStatus(record, 'paid')} disabled={busy}>
                              <CheckCircle2 /> {t('تسجيل الدفع', 'Mark paid')}
                            </Button>
                          )}
                          <Button asChild size="sm" variant="outline">
                            <a href={`/api/eosb/${record.id}/export/docx`} title={t('تحميل Word', 'Download Word')}>
                              <FileText /> DOCX
                            </a>
                          </Button>
                          <Button asChild size="sm" variant="outline">
                            <a href={`/api/eosb/${record.id}/export/pdf`} title={t('تحميل PDF', 'Download PDF')}>
                              <Download /> PDF
                            </a>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
