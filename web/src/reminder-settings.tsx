import React, { useEffect, useState } from 'react';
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
  return <section className="card settings-card reminder-settings">
    <div className="card-head"><div><h2>{t('التنبيهات والمواعيد','Notifications and deadlines')}</h2><p>{t('حدد من يبدأ تنبيهه، ومتى يبدأ، وما أنواع المستندات التي تُراقب. لكل قاعدة تنبيه مستقلة.','Choose when a reminder starts, which document types it tracks, and who receives it. Each reminder rule is independent.')}</p></div></div>
    <div className="reminder-order">
      <label><span>{t('ترتيب التنبيهات','Notification order')}</span><select value={order} onChange={event => changeOrder(event.target.value)}>{NOTIFICATION_ORDER_OPTIONS.map(item => <option key={item.value} value={item.value}>{lang === 'ar' ? item.ar : item.en}</option>)}</select></label>
      <small>{t('يُطبّق هذا الترتيب على قائمة التنبيهات لدى جميع المستخدمين.','This order applies to the notifications list for everyone.')}</small>
    </div>
    <div className="reminder-settings-grid">
      <aside className="reminder-rule-list">
        <div className="reminder-rule-list-head"><strong>{t('قواعد التنبيه','Reminder rules')}</strong><span>{rules.length}</span></div>
        {rules.map(item => <button key={item.id} type="button" className={'reminder-rule' + (!creating && rule?.id === item.id ? ' active' : '')} onClick={() => choose(item)}>
          <strong>{lang === 'ar' ? item.nameAr || item.nameEn : item.nameEn || item.nameAr}</strong>
          <small>{Array.isArray(item.thresholds) && item.thresholds.length ? item.thresholds.slice(0, 4).join(' · ') : t('بدون أيام','No days')}{item.status === 'archived' ? ' · ' + t('متوقفة','Paused') : ''}</small>
        </button>)}
        <button type="button" className="button secondary small reminder-add-rule" onClick={() => setCreating(true)}>+ {t('قاعدة جديدة','New rule')}</button>
        <p className="reminder-rule-note">{t('تُنشئ القاعدة الواحدة تنبيهات للأنواع المختارة. استخدم قواعد منفصلة إذا أردت أياماً مختلفة لكل نوع.','One rule covers its selected types. Use separate rules when different types need different lead times.')}</p>
      </aside>
      <div className="reminder-rule-editor">
        <ReminderRuleForm key={creating ? 'new' : String(rule?.id || 'empty')} rule={rule} admins={admins} customFields={customFields} api={api} t={t} lang={lang} refresh={refresh} run={run} onSaved={(id?: string) => { setCreating(false); if (id) setSelected(id); }} />
      </div>
    </div>
  </section>;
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
  return <form className="reminder-form" onSubmit={save}>
    <div className="reminder-form-head"><div><h3>{rule ? t('تعديل قاعدة التنبيه','Edit reminder rule') : t('قاعدة تنبيه جديدة','New reminder rule')}</h3><p>{t('التنبيه الأول يبدأ عند عدد الأيام المحدد، ثم تتكرر التنبيهات عند الأيام الإضافية.','The first reminder starts at the chosen number of days; extra reminder days repeat it.')}</p></div><label className="settings-toggle reminder-active"><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />{t('القاعدة مفعّلة','Rule active')}</label></div>
    <div className="form-grid reminder-name-grid">
      <label>{t('الاسم بالعربية','Arabic name')}<input value={nameAr} onChange={event => setNameAr(event.target.value)} placeholder={t('مثال: تنبيهات الإقامة والعقود','Example: Iqama and contract reminders')} /></label>
      <label>{t('الاسم بالإنجليزية','English name')}<input value={nameEn} onChange={event => setNameEn(event.target.value)} placeholder="Iqama and contract reminders" /></label>
    </div>
    <div className="reminder-days-grid">
      <label><span>{t('يبدأ التنبيه قبل','Notify from')}</span><div className="reminder-days-input"><input type="number" min="0" max="730" step="1" value={firstDays} onChange={event => setFirstDays(event.target.value)} /><em>{t('يوم من الموعد','days before')}</em></div><small>{t('0 يعني يوم الموعد نفسه. مثال: 20 يعني أن أول تنبيه يظهر عندما يتبقى 20 يوماً.','0 means the due date itself. Example: 20 means the first alert appears when 20 days remain.')}</small></label>
      <label><span>{t('تنبيهات إضافية (اختياري)','Additional reminders (optional)')}</span><input value={repeatDays} onChange={event => setRepeatDays(event.target.value)} placeholder={t('مثال: 7, 1, 0','Example: 7, 1, 0')} /><small>{t('أرقام مفصولة بفاصلة، مثل 7,1,0. أضف 0 للتنبيه يوم الاستحقاق.','Comma-separated days such as 7,1,0. Add 0 to alert on the due date.')}</small></label>
    </div>
    <fieldset className="reminder-fieldset"><legend>{t('أنواع المستندات','Document types')}</legend><div className="reminder-type-grid">{DOCUMENT_TYPES.map(item => <label key={item.value} className={'reminder-type' + (types.includes(item.value) ? ' checked' : '')}><input type="checkbox" checked={types.includes(item.value)} onChange={() => setTypes(previous => toggle(previous, item.value))} /><span>{lang === 'ar' ? item.ar : item.en}</span></label>)}</div></fieldset>
    {types.includes('custom') && <fieldset className="reminder-fieldset"><legend>{t('التواريخ المخصصة','Custom dates')}</legend>{customFields.length ? <div className="reminder-type-grid">{customFields.map(field => <label key={field.key} className={'reminder-type' + (customKeys.includes(field.key) ? ' checked' : '')}><input type="checkbox" checked={customKeys.includes(field.key)} onChange={() => setCustomKeys(previous => toggle(previous, String(field.key)))} /><span>{lang === 'ar' ? field.labelAr || field.labelEn || field.key : field.labelEn || field.labelAr || field.key}</span></label>)}</div> : <p className="reminder-empty">{t('لا توجد حقول تواريخ مخصصة تشغيلية بعد.','No operational custom date fields yet.')}</p>}<small>{t('اتركها فارغة لتشمل كل حقول التواريخ التشغيلية.','Leave empty to include every operational date field.')}</small></fieldset>}
    <fieldset className="reminder-fieldset"><legend>{t('المستلمون','Recipients')}</legend>{admins.length ? <div className="reminder-type-grid">{admins.map(admin => <label key={admin.id} className={'reminder-type' + (recipients.includes(admin.id) ? ' checked' : '')}><input type="checkbox" checked={recipients.includes(admin.id)} onChange={() => setRecipients(previous => toggle(previous, admin.id))} /><span>{admin.name || admin.email || admin.id}</span></label>)}</div> : <p className="reminder-empty">{t('سيُرسل التنبيه إلى كل مديري النظام النشطين.','Alerts go to every active administrator.')}</p>}<small>{t('اتركها فارغة لإرسال التنبيه إلى كل مديري النظام النشطين.','Leave empty to send alerts to every active administrator.')}</small></fieldset>
    {error && <div className="notice red">{error}</div>}
    <div className="reminder-form-actions"><button type="submit" className="button primary">{t('حفظ القاعدة','Save rule')}</button><span className="muted">{rule ? t('سيُحدّث هذا القاعدة فوراً.','This rule will update immediately.') : t('ستبدأ القاعدة بالعمل في الفحص القادم.','The rule will apply on the next deadline check.')}</span></div>
  </form>;
}
