import type { CompanyInputField } from './company-form-utils';
import { computedFieldKind } from './company-form-utils';
import './company-forms.css';
import {Select,setControlLanguage} from './select-control';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';

type CompanyLetterhead = {nameAr?: string; nameEn?: string; commercialRegistration?: string; addressAr?: string; addressEn?: string; email?: string; logo?: string};

/** The corporate letterhead exactly as the supplied documents print it. */
export function CompanyPaperHeader({letterhead = {}, title, subtitle}: {letterhead?: CompanyLetterhead; title?: string; subtitle?: string; preview?: string}) {
  return <><div className="company-paper-letterhead"><strong className="letterhead-name-en" dir="ltr">{letterhead.nameEn}</strong><img src={letterhead.logo || '/logo.png'} alt=""/><strong className="letterhead-name-ar" dir="rtl">{letterhead.nameAr}</strong></div>{title && <h2 className="company-paper-title">{title}{subtitle && subtitle !== title && <small className="company-paper-title-en"><bdi>{subtitle}</bdi></small>}</h2>}</>;
}

/** The corporate footer: address block, commercial registration and e-mail. */
export function CompanyPaperFooter({letterhead = {}}: {letterhead?: CompanyLetterhead}) {
  const address = String(letterhead.addressAr || letterhead.addressEn || '').split('·').map(line => line.trim()).filter(Boolean);
  return <div className="company-paper-footer" dir="ltr">
    {address.length > 0 && <div className="footer-address">{address.map((line, index) => <div key={index}>{line}</div>)}</div>}
    {letterhead.commercialRegistration && <div className="footer-cr">C.R{letterhead.commercialRegistration}</div>}
    {letterhead.email && <div className="footer-email">E-mail : {letterhead.email}</div>}
  </div>;
}

/** Fields that hold a count of whole days: digits only, no decimals. */
const WHOLE_DAY_KEYS = new Set(['leave_duration']);
const wholeDayValue = (raw: unknown) => String(raw ?? '')
  .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776))
  .replace(/[^0-9]/g, '');

export function CompanyFormFields({ fields, values, onChange, language, disabled = false, branchOptions = [] }: {
  fields: CompanyInputField[]; values: Record<string, unknown>;
  onChange: (key: string, value: string | boolean) => void; language: 'ar' | 'en'; disabled?: boolean;
  branchOptions?: Array<{ value: string; labelAr: string; labelEn: string }>;
}) {
  const t = (ar: string, en: string) => language === 'ar' ? ar : en;
  const choicesFor = (field: CompanyInputField) => field.source === 'branches'
    ? branchOptions.map(option => ({ value: option.value, labelAr: option.labelAr, labelEn: option.labelEn }))
    : (field.options || []);
  if (!fields.length) return null;
  return <section className="mt-5 space-y-4">
    <h3 className="text-sm font-semibold">{t('تفاصيل هذه النسخة من النموذج', 'Details for this form')}</h3>
    <p className="text-xs leading-relaxed text-muted-foreground">{t('تُحفظ هذه الإجابات مع المستند، دون تغيير ملف الموظف.', 'These answers are saved with the document and do not change the employee profile.')}</p>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{fields.map(field => {
      const value = values[field.key] ?? '';
      const label = language === 'ar' ? field.labelAr : field.labelEn || field.labelAr;
      const computed = Boolean(field.readOnly) || Boolean(computedFieldKind(field));
      const common = { required: field.required, disabled, 'aria-label': label };
      if (computed) return <label key={field.key} className="grid gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <Input className="bg-muted text-muted-foreground" type="text" dir="ltr" readOnly aria-readonly="true" tabIndex={-1}
          value={String(value)} aria-label={label} />
        <small className="text-xs text-muted-foreground">{t('يُحسب تلقائياً من سجل الموظف', 'Calculated automatically from the employee record')}</small>
      </label>;
      return <label key={field.key} className={'grid gap-2 text-sm ' + (field.type === 'textarea' ? 'sm:col-span-2' : '')}>
        <span className="font-medium">{label}{field.type === 'money' && !/ريال|SAR/i.test(label) && ` (${t('ريال', 'SAR')})`}{field.required && <b className="text-destructive"> *</b>}</span>
        {field.type === 'textarea' ? <Textarea {...common} rows={3} maxLength={field.maxLength || 10000} dir="auto" value={String(value)} onChange={event => onChange(field.key, event.target.value)} />
          : field.type === 'boolean' ? <Select {...common} value={value === '' ? '' : String(value)} onChange={event => onChange(field.key, event.target.value)}>
            <option value="">{t('اختر...', 'Select…')}</option><option value="true">{t('نعم', 'Yes')}</option><option value="false">{t('لا', 'No')}</option>
          </Select> : field.type === 'dropdown' || field.source === 'branches' ? <Select {...common} value={String(value)} onChange={event => onChange(field.key, event.target.value)}>
            <option value="">{t('اختر...', 'Select…')}</option>{(() => {
              const choices = choicesFor(field);
              const known = choices.some(option => (typeof option === 'string' ? option : option.value) === String(value));
              const extra = String(value) && !known ? [String(value)] : [];
              return [...extra, ...choices].map(option => {
                const stable = typeof option === 'string' ? option : option.value;
                const text = typeof option === 'string' ? option : language === 'ar' ? option.labelAr || option.value : option.labelEn || option.labelAr || option.value;
                return <option key={stable} value={stable}>{text}</option>;
              });
            })()}
          </Select> : <Input {...common} type={field.type === 'money' ? 'text' : field.type}
            inputMode={WHOLE_DAY_KEYS.has(field.key) ? 'numeric' : field.type === 'money' ? 'decimal' : undefined}
            pattern={WHOLE_DAY_KEYS.has(field.key) ? '[0-9]*' : field.type === 'money' ? '-?[0-9٠-٩۰-۹]+([.٫][0-9٠-٩۰-۹]{1,2})?' : undefined}
            min={field.type === 'number' ? field.min : undefined} max={field.type === 'number' ? field.max : undefined}
            step={field.type === 'number' ? 'any' : undefined} maxLength={field.maxLength || 10000}
            dir={['date', 'time', 'money', 'number'].includes(field.type) ? 'ltr' : 'auto'}
            value={WHOLE_DAY_KEYS.has(field.key) ? wholeDayValue(value) : String(value)}
            onChange={event => onChange(field.key, WHOLE_DAY_KEYS.has(field.key) ? wholeDayValue(event.target.value) : event.target.value)} />}
      </label>;
    })}</div>
  </section>;
}
