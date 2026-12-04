import React, { useEffect, useState } from 'react';
import { Bell, CalendarClock, Plus, Save, ShieldCheck, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { DEFAULT_NOTIFICATION_ORDER, NOTIFICATION_ORDER_OPTIONS } from './notification-order';

type Row = Record<string, any>;
type Props = {
  data: Row;
  users: Row[];
  api: (path: string, options?: RequestInit) => Promise<any>;
  t: (ar: string, en: string) => string;
  lang: string;
  refresh: () => Promise<any>;
  run: (fn: () => Promise<any>, success?: string) => Promise<any>;
};

const DOCUMENT_TYPES = [
  { value: 'iqama', ar: 'الإقامة', en: 'Iqama' },
  { value: 'passport', ar: 'جواز السفر', en: 'Passport' },
  { value: 'work_permit', ar: 'رخصة العمل', en: 'Work permit' },
  { value: 'health_certificate', ar: 'الشهادة الصحية', en: 'Health certificate' },
  { value: 'contract', ar: 'انتهاء العقد', en: 'Contract expiry' },
  { value: 'contract_notice', ar: 'مهلة إشعار العقد', en: 'Contract notice' },
  { value: 'document', ar: 'مستندات أخرى', en: 'Other documents' },
  { value: 'custom', ar: 'تواريخ مخصصة', en: 'Custom dates' },
];

export function ReminderSettings({ data, users, api, t, lang, refresh, run }: Props) {
  const rules: Row[] = Array.isArray(data?.reminderRules) ? data.reminderRules : [];
  const [order, setOrder] = useState(String(data?.notificationSettings?.order || DEFAULT_NOTIFICATION_ORDER));
  const [selected, setSelected] = useState(String(rules[0]?.id || ''));
  const [creating, setCreating] = useState(false);
  const rule = creating ? null : rules.find(item => item.id === selected) || rules[0] || null;
  useEffect(() => {
    if (!creating && rules.length && !rules.some(item => item.id === selected)) setSelected(String(rules[0].id));
  }, [rules.length, creating, selected]);
  const admins = (Array.isArray(users) ? users : []).filter(user => user.role === 'administrator' && user.active !== false);
  const customFields = (Array.isArray(data?.customFields) ? data.customFields : []).filter((field: Row) => field.type === 'date' && field.status !== 'archived' && field.sourceReferenceOnly !== true);
  const choose = (item: Row) => { setCreating(false); setSelected(String(item.id)); };
  const changeOrder = async (value: string) => {
    const previous = order;
    setOrder(value);
    const saved = await run(async () => {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify({ notificationOrder: value }) });
      await refresh();
      return true;
    }, t('تم تحديث ترتيب التنبيهات','Notification order updated'));
    if (!saved) setOrder(previous);
  };
  return <Card className="w-full">
    <CardHeader>
      <CardTitle className="flex items-center gap-2"><Bell className="size-4" />{t('التنبيهات والمواعيد','Notifications and deadlines')}</CardTitle>
      <CardDescription>{t('حدد من يبدأ تنبيهه، ومتى يبدأ، وما أنواع المستندات التي تُراقب. لكل قاعدة تنبيه مستقلة.','Choose when a reminder starts, which document types it tracks, and who receives it. Each reminder rule is independent.')}</CardDescription>
    </CardHeader>
    <CardContent className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <CalendarClock className="size-4 text-muted-foreground" />
          <div>
            <FieldLabel htmlFor="notification-order">{t('ترتيب التنبيهات','Notification order')}</FieldLabel>
            <FieldDescription>{t('يُطبّق هذا الترتيب على قائمة التنبيهات لدى جميع المستخدمين.','This order applies to the notifications list for everyone.')}</FieldDescription>
          </div>
        </div>
        <Select value={order} onValueChange={value => void changeOrder(value)}>
          <SelectTrigger id="notification-order" className="w-full sm:w-56"><SelectValue /></SelectTrigger>
          <SelectContent>{NOTIFICATION_ORDER_OPTIONS.map(item => <SelectItem key={item.value} value={item.value}>{lang === 'ar' ? item.ar : item.en}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <Separator />
      <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">{t('قواعد التنبيه','Reminder rules')}</h3>
            <Badge variant="secondary">{rules.length}</Badge>
          </div>
          <div className="flex flex-col gap-2">
            {rules.map(item => <Button key={item.id} type="button" variant={!creating && rule?.id === item.id ? 'secondary' : 'ghost'} className="h-auto w-full flex-col items-stretch gap-1 px-3 py-2 text-start" onClick={() => choose(item)}>
              <span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{lang === 'ar' ? item.nameAr || item.nameEn : item.nameEn || item.nameAr}</span>{item.status === 'archived' && <Badge variant="outline">{t('متوقفة','Paused')}</Badge>}</span>
              <span className="text-xs font-normal text-muted-foreground" dir="ltr">{Array.isArray(item.thresholds) && item.thresholds.length ? item.thresholds.slice(0, 4).join(' · ') : t('بدون أيام','No days')}</span>
            </Button>)}
          </div>
          <Button type="button" variant="outline" className="justify-start" onClick={() => setCreating(true)}><Plus className="size-4" />{t('قاعدة جديدة','New rule')}</Button>
          <p className="text-xs leading-relaxed text-muted-foreground">{t('تُنشئ القاعدة الواحدة تنبيهات للأنواع المختارة. استخدم قواعد منفصلة إذا أردت أياماً مختلفة لكل نوع.','One rule covers its selected types. Use separate rules when different types need different lead times.')}</p>
        </aside>
        <div className="min-w-0">
          <ReminderRuleForm key={creating ? 'new' : String(rule?.id || 'empty')} rule={rule} admins={admins} customFields={customFields} api={api} t={t} lang={lang} refresh={refresh} run={run} onSaved={(id?: string) => { setCreating(false); if (id) setSelected(id); }} />
        </div>
      </div>
    </CardContent>
  </Card>;
}

function ReminderRuleForm({ rule, admins, customFields, api, t, lang, refresh, run, onSaved }: {
  rule: Row | null;
  admins: Row[];
  customFields: Row[];
  api: Props['api'];
  t: Props['t'];
  lang: string;
  refresh: Props['refresh'];
  run: Props['run'];
  onSaved: (id?: string) => void;
}) {
  const [nameAr, setNameAr] = useState(String(rule?.nameAr || ''));
  const [nameEn, setNameEn] = useState(String(rule?.nameEn || ''));
  const [firstDays, setFirstDays] = useState(String(rule?.thresholds?.[0] ?? 30));
  const [repeatDays, setRepeatDays] = useState((Array.isArray(rule?.thresholds) ? rule.thresholds.slice(1) : []).join(', '));
  const [types, setTypes] = useState<string[]>(Array.isArray(rule?.documentTypes) && rule.documentTypes.length ? rule.documentTypes : DOCUMENT_TYPES.map(item => item.value));
  const [recipients, setRecipients] = useState<string[]>(Array.isArray(rule?.recipientIds) ? rule.recipientIds : []);
  const [customKeys, setCustomKeys] = useState<string[]>(Array.isArray(rule?.customFieldKeys) ? rule.customFieldKeys : []);
  const [active, setActive] = useState(rule?.status !== 'archived');
  const [error, setError] = useState('');

  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter(item => item !== value) : [...list, value];
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const first = Number(firstDays);
    if (!Number.isInteger(first) || first < 0 || first > 730) { setError(t('أدخل عدد أيام صحيحاً من 0 إلى 730 قبل الموعد.','Enter whole days from 0 to 730 before the deadline.')); return; }
    const repeats = repeatDays.split(',').map(value => value.trim()).filter(Boolean).map(Number);
    if (repeats.some(value => !Number.isInteger(value) || value < 0 || value > 730)) { setError(t('أيام التذكير الإضافية يجب أن تكون أعداداً صحيحة من 0 إلى 730.','Additional reminder days must be whole numbers from 0 to 730.')); return; }
    if (!types.length) { setError(t('اختر نوعاً واحداً على الأقل من المستندات.','Choose at least one document type.')); return; }
    const thresholds = [...new Set([first, ...repeats])].sort((a, b) => b - a);
    const payload = {
      nameAr: nameAr.trim(), nameEn: nameEn.trim(), thresholds, documentTypes: types,
      customFieldKeys: types.includes('custom') ? customKeys : [],
      recipientIds: recipients, status: active ? 'active' : 'archived',
    };
    const saved = await run(async () => {
      const result = await api('/api/reminderRules' + (rule ? '/' + rule.id : ''), { method: rule ? 'PUT' : 'POST', body: JSON.stringify(rule ? { ...payload, version: rule.version } : payload) });
      await refresh();
      return result;
    }, t('تم حفظ قاعدة التنبيه','Reminder rule saved'));
    if (saved) onSaved(saved.id || saved.data?.id || rule?.id);
  };
  return <form className="flex flex-col gap-6" onSubmit={save}>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h3 className="font-heading text-base font-medium">{rule ? t('تعديل قاعدة التنبيه','Edit reminder rule') : t('قاعدة تنبيه جديدة','New reminder rule')}</h3>
        <p className="text-sm text-muted-foreground">{t('التنبيه الأول يبدأ عند عدد الأيام المحدد، ثم تتكرر التنبيهات عند الأيام الإضافية.','The first reminder starts at the chosen number of days; extra reminder days repeat it.')}</p>
      </div>
      <Field orientation="horizontal" className="w-auto items-center gap-2">
        <Switch id="rule-active" checked={active} onCheckedChange={setActive} />
        <FieldLabel htmlFor="rule-active">{t('القاعدة مفعّلة','Rule active')}</FieldLabel>
      </Field>
    </div>
    <FieldGroup className="gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field><FieldLabel htmlFor="rule-name-ar">{t('الاسم بالعربية','Arabic name')}</FieldLabel><Input id="rule-name-ar" value={nameAr} onChange={event => setNameAr(event.target.value)} placeholder={t('مثال: تنبيهات الإقامة والعقود','Example: Iqama and contract reminders')} /></Field>
        <Field><FieldLabel htmlFor="rule-name-en">{t('الاسم بالإنجليزية','English name')}</FieldLabel><Input id="rule-name-en" dir="ltr" value={nameEn} onChange={event => setNameEn(event.target.value)} placeholder="Iqama and contract reminders" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="rule-first-days">{t('يبدأ التنبيه قبل','Notify from')}</FieldLabel>
          <div className="flex items-center gap-2"><Input id="rule-first-days" type="number" min="0" max="730" step="1" value={firstDays} onChange={event => setFirstDays(event.target.value)} /><span className="shrink-0 text-sm text-muted-foreground">{t('يوم من الموعد','days before')}</span></div>
          <FieldDescription>{t('0 يعني يوم الموعد نفسه. مثال: 20 يعني أن أول تنبيه يظهر عندما يتبقى 20 يوماً.','0 means the due date itself. Example: 20 means the first alert appears when 20 days remain.')}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="rule-repeat-days">{t('تنبيهات إضافية (اختياري)','Additional reminders (optional)')}</FieldLabel>
          <Input id="rule-repeat-days" dir="ltr" value={repeatDays} onChange={event => setRepeatDays(event.target.value)} placeholder="7, 1, 0" />
          <FieldDescription>{t('أرقام مفصولة بفاصلة، مثل 7,1,0. أضف 0 للتنبيه يوم الاستحقاق.','Comma-separated days such as 7,1,0. Add 0 to alert on the due date.')}</FieldDescription>
        </Field>
      </div>
      <FieldSet>
        <FieldLegend>{t('أنواع المستندات','Document types')}</FieldLegend>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {DOCUMENT_TYPES.map(item => <FieldLabel key={item.value} htmlFor={'type-' + item.value} className="w-full cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2 font-normal hover:bg-muted/50 has-data-checked:border-primary/30 has-data-checked:bg-primary/5">
            <Checkbox id={'type-' + item.value} checked={types.includes(item.value)} onCheckedChange={() => setTypes(previous => toggle(previous, item.value))} />
            <span>{lang === 'ar' ? item.ar : item.en}</span>
          </FieldLabel>)}
        </div>
      </FieldSet>
      {types.includes('custom') && <FieldSet>
        <FieldLegend>{t('التواريخ المخصصة','Custom dates')}</FieldLegend>
        {customFields.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{customFields.map(field => <FieldLabel key={field.key} htmlFor={'custom-' + field.key} className="w-full cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2 font-normal hover:bg-muted/50 has-data-checked:border-primary/30 has-data-checked:bg-primary/5">
          <Checkbox id={'custom-' + field.key} checked={customKeys.includes(field.key)} onCheckedChange={() => setCustomKeys(previous => toggle(previous, String(field.key)))} />
          <span>{lang === 'ar' ? field.labelAr || field.labelEn || field.key : field.labelEn || field.labelAr || field.key}</span>
        </FieldLabel>)}</div> : <p className="text-sm text-muted-foreground">{t('لا توجد حقول تواريخ مخصصة تشغيلية بعد.','No operational custom date fields yet.')}</p>}
        <FieldDescription>{t('اتركها فارغة لتشمل كل حقول التواريخ التشغيلية.','Leave empty to include every operational date field.')}</FieldDescription>
      </FieldSet>}
      <FieldSet>
        <FieldLegend className="flex items-center gap-2"><Users className="size-4" />{t('المستلمون','Recipients')}</FieldLegend>
        {admins.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{admins.map(admin => <FieldLabel key={admin.id} htmlFor={'recipient-' + admin.id} className="w-full cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2 font-normal hover:bg-muted/50 has-data-checked:border-primary/30 has-data-checked:bg-primary/5">
          <Checkbox id={'recipient-' + admin.id} checked={recipients.includes(admin.id)} onCheckedChange={() => setRecipients(previous => toggle(previous, admin.id))} />
          <span>{admin.name || admin.email || admin.id}</span>
        </FieldLabel>)}</div> : <p className="text-sm text-muted-foreground">{t('سيُرسل التنبيه إلى كل مديري النظام النشطين.','Alerts go to every active administrator.')}</p>}
        <FieldDescription>{t('اتركها فارغة لإرسال التنبيه إلى كل مديري النظام النشطين.','Leave empty to send alerts to every active administrator.')}</FieldDescription>
      </FieldSet>
    </FieldGroup>
    {error && <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
    <Separator />
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4" />{rule ? t('سيُحدّث هذا القاعدة فوراً.','This rule will update immediately.') : t('ستبدأ القاعدة بالعمل في الفحص القادم.','The rule will apply on the next deadline check.')}</span>
      <Button type="submit"><Save className="size-4" />{t('حفظ القاعدة','Save rule')}</Button>
    </div>
  </form>;
}
