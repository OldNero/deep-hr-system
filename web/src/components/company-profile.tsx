import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Building2, Mail, MapPin, Phone, Save, ShieldAlert, UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';

type Row = Record<string, any>;

type Props = {
  company: Row;
  t: (ar: string, en: string) => string;
  lang: string;
  busy: boolean;
  api: (path: string, options?: any) => Promise<any>;
  refresh: () => void;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
};

const REQUIRED_FIELDS = [
  { key: 'nameAr', ar: 'اسم الشركة بالعربية', en: 'Arabic company name' },
  { key: 'nameEn', ar: 'اسم الشركة بالإنجليزية', en: 'English company name' },
  { key: 'commercialRegistration', ar: 'السجل التجاري', en: 'Commercial registration' },
  { key: 'phone', ar: 'رقم التواصل', en: 'Contact phone' },
  { key: 'email', ar: 'البريد الإلكتروني', en: 'Company email' },
  { key: 'addressAr', ar: 'عنوان الشركة بالعربية', en: 'Arabic company address' },
  { key: 'signatory', ar: 'المفوض بالتوقيع', en: 'Authorized signatory' },
  { key: 'signatoryTitle', ar: 'صفة المفوض بالتوقيع', en: 'Signatory title' },
] as const;

function emptyValue(value: unknown) {
  return String(value ?? '').trim();
}

function CompanyField({
  label,
  required,
  children,
  hint,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </label>
  );
}

