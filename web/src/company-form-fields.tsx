import type { CompanyInputField } from './company-form-utils';
import './company-forms.css';

type CompanyLetterhead = {nameAr?: string; nameEn?: string; commercialRegistration?: string; addressEn?: string; email?: string; logo?: string};

export function CompanyPaperHeader({letterhead = {}, title, subtitle, preview}: {letterhead?: CompanyLetterhead; title?: string; subtitle?: string; preview?: string}) {
  return <><div className="company-paper-letterhead"><div><strong>{letterhead.nameAr}</strong><span dir="ltr">{letterhead.nameEn}</span>{preview && <small>{preview}</small>}</div><img src={letterhead.logo || '/logo.png'} alt={letterhead.nameEn || letterhead.nameAr || 'Company'}/></div>{title && <h2 className="company-paper-title">{title}{subtitle && subtitle !== title && <small> · <bdi>{subtitle}</bdi></small>}</h2>}</>;
}

export function CompanyPaperFooter({letterhead = {}}: {letterhead?: CompanyLetterhead}) {
  return <div className="company-paper-footer" dir="ltr">{letterhead.commercialRegistration && <span>CR {letterhead.commercialRegistration}</span>}{letterhead.addressEn && <span>{letterhead.addressEn}</span>}{letterhead.email && <span>{letterhead.email}</span>}</div>;
}

export function CompanyFormFields({ fields, values, onChange, language, disabled = false }: {
  fields: CompanyInputField[]; values: Record<string, unknown>;
  onChange: (key: string, value: string | boolean) => void; language: 'ar' | 'en'; disabled?: boolean;
}) {
  const t = (ar: string, en: string) => language === 'ar' ? ar : en;
  if (!fields.length) return null;
  return <section className="company-form-answers">
    <h3 className="form-section-title">{t('تفاصيل هذه النسخة من النموذج', 'Details for this form')}</h3>
    <p className="dialog-note">{t('تُحفظ هذه الإجابات مع المستند، دون تغيير ملف الموظف.', 'These answers are saved with the document and do not change the employee profile.')}</p>
    <div className="form-grid">{fields.map(field => {
      const value = values[field.key] ?? '';
      const label = language === 'ar' ? field.labelAr : field.labelEn || field.labelAr;
      const common = { required: field.required, disabled, 'aria-label': label };
      return <label key={field.key} className={field.type === 'textarea' ? 'full' : ''}>
        <span>{label}{field.type === 'money' && !/ريال|SAR/i.test(label) && ` (${t('ريال', 'SAR')})`}{field.required && <b className="required"> *</b>}</span>
        {field.type === 'textarea' ? <textarea {...common} rows={3} maxLength={field.maxLength || 10000} dir="auto" value={String(value)} onChange={event => onChange(field.key, event.target.value)} />
          : field.type === 'boolean' ? <select {...common} value={value === '' ? '' : String(value)} onChange={event => onChange(field.key, event.target.value)}>
            <option value="">{t('اختر...', 'Select…')}</option><option value="true">{t('نعم', 'Yes')}</option><option value="false">{t('لا', 'No')}</option>
          </select> : field.type === 'dropdown' ? <select {...common} value={String(value)} onChange={event => onChange(field.key, event.target.value)}>
            <option value="">{t('اختر...', 'Select…')}</option>{(field.options || []).map(option => {
              const stable = typeof option === 'string' ? option : option.value;
              const text = typeof option === 'string' ? option : language === 'ar' ? option.labelAr || option.value : option.labelEn || option.labelAr || option.value;
              return <option key={stable} value={stable}>{text}</option>;
            })}
          </select> : <input {...common} type={field.type === 'money' ? 'text' : field.type}
            inputMode={field.type === 'money' ? 'decimal' : undefined} pattern={field.type === 'money' ? '-?[0-9٠-٩۰-۹]+([.٫][0-9٠-٩۰-۹]{1,2})?' : undefined}
            min={field.type === 'number' ? field.min : undefined} max={field.type === 'number' ? field.max : undefined}
            step={field.type === 'number' ? 'any' : undefined} maxLength={field.maxLength || 10000}
            dir={['date', 'time', 'money', 'number'].includes(field.type) ? 'ltr' : 'auto'} value={String(value)} onChange={event => onChange(field.key, event.target.value)} />}
      </label>;
    })}</div>
  </section>;
}
