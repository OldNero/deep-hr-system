import {type Translator} from './i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Coins, Download, FileSpreadsheet, FileText, Pencil, Plus, Receipt, RefreshCw, Save, Trash2, Users, Wallet, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/page-header';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Select as SearchableSelect } from './select-control';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Spinner } from '@/components/ui/spinner';
import { TableSkeleton } from '@/components/page-skeleton';

type Row = Record<string, any>;

const EXIT_REASONS = [
  { value: 'employer_termination', ar: 'إنهاء من صاحب العمل', en: 'Employer termination' },
  { value: 'contract_expiration', ar: 'انتهاء العقد', en: 'Contract expiration' },
  { value: 'resignation', ar: 'استقالة', en: 'Resignation' },
  { value: 'article_81_valid_cause', ar: 'إنهاء لعذر مشروع (المادة 81)', en: 'Article 81 valid cause' },
  { value: 'force_majeure', ar: 'قوة قاهرة', en: 'Force majeure' },
  { value: 'marriage_or_maternity_exit', ar: 'زواج أو وضع (المادة 87)', en: 'Marriage or maternity exit' },
  { value: 'paid_vacation', ar: 'إجازة مدفوعة', en: 'Paid vacation' },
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

function halalasToSar(value: any): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? (amount / 100).toFixed(2) : '0.00';
}

function SheetRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <div className="min-w-32 text-end font-medium">{children}</div>
    </div>
  );
}

function AmountRow({ label, value, onChange, amountLabel, detail, onDetail, placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  amountLabel: string;
  detail: string;
  onDetail: (value: string) => void;
  placeholder: string;
}) {
  // Mirrors the printed sheet right-to-left: label, the details line the user
  // writes, then the amount in the narrow column on the far left.
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-3 py-2 text-sm">
      <span className="min-w-32 font-medium">{label}</span>
      <Input value={detail} onChange={event => onDetail(event.target.value)} placeholder={placeholder} className="h-8 min-w-40 flex-1 text-start" />
      <div className="flex items-center gap-2">
        <Input type="number" min="0" step="0.01" inputMode="decimal" value={value} onChange={event => onChange(event.target.value)} className="h-8 w-36 text-end tabular-nums" />
        <span className="w-10 text-xs text-muted-foreground">{amountLabel}</span>
      </div>
    </div>
  );
}

function employeeSalaryTotal(employee: Row | null): number {
  const total = Number(employee?.totalSalaryHalala) || 0;
  if (total > 0) return total;
  return (Number(employee?.basicSalaryHalala) || 0) + (Number(employee?.housingAllowanceHalala) || 0) + (Number(employee?.transportAllowanceHalala) || 0);
}

/**
 * The register sometimes carries only a monthly total (legacy imports left the
 * basic/housing/transport split empty). The printed sheet still has to show a
 * salary figure, so a missing split falls back to the total as the basic.
 */
export function employeeSalarySplit(employee: Row | null): { basic: number; housing: number; transport: number; total: number } {
  const basic = Number(employee?.basicSalaryHalala) || 0;
  const housing = Number(employee?.housingAllowanceHalala) || 0;
  const transport = Number(employee?.transportAllowanceHalala) || 0;
  const total = employeeSalaryTotal(employee);
  if (!basic && !housing && !transport && total > 0) return { basic: total, housing: 0, transport: 0, total };
  return { basic, housing, transport, total };
}

function daysValue(value: string | number): number {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : 0;
}

function legalHint(reason: string, t: Translator): string {
  if (reason === 'resignation') {
    return t('article-85-under-2-years-0-2-to-under-5-years-33-3-5-to');
  }
  if (reason === 'marriage_or_maternity_exit') {
    return t('article-87-full-benefit-applies-when-leaving-for');
  }
  if (reason === 'article_81_valid_cause') {
    return t('article-81-termination-for-a-valid-cause-with-notice');
  }
  if (reason === 'force_majeure') {
    return t('force-majeure-the-article-84-benefit-is-payable-in-full');
  }
  if (reason === 'paid_vacation') {
    return t('paid-vacation-exit-the-end-of-service-benefit-is-calculated-in-full');
  }
  return t('article-84-half-a-month-for-each-of-the-first-five');
}

function statusLabel(status: string, t: Translator): string {
  const labels = STATUS_LABELS[status] || [status, status];
  return t(labels[0], labels[1]);
}

function statusVariant(status: string): 'default' | 'secondary' | 'outline' {
  if (status === 'approved') return 'default';
  if (status === 'paid') return 'outline';
  return 'secondary';
}

