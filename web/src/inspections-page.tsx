import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Edit3, ExternalLink, Mail, RefreshCw, Save, X } from 'lucide-react';
import { api } from './app/api';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type Row = Record<string, any>;
type Props = {
  lang: 'ar' | 'en';
  user: Row | null;
  branch: string;
  branchOptions: { value: string; label: string }[];
  fmtDate: (value: any) => string;
};

const label = (lang: 'ar' | 'en', ar: string, en: string) => lang === 'ar' ? ar : en;
const statusLabel = (lang: 'ar' | 'en', status: string) => ({
  open: label(lang, 'مفتوح', 'Open'),
  in_progress: label(lang, 'قيد التنفيذ', 'In progress'),
  resolved: label(lang, 'تم الحل — بانتظار التحقق', 'Resolved — pending verification'),
  verified_closed: label(lang, 'تم التحقق وإغلاقه', 'Verified closed'),
}[status] || status);

export function InspectionsPage({ lang, user, branch, branchOptions, fmtDate }: Props) {
  const [definition, setDefinition] = useState<Row | null>(null);
  const [visits, setVisits] = useState<Row[]>([]);
  const [actions, setActions] = useState<Row[]>([]);
  const [selectedBranch, setSelectedBranch] = useState(branch === 'all' ? '' : branch);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [importResult, setImportResult] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const canWrite = user?.role === 'administrator' || user?.role === 'manager';
  const ingestion = definition?.ingestion || {};

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [definitionResult, listResult] = await Promise.all([
        api('/api/inspections/definition'),
        api('/api/inspections'),
      ]);
      setDefinition(definitionResult.data || definitionResult);
      setVisits(listResult.data?.visits || listResult.visits || []);
      setActions(listResult.data?.actions || listResult.actions || []);
    } catch (caught: any) {
      setError(caught.message || String(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (branch !== 'all') setSelectedBranch(branch); }, [branch]);

  const filteredVisits = useMemo(() => visits.filter(visit => !selectedBranch || visit.branchId === selectedBranch), [visits, selectedBranch]);
  const filteredActions = useMemo(() => actions.filter(action => !selectedBranch || action.branchId === selectedBranch), [actions, selectedBranch]);
  const openActions = filteredActions.filter(action => action.status !== 'verified_closed');

  async function importResponses() {
    if (!canWrite || importing) return;
    setImporting(true);
    setError('');
    setNotice('');
    setImportResult(null);
    try {
      const result = await api('/api/inspections/google-form/import', { method: 'POST', body: JSON.stringify({}) });
      const data = result.data || result;
      setImportResult(data);
      setNotice(label(lang, `تمت معالجة ${data.received || 0} رد: ${data.created || 0} زيارة جديدة و${data.skipped || 0} مكرر.`, `Processed ${data.received || 0} responses: ${data.created || 0} new visits and ${data.skipped || 0} duplicates.`));
      await load();
    } catch (caught: any) {
      setError(caught.message || String(caught));
    } finally {
      setImporting(false);
    }
  }

  async function saveAction() {
    if (!editing || saving) return;
    setSaving(true);
    setError('');
    try {
      await api(`/api/inspections/${editing.visitId}/actions/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          version: editing.version,
          ownerName: editing.ownerName,
          dueDate: editing.dueDate,
          status: editing.status,
          resolutionNotes: editing.resolutionNotes || '',
          evidenceUrl: editing.evidenceUrl || '',
        }),
      });
      setEditing(null);
      setNotice(label(lang, 'تم تحديث الإجراء.', 'Corrective action updated.'));
      await load();
    } catch (caught: any) {
      setError(caught.message || String(caught));
    } finally {
      setSaving(false);
    }
  }

  async function sendHandover() {
    if (!selectedBranch || saving) return;
    setSaving(true);
    setError('');
    try {
      await api('/api/inspections/handover/email', { method: 'POST', body: JSON.stringify({ branchId: selectedBranch, recipientEmail }) });
      setNotice(label(lang, 'تم إرسال متابعة الإصلاحات.', 'Corrective-action handover sent.'));
    } catch (caught: any) {
      setError(caught.message || String(caught));
    } finally {
      setSaving(false);
    }
  }

  const reportUrl = (visit: Row, format: string) => `/api/inspections/${visit.id}/report?format=${format}&lang=${lang}`;

  function renderIngestion() {
    const errors = importResult?.errors || [];
    return <Card><CardContent className="space-y-3 p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div><h2 className="text-lg font-semibold">{label(lang, 'إدخال التفتيش من Google Form', 'Inspection entry from Google Form')}</h2><p className="mt-1 text-sm text-muted-foreground">{label(lang, 'تستخدم نفس استمارة التفتيش الدوري الحالية. استورد الردود لإنشاء الزيارات وإجراءات التصحيح والتقارير.', 'Use the existing comprehensive periodic form. Import responses to create visits, corrective actions, and reports.')}</p></div>
        {ingestion.responseSheetUrl && <a className="inline-flex items-center gap-1 text-sm text-primary underline" href={ingestion.responseSheetUrl} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />{label(lang, 'فتح ورقة الردود', 'Open response sheet')}</a>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{ingestion.enabled ? label(lang, 'تغذية Google Form مهيأة. اضغط زر الاستيراد لتحديث البيانات.', 'Google Form feed is configured. Press Import to refresh the data.') : label(lang, 'تغذية Google Form غير مهيأة بعد.', 'Google Form feed is not configured yet.')}</span>
        {canWrite && <Button onClick={importResponses} disabled={importing || !ingestion.enabled}><RefreshCw className={`size-4 ${importing ? 'animate-spin' : ''}`} />{importing ? label(lang, 'جارٍ الاستيراد...', 'Importing...') : label(lang, 'استيراد ردود Google Form', 'Import Google Form responses')}</Button>}
      </div>
      {!ingestion.enabled && <p className="text-sm text-muted-foreground">{label(lang, 'أضف GOOGLE_FORM_FEED_URL وGOOGLE_FORM_INGEST_TOKEN على الخادم، ثم أعد تحميل الصفحة. لا تشارك رمز الاستيراد.', 'Set GOOGLE_FORM_FEED_URL and GOOGLE_FORM_INGEST_TOKEN on the server, then reload. Do not share the import token.')}</p>}
      {importResult && <div className="rounded-md border border-border p-3 text-sm">
        <div>{label(lang, 'الردود المستلمة', 'Received')}: {importResult.received || 0} · {label(lang, 'زيارات جديدة', 'New visits')}: {importResult.created || 0} · {label(lang, 'مكرر تم تخطيه', 'Duplicates skipped')}: {importResult.skipped || 0}</div>
        {errors.length > 0 && <div className="mt-2 space-y-1 text-destructive">{errors.map((item: Row, index: number) => <div key={`${item.submissionId || index}`}>{item.submissionId}: {item.message}</div>)}</div>}
      </div>}
    </CardContent></Card>;
  }

  function renderList() {
    return <div className="space-y-5">
      <Card><CardContent className="flex flex-wrap items-end gap-3 p-4"><label className="grid min-w-56 gap-1.5 text-sm"><span>{label(lang, 'تصفية حسب الفرع', 'Filter by branch')}</span><select className="h-9 rounded-md border border-input bg-transparent px-3" value={selectedBranch} onChange={event => setSelectedBranch(event.target.value)}><option value="">{label(lang, 'جميع الفروع', 'All branches')}</option>{branchOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><span className="text-sm text-muted-foreground">{filteredVisits.length} {label(lang, 'زيارة', 'visits')} · {openActions.length} {label(lang, 'إجراء غير مغلق', 'open actions')}</span></CardContent></Card>
      <Card><CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-border text-start text-xs text-muted-foreground"><th className="px-4 py-3 text-start">{label(lang, 'الفرع', 'Branch')}</th><th className="px-4 py-3 text-start">{label(lang, 'المفتش', 'Inspector')}</th><th className="px-4 py-3 text-start">{label(lang, 'التاريخ', 'Date')}</th><th className="px-4 py-3 text-start">{label(lang, 'الامتثال', 'Compliance')}</th><th className="px-4 py-3 text-start">{label(lang, 'الإجراءات', 'Actions')}</th><th className="px-4 py-3 text-start">{label(lang, 'التقارير', 'Reports')}</th></tr></thead><tbody>{filteredVisits.map(visit => <tr key={visit.id} className="border-b border-border/60 last:border-0"><td className="px-4 py-3 font-medium">{visit.branchNameAr || visit.branchNameEn}</td><td className="px-4 py-3">{visit.inspectorName}<div className="text-xs text-muted-foreground">{visit.inspectorEmail}</div></td><td className="px-4 py-3">{fmtDate(visit.inspectionDate)}</td><td className="px-4 py-3">{visit.summary?.complianceRate ?? 0}% <span className="text-xs text-muted-foreground">({visit.summary?.nonCompliant || 0} {label(lang, 'غير مطابق', 'failed')})</span></td><td className="px-4 py-3">{visit.openActionCount || 0} / {visit.actionCount || 0}</td><td className="px-4 py-3"><div className="flex gap-2"><a className="inline-flex items-center gap-1 text-primary underline" href={reportUrl(visit, 'docx')} target="_blank" rel="noreferrer"><Download className="size-3.5" />Word</a><a className="inline-flex items-center gap-1 text-primary underline" href={reportUrl(visit, 'pdf')} target="_blank" rel="noreferrer"><Download className="size-3.5" />PDF</a></div></td></tr>)}</tbody></table>{!filteredVisits.length && <div className="p-8 text-center text-sm text-muted-foreground">{label(lang, 'لا توجد زيارات بعد. استورد ردود نموذج Google Form لإضافة أول زيارة.', 'No visits yet. Import Google Form responses to add the first visit.')}</div>}</div></CardContent></Card>
      <div>
        <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><h2 className="text-lg font-semibold">{label(lang, 'متابعة ما يجب إصلاحه', 'What still needs fixing')}</h2>{canWrite && <div className="flex flex-wrap gap-2"><Input type="email" className="max-w-72" placeholder={label(lang, 'بريد المشرف التالي', 'Next supervisor email')} value={recipientEmail} onChange={event => setRecipientEmail(event.target.value)} /><Button variant="outline" disabled={!selectedBranch || !recipientEmail || saving} onClick={sendHandover}><Mail className="size-4" />{label(lang, 'إرسال المتابعة', 'Send handover')}</Button></div>}</div>
        {editing && <Card className="mb-4 border-primary"><CardContent className="space-y-3 p-4"><div className="flex items-center justify-between gap-3"><h3 className="font-medium">{editing.questionText}</h3><Button size="icon-sm" variant="ghost" onClick={() => setEditing(null)}><X className="size-4" /></Button></div><div className="grid gap-3 md:grid-cols-2"><label className="grid gap-1 text-sm"><span>{label(lang, 'المسؤول', 'Owner')}</span><Input value={editing.ownerName || ''} onChange={event => setEditing({ ...editing, ownerName: event.target.value })} /></label><label className="grid gap-1 text-sm"><span>{label(lang, 'تاريخ الاستحقاق', 'Due date')}</span><Input type="date" value={editing.dueDate || ''} onChange={event => setEditing({ ...editing, dueDate: event.target.value })} /></label><label className="grid gap-1 text-sm"><span>{label(lang, 'الحالة', 'Status')}</span><select className="h-9 rounded-md border border-input bg-transparent px-2" value={editing.status} onChange={event => setEditing({ ...editing, status: event.target.value })}>{['open', 'in_progress', 'resolved', 'verified_closed'].map(status => <option key={status} value={status}>{statusLabel(lang, status)}</option>)}</select></label><label className="grid gap-1 text-sm"><span>{label(lang, 'رابط الدليل', 'Evidence URL')}</span><Input value={editing.evidenceUrl || ''} onChange={event => setEditing({ ...editing, evidenceUrl: event.target.value })} /></label></div><label className="grid gap-1 text-sm"><span>{label(lang, 'ملاحظات الحل / التحقق', 'Resolution / verification notes')}</span><Textarea value={editing.resolutionNotes || ''} onChange={event => setEditing({ ...editing, resolutionNotes: event.target.value })} /></label><div className="flex gap-2"><Button disabled={saving} onClick={saveAction}><Save className="size-4" />{label(lang, 'حفظ الإجراء', 'Save action')}</Button><Button variant="outline" onClick={() => setEditing(null)}>{label(lang, 'إلغاء', 'Cancel')}</Button></div></CardContent></Card>}
        <div className="space-y-2">{openActions.map(action => <Card key={action.id}><CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-start md:justify-between"><div><div className="font-medium">{action.questionText}</div><div className="mt-1 text-xs text-muted-foreground">{action.sectionTitle} · {label(lang, 'المفتش', 'Inspector')}: {action.inspectorName} · {label(lang, 'المسؤول', 'Owner')}: {action.ownerName} · {label(lang, 'الاستحقاق', 'Due')}: {action.dueDate}</div>{action.resolutionNotes && <div className="mt-2 text-sm">{action.resolutionNotes}</div>}</div><div className="flex shrink-0 items-center gap-2"><span className="text-xs">{statusLabel(lang, action.status)}</span>{canWrite && <Button size="sm" variant="outline" onClick={() => setEditing({ ...action })}><Edit3 className="size-3.5" />{label(lang, 'تحديث', 'Update')}</Button>}</div></CardContent></Card>)}{!openActions.length && <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{label(lang, 'لا توجد إجراءات غير مغلقة لهذا الفرع.', 'No open corrective actions for this branch.')}</div>}</div>
      </div>
    </div>;
  }

  return <div className="space-y-5">
    <PageHeader title={label(lang, 'التفتيش الدوري للفروع', 'Branch inspections')} description={label(lang, 'سجل الزيارات، متابعة الإصلاحات، وإرسال ما لم يُحل إلى المشرف التالي.', 'Visit history, corrective actions, and handover to the next supervisor.')} />
    {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
    {notice && <div className="rounded-md border border-green-600/30 bg-green-600/10 p-3 text-sm text-green-700 dark:text-green-300">{notice}</div>}
    {loading ? <div className="p-8 text-center text-sm text-muted-foreground">{label(lang, 'جارٍ تحميل بيانات التفتيش...', 'Loading inspections...')}</div> : <div className="space-y-5">{renderIngestion()}{renderList()}</div>}
  </div>;
}
