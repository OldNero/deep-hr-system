import React from 'react';
import { CalendarClock, ExternalLink, FileText, Info, Plus, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import { api, post } from '../app/api';
import { dateToday } from '../app/dates';
import { payrollLineView } from '../app/payroll';
import { employeeEditTabs } from '../app/employee-edit';
import { safeRows } from '../app/utils';
import { SehatyReportFields } from '../sehaty-report-fields';
import { PayslipsPanel } from '../components/payslips-panel';
import { renderField, renderCustomField, type Field, type Row } from './fields';
import { Badge as UiBadge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Spinner } from '../components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';

function EmployeeEditDialog({ ctx }: { ctx: any }) {
  const { dialog, configs, form, setForm, setDialog, t, data, busy, isAdmin, customOptions, ModalHeader, saveRecord, lang } = ctx;
  const [activeTab, setActiveTab] = React.useState('basic');
  React.useEffect(() => setActiveTab('basic'), [dialog?.record?.id]);
  const extraFields: Field[] = [
    { key: 'nameEn', labelKey: 'field.nameEn.english-name' },
    { key: 'departmentId', labelKey: 'field.departmentId.department', type: 'select', options: safeRows(data.departments).filter((department: Row) => department.status !== 'archived').map((department: Row) => ({ value: department.id, label: lang === 'ar' ? department.nameAr : department.nameEn || department.nameAr })) },
  ];
  const fields: Field[] = [...configs.employees.fields, ...extraFields];
  const renderFields = (keys: string[]) => keys.map(key => {
    const field = fields.find(item => item.key === key);
    return field ? renderField({ ctx, field }) : null;
  });
  const submit = (event: React.SyntheticEvent) => saveRecord(event, activeTab, true);

  return <form onSubmit={submit} className="flex h-full min-h-0 w-full min-w-0 flex-col">
    <ModalHeader title={t('edit-employee')} subtitle={t('fields-marked-with-an-asterisk-are-required')} />
    <div className="min-h-0 w-full min-w-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
      <div className="rounded-lg border border-border bg-muted/20 p-4">
        <Label className="grid gap-1.5 text-sm font-normal">
          <span>{t('reason-for-change')}<b className="text-destructive"> *</b></span>
          <Input required aria-label={t('reason-for-change')} value={form.reason || ''} onChange={event => setForm((current: Row) => ({ ...current, reason: event.target.value }))} />
        </Label>
      </div>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0 gap-4">
        <TabsList className="flex h-11 w-full min-w-0 flex-nowrap justify-start gap-1 overflow-x-auto bg-muted p-1">
          {employeeEditTabs.map(tab => <TabsTrigger key={tab.id} value={tab.id} data-active={activeTab === tab.id ? 'true' : undefined} className="flex-none px-3 py-2">{t(tab.labelKey)}</TabsTrigger>)}
        </TabsList>
        {employeeEditTabs.map(tab => <TabsContent key={tab.id} value={tab.id} className="w-full min-w-0 space-y-5">
          <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{renderFields(tab.fields)}</div>
          {tab.id === 'additional' && customOptions.length > 0 && <div className="space-y-4">
            <h3 className="text-sm font-semibold">{t('additional-information')}</h3>
            <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{customOptions.filter((field: Row) => !field.key.startsWith('company_')).map((field: Row) => renderCustomField({ ctx, f: field }))}</div>
            {customOptions.some((field: Row) => field.key.startsWith('company_')) && <details className="rounded-lg border border-border bg-muted/20 p-3">
              <summary className="cursor-pointer text-sm font-medium">{t('company-employee-workbook-details')}</summary>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t('original-workbook-values-are-kept-for-review-reference')}</p>
              <div className="mt-3 grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{customOptions.filter((field: Row) => field.key.startsWith('company_')).map((field: Row) => renderCustomField({ ctx, f: field }))}</div>
            </details>}
          </div>}
          <div className="flex justify-end border-t border-border pt-4">
            <Button type="submit" disabled={busy}>{busy ? <Spinner className="size-4" /> : <Save className="size-4" />}{busy ? t('saving') : t('save-section', [t(tab.labelKey)])}</Button>
          </div>
        </TabsContent>)}
      </Tabs>
    </div>
    <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-card px-4 py-3">
      <Button type="button" variant="outline" onClick={() => setDialog(null)}>{t('cancel')}</Button>
      {isAdmin && !['posted', 'locked', 'paid', 'settled'].includes(dialog.record.status) && <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => { setDialog({ kind: 'archive', collection: 'employees', record: dialog.record }); setForm({ reason: '' }); }}><Trash2 className="size-4" />{t('archive')}</Button>}
    </div>
  </form>;
}

