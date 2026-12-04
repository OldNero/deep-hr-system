import React from 'react';
import { KeyRound, Pencil, Plus, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Row = Record<string, any>;

type Props = {
  data: any;
  users: Row[];
  t: (ar: string, en: string) => string;
  lang: string;
  isAdmin: boolean;
  busy: boolean;
  api: (path: string, options?: any) => Promise<any>;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  settingsTab: string;
  setSettingsTab: (value: string) => void;
  openForm: (collection: string, record?: Row) => void;
  setDialog: (value: any) => void;
  setForm: (value: Row) => void;
  Badge: React.ComponentType<{ value: any }>;
  Empty: React.ComponentType<any>;
  PageHeading: React.ComponentType<any>;
  ResourceTable: React.ComponentType<{ collection: string }>;
  BackupPanel: React.ComponentType<{ t: (ar: string, en: string) => string; lang: any }>;
  PayrollSettings: React.ComponentType;
  Security: React.ComponentType;
  ReminderSettings: React.ComponentType<any>;
  OccupationCatalog: React.ComponentType<any>;
  configs: Row;
};

const TABS: [string, string, string][] = [
  ['company', 'الشركة', 'Company'],
  ['payroll', 'مسير الرواتب', 'Payroll'],
  ['branches', 'الفروع', 'Branches'],
  ['departments', 'الأقسام', 'Departments'],
  ['jobs', 'المسميات', 'Job titles'],
  ['customFields', 'الحقول المخصصة', 'Custom fields'],
  ['policies', 'السياسات', 'Policies'],
  ['reminderRules', 'قواعد التذكير', 'Reminder rules'],
  ['processingPurposes', 'معالجة البيانات', 'Data processing'],
  ['privacyRequests', 'طلبات الخصوصية', 'Privacy requests'],
  ['backups', 'النسخ الاحتياطية', 'Backups'],
  ['users', 'المستخدمون', 'Users'],
  ['security', 'الأمان', 'Security'],
];

export function SettingsPage(props: Props) {
  const {
    data, users, t, lang, isAdmin, busy, api, refresh, run, settingsTab, setSettingsTab,
    openForm, setDialog, setForm, Badge, Empty, PageHeading, ResourceTable, BackupPanel,
    PayrollSettings, Security, ReminderSettings, OccupationCatalog, configs,
  } = props;

  if (!isAdmin) {
    return (
      <>
        <PageHeading description={t('هوية الشركة، السياسات، وصلاحيات الوصول في مكان واحد.', 'Company identity, policies and access in one place.')} />
        <Card>
          <CardContent className="p-6">
            <Empty
              icon={KeyRound}
              title={t('للمدير فقط', 'Administrator access')}
              text={t('تحتاج صلاحية مدير النظام لتعديل الإعدادات.', 'An administrator account is required to change settings.')}
            />
          </CardContent>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeading description={t('هوية الشركة، السياسات، وصلاحيات الوصول في مكان واحد.', 'Company identity, policies and access in one place.')} />

      <Tabs value={settingsTab} onValueChange={setSettingsTab}>
        <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start gap-1">
          {TABS.map(([key, ar, en]) => (
            <TabsTrigger key={key} value={key} className="text-xs sm:text-sm">{t(ar, en)}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="backups">
          <BackupPanel t={t} lang={lang} />
        </TabsContent>

        <TabsContent value="payroll"><PayrollSettings /></TabsContent>
        <TabsContent value="security"><Security /></TabsContent>

        <TabsContent value="reminderRules">
          <ReminderSettings data={data} users={users} api={api} t={t} lang={lang} refresh={refresh} run={run} />
        </TabsContent>

        <TabsContent value="company">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t('معلومات الشركة', 'Company details')}</CardTitle>
              <p className="text-sm text-muted-foreground">{t('تظهر هذه البيانات في النماذج والتقارير.', 'These details appear on your forms and reports.')}</p>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  run(async () => {
                    await api('/api/settings', {
                      method: 'PUT',
                      body: JSON.stringify({ company: { ...data.company, ...Object.fromEntries(form.entries()) } }),
                    });
                    await refresh();
                  }, t('تم حفظ معلومات الشركة', 'Company details saved'));
                }}
              >
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
                  <img src="/logo.png" alt="Deep HR" className="size-12 rounded-md bg-background object-contain p-1" />
                  <div>
                    <strong className="text-sm">{t('شركة تجريبية', 'Sample Company')}</strong>
                    <p className="text-xs text-muted-foreground">{t('شعار الشركة الأصلي', 'Original company logo')}</p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {[
                    { key: 'nameAr', ar: 'اسم الشركة بالعربية', en: 'Arabic company name' },
                    { key: 'nameEn', ar: 'اسم الشركة بالإنجليزية', en: 'English company name' },
                    { key: 'commercialRegistration', ar: 'السجل التجاري', en: 'Commercial registration' },
                    { key: 'email', ar: 'البريد الإلكتروني', en: 'Company email' },
                    { key: 'phone', ar: 'رقم التواصل', en: 'Contact phone' },
                    { key: 'signatory', ar: 'المفوض بالتوقيع', en: 'Authorized signatory' },
                    { key: 'addressAr', ar: 'عنوان الشركة بالعربية', en: 'Arabic company address' },
                  ].map((field) => (
                    <label key={field.key} className="space-y-1.5">
                      <span className="text-xs font-medium text-muted-foreground">{t(field.ar, field.en)}</span>
                      <Input name={field.key} defaultValue={data.company[field.key] || ''} />
                    </label>
                  ))}
                  <label className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">{t('المنطقة الزمنية', 'Time zone')}</span>
                    <Input value="Asia/Riyadh" disabled />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <span className="text-xs text-muted-foreground">{t('المبالغ بالريال السعودي.', 'Amounts are in Saudi Riyal.')}</span>
                  <Button disabled={busy}><Save /> {t('حفظ التغييرات', 'Save changes')}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
              <div>
                <CardTitle className="text-base">{t('حسابات الدخول', 'Login accounts')}</CardTitle>
                <p className="text-sm text-muted-foreground">{t('حسابات النظام مستقلة عن سجلات الموظفين.', 'Login accounts are separate from employee records.')}</p>
              </div>
              <Button size="sm" onClick={() => { setDialog({ kind: 'user' }); setForm({ role: 'viewer', permissions: {}, branches: [] }); }}>
                <Plus /> {t('إضافة مستخدم', 'Add user')}
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('المستخدم', 'User')}</TableHead>
                      <TableHead>{t('البريد الإلكتروني', 'Email')}</TableHead>
                      <TableHead>{t('الدور', 'Role')}</TableHead>
                      <TableHead>{t('الحالة', 'Status')}</TableHead>
                      <TableHead>{t('الإجراءات', 'Actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="text-sm">{user.name}</TableCell>
                        <TableCell dir="ltr" className="text-xs">{user.email}</TableCell>
                        <TableCell className="text-sm">{['admin', 'administrator'].includes(user.role) ? t('مدير النظام', 'Administrator') : t('عرض فقط', 'Viewer')}</TableCell>
                        <TableCell><Badge value={user.active === false ? 'inactive' : 'active'} /></TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={t('تعديل المستخدم', 'Edit user')}
                              onClick={() => { setDialog({ kind: 'user', record: user }); setForm({ ...user, password: '' }); }}
                            >
                              <Pencil />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={t('إصدار رمز استعادة', 'Generate reset token')}
                              onClick={() => run(async () => {
                                const result = await props.post(`/api/users/${user.id}/reset-token`);
                                setDialog({ kind: 'reset-token', record: result });
                                return result;
                              })}
                            >
                              <KeyRound />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value={settingsTab}>
          {settingsTab === 'jobs' && (
            <div className="mb-4">
              <OccupationCatalog
                jobs={Array.isArray(data.jobs) ? data.jobs : []}
                lang={lang}
                busy={busy}
                onChoose={async (item: Row) => {
                  await run(async () => {
                    const existing = (Array.isArray(data.jobs) ? data.jobs : []).find((job: Row) => job.nameAr === item.nameAr && !job.occupationCode);
                    await api(`/api/jobs${existing ? `/${existing.id}` : ''}`, {
                      method: existing ? 'PUT' : 'POST',
                      body: JSON.stringify({ ...existing, nameAr: item.nameAr, nameEn: existing?.nameEn || '', occupationCode: item.code }),
                    });
                    await refresh();
                  }, t('تمت إضافة المهنة الرسمية', 'Official occupation added'));
                }}
              />
            </div>
          )}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">{t(configs[settingsTab]?.ar || '', configs[settingsTab]?.en || '')}</span>
            <Button size="sm" onClick={() => openForm(settingsTab)}><Plus /> {t('إضافة', 'Add')}</Button>
          </div>
          <ResourceTable collection={settingsTab} />
        </TabsContent>
      </Tabs>
    </>
  );
}
