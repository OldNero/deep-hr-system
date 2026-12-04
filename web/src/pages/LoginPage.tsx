import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Globe2,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

type Row = Record<string, any>;

export type LoginPageProps = {
  status: Row | null;
  lang: 'ar' | 'en';
  setLang: (lang: 'ar' | 'en') => void;
  t: (ar: string, en: string) => string;
  error: string;
  busy: boolean;
  toast: string;
  authReset: boolean;
  authForm: Row;
  setAuthForm: React.Dispatch<React.SetStateAction<Row>>;
  setupStep: number;
  setSetupStep: (step: number) => void;
  setAuthReset: (value: boolean) => void;
  setError: (value: string) => void;
  authenticate: (event: React.FormEvent) => void;
};

const COMPANY_FIELDS: { key: string; ar: string; en: string; fallback: string }[] = [
  { key: 'companyNameAr', ar: 'اسم الشركة بالعربية', en: 'Arabic company name', fallback: 'شركة تجريبية' },
  { key: 'companyNameEn', ar: 'اسم الشركة بالإنجليزية', en: 'English company name', fallback: 'Sample Company' },
  { key: 'branchNameAr', ar: 'اسم أول فرع بالعربية', en: 'First branch Arabic name', fallback: '' },
  { key: 'branchNameEn', ar: 'اسم أول فرع بالإنجليزية', en: 'First branch English name', fallback: '' },
];