function CalculationCard({ preview, t, money, lang, loading }: { preview: Row | null; t: Translator; money: (value: any) => string; lang: string; loading?: boolean }) {
  if (!preview && loading) {
    return (
      <Card className="flex min-h-[420px] flex-col items-center justify-center text-center">
        <CardContent className="flex flex-col items-center gap-3 px-6 text-muted-foreground">
          <Spinner className="size-7 text-primary" />
          <p className="text-sm">{t('loading')}</p>
        </CardContent>
      </Card>
    );
  }
  if (!preview) {
    return (
      <Card className="flex min-h-[420px] flex-col items-center justify-center text-center">
        <CardContent className="flex flex-col items-center gap-3 px-6">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Wallet className="size-6" />
          </span>
          <h3 className="font-medium">{t('enter-the-settlement-details-to-preview')}</h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            {t('the-eosb-unpaid-salary-leave-and-deductions-breakdown')}
          </p>
        </CardContent>
      </Card>
    );
  }

  const rows: Array<[string, string, boolean?]> = [
    [t('service-period'), t('y-m-d', [preview.tenureYears, preview.tenureMonths, preview.tenureDays])],
    [t('first-5-years-article-84'), money(preview.first5YearsEosb)],
    [t('beyond-5-years-article-84'), money(preview.beyond5YearsEosb)],
    [t('gross-eosb-before-multiplier'), money(preview.grossEosb)],
    [t('applied-percentage-articles-85-87'), `${Number(preview.eosbPercent).toFixed(1)}%`],
    [t('net-eosb'), money(preview.netEosb)],
    [t('last-monthly-wage'), money(preview.lastMonthlyWage)],
    [t('unpaid-salary-days-2', [preview.unpaidSalaryDays]), money(preview.unpaidSalaryAmount)],
    [t('unused-leave-days-2', [preview.unusedLeaveDays]), money(preview.unusedLeaveAmount)],
    [t('total-gross-settlement'), money(preview.totalGrossSettlement)],
    [t('deductions-article-88'), `− ${money(preview.deductionsAmount)}`],
  ];

  return (
    <Card className="h-fit">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('statutory-calculation')}</span>
            <CardTitle className="mt-1 text-3xl tabular-nums">{money(preview.finalNetPayout)}</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            {loading && <Spinner className="size-4 text-muted-foreground" />}
            <Badge variant={Number(preview.eosbMultiplier) >= 1 ? 'default' : 'secondary'} className="tabular-nums">
              {Number(preview.eosbPercent).toFixed(1)}%
            </Badge>
          </div>
        </div>
        <CardDescription>
          {t('based-on-the-last-monthly-wage-and-actual-service')}
        </CardDescription>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{t('printed-total-note')}</p>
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
          <span className="text-sm font-medium">{t('final-net-payout')}</span>
          <strong className="text-lg tabular-nums">{money(preview.finalNetPayout)}</strong>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
          <Receipt className="size-4 shrink-0" />
          <span>
            {t('payout-deadline', [preview.payoutDeadlineDate])}
            <b>{t('days-4', [preview.deadlineDays])}</b>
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
  t: Translator;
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
    includeServiceBenefit: true,
    lastMonthlyWage: '',
    unpaidSalaryDays: '0',
    unusedLeaveDays: '0',
    amountAnnualLeave: '0.00',
    amountSalary: '0.00',
    amountOther: '0.00',
    amountBenefit: '0.00',
    amountCustody: '0.00',
    amountAdvance: '0.00',
    deductionsNotes: '',
    settlementDetails: {},
  });
  const [preview, setPreview] = useState<Row | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [busy, setBusy] = useState(false);
  const [records, setRecords] = useState<Row[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);
  const [confirming, setConfirming] = useState<{ kind: 'delete' | 'approve'; record: Row; markEmployeeEnded: boolean } | null>(null);
  const [usePayrollSalary, setUsePayrollSalary] = useState(false);
  const [payrollPeriod, setPayrollPeriod] = useState<Row | null>(null);
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollError, setPayrollError] = useState('');
  // Amounts the user typed by hand stay put when the legal calculator refreshes
  // the defaults for the untouched rows.
  const touched = useRef<Record<string, boolean>>({});

  const employeeOptions = useMemo(() => {
    const rows = [...employees];
    if (editing?.employee && !rows.some((item: Row) => item.id === editing.employeeId)) {
      rows.unshift(editing.employee);
    }
    return rows;
  }, [employees, editing]);

  const employeeChoices = useMemo(
    () => employeeOptions.map((employee: Row) => ({
      value: employee.id,
      label: `${employee.nameAr || employee.nameEn || ''}${employee.iqamaNumber ? ` — ${employee.iqamaNumber}` : ''}`,
    })),
    [employeeOptions],
  );

  async function loadRecords(filter = statusFilter) {
    setListLoading(true);
    try {
      const rows = await api(`/api/eosb${filter ? `?status=${encodeURIComponent(filter)}` : ''}`);
      setRecords(Array.isArray(rows) ? rows : []);
    } catch (error: any) {
      showToast(error.message || t('unable-to-load-settlements'));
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
    touched.current = {};
    setForm(current => ({
      ...current,
      employeeId: employee.id,
      hireDate: employee.joinDate || '',
      includeServiceBenefit: true,
      lastMonthlyWage: wage ? (wage / 100).toFixed(2) : '',
      unpaidSalaryDays: '0',
      unusedLeaveDays: '0',
      amountAnnualLeave: '0.00',
      amountSalary: '0.00',
      amountOther: '0.00',
      amountBenefit: '0.00',
      amountCustody: '0.00',
      amountAdvance: '0.00',
      deductionsNotes: '',
      settlementDetails: {},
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
    includeServiceBenefit: form.includeServiceBenefit !== false,
    lastMonthlyWage: sarToHalalas(form.lastMonthlyWage),
    unpaidSalaryDays: daysValue(form.unpaidSalaryDays),
    unusedLeaveDays: daysValue(form.unusedLeaveDays),
  }), [form.employeeId, form.hireDate, form.lastWorkingDay, form.exitReason, form.includeServiceBenefit, form.lastMonthlyWage, form.unpaidSalaryDays, form.unusedLeaveDays]);

  function setAmount(name: string, value: string) {
    touched.current[name] = true;
    setForm(current => ({ ...current, [name]: value }));
  }

  function applyPayrollPeriod(result: Row) {
    const salary = Number(result?.salary?.grossHalala) || 0;
    if (salary > 0) touched.current.lastMonthlyWage = true;
    touched.current.amountSalary = true;
    touched.current.amountOther = true;
    touched.current.amountAdvance = true;
    setForm(current => ({
      ...current,
      lastMonthlyWage: salary > 0 ? (salary / 100).toFixed(2) : current.lastMonthlyWage,
      amountSalary: halalasToSar(result?.salaryDueHalala),
      amountOther: halalasToSar(result?.penaltyTotalHalala),
      amountAdvance: halalasToSar(result?.advanceHalala),
      settlementDetails: {
        ...(current.settlementDetails || {}),
        salary: `${t('payroll-period')} ${result?.period || ''}`,
        other_deductions: result?.penaltyTotalHalala ? `${t('payroll-period')} ${result?.period || ''}` : (current.settlementDetails?.other_deductions || ''),
      },
    }));
  }

  useEffect(() => {
    if (!usePayrollSalary || !form.employeeId || !form.lastWorkingDay) {
      setPayrollPeriod(null);
      setPayrollError('');
      setPayrollLoading(false);
      return;
    }
    let cancelled = false;
    setPayrollLoading(true);
    const params = new URLSearchParams({ employeeId: form.employeeId, date: form.lastWorkingDay });
    api(`/api/eosb/payroll-period?${params.toString()}`)
      .then(result => {
        if (cancelled) return;
        setPayrollPeriod(result);
        setPayrollError('');
        applyPayrollPeriod(result);
      })
      .catch((error: any) => {
        if (cancelled) return;
        setPayrollPeriod(null);
        setPayrollError(error.message || t('unable-to-load-payroll-period'));
      })
      .finally(() => {
        if (!cancelled) setPayrollLoading(false);
      });
    return () => { cancelled = true; };
  }, [usePayrollSalary, form.employeeId, form.lastWorkingDay]);

  const previewOverrides = useMemo(() => {
    const result: Row = {};
    if (touched.current.amountAnnualLeave) result.unusedLeaveAmount = sarToHalalas(form.amountAnnualLeave);
    if (touched.current.amountSalary) result.unpaidSalaryAmount = sarToHalalas(form.amountSalary);
    if (touched.current.amountBenefit) result.serviceBenefitAmount = sarToHalalas(form.amountBenefit);
    if (touched.current.amountOther) result.deductionsAmount = sarToHalalas(form.amountOther);
    if (touched.current.amountCustody) result.custodyAmount = sarToHalalas(form.amountCustody);
    if (touched.current.amountAdvance) result.advanceAmount = sarToHalalas(form.amountAdvance);
    return result;
  }, [form.includeServiceBenefit, form.amountAnnualLeave, form.amountSalary, form.amountBenefit, form.amountOther, form.amountCustody, form.amountAdvance]);

  const settlementTotal = useMemo(
    () => sarToHalalas(form.amountAnnualLeave) + sarToHalalas(form.amountSalary) + sarToHalalas(form.amountBenefit)
      - sarToHalalas(form.amountOther) - sarToHalalas(form.amountCustody) - sarToHalalas(form.amountAdvance),
    [form.amountAnnualLeave, form.amountSalary, form.amountBenefit, form.amountOther, form.amountCustody, form.amountAdvance],
  );

  useEffect(() => {
    if (!payload.employeeId || !payload.hireDate || !payload.lastWorkingDay || payload.lastMonthlyWage <= 0) {
      setPreview(null);
      setPreviewError('');
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await api('/api/eosb/preview', { method: 'POST', body: JSON.stringify({ ...payload, ...previewOverrides }) });
        if (cancelled) return;
        setPreview(result);
        setPreviewError('');
        setForm(current => {
          const next = { ...current };
          if (!touched.current.amountAnnualLeave && result?.unusedLeaveAmount != null) next.amountAnnualLeave = halalasToSar(result.unusedLeaveAmount);
          if (!touched.current.amountSalary && result?.unpaidSalaryAmount != null) next.amountSalary = halalasToSar(result.unpaidSalaryAmount);
          if (!touched.current.amountBenefit && result?.netEosb != null) next.amountBenefit = halalasToSar(result.netEosb);
          return next;
        });
      } catch (error: any) {
        if (!cancelled) {
          setPreview(null);
          setPreviewError(error.message || t('unable-to-calculate-the-settlement'));
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 260);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [payload, previewOverrides]);

  async function saveDraft() {
    if (!form.employeeId) return showToast(t('select-an-employee-first'));
    if (!form.lastWorkingDay) return showToast(t('enter-the-last-working-day'));
    setBusy(true);
    try {
      const body = {
        ...payload,
        includeServiceBenefit: form.includeServiceBenefit !== false,
        unusedLeaveAmount: sarToHalalas(form.amountAnnualLeave),
        unpaidSalaryAmount: sarToHalalas(form.amountSalary),
        serviceBenefitAmount: sarToHalalas(form.amountBenefit),
        deductionsAmount: sarToHalalas(form.amountOther),
        custodyAmount: sarToHalalas(form.amountCustody),
        advanceAmount: sarToHalalas(form.amountAdvance),
        deductionsNotes: form.deductionsNotes || '',
        settlementDetails: form.settlementDetails || {},
      };
      const requestBody = editing ? { ...body, version: editing.version } : body;
      const saved = await api(editing ? `/api/eosb/${editing.id}` : '/api/eosb', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(requestBody),
      });
      setRecords(current => editing
        ? current.map(item => item.id === saved.id ? saved : item)
        : [saved, ...current]);
      showToast(editing ? t('draft-updated') : t('settlement-saved-as-a-draft'));
      setEditing(null);
    } catch (error: any) {
      showToast(error.message || (editing ? t('unable-to-update-the-settlement') : t('unable-to-save-the-settlement')));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(record: Row) {
    setEditing(record);
    touched.current = { amountAnnualLeave: true, amountSalary: true, amountBenefit: true };
    setForm({
      employeeId: record.employeeId,
      hireDate: record.hireDate || '',
      lastWorkingDay: record.lastWorkingDay || todayRiyadh(),
      exitReason: record.exitReason || 'resignation',
      includeServiceBenefit: record.includeServiceBenefit !== false,
      lastMonthlyWage: (Number(record.lastMonthlyWage || 0) / 100).toFixed(2),
      unpaidSalaryDays: String(record.unpaidSalaryDays ?? 0),
      unusedLeaveDays: String(record.unusedLeaveDays ?? 0),
      amountAnnualLeave: halalasToSar(record.unusedLeaveAmount),
      amountSalary: halalasToSar(record.unpaidSalaryAmount),
      amountOther: halalasToSar(record.deductionsAmount),
      amountBenefit: halalasToSar(record.netEosb),
      amountCustody: halalasToSar(record.custodyAmount),
      amountAdvance: halalasToSar(record.advanceAmount),
      deductionsNotes: record.deductionsNotes || '',
      settlementDetails: record.settlementDetails && typeof record.settlementDetails === 'object' ? record.settlementDetails : {},
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditing(null);
    resetForm();
  }

  async function changeStatus(record: Row, status: 'approved' | 'paid') {
    if (status === 'approved') {
      setConfirming({ kind: 'approve', record, markEmployeeEnded: true });
      return;
    }
    await applyStatus(record, status, false);
  }

  async function applyStatus(record: Row, status: 'approved' | 'paid', markEmployeeEnded: boolean) {
    setBusy(true);
    try {
      const updated = await api(`/api/eosb/${record.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, version: record.version, markEmployeeEnded, reason: '' }),
      });
      setRecords(current => current.map(item => item.id === updated.id ? updated : item));
      showToast(status === 'approved' ? t('settlement-approved') : t('payment-recorded'));
    } catch (error: any) {
      showToast(error.message || t('unable-to-update-the-status'));
    } finally {
      setBusy(false);
    }
  }

  function deleteDraft(record: Row) {
    setConfirming({ kind: 'delete', record, markEmployeeEnded: false });
  }

  async function confirmAction() {
    const pending = confirming;
    if (!pending) return;
    setConfirming(null);
    if (pending.kind === 'approve') await applyStatus(pending.record, 'approved', pending.markEmployeeEnded);
    else await performDelete(pending.record);
  }

  async function performDelete(record: Row) {
    setBusy(true);
    try {
      await api(`/api/eosb/${record.id}`, { method: 'DELETE', body: JSON.stringify({}) });
      setRecords(current => current.filter(item => item.id !== record.id));
      if (editing?.id === record.id) cancelEdit();
      showToast(t('draft-settlement-deleted'));
      await loadRecords();
    } catch (error: any) {
      showToast(error.message || t('unable-to-delete-the-draft'));
    } finally {
      setBusy(false);
    }
  }

  function resetForm() {
    setEditing(null);
    touched.current = {};
    const first = employees[0];
    if (first) chooseEmployee(first);
    else setForm({
      employeeId: '',
      hireDate: '',
      lastWorkingDay: todayRiyadh(),
      exitReason: 'resignation',
      includeServiceBenefit: true,
      lastMonthlyWage: '',
      unpaidSalaryDays: '0',
      unusedLeaveDays: '0',
      amountAnnualLeave: '0.00',
      amountSalary: '0.00',
      amountOther: '0.00',
      amountBenefit: '0.00',
      amountCustody: '0.00',
      amountAdvance: '0.00',
      deductionsNotes: '',
      settlementDetails: {},
    });
  }

  function setDetail(key: string, value: string) {
    setForm(current => ({ ...current, settlementDetails: { ...(current.settlementDetails || {}), [key]: value } }));
  }

  const selectedEmployee = useMemo(
    () => employeeOptions.find((item: Row) => item.id === form.employeeId) || editing?.employee || null,
    [employeeOptions, form.employeeId, editing],
  );
  const jobTitle = useMemo(
    () => (Array.isArray(data?.jobs) ? data.jobs : []).find((job: Row) => job.id === selectedEmployee?.jobTitleId) || null,
    [data?.jobs, selectedEmployee?.jobTitleId],
  );
  const positionName = jobTitle ? (lang === 'ar' ? jobTitle.nameAr : jobTitle.nameEn || jobTitle.nameAr) : '';
  const departmentName = useMemo(() => {
    const row = (Array.isArray(data?.departments) ? data.departments : []).find((item: Row) => item.id === selectedEmployee?.departmentId);
    if (!row) return '';
    return lang === 'ar' ? row.nameAr : row.nameEn || row.nameAr;
  }, [data?.departments, selectedEmployee?.departmentId, lang]);

  return (
    <>
      <PageHeader
        title={t('end-of-service-settlement')}
        description={t('calculate-the-end-of-service-benefit-and-final-pay')}
        actions={(
          <>
            <Button type="button" variant="outline" onClick={() => loadRecords()} disabled={listLoading}>
              <RefreshCw className={listLoading ? 'animate-spin' : ''} />
              <span className="sr-only sm:not-sr-only">{t('refresh')}</span>
            </Button>
            <Button asChild variant="outline">
              <a href={`/api/eosb/export/xlsx${statusFilter ? `?status=${statusFilter}` : ''}`}>
                <FileSpreadsheet /> {t('export-excel')}
              </a>
            </Button>
            <Button type="button" onClick={resetForm}>
              <Plus /> {t('new-settlement')}
            </Button>
          </>
        )}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{editing ? t('edit-settlement-draft') : t('settlement-details')}</CardTitle>
            <CardDescription>{t('settlement-sheet-hint')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>{t('employee')}</Label>
              <SearchableSelect
                value={form.employeeId}
                disabled={Boolean(editing)}
                searchable
                placeholder={t('select-an-employee')}
                aria-label={t('employee')}
                options={employeeChoices}
                onChange={(event) => {
                  const employee = employeeOptions.find((item: Row) => item.id === event.target.value);
                  if (employee) chooseEmployee(employee);
                }}
              />
              {editing && (
                <small className="text-xs text-muted-foreground">{t('the-employee-of-a-saved-draft-cannot-be-changed')}</small>
              )}
            </div>

            <div className="space-y-2 rounded-lg border border-border bg-muted/30 px-3 py-3">
              <label className="flex items-start gap-3 text-sm">
                <Checkbox
                  checked={usePayrollSalary}
                  onCheckedChange={checked => setUsePayrollSalary(checked === true)}
                  aria-label={t('use-current-payroll-salary')}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium">{t('use-current-payroll-salary')}</span>
                  <span className="block text-xs leading-5 text-muted-foreground">{t('payroll-period-hint')}</span>
                </span>
              </label>
              {payrollLoading && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Spinner className="size-3.5" /> {t('loading')}
                </div>
              )}
              {payrollError && <div className="text-xs text-destructive" role="alert">{payrollError}</div>}
              {!payrollLoading && payrollPeriod && (
                <div className="space-y-1 rounded-lg border border-border bg-background/60 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{t('payroll-period')} {payrollPeriod.period}{payrollPeriod.throughDate ? ` · ${payrollPeriod.throughDate}` : ''}</span>
                    <Badge variant="secondary">
                      {payrollPeriod.source === 'payroll' ? t('saved-payroll') : t('calculated-from-current-facts')}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('sheet-salary')}</span>
                    <span className="tabular-nums">{money(payrollPeriod.salaryDueHalala)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('sheet-other-deductions')}</span>
                    <span className="tabular-nums">{money(payrollPeriod.penaltyTotalHalala)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t('sheet-advance')}</span>
                    <span className="tabular-nums">{money(payrollPeriod.advanceHalala)}</span>
                  </div>
                  <div className="text-muted-foreground">
                    {t('last-monthly-wage')}: <span className="tabular-nums">{money(payrollPeriod.salary?.grossHalala)}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              <div className="border-b border-border bg-muted/60 px-3 py-2 text-center text-sm font-semibold">
                {t('employee-final-settlement')}
              </div>
              <SheetRow label={t('employee')}>
                {(lang === 'ar' ? selectedEmployee?.nameAr : selectedEmployee?.nameEn || selectedEmployee?.nameAr) || '—'}
              </SheetRow>
              <SheetRow label={t('id-number')}>
                <span dir="ltr">{selectedEmployee?.iqamaNumber || '—'}</span>
              </SheetRow>
              <SheetRow label={t('nationality')}>{selectedEmployee?.nationality || '—'}</SheetRow>
              <SheetRow label={t('joining-date')}>{fmtDate(selectedEmployee?.joinDate || form.hireDate) || '—'}</SheetRow>
              <SheetRow label={t('last-working-day')}>
                <Input type="date" value={form.lastWorkingDay} onChange={event => setForm({ ...form, lastWorkingDay: event.target.value })} className="h-8 w-full max-w-40" />
              </SheetRow>
              <SheetRow label={t('date-of-return-from-last-visa')}>{fmtDate(selectedEmployee?.visaReturnDate) || '—'}</SheetRow>
              <SheetRow label={t('health-certificate-expiry-date')}>{fmtDate(selectedEmployee?.healthCertificateExpiry) || '—'}</SheetRow>
              <SheetRow label={t('position')}>{positionName || '—'}</SheetRow>
              <SheetRow label={t('department')}>{departmentName || '—'}</SheetRow>
              <SheetRow label={t('benefit-type')}>
                <Select value={form.exitReason} onValueChange={(value) => setForm({ ...form, exitReason: value })}>
                  <SelectTrigger className="h-8 w-full max-w-52">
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
              </SheetRow>
              <SheetRow label={t('service-benefit')}>
                <label className="flex cursor-pointer items-center justify-end gap-2 text-sm">
                  <span className="text-xs text-muted-foreground">{t('include-service-benefit-in-settlement')}</span>
                  <Checkbox
                    checked={form.includeServiceBenefit !== false}
                    onCheckedChange={checked => {
                      delete touched.current.amountBenefit;
                      if (checked === true) {
                        setForm(current => ({ ...current, includeServiceBenefit: true }));
                      } else {
                        setForm(current => ({ ...current, includeServiceBenefit: false, amountBenefit: '0.00' }));
                      }
                    }}
                    aria-label={t('service-benefit')}
                  />
                </label>
              </SheetRow>

              <div className="border-b border-border bg-muted/40 px-3 py-2 text-center text-xs font-semibold">{t('salary-details')}</div>
              <div className="grid grid-cols-2 divide-x divide-border border-b border-border bg-muted/40 text-center text-xs font-medium sm:grid-cols-4 rtl:divide-x-reverse">
                <div className="px-2 py-2">{t('basic-salary')}</div>
                <div className="px-2 py-2">{t('housing-allowance')}</div>
                <div className="px-2 py-2">{t('transport-allowance')}</div>
                <div className="px-2 py-2">{t('total')}</div>
              </div>
              <div className="grid grid-cols-2 divide-x divide-border border-b border-border text-center text-sm tabular-nums sm:grid-cols-4 rtl:divide-x-reverse">
                <div className="px-2 py-2">{money(employeeSalarySplit(selectedEmployee).basic)}</div>
                <div className="px-2 py-2">{money(employeeSalarySplit(selectedEmployee).housing)}</div>
                <div className="px-2 py-2">{money(employeeSalarySplit(selectedEmployee).transport)}</div>
                <div className="px-2 py-2 font-medium">{money(employeeSalarySplit(selectedEmployee).total)}</div>
              </div>

              <div className="border-b border-border bg-muted/60 px-3 py-2 text-center text-sm font-semibold">
                {t('final-settlement-details')}
              </div>
              <AmountRow label={t('sheet-annual-leave')} value={form.amountAnnualLeave} onChange={value => setAmount('amountAnnualLeave', value)} amountLabel={t('sar')} detail={form.settlementDetails?.annual_leave || ''} onDetail={value => setDetail('annual_leave', value)} placeholder={t('details-optional')} />
              <AmountRow label={t('sheet-salary')} value={form.amountSalary} onChange={value => setAmount('amountSalary', value)} amountLabel={t('sar')} detail={form.settlementDetails?.salary || ''} onDetail={value => setDetail('salary', value)} placeholder={t('details-optional')} />
              <AmountRow label={t('sheet-other-deductions')} value={form.amountOther} onChange={value => setAmount('amountOther', value)} amountLabel={t('sar')} detail={form.settlementDetails?.other_deductions || ''} onDetail={value => setDetail('other_deductions', value)} placeholder={t('details-optional')} />
              <AmountRow label={t('sheet-service-benefit')} value={form.amountBenefit} onChange={value => setAmount('amountBenefit', value)} amountLabel={t('sar')} detail={form.settlementDetails?.service_benefit || ''} onDetail={value => setDetail('service_benefit', value)} placeholder={t('details-optional')} />
              <AmountRow label={t('sheet-custody')} value={form.amountCustody} onChange={value => setAmount('amountCustody', value)} amountLabel={t('sar')} detail={form.settlementDetails?.custody || ''} onDetail={value => setDetail('custody', value)} placeholder={t('details-optional')} />
              <AmountRow label={t('sheet-advance')} value={form.amountAdvance} onChange={value => setAmount('amountAdvance', value)} amountLabel={t('sar')} detail={form.settlementDetails?.advance || ''} onDetail={value => setDetail('advance', value)} placeholder={t('details-optional')} />
              <div className="flex flex-wrap items-center justify-between gap-2 bg-primary/5 px-3 py-3">
                <span className="text-sm font-semibold">{t('total-payable')}</span>
                <span className="text-lg font-bold tabular-nums">{money(settlementTotal)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('deduction-notes-optional')}</Label>
              <Textarea
                rows={2}
                value={form.deductionsNotes}
                onChange={event => setForm({ ...form, deductionsNotes: event.target.value })}
                placeholder={t('example-outstanding-advance-or-custody')}
              />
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
                {busy ? <Spinner /> : <Save />}
                {editing ? t('update-draft') : t('save-draft')}
              </Button>
              {editing && (
                <Button type="button" variant="outline" onClick={cancelEdit} disabled={busy}>
                  <X /> {t('cancel-edit')}
                </Button>
              )}
              <small className="text-xs text-muted-foreground">{editing ? t('the-benefit-is-recalculated-from-the-edited-details') : t('after-saving-approve-the-settlement-and-then-record')}</small>
            </div>
          </CardContent>
        </Card>

        <CalculationCard preview={preview} t={t} money={money} lang={lang} loading={previewLoading} />
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>{t('saved-settlements')}</CardTitle>
              <CardDescription>{t('approve-a-settlement-record-payment-and-download-the')}</CardDescription>
            </div>
            <Select value={statusFilter || 'all'} onValueChange={(value) => setStatusFilter(value === 'all' ? '' : value)}>
              <SelectTrigger size="sm" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('all-statuses')}</SelectItem>
                <SelectItem value="draft">{t('draft')}</SelectItem>
                <SelectItem value="approved">{t('approved-2')}</SelectItem>
                <SelectItem value="paid">{t('paid')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {listLoading ? (
            <div className="overflow-hidden rounded-lg border border-border">
              <TableSkeleton rows={5} columns={9} />
            </div>
          ) : records.length === 0 ? (
            <div className="flex min-h-52 flex-col items-center justify-center gap-3 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <Users className="size-5" />
              </span>
              <div>
                <p className="font-medium">{t('no-settlements-yet')}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t('create-a-new-settlement-from-the-form-above')}</p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('employee')}</TableHead>
                    <TableHead>{t('last-working-day')}</TableHead>
                    <TableHead>{t('benefit-type')}</TableHead>
                    <TableHead>{t('service')}</TableHead>
                    <TableHead>{t('gross')}</TableHead>
                    <TableHead>{t('net-payout')}</TableHead>
                    <TableHead>{t('deadline')}</TableHead>
                    <TableHead>{t('status')}</TableHead>
                    <TableHead>{t('actions')}</TableHead>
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
                      <TableCell>{t('y-m-d-2', [record.tenureYears, record.tenureMonths, record.tenureDays])}</TableCell>
                      <TableCell className="tabular-nums">{money(record.totalGrossSettlement)}</TableCell>
                      <TableCell className="font-medium tabular-nums">{money(record.finalNetPayout)}</TableCell>
                      <TableCell>{fmtDate(record.payoutDeadlineDate)}</TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(record.status)}>{statusLabel(record.status, t)}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {record.status === 'draft' && (
                            <Button type="button" size="icon-sm" variant="ghost" aria-label={t('edit')} title={t('edit')} onClick={() => startEdit(record)} disabled={busy}>
                              <Pencil />
                            </Button>
                          )}
                          {record.status === 'draft' && (
                            <Button type="button" size="icon-sm" variant="ghost" aria-label={t('approve')} title={t('approve')} onClick={() => changeStatus(record, 'approved')} disabled={busy}>
                              <CheckCircle2 />
                            </Button>
                          )}
                          {record.status === 'approved' && (
                            <Button type="button" size="icon-sm" variant="ghost" aria-label={t('mark-paid')} title={t('mark-paid')} onClick={() => changeStatus(record, 'paid')} disabled={busy}>
                              <CheckCircle2 />
                            </Button>
                          )}
                          <Button asChild size="icon-sm" variant="ghost" aria-label="DOCX" title={t('download-word')}>
                            <a href={`/api/eosb/${record.id}/export/docx`}><FileText /></a>
                          </Button>
                          <Button asChild size="icon-sm" variant="ghost" aria-label="PDF" title={t('download-pdf')}>
                            <a href={`/api/eosb/${record.id}/export/pdf`}><Download /></a>
                          </Button>
                          {record.status === 'draft' && (
                            <Button type="button" size="icon-sm" variant="ghost" className="text-destructive hover:text-destructive" aria-label={t('delete')} title={t('delete')} onClick={() => deleteDraft(record)} disabled={busy}>
                              <Trash2 />
                            </Button>
                          )}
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

      <Dialog open={Boolean(confirming)} onOpenChange={open => { if (!open) setConfirming(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirming?.kind === 'approve'
                ? `${t('approve')} · ${confirming?.record ? (lang === 'ar' ? confirming.record.employeeNameAr : confirming.record.employeeNameEn || confirming.record.employeeNameAr) : ''}`
                : t('delete-this-draft-settlement')}
            </DialogTitle>
            <DialogDescription>
              {confirming?.kind === 'approve'
                ? t('approve-the-settlement-and-mark-the-employee-as-ended')
                : `${t('this-action-cannot-be-undone')} ${confirming?.record ? (lang === 'ar' ? confirming.record.employeeNameAr : confirming.record.employeeNameEn || confirming.record.employeeNameAr) : ''} · ${money(confirming?.record?.finalNetPayout)}`}
            </DialogDescription>
          </DialogHeader>
          {confirming?.kind === 'approve' && (
            <label className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
              <Checkbox
                checked={confirming.markEmployeeEnded}
                onCheckedChange={value => setConfirming(current => current ? { ...current, markEmployeeEnded: value === true } : current)}
                aria-label={t('mark-the-employee-as-ended')}
                className="mt-0.5"
              />
              <span>{t('mark-the-employee-as-ended')}</span>
            </label>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirming(null)} disabled={busy}>
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant={confirming?.kind === 'delete' ? 'destructive' : 'default'}
              onClick={() => void confirmAction()}
              disabled={busy}
            >
              {confirming?.kind === 'delete' ? t('delete') : t('approve')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