export function CompanyProfile({ company, t, lang, busy, api, refresh, run }: Props) {
  const [form, setForm] = useState<Row>(() => ({ ...company }));
  const [saved, setSaved] = useState<Row>(() => ({ ...company }));

  useEffect(() => {
    setForm({ ...company });
    setSaved({ ...company });
  }, [company]);

  const set = (key: string, value: any) => setForm((current) => ({ ...current, [key]: value }));

  const completeness = useMemo(() => {
    const filled = REQUIRED_FIELDS.filter((field) => emptyValue(form[field.key]).length > 0);
    const missing = REQUIRED_FIELDS.filter((field) => emptyValue(form[field.key]).length === 0);
    const percent = Math.round((filled.length / REQUIRED_FIELDS.length) * 100);
    return { filled: filled.length, total: REQUIRED_FIELDS.length, percent, missing };
  }, [form]);

  const dirty = useMemo(
    () => REQUIRED_FIELDS.some((field) => emptyValue(form[field.key]) !== emptyValue(saved[field.key]))
      || ['addressEn', 'shortageLabelAr', 'shortageLabelEn', 'language', 'retentionDays']
        .some((key) => emptyValue(form[key]) !== emptyValue(saved[key])),
    [form, saved],
  );

  const complete = completeness.percent === 100;

  const save = () => {
    const payload = Object.fromEntries(
      Object.entries(form).filter(([key]) => !['timeZone', 'currency', 'demo', 'legalReviewStatus', 'notificationEmailEnabled'].includes(key)),
    );
    run(async () => {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify({ company: payload }) });
      await refresh();
      setSaved({ ...form });
    }, t('تم حفظ ملف الشركة', 'Company profile saved'));
  };

  const reset = () => setForm({ ...saved });

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="relative border-b border-border bg-gradient-to-l from-primary/15 via-primary/5 to-transparent p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-border bg-background p-1.5 shadow-sm">
                <img src="/logo.png" alt={t('شعار الشركة', 'Company logo')} className="size-full rounded-md object-contain" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-xl font-semibold tracking-tight">
                    {emptyValue(form.nameAr) || t('ملف الشركة', 'Company profile')}
                  </h2>
                  <Badge variant={complete ? 'default' : 'secondary'} className="gap-1">
                    {complete ? <BadgeCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                    {complete ? t('مكتمل', 'Complete') : t('ناقص', 'Incomplete')}
                  </Badge>
                </div>
                <p className="truncate text-sm text-muted-foreground">{emptyValue(form.nameEn) || t('الاسم بالإنجليزية غير مسجل', 'No English name')}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge variant="outline" className="gap-1 font-normal">
                    <Building2 className="size-3" />
                    {emptyValue(form.commercialRegistration) || t('سجل تجاري غير مسجل', 'No CR')}
                  </Badge>
                  <Badge variant="outline" className="font-normal">{lang === 'ar' ? 'العربية' : 'English'}</Badge>
                  <Badge variant="outline" className="font-normal">Asia/Riyadh</Badge>
                </div>
              </div>
            </div>

            <div className="w-full max-w-72 rounded-xl border border-border bg-background/80 p-4 shadow-sm backdrop-blur">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{t('اكتمال ملف الشركة', 'Company profile completeness')}</p>
                  <p className="mt-1 text-sm font-medium">
                    {t(`${completeness.filled} من ${completeness.total} حقول مطلوبة`, `${completeness.filled} of ${completeness.total} required fields`)}
                  </p>
                </div>
                <span className="text-2xl font-semibold tabular-nums">{completeness.percent}%</span>
              </div>
              <Progress value={completeness.percent} role="progressbar" aria-label={t('اكتمال ملف الشركة', 'Company profile completeness')} aria-valuenow={completeness.percent} className="mt-3 h-2" />
              <p className="mt-2 text-[11px] text-muted-foreground">
                {complete
                  ? t('كل البيانات الأساسية مسجلة وجاهزة للاستخدام في النماذج والتقارير.', 'All core details are ready for forms and reports.')
                  : t('أكمل الحقول الناقصة ليظهر ملف الشركة كاملاً في المستندات.', 'Fill the missing fields to show a complete company profile on documents.')}
              </p>
            </div>
          </div>
        </div>

        {!complete && (
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:p-5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ShieldAlert className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">{t('بيانات ناقصة', 'Missing details')}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t('هذه الحقول مطلوبة لهوية الشركة الرسمية.', 'These fields are required for the official company identity.')}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {completeness.missing.map((field) => (
                  <Badge key={field.key} variant="outline" className="border-dashed font-normal">
                    {t(field.ar, field.en)}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="size-4 text-muted-foreground" />
                {t('الهوية القانونية', 'Legal identity')}
              </CardTitle>
              <CardDescription>{t('تظهر هذه البيانات في النماذج والتقارير الرسمية.', 'These details appear on official forms and reports.')}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <CompanyField label={t('اسم الشركة بالعربية', 'Arabic company name')} required>
                <Input value={form.nameAr || ''} onChange={(event) => set('nameAr', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('اسم الشركة بالإنجليزية', 'English company name')} required>
                <Input dir="ltr" value={form.nameEn || ''} onChange={(event) => set('nameEn', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('السجل التجاري', 'Commercial registration')} required>
                <Input dir="ltr" value={form.commercialRegistration || ''} onChange={(event) => set('commercialRegistration', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('المفوض بالتوقيع', 'Authorized signatory')} required>
                <Input value={form.signatory || ''} onChange={(event) => set('signatory', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('صفة المفوض بالتوقيع', 'Signatory title')} required>
                <Input value={form.signatoryTitle || ''} onChange={(event) => set('signatoryTitle', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('اللغة الافتراضية', 'Default language')}>
                <Select value={form.language || 'ar'} onValueChange={(value) => set('language', value)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ar">العربية</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                  </SelectContent>
                </Select>
              </CompanyField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="size-4 text-muted-foreground" />
                {t('العنوان', 'Address')}
              </CardTitle>
              <CardDescription>{t('العنوان الذي يطبع على العقود والمخالصات.', 'The address printed on contracts and settlements.')}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <CompanyField label={t('عنوان الشركة بالعربية', 'Arabic company address')} required>
                <Input value={form.addressAr || ''} onChange={(event) => set('addressAr', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('عنوان الشركة بالإنجليزية', 'English company address')}>
                <Input dir="ltr" value={form.addressEn || ''} onChange={(event) => set('addressEn', event.target.value)} />
              </CompanyField>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Phone className="size-4 text-muted-foreground" />
                {t('التواصل', 'Contact')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <CompanyField label={t('رقم التواصل', 'Contact phone')} required>
                <Input dir="ltr" type="tel" value={form.phone || ''} onChange={(event) => set('phone', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('البريد الإلكتروني', 'Company email')} required>
                <div className="relative">
                  <Mail className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" />
                  <Input dir="ltr" type="email" className="ps-9" value={form.email || ''} onChange={(event) => set('email', event.target.value)} />
                </div>
              </CompanyField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserRound className="size-4 text-muted-foreground" />
                {t('إعدادات المستندات', 'Document settings')}
              </CardTitle>
              <CardDescription>{t('تخصيص النصوص التي تظهر في النماذج والتقارير.', 'Customize text shown on forms and reports.')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <CompanyField label={t('تسمية النقص في المستندات', 'Shortage label on documents')} hint={t('تظهر بجانب النقص في كشوف الرواتب.', 'Shown next to shortages on payroll statements.')}>
                <Input value={form.shortageLabelAr || ''} onChange={(event) => set('shortageLabelAr', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('تسمية النقص بالإنجليزية', 'Shortage label (English)')}>
                <Input dir="ltr" value={form.shortageLabelEn || ''} onChange={(event) => set('shortageLabelEn', event.target.value)} />
              </CompanyField>
              <CompanyField label={t('الاحتفاظ بالمرفقات (أيام)', 'Attachment retention (days)')}>
                <Input dir="ltr" type="number" min={1} value={form.retentionDays ?? ''} onChange={(event) => set('retentionDays', event.target.value === '' ? '' : Number(event.target.value))} />
              </CompanyField>
              <Separator />
              <p className="text-[11px] text-muted-foreground">
                {t('المنطقة الزمنية والعملة يضبطهما النظام: Asia/Riyadh و SAR.', 'Time zone and currency are managed by the system: Asia/Riyadh and SAR.')}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-normal">{completeness.percent}%</Badge>
            {dirty ? t('لديك تغييرات غير محفوظة.', 'You have unsaved changes.') : t('كل التغييرات محفوظة.', 'All changes are saved.')}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={reset} disabled={!dirty || busy}>
              {t('إرجاع', 'Reset')}
            </Button>
            <Button type="button" onClick={save} disabled={!dirty || busy}>
              <Save /> {t('حفظ ملف الشركة', 'Save company profile')}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