export function LoginPage({
  status,
  lang,
  setLang,
  t,
  error,
  busy,
  toast,
  authReset,
  authForm,
  setAuthForm,
  setupStep,
  setSetupStep,
  setAuthReset,
  setError,
  authenticate,
}: LoginPageProps) {
  const setupRequired = status?.setupRequired === true;
  const companyStep = setupRequired && setupStep === 0;

  const update = (key: string, value: any) => setAuthForm((current) => ({ ...current, [key]: value }));

  const submit = (event: React.FormEvent) => {
    if (companyStep) {
      event.preventDefault();
      setSetupStep(1);
      return;
    }
    authenticate(event);
  };

  return (
    <div className="relative grid min-h-screen bg-background text-foreground lg:grid-cols-[1.08fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#0b1526] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,oklch(0.55_0.22_265/.28),transparent_35%),radial-gradient(circle_at_80%_80%,oklch(0.7_0.16_190/.18),transparent_30%)]" />
        <div className="relative flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-2xl bg-white/95 shadow-lg">
            <img src="/logo.png" alt="Deep HR System" className="size-10 object-contain" />
          </span>
          <div>
            <span className="text-xs font-semibold tracking-[0.24em] text-white/60">
              DEEP HR SYSTEM
            </span>
            <p className="mt-1 text-sm text-white/80">
              {t('نظام إدارة الموارد البشرية', 'Human resources workspace')}
            </p>
          </div>
        </div>

        <div className="relative max-w-xl space-y-5 pb-12">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            {t('فريق واحد.', 'One team.')}
            <br />
            {t('كل التفاصيل بين يديك.', 'Every detail, together.')}
          </h1>
          <p className="max-w-md text-base leading-7 text-white/70">
            {t(
              'مساحة خاصة لإدارة موظفي شركتك، من أول يوم عمل إلى كل خطوة قادمة.',
              'A private workspace for your people, from the first day of work to every step ahead.',
            )}
          </p>
        </div>

        <div className="relative flex items-center gap-2 text-sm text-white/65">
          <ShieldCheck className="size-4" />
          {t('خاص بشركتك · محفوظ على خادمك', 'Private to your company · Stored on your server')}
        </div>
      </section>

      <section className="flex min-h-screen flex-col px-5 py-6 sm:px-8 lg:px-12">
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
            <Globe2 className="size-4" />
            {lang === 'ar' ? 'English' : 'العربية'}
          </Button>
        </div>

        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-md">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <img src="/logo.png" alt="Deep HR System" className="size-11 object-contain" />
              <span className="text-sm font-semibold tracking-[0.18em] text-muted-foreground">
                DEEP HR SYSTEM
              </span>
            </div>

            <Card className="shadow-sm">
              <CardHeader className="space-y-3">
                <span className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Users className="size-6" />
                </span>
                <CardTitle className="text-2xl">
                  {setupRequired
                    ? t('لنجهّز نظام ديب للموارد البشرية', 'Let’s set up Deep HR System')
                    : t('أهلاً بعودتك', 'Welcome back')}
                </CardTitle>
                <CardDescription>
                  {setupRequired
                    ? t(
                        'خطوات بسيطة لإنشاء مساحة شركتك الخاصة.',
                        'A few details to create your private company workspace.',
                      )
                    : t('سجّل الدخول لمتابعة فريقك وأعمالك.', 'Sign in to your people and your work.')}
                </CardDescription>

                {setupRequired && (
                  <div className="flex items-center gap-2 pt-1 text-xs font-medium">
                    <span className={setupStep === 0 ? 'text-primary' : 'text-muted-foreground'}>
                      {t('1 معلومات الشركة', '1 Company')}
                    </span>
                    <Separator className="flex-1" />
                    <span className={setupStep === 1 ? 'text-primary' : 'text-muted-foreground'}>
                      {t('2 حساب المدير', '2 Administrator')}
                    </span>
                  </div>
                )}
              </CardHeader>

              <CardContent>
                {error && (
                  <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={submit} className="space-y-4">
                  {authReset ? (
                    <>
                      <Field label={t('رمز الاستعادة من مدير النظام', 'Reset token from your administrator')}>
                        <Input
                          required
                          autoComplete="off"
                          dir="ltr"
                          value={authForm.resetToken || ''}
                          onChange={(event) => update('resetToken', event.target.value)}
                        />
                      </Field>
                      <p className="text-xs text-muted-foreground">
                        {t(
                          'الرمز صالح لمدة 30 دقيقة ويُستخدم مرة واحدة.',
                          'Tokens expire after 30 minutes and can be used once.',
                        )}
                      </p>
                      <Field label={t('كلمة المرور الجديدة', 'New password')}>
                        <Input
                          type="password"
                          required
                          minLength={12}
                          autoComplete="new-password"
                          value={authForm.password || ''}
                          onChange={(event) => update('password', event.target.value)}
                        />
                      </Field>
                    </>
                  ) : companyStep ? (
                    COMPANY_FIELDS.map((field) => (
                      <Field key={field.key} label={t(field.ar, field.en)}>
                        <Input
                          required
                          value={authForm[field.key] ?? field.fallback}
                          onChange={(event) => update(field.key, event.target.value)}
                        />
                      </Field>
                    ))
                  ) : (
                    <>
                      {setupRequired && (
                        <Field label={t('اسم المدير', 'Administrator name')}>
                          <Input
                            required
                            autoComplete="name"
                            value={authForm.adminName || ''}
                            onChange={(event) => update('adminName', event.target.value)}
                          />
                        </Field>
                      )}
                      {setupRequired && status?.setupTokenRequired && (
                        <Field label={t('رمز تهيئة النظام من المالك', 'Owner enrollment token')}>
                          <Input
                            type="password"
                            required
                            autoComplete="off"
                            dir="ltr"
                            value={authForm.setupToken || ''}
                            onChange={(event) => update('setupToken', event.target.value)}
                          />
                        </Field>
                      )}
                      <Field label={t('البريد الإلكتروني', 'Email address')}>
                        <Input
                          type="email"
                          required
                          autoComplete="username"
                          dir="ltr"
                          placeholder="you@company.com"
                          value={authForm.email || ''}
                          onChange={(event) => update('email', event.target.value)}
                        />
                      </Field>
                      <Field label={t('كلمة المرور', 'Password')}>
                        <Input
                          type="password"
                          required
                          minLength={setupRequired ? 12 : undefined}
                          autoComplete={setupRequired ? 'new-password' : 'current-password'}
                          dir="ltr"
                          value={authForm.password || ''}
                          onChange={(event) => update('password', event.target.value)}
                        />
                      </Field>
                      {setupRequired && (
                        <p className="text-xs text-muted-foreground">
                          {t(
                            '12 حرفاً على الأقل. لا توجد كلمة مرور افتراضية.',
                            'At least 12 characters. There is no default password.',
                          )}
                        </p>
                      )}
                      {!setupRequired && (
                        <Field label={t('رمز المصادقة (عند التفعيل)', 'Authenticator code (if enabled)')}>
                          <Input
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={authForm.totp || ''}
                            onChange={(event) => update('totp', event.target.value)}
                            placeholder="000000"
                            dir="ltr"
                          />
                        </Field>
                      )}
                    </>
                  )}

                  <Button type="submit" className="w-full" disabled={busy}>
                    {busy ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : authReset ? (
                      t('تحديث كلمة المرور', 'Reset password')
                    ) : companyStep ? (
                      t('متابعة إلى حساب المدير', 'Continue to administrator')
                    ) : setupRequired ? (
                      t('إنشاء مساحة الشركة', 'Create company workspace')
                    ) : (
                      t('تسجيل الدخول', 'Sign in')
                    )}
                    {!busy && <ArrowLeft className="size-4" />}
                  </Button>

                  {setupRequired && setupStep === 1 && (
                    <Button type="button" variant="ghost" className="w-full" onClick={() => setSetupStep(0)}>
                      {t('الرجوع لمعلومات الشركة', 'Back to company details')}
                    </Button>
                  )}

                  {!setupRequired && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full text-muted-foreground"
                      onClick={() => {
                        setAuthReset(!authReset);
                        setError('');
                      }}
                    >
                      {authReset
                        ? t('العودة لتسجيل الدخول', 'Back to sign in')
                        : t('لديك رمز استعادة؟', 'Have a reset token?')}
                    </Button>
                  )}
                </form>

                <Separator className="my-5" />
                <div className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
                  {t(
                    'بيانات الموظفين خاصة ومحمية بصلاحيات الوصول.',
                    'Employee data is private and protected by access controls.',
                  )}
                </div>
              </CardContent>
            </Card>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              {t('نظام ديب للموارد البشرية', 'Deep HR System')} · {new Date().getFullYear()}
            </p>
          </div>
        </div>
      </section>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg">
          <CheckCircle2 className="size-4" />
          {toast}
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
