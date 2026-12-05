import React from 'react';
import { Mail, Save, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

type Props = {
  data: any;
  api: (path: string, options?: any) => Promise<any>;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  t: (ar: string, en: string) => string;
};

export function MailSettings({ data, api, run, t }: Props) {
  const [current, setCurrent] = React.useState<any>(data.mail || {});
  const [form, setForm] = React.useState({
    host: current.host || '',
    port: String(current.port || 587),
    secure: current.secure === true,
    user: current.user || '',
    pass: '',
    fromEmail: current.fromEmail || '',
    fromName: current.fromName || '',
  });
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    api('/api/settings').then((next) => {
      if (!active) return;
      const mail = next.mail || {};
      setCurrent(mail);
      setForm((state) => ({
        ...state,
        host: mail.host || '',
        port: String(mail.port || 587),
        secure: mail.secure === true,
        user: mail.user || '',
        fromEmail: mail.fromEmail || '',
        fromName: mail.fromName || '',
      }));
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const configured = current.configured === true;

  const set = (key: string, value: any) => setForm((state) => ({ ...state, [key]: value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await run(() => api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          mail: {
            ...form,
            port: Number(form.port),
            pass: form.pass || undefined,
          },
        }),
      }), t('تم حفظ إعدادات البريد', 'Email settings saved'));
      const next = await api('/api/settings').catch(() => null);
      if (next?.mail) setCurrent(next.mail);
    } catch (caught: any) {
      setError(caught?.message || t('تعذر حفظ إعدادات البريد', 'Could not save email settings'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2"><Mail className="size-5" />{t('البريد الإلكتروني', 'Email delivery')}</CardTitle>
              <CardDescription className="mt-1">
                {t('أرسل قسائم الرواتب إلى بريد الموظف عبر خادم SMTP الخاص بشركتك.', 'Send payslips to employee email through your company SMTP server.')}
              </CardDescription>
            </div>
            <Badge variant={configured ? 'default' : 'secondary'}>
              {configured ? t('مهيأ', 'Configured') : t('غير مهيأ', 'Not configured')}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={save}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="mail-host">{t('خادم SMTP', 'SMTP host')}</Label>
                <Input id="mail-host" dir="ltr" value={form.host} onChange={(event) => set('host', event.target.value)} placeholder="smtp.example.com" />
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-3">
                <div className="space-y-2">
                  <Label htmlFor="mail-port">{t('المنفذ', 'Port')}</Label>
                  <Input id="mail-port" type="number" min={1} max={65535} dir="ltr" value={form.port} onChange={(event) => set('port', event.target.value)} />
                </div>
                <div className="flex items-end pb-2">
                  <Label htmlFor="mail-secure" className="flex items-center gap-2 whitespace-nowrap">
                    <Switch id="mail-secure" checked={form.secure} onCheckedChange={(value) => set('secure', value)} />
                    {t('TLS مباشر', 'Implicit TLS')}
                  </Label>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="mail-user">{t('اسم المستخدم', 'Username')}</Label>
                <Input id="mail-user" dir="ltr" autoComplete="off" value={form.user} onChange={(event) => set('user', event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mail-pass">{t('كلمة المرور', 'Password')}</Label>
                <Input id="mail-pass" type="password" dir="ltr" autoComplete="new-password" value={form.pass} onChange={(event) => set('pass', event.target.value)} placeholder={current.hasPassword ? '••••••••' : ''} />
                <p className="text-xs text-muted-foreground">{t('اتركها فارغة للإبقاء على كلمة المرور الحالية.', 'Leave blank to keep the current password.')}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="mail-from">{t('بريد المرسل', 'Sender email')}</Label>
                <Input id="mail-from" type="email" dir="ltr" value={form.fromEmail} onChange={(event) => set('fromEmail', event.target.value)} placeholder="hr@company.com" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mail-name">{t('اسم المرسل', 'Sender name')}</Label>
                <Input id="mail-name" value={form.fromName} onChange={(event) => set('fromName', event.target.value)} />
              </div>
            </div>

            {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <Button type="submit" disabled={busy}><Save className="size-4" />{t('حفظ الإعدادات', 'Save settings')}</Button>
              <span className="flex items-center gap-1 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" />{t('تُحفظ بيانات الدخول على خادمك ولا تظهر للواجهة.', 'Credentials stay on your server and are never returned to the browser.')}</span>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('التحقق من الإعدادات', 'Delivery checklist')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>{t('استخدم منفذ 587 مع STARTTLS أو منفذ 465 مع TLS مباشر. بعض الخوادم تتطلب كلمة مرور تطبيق.', 'Use port 587 with STARTTLS or 465 with implicit TLS. Some providers require an app password.')}</p>
          <p>{t('يجب أن يحتوي ملف الموظف على بريد إلكتروني قبل إرسال القسيمة.', 'The employee record must have an email address before a payslip can be sent.')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
