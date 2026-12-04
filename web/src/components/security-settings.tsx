import React from 'react';
import { Download, Info, KeyRound, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type Row = Record<string, any>;

type Props = {
  mfa: Row | null;
  code: string;
  setCode: (value: string) => void;
  setMfa: (value: Row | null) => void;
  run: (task: () => Promise<any>, success?: string) => Promise<any>;
  post: (path: string, body?: Row) => Promise<any>;
  api: (path: string, options?: RequestInit) => Promise<any>;
  setDialog: (value: Row) => void;
  setForm: (value: Row) => void;
  t: (ar: string, en: string) => string;
};

export function SecuritySettings({ mfa, code, setCode, setMfa, run, post, api, setDialog, setForm, t }: Props) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>{t('حماية حساب المدير', 'Protect your administrator account')}</CardTitle>
            <CardDescription>{t('أضف المصادقة متعددة العوامل وراجع النسخ الاحتياطية.', 'Add multi-factor authentication and review backups.')}</CardDescription>
          </div>
          <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="size-5" />
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <KeyRound className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block text-sm">{t('تطبيق المصادقة (TOTP)', 'Authenticator app (TOTP)')}</strong>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('استخدم تطبيق مصادقة متوافق لإضافة طبقة حماية.', 'Use a compatible authenticator app for an additional layer of security.')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDialog({ kind: 'mfa-enroll' });
              setForm({ password: '' });
            }}
          >
            {t('إعداد المصادقة', 'Set up MFA')}
          </Button>
        </div>

        {mfa && (
          <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
            <p className="text-sm">{t('أضف المفتاح إلى تطبيق المصادقة، ثم أدخل الرمز للتأكيد.', 'Add the key to your authenticator app, then enter a code to confirm.')}</p>
            <code className="block overflow-x-auto rounded-md border border-border bg-background px-3 py-2 text-sm" dir="ltr">
              {mfa.secret || mfa.setupKey}
            </code>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                run(
                  async () => {
                    await post('/api/mfa/confirm', { code });
                    setMfa(null);
                  },
                  t('تم تفعيل المصادقة متعددة العوامل', 'Multi-factor authentication enabled'),
                );
              }}
            >
              <Input
                aria-label={t('رمز التحقق', 'Verification code')}
                inputMode="numeric"
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="w-40"
              />
              <Button size="sm">{t('تأكيد', 'Confirm')}</Button>
            </form>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Download className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block text-sm">{t('النسخ الاحتياطية المشفرة', 'Encrypted backups')}</strong>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('تُدار عبر أدوات الخادم المرفقة وتعليمات الاستعادة.', 'Managed with the included server tools and restoration instructions.')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              run(async () => {
                const result = await api('/api/health');
                setDialog({ kind: 'health', record: result });
                return result;
              })
            }
          >
            {t('عرض حالة النظام', 'View system health')}
          </Button>
        </div>

        <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-xs leading-5 text-amber-800 dark:text-amber-200">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {t(
              'إرسال بريد إعادة تعيين كلمة المرور يحتاج موفر بريد مهيأ. لا تعرض البيانات الحساسة في رسائل التنبيه.',
              'Password reset email delivery requires a configured mail provider. Reminder messages avoid sensitive details.'
            )}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
