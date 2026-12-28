import React from 'react';
import { Paperclip } from 'lucide-react';
import { post } from '../app/api';
import { safeRows } from '../app/utils';
import { nationalityValue } from '../nationalities';
import { FieldWarning } from '../data-warnings';
import { issueForField } from '../validation';
import { Select } from '../select-control';
import { DateControl } from '../components/date-control';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';

export type Row = Record<string, any>;
export type Field = { key: string; labelKey: string; type?: string; required?: boolean; options?: any[]; full?: boolean; hint?: [string, string] };

export function renderField({ ctx, field }: { ctx: any; field: Field }) {
  const { form, setForm, dialog, t, lang, data, findEmployee, templateEmployeeInputs, SearchableSelect } = ctx;
  const autoDisabled = (dialog?.collection === 'contracts' && field.key === 'endDate' && form.type === 'indefinite') || (dialog?.collection === 'documents' && field.key === 'name' && form.type !== 'other');
  const value = form[field.key] ?? '';
  const opts = field.options || [];
  const choose = (next: string) => {
    if (field.key === 'employeeId' && dialog?.kind === 'issue') { const emp = next ? findEmployee(next) : undefined; setForm({ ...form, employeeId: next, eventId: '', inputs: emp ? templateEmployeeInputs(emp) : {} }); return; }
    if (field.key === 'shiftId' && dialog?.collection === 'attendance') { const shift = safeRows(data.shifts).find(item => item.id === next); setForm({ ...form, shiftId: next, manualStatus: '', medicalExcuse: false, medicalReportReviewed: false, medicalReportFileId: '', whatsappReference: '', checkIn: '', checkOut: '', segments: shift?.segments?.map((segment: Row) => ({ ...segment, checkIn: '', checkOut: '' })) }); return; }
    if (field.key === 'type' && dialog?.collection === 'contracts') { setForm({ ...form, type: next, ...(next === 'indefinite' ? { endDate: '', endDateOriginal: undefined } : {}) }); return; }
    if (field.key === 'type' && dialog?.collection === 'documents') { const labels: Row = Object.fromEntries(opts.map((option: any) => [typeof option === 'string' ? option : option.value, typeof option === 'string' ? option : option.label])); const auto = next !== 'other'; setForm({ ...form, type: next, name: auto ? (labels[next] || '') : (form.__nameAuto ? '' : (form.name || '')), __nameAuto: auto }); return; }
    setForm({ ...form, [field.key]: next });
  };
  return <Label key={field.key} className={(field.full ? 'sm:col-span-2 ' : '') + 'grid gap-1.5 text-sm font-normal'}>
    <span>{t(field.labelKey)}{field.required && <b className="text-destructive"> *</b>}</span>
    {field.type === 'searchable'
      ? <SearchableSelect value={field.key === 'nationality' ? nationalityValue(value) : String(value)} options={opts} placeholder={t('search')} onChange={next => setForm({ ...form, [field.key]: next })} />
      : field.type === 'select'
        ? (opts.length > 5
          ? <SearchableSelect value={String(value)} options={[{ value: '', label: t('select') }, ...opts.map((option: any) => typeof option === 'string' ? { value: option, label: option } : option)]} placeholder={t('search')} onChange={choose} />
          : <Select required={field.required} value={value} onChange={event => choose(event.target.value)}><option value="">{t('select')}</option>{opts.map((option: any) => <option key={typeof option === 'string' ? option : option.value} value={typeof option === 'string' ? option : option.value}>{typeof option === 'string' ? option : option.label}</option>)}</Select>)
        : field.type === 'textarea'
          ? <Textarea rows={3} required={field.required} value={value} onChange={event => setForm({ ...form, [field.key]: event.target.value })} />
          : field.type === 'date'
            ? autoDisabled
              ? <Input value={value} disabled placeholder={t('not-required')} />
              : <DateControl label={t(field.labelKey)} value={value} original={form[field.key + 'Original']} required={field.required} lang={lang} onChange={(date: string, original: Row) => setForm({ ...form, [field.key]: date, [field.key + 'Original']: original, ...(dialog?.collection === 'attendance' ? { medicalReportReviewed: false } : {}) })} />
            : field.type === 'checkbox'
              ? <Checkbox checked={!!value} onCheckedChange={checked => setForm({ ...form, [field.key]: checked === true })} />
              : <Input required={field.required && !autoDisabled} type={field.type === 'money' ? 'text' : field.type || 'text'} inputMode={field.type === 'money' ? 'decimal' : field.type === 'number' ? 'numeric' : undefined} min={field.type === 'number' ? '0' : undefined} value={value} onChange={event => setForm({ ...form, [field.key]: event.target.value })} dir={['email', 'tel', 'date', 'time', 'month', 'datetime-local', 'money'].includes(field.type || '') ? 'ltr' : undefined} disabled={autoDisabled || (['key', 'type'].includes(field.key) && dialog?.collection === 'customFields' && !!dialog?.record)} />}
    {issueForField(field.key, value) ? <FieldWarning issue={issueForField(field.key, value)} lang={lang} /> : null}
    {field.hint && <small className="text-xs text-muted-foreground">{t(...field.hint)}</small>}
  </Label>;
}