export function RecordDialog({ ctx }: { ctx: any }) {
  const { dialog, configs, form, setForm, setDialog, t, data, busy, isAdmin, can, saveRecord, payrollBounds, customOptions, run, readFile, refresh, showToast, openResumeFacts, lang, Badge, ModalHeader } = ctx;
  const collection = dialog!.collection, cfg = configs[collection];
  if (collection === 'employees' && dialog?.record) return <EmployeeEditDialog ctx={ctx} />;
  return <form onSubmit={saveRecord} className="flex max-h-[calc(100vh-48px)] flex-col">
<ModalHeader title={dialog?.record ? t('تعديل ' + cfg.singular[0], 'Edit ' + cfg.singular[1]) : t('إضافة ' + cfg.singular[0], 'Add ' + cfg.singular[1])} subtitle={t('fields-marked-with-an-asterisk-are-required')} />
<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{cfg.fields.filter((f: Field) => collection !== 'attendance' || (['manualStatus', 'whatsappReference', 'manualLateMinutes'].includes(f.key) ? (form.scheduleSnapshot?.attendanceMethod || safeRows(data.shifts).find(s => s.id === form.shiftId)?.attendanceMethod) === 'whatsapp' : ['checkIn', 'checkOut'].includes(f.key) ? (form.scheduleSnapshot?.attendanceMethod || safeRows(data.shifts).find(s => s.id === form.shiftId)?.attendanceMethod) !== 'whatsapp' : true)).map((f: Field) => renderField({ ctx, field: f }))}</div>
{collection === 'payroll' && form.period && <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">{t('this-period-covers')} <span dir="ltr" className="font-medium text-foreground">{payrollBounds(String(form.period)).start} → {payrollBounds(String(form.period)).end}</span></div>}
{collection === 'candidates' && <div className="grid gap-2">
 <Label><span>{t('resume-pdf-word-or-image-up-to-15-mb')}</span>
  <Input type="file" accept=".pdf,.doc,.docx,image/png,image/jpeg" disabled={busy || !dialog?.record?.id} onChange={event => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (!file) return; run(async () => {
    if (!dialog?.record?.id) throw new Error(t('save-the-candidate-first-then-attach-the-resume'));
    if (file.size > 15 * 1024 * 1024) throw new Error(t('the-maximum-size-is-15-mb'));
    const extension = String(file.name).toLowerCase().split('.').pop();
    const guess = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[String(extension)];
    if (!guess) throw new Error(t('only-pdf-word-png-or-jpg-files-are-accepted'));
    await post('/api/candidate-documents', { candidateId: dialog?.record?.id, name: file.name, mime: file.type || guess, content: await readFile(file) });
    await refresh();
    showToast(t('resume-uploaded-the-text-is-being-read-in-the-background'));
  }); }} />
 </Label>
 {!dialog?.record?.id && <span className="text-xs text-muted-foreground">{t('save-the-candidate-first-then-attach-the-resume-2')}</span>}
 {dialog?.record?.id && <div className="grid gap-2">{safeRows(data.candidateDocuments).filter(document => document.candidateId === dialog?.record?.id).map(document =>
  <div key={document.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2 text-xs">
   <FileText className="size-4" /><span className="font-medium">{document.name}</span><Badge value={String(document.parseStatus === 'pending' ? 'reading' : document.parseStatus || 'pending')} /><span className="text-muted-foreground">{document.parseStatus === 'pending' ? t('reading-in-the-background') : document.parseStatus === 'failed' ? t('reading-failed') : `${Number(document.textChars || 0).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US')} ${t('chars')}`}</span>
   {document.parseReason && <span className="text-muted-foreground">({document.parseReason})</span>}
   <a className="inline-flex items-center gap-1 text-sm font-semibold text-destructive hover:underline" href={'/api/candidate-documents/' + document.id + '/file'} target="_blank" rel="noreferrer">{t('open-file')}</a>
   <Button type="button" variant="ghost" size="sm" onClick={() => run(async () => { const extracted = await api('/api/candidate-documents/' + document.id + '/text'); setDialog({ kind: 'resume-text', title: document.name, subtitle: t('text-read-from-the-resume'), text: extracted.text }); })}>{t('show-text')}</Button>
   {['parsed', 'ocr'].includes(String(document.parseStatus)) && <Button type="button" variant="ghost" size="sm" onClick={() => openResumeFacts(document.id, String(document.name || ''))}>{t('parsed-facts')}</Button>}
  </div>
  )}</div>}
</div>}
{collection === 'contracts' && <Label className="grid gap-2 sm:col-span-2"><span>{t('upload-contract')}</span><Input type="file" accept="application/pdf,image/png,image/jpeg" disabled={busy} onChange={e => { const file = e.target.files?.[0]; e.currentTarget.value = ''; if (!file) return; run(async () => { if (!['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)) throw new Error(t('only-pdf-png-or-jpg-files-are-accepted')); if (!form.employeeId) throw new Error(t('select-the-employee-first')); const content = await readFile(file); const saved = await post('/api/files', { employeeId: form.employeeId, classification: 'general', name: file.name, mime: file.type, content }); setForm(current => ({ ...current, fileId: saved.id, fileName: saved.name })); }, t('contract-uploaded')) }} /><span className="text-xs text-muted-foreground">{form.fileId ? t('saved-attachment') + String(form.fileName || form.fileId) : t('attach-a-pdf-or-image-copy-of-the-contract')}</span></Label>}
{collection === 'attendance' && (form.manualStatus === 'excused' || form.medicalExcuse) && !String(form.medicalReportNumber || '').trim() && <SehatyReportFields employeeId={form.employeeId} values={form} lang={lang} request={post} onChange={(patch) => setForm(current => ({ ...current, ...patch }))} />}
{collection === 'shiftAssignments' && <div className="space-y-2"><Label>{t('working-days-of-the-week')}</Label><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6].map(day => <Label key={day} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-normal"><Checkbox checked={(form.weekdays || []).includes(day)} onCheckedChange={(checked) => setForm({ ...form, weekdays: checked === true ? [...(form.weekdays || []), day] : (form.weekdays || []).filter((d: number) => d !== day) })} />{t(['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][day], ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day])}</Label>)}</div></div>}
{collection === 'reminderRules' && <div className="space-y-4">
<div className="space-y-2"><h3 className="text-sm font-semibold">{t('deadline-types')}</h3><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{[
['contract', 'انتهاء العقد', 'Contract expiry'], ['contract_notice', 'آخر موعد للإشعار', 'Contract notice deadline'], ['iqama', 'الهوية والإقامة', 'Identity & iqama'], ['passport', 'جواز السفر', 'Passport'], ['work_permit', 'رخصة العمل', 'Work permit'], ['health_certificate', 'الشهادة الصحية', 'Health certificate'], ['document', 'مستند', 'Document'], ['custom', 'موعد مخصص', 'Custom deadline'], ['interview', 'المقابلات', 'Interviews'], ['document', 'وثائق أخرى', 'Other documents'], ['custom', 'حقول التاريخ المخصصة', 'Custom date fields']
].map(([type, ar, en]) => <Label key={type} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-normal"><Checkbox checked={(form.documentTypes || []).includes(type)} onCheckedChange={(checked) => setForm({ ...form, documentTypes: checked === true ? [...(form.documentTypes || []), type] : (form.documentTypes || []).filter((v: string) => v !== type) })} />{t(ar, en)}</Label>)}</div></div>
<div className="space-y-2"><h3 className="text-sm font-semibold">{t('specific-custom-date-fields-optional')}</h3><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{customOptions.filter(f => f.type === 'date' && !f.sourceReferenceOnly).map(f => <Label key={f.key} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-normal"><Checkbox checked={(form.customFieldKeys || []).includes(f.key)} onCheckedChange={(checked) => setForm({ ...form, customFieldKeys: checked === true ? [...(form.customFieldKeys || []), f.key] : (form.customFieldKeys || []).filter((v: string) => v !== f.key) })} />{lang === 'ar' ? f.labelAr : f.labelEn}</Label>)}</div></div>
<p className="text-xs leading-relaxed text-muted-foreground">{t('these-are-administrative-reminder-settings-not')}</p>
</div>}
{['shifts', 'attendance'].includes(collection) && !(collection === 'attendance' && (form.scheduleSnapshot?.attendanceMethod || safeRows(data.shifts).find(s => s.id === form.shiftId)?.attendanceMethod) === 'whatsapp') && <div className="space-y-3"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">{collection === 'attendance' ? t('scheduled-segments-alternative-to-choosing-a-shift') : t('shift-segments-optional-for-split-shifts')}</h3><Button className="shrink-0" type="button" variant="outline" size="sm" onClick={() => setForm({ ...form, segments: [...(form.segments || []), { scheduledStart: '08:00', scheduledEnd: '12:00', ...(collection === 'attendance' ? { checkIn: '', checkOut: '' } : {}) }] })}><Plus className="size-4" />{t('add-segment')}</Button></div>
{(form.segments || []).map((seg: Row, i: number) => <div className="grid gap-3 rounded-lg border border-border bg-muted/20 p-3 sm:grid-cols-4" key={i}>{[['scheduledStart', 'بداية الجزء', 'Segment start'], ['scheduledEnd', 'نهاية الجزء', 'Segment end'], ...(collection === 'attendance' ? [['checkIn', 'دخول فعلي', 'Actual check-in'], ['checkOut', 'خروج فعلي', 'Actual check-out']] : [])].map(([key, ar, en]) => <Label key={key} className="grid gap-1.5 text-xs text-muted-foreground"><span>{t(ar, en)}</span><Input type="time" required={key.startsWith('scheduled')} value={seg[key] || seg[key === 'scheduledStart' ? 'start' : key === 'scheduledEnd' ? 'end' : key] || ''} onChange={ev => setForm({ ...form, segments: form.segments.map((part: Row, index: number) => index === i ? { ...part, [key]: ev.target.value } : part) })} /></Label>)}<Button type="button" variant="ghost" size="icon" className="self-end text-muted-foreground hover:text-destructive" aria-label={t('remove-segment')} onClick={() => setForm({ ...form, segments: form.segments.filter((_: any, index: number) => index !== i) })}><X className="size-4" /></Button></div>)}</div>}
{collection === 'employees' && customOptions.length > 0 && <div className="space-y-4"><h3 className="text-sm font-semibold">{t('additional-information')}</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{customOptions.filter(f => !f.key.startsWith('company_')).map((f: Row) => renderCustomField({ ctx, f }))}</div>{customOptions.some(f => f.key.startsWith('company_')) && <details className="rounded-lg border border-border bg-muted/20 p-3"><summary className="cursor-pointer text-sm font-medium">{t('company-employee-workbook-details')}</summary><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t('original-workbook-values-are-kept-for-review-reference')}</p><div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">{customOptions.filter(f => f.key.startsWith('company_')).map((f: Row) => renderCustomField({ ctx, f }))}</div></details>}</div>}
{collection === 'shortages' && <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><span>{t('this-records-a-case-only-it-creates-no-employee-debt-or')}</span></div>}
{collection === 'employees' && dialog?.record && <Label className="grid gap-2"><span>{t('reason-for-change')}</span><Input required value={form.reason || ''} onChange={e => setForm({ ...form, reason: e.target.value })} /></Label>}
</div>
<div className="flex flex-wrap justify-end gap-2 border-t border-border bg-card px-4 py-3">
<Button type="button" variant="outline" onClick={() => setDialog(null)}>{t('cancel')}</Button>
{dialog?.record && isAdmin && !['privacyRequests', 'processingPurposes', 'attendance', 'leave', 'advances', 'deductions', 'shortages', 'payroll'].includes(collection) && !['posted', 'locked', 'paid', 'settled'].includes(dialog.record.status) && <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => { setDialog({ kind: 'archive', collection, record: dialog.record }); setForm({ reason: '' }); }}><Trash2 className="size-4" />{t('archive')}</Button>}
<Button type="submit" disabled={busy}>{busy ? <Spinner className="size-4" /> : <Save className="size-4" />}{busy ? t('saving') : t('save-record')}</Button>
</div></form>;
}

export function ReadableRecord({ ctx }: { ctx: any }) {
  const { dialog, configs, t, lang, labelStatus, fmtDate, money, openAction, openPayrollReview, isAdmin, can, data, setDialog, setForm, findEmployee, name, branchName, ModalHeader, payrollDurationText } = ctx;
  const r = dialog!.record || {}, collection = dialog!.collection, cfg = configs[collection], lines = safeRows(r.lines);
  const metric = (label: string, value: any) => <div className="rounded-xl border border-border bg-card p-4"><span className="block text-xs font-medium text-muted-foreground">{label}</span><strong dir="auto" className="mt-1 block text-lg font-semibold tabular-nums">{value}</strong></div>;
  return <><ModalHeader title={cfg ? t(cfg.labelKey) : t('record-details')} subtitle={t('stored-record-details-subject-to-your-account')} />
<div className="max-h-[calc(100vh-170px)] space-y-5 overflow-y-auto p-5 sm:p-6">
{r.status && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3"><UiBadge variant={r.status === 'rejected' || r.status === 'cancelled' || r.status === 'archived' ? 'destructive' : 'secondary'}>{labelStatus(r.status)}</UiBadge><small className="text-xs text-muted-foreground">{t('last-updated')}: {fmtDate(r.updatedAt || r.createdAt)}</small></div>}
{collection === 'payroll' ? <>
{r.status === 'locked' && <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => openAction('payroll', r, 'reopen')}>{t('undo-lock')}</Button><Button type="button" variant="destructive" onClick={() => openAction('payroll', r, 'discard')}>{t('remove-payroll')}</Button></div>}
{['settled', 'paid'].includes(r.status) && <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" onClick={() => openAction('payroll', r, 'unsettle')}>{t('undo-settlement')}</Button><p className="text-xs text-muted-foreground">{t('this-payroll-is-settled-and-recorded-at-the-bank-undo')}</p></div>}
<div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-4 text-sm"><Info className="mt-0.5 size-4 shrink-0" /><span>{t('total-salary-additions-absence-and-late-time-violations')}</span></div>
<div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3">{metric(t('total-salary'), money(r.totals?.grossHalala))}{metric(t('additions'), money(r.totals?.additionsHalala))}{metric(t('total-deductions'), money(r.totals?.totalDeductionHalala))}{metric(t('net'), money(r.totals?.netHalala))}{metric(t('absent-days'), lines.reduce((n: number, l: Row) => n + Number(l.basis?.attendance?.absentDays || 0), 0))}{metric(t('late-time'), payrollDurationText(lines.reduce((n: number, l: Row) => n + Number(l.basis?.attendance?.lateMinutes || 0), 0)))}</div>

<PayslipsPanel payrollId={r.id} payrollStatus={r.status} api={api} post={post} t={t} money={money} fmtDate={fmtDate} canIssue={can('salary')} />
<div className="overflow-x-auto rounded-xl border border-border"><Table><TableHeader><TableRow><TableHead>{t('employee')}</TableHead><TableHead>{t('total-salary-2')}</TableHead><TableHead>{t('additions')}</TableHead><TableHead>{t('absence-and-late')}</TableHead><TableHead>{t('violations')}</TableHead><TableHead>{t('advances')}</TableHead><TableHead>{t('other-deductions')}</TableHead><TableHead>{t('net')}</TableHead>{isAdmin && !['approved', 'locked', 'settled', 'paid'].includes(r.status) && <TableHead>{t('adjust-additions')}</TableHead>}</TableRow></TableHeader><TableBody>{lines.map((l, i) => { const v = payrollLineView(l); return <TableRow key={i}><TableCell>{lang === 'ar' ? l.nameAr : l.nameEn || l.nameAr}</TableCell><TableCell>{money(v.gross)}</TableCell><TableCell>{money(v.additions)}</TableCell><TableCell>{money(v.absence + v.sick)}</TableCell><TableCell>{money(v.violations)}</TableCell><TableCell>{money(v.advances)}</TableCell><TableCell>{money(v.other + v.gosi)}</TableCell><TableCell><strong>{money(v.net)}</strong></TableCell>{isAdmin && !['approved', 'locked', 'settled', 'paid'].includes(r.status) && <TableCell><Button variant="secondary" size="sm" onClick={() => openPayrollReview(r)}>{t('add-or-adjust')}</Button></TableCell>}</TableRow>; })}</TableBody></Table></div>

{r.ruleVersion && <p className="text-xs text-muted-foreground">{t('rule-version')}: {r.ruleVersion}</p>}
{lines.map((l, i) => l.sources?.length > 0 && <div key={i} className="rounded-lg border border-border bg-muted/20 p-4 text-sm"><strong className="block">{lang === 'ar' ? l.nameAr : l.nameEn || l.nameAr}</strong><div className="mt-2 flex flex-col gap-1">{l.sources.map((source: Row) => source.id ? <button className="inline-flex items-center gap-1 text-start text-sm font-medium text-primary hover:underline" key={source.id} onClick={() => { const record = safeRows(data.deductions).find(d => d.id === source.id); if (record) setDialog({ kind: 'details', collection: 'deductions', record }); }}>{t('authorized-deduction')} · {money(source.amountHalala)}<ExternalLink className="size-3" /></button> : <span className="text-sm text-muted-foreground" key={`${source.category}:${source.amountHalala}`}>{source.source} · {money(source.amountHalala)}</span>)}</div></div>)}
</> : <>
<dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">{(cfg?.fields || [{ key: 'id', labelKey: 'field.id.file-reference' }, { key: 'name', labelKey: 'field.name.file-name' }, { key: 'mime', labelKey: 'field.mime.file-type' }, { key: 'classification', labelKey: 'field.classification.access-classification' }]).filter((f: Field) => r[f.key] !== undefined && r[f.key] !== '' && !f.key.endsWith('Text') && f.key !== 'password').map((f: Field) => { let value: any = r[f.key]; if (f.type === 'money') value = money(value); else if (f.type === 'date') value = fmtDate(value); else if (f.key === 'employeeId') value = name(findEmployee(value)); else if (f.key === 'branchId') value = branchName(value); else if (f.type === 'select') { const option = f.options?.find((o: any) => o.value === value); value = option?.label || value; } else if (typeof value === 'boolean') value = value ? t('yes') : t('no-2'); return <div key={f.key} className="min-w-0 border-b border-border/60 pb-3"><dt className="text-xs text-muted-foreground">{t(f.labelKey)}</dt><dd dir="auto" className="mt-1 break-words text-sm font-medium">{Array.isArray(value) ? value.join('، ') : String(value ?? '—')}</dd></div>; })}</dl>
{collection === 'attendance' && <><h3 className="text-sm font-semibold">{t('attendance-calculation')}</h3><dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3">{[[t('raw-late-minutes'), r.rawLateMinutes], [t('policy-adjusted-late-minutes'), r.policyLateMinutes ?? r.lateMinutes], [t('scheduled-minutes'), r.scheduledMinutes], [t('worked-minutes'), r.workedMinutes], [t('early-departure-minutes'), r.earlyDepartureMinutes], [t('missing-punches'), r.missingPunches]].map(([label, value], i) => <div key={i} className="min-w-0 border-b border-border/60 pb-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{String(value ?? '—')}</dd></div>)}</dl>{r.medicalReportFileId && <p className="text-sm"><a className="font-medium text-primary hover:underline" href={`/api/files/${r.medicalReportFileId}?inline=1`} target="_blank" rel="noopener">{t('view-the-sehaty-report-pdf')}</a>{r.medicalReportFileName ? <span className="text-muted-foreground"> · {String(r.medicalReportFileName)}</span> : null}</p>}<p className="text-xs leading-relaxed text-muted-foreground">{t('lateness-within-the-grace-period-is-waived-beyond-it')}</p>{r.corrections?.length > 0 && <><h3 className="text-sm font-semibold">{t('correction-history')}</h3>{r.corrections.map((c: Row, i: number) => <div className="rounded-lg border border-border bg-muted/20 p-4 text-sm" key={i}><strong className="block">{fmtDate(c.at)}</strong><p className="mt-1">{c.reason}</p><small className="mt-1 block text-xs text-muted-foreground">{t('previous-check-in')}: {c.before?.checkIn || '—'} · {t('after')}: {c.after?.checkIn || '—'}</small></div>)}</>}</>}
{collection === 'advances' && <><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">{t('balance-reconciliation')}</h3>{isAdmin && r.outstandingHalala > 0 && <Button variant="outline" size="sm" onClick={() => { setDialog({ kind: 'reschedule', record: r }); setForm({ reason: '', installments: [{ dueDate: dateToday(), amount: (Number(r.outstandingHalala) / 100).toFixed(2) }] }); }}><CalendarClock className="size-4" />{t('schedule-installments')}</Button>}</div><div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{metric(t('actually-disbursed'), money(r.disbursedHalala))}{metric(t('actually-repaid-2'), money(r.repaidHalala))}{metric(t('outstanding-3'), money(r.outstandingHalala))}</div><div className="overflow-x-auto rounded-xl border border-border"><Table><TableHeader><TableRow><TableHead>{t('transaction')}</TableHead><TableHead>{t('amount')}</TableHead><TableHead>{t('reference')}</TableHead><TableHead>{t('date')}</TableHead>{isAdmin && <TableHead />}</TableRow></TableHeader><TableBody>{(r.transactions || []).map((tr: Row, i: number) => <TableRow key={i}><TableCell>{({ disbursement: t('disbursement'), direct_repayment: t('direct-repayment'), direct_repayment_reversal: t('direct-repayment-reversal'), payroll_repayment: t('payroll-repayment'), disbursement_reversal: t('disbursement-reversal') } as Row)[tr.type] || tr.type}</TableCell><TableCell>{money(tr.amountHalala)}</TableCell><TableCell>{tr.reference || '—'}</TableCell><TableCell>{fmtDate(tr.at)}</TableCell>{isAdmin && <TableCell>{tr.type === 'direct_repayment' && <Button variant="secondary" size="sm" onClick={() => { setDialog({ kind: 'action', collection: 'advances', record: r, act: 'reverse-repayment' }); setForm({ reference: tr.reference, reversalReference: '', amountHalala: '', reason: '' }); }}>{t('reverse-repayment')}</Button>}</TableCell>}</TableRow>)}</TableBody></Table></div>{r.installments?.length > 0 && <><h3 className="text-sm font-semibold">{t('planned-installments-not-recovered-amounts')}</h3>{r.installments.map((i: Row, index: number) => <div className="rounded-lg border border-border bg-muted/20 p-4 text-sm" key={index}><strong>{fmtDate(i.dueDate)} · {money(i.amountHalala)}</strong></div>)}</>}</>}
{collection === 'shortages' && <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-4 text-sm"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><span>{t('reported-shortage-2')}: {money(r.shortageHalala)} · {t('overage')}: {money(r.overageHalala)} · {t('no-automatic-employee-liability')}</span></div>}
{collection === 'leave' && r.sickBreakdown && <><h3 className="text-sm font-semibold">{t('sick-leave-pay-bands')}</h3><div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{metric(t('full-pay'), r.sickBreakdown.fullDays || 0)}{metric(t('75-pay'), r.sickBreakdown.threeQuarterDays || 0)}{metric(t('unpaid'), r.sickBreakdown.unpaidDays || 0)}</div><p className="text-xs text-muted-foreground">{t('sick-leave-year-starts')}: {fmtDate(r.sickBreakdown.yearStart)} · {t('wage-adjustments-require-financial-review')}</p></>}
</>}
</div>
<div className="flex justify-end border-t border-border bg-card px-4 py-3"><Button type="button" variant="outline" onClick={() => setDialog(null)}>{t('close')}</Button></div></>;
}