export function renderCustomField({ ctx, f }: { ctx: any; f: Row }) {
  const { form, setForm, dialog, t, lang, can, run, readFile } = ctx;
  const value = form.customValues?.[f.key];
  const change = (next: any) => setForm({ ...form, customValues: { ...form.customValues, [f.key]: next } });
  const multi = f.type === 'multi-select';
  const Wrapper: any = multi ? 'div' : Label;
  return <Wrapper key={f.key} className={(multi ? 'grid ' : 'grid ') + 'gap-1.5 text-sm font-normal ' + ((['multiline', 'multi-select', 'attachment'].includes(f.type)) ? 'sm:col-span-2' : '')}>
    <span>{lang === 'ar' ? f.labelAr : f.labelEn || f.labelAr}{f.required && <b className="text-destructive"> *</b>}</span>
    {f.type === 'boolean' || f.type === 'yes/no'
      ? <Select required={f.required} value={value == null ? '' : String(value)} onChange={event => change(event.target.value === '' ? null : event.target.value === 'true')}><option value="">—</option><option value="true">{t('yes')}</option><option value="false">{t('no-2')}</option></Select>
      : f.type === 'dropdown'
        ? <Select required={f.required} value={value ?? ''} onChange={event => change(event.target.value)}><option value="">—</option>{(f.options || []).map((option: any) => <option key={typeof option === 'string' ? option : option.value} value={typeof option === 'string' ? option : option.value}>{typeof option === 'string' ? option : lang === 'ar' ? option.labelAr || option.value : option.labelEn || option.labelAr || option.value}</option>)}</Select>
        : f.type === 'multi-select'
          ? <div className="flex flex-wrap gap-3">{(f.options || []).map((option: any) => { const valueKey = typeof option === 'string' ? option : option.value; return <Label key={valueKey} className="flex items-center gap-2 text-sm font-normal"><Checkbox checked={Array.isArray(value) && value.includes(valueKey)} onCheckedChange={checked => change(checked ? [...(value || []), valueKey] : (value || []).filter((item: string) => item !== valueKey))} />{typeof option === 'string' ? option : lang === 'ar' ? option.labelAr || option.value : option.labelEn || option.labelAr || option.value}</Label>; })}</div>
          : f.type === 'date'
            ? <DateControl label={lang === 'ar' ? f.labelAr : f.labelEn || f.labelAr} value={value || ''} original={form.customValueOriginals?.[f.key]} required={f.required} lang={lang} onChange={(date: string, original: Row) => setForm({ ...form, customValues: { ...form.customValues, [f.key]: date }, customValueOriginals: { ...form.customValueOriginals, [f.key]: original } })} />
            : f.type === 'money'
              ? <Input required={f.required} inputMode="decimal" dir="ltr" value={form.__customMoneyDrafts?.[f.key] ?? (value == null ? '' : (Number(value) / 100).toFixed(2))} onChange={event => setForm({ ...form, __customMoneyDrafts: { ...form.__customMoneyDrafts, [f.key]: event.target.value } })} />
              : f.type === 'multiline'
                ? <Textarea required={f.required} rows={3} value={value || ''} onChange={event => change(event.target.value)} />
                : f.type === 'attachment'
                  ? <div className="space-y-2">{value && can('attachments') && can('exports') && <Button asChild variant="outline" size="sm"><a href={'/api/files/' + value} target="_blank"><Paperclip className="size-4" />{t('view-attachment')}</a></Button>}<Input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={!dialog?.record?.id} onChange={async event => { const file = event.target.files?.[0]; if (file && dialog?.record?.id) run(async () => { const result = await post('/api/files', { employeeId: dialog.record.id, name: file.name, mime: file.type, content: await readFile(file), classification: ['identity', 'medical', 'bank'].includes(f.classification) ? f.classification : 'general' }); change(result.id || result.file?.id); }); }} />{!dialog?.record?.id && <small className="text-xs text-muted-foreground">{t('save-the-employee-first-then-attach-a-protected-file')}</small>}</div>
                  : <Input required={f.required} type={f.type === 'number' ? 'number' : 'text'} value={value ?? ''} onChange={event => change(f.type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value)} />}
    <small className="text-xs text-muted-foreground">{f.helpText}</small>
  </Wrapper>;
}
