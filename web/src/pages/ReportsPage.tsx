import React from 'react';
import {
  BarChart3, CalendarDays, Clock3, Coins, Download, Eye, FileText, Files, History, Info,
  LockKeyhole, Printer, Receipt, Users, Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

type Props = {
  t: (ar: string, en: string) => string;
  lang: string;
  branch: string;
  setBranch: (value: string) => void;
  branchOptions: { value: string; label: string }[];
  dateFilter: string;
  setDateFilter: (value: string) => void;
  can: (permission: string) => boolean;
  setPage: (page: string) => void;
  setTab: (tab: string) => void;
  attendanceReportQuery: string;
  PageHeading: React.ComponentType<any>;
  Empty: React.ComponentType<any>;
};

const REPORTS = [
  ['employees', Users, 'سجل الموظفين', 'Employee register'],
  ['attendance', Clock3, 'الحضور والانصراف', 'Attendance'],
  ['leave', CalendarDays, 'الإجازات', 'Leave records'],
  ['advances', Wallet, 'السلف والأرصدة', 'Advances & balances'],
  ['deductions', Receipt, 'الحسميات', 'Deductions'],
  ['shortages', Coins, 'عجز الصندوق', 'Cash shortages'],
  ['payroll', BarChart3, 'تسوية الرواتب', 'Payroll reconciliation'],
  ['documents', Files, 'انتهاء الوثائق', 'Document expiry'],
  ['audit', History, 'سجل النشاط', 'Audit history'],
] as [string, React.ComponentType<any>, string, string][];

export function ReportsPage(props: Props) {
  const {
    t, lang, branch, setBranch, branchOptions, dateFilter, setDateFilter, can,
    setPage, setTab, attendanceReportQuery, PageHeading, Empty,
  } = props;

  const query = (key: string) => (
    `/api/reports/${key}.${'{format}'}?branch=${branch}${key === 'attendance' ? attendanceReportQuery : `&period=${dateFilter}`}&lang=${lang}`
  );
  const href = (key: string, format: string) => query(key).replace('{format}', format);

  const openRecords = (key: string) => {
    if (key === 'audit') setPage('audit');
    else if (['advances', 'deductions', 'shortages', 'payroll'].includes(key)) {
      setPage('finance');
      setTab(key);
    } else if (key === 'documents') {
      setPage('documents');
      setTab('documents');
    } else setPage(key);
  };

  return (
    <>
      <PageHeading
        description={t('تقارير من سجلات الشركة، خاضعة لصلاحيات الحقول والفروع نفسها.', 'Reports from company records, with the same field and branch permissions.')}
      />

      {!can('reports') ? (
        <Card>
          <CardContent className="py-2">
            {React.createElement(Empty as any, {
              icon: LockKeyhole,
              title: t('التقارير غير متاحة لحسابك', 'Reports are not available to your account'),
              text: t('يمكن لمدير النظام منح صلاحيات التقارير والتصدير بشكل مستقل.', 'An administrator can grant report and export permissions separately.'),
            })}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="mb-4">
            <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[180px_220px_1fr] lg:items-end">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('الفترة', 'Period')}</span>
                <Input type="month" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t('الفرع', 'Branch')}</span>
                <Select value={branch} onValueChange={setBranch}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('جميع الفروع', 'All branches')}</SelectItem>
                    {branchOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Info className="size-4 shrink-0" />
                {t('يظهر تاريخ الإعداد والمرشحات في الملفات المصدّرة.', 'Exports include preparation date and selected filters.')}
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {REPORTS.map(([key, Icon, ar, en]) => (
              <Card key={key} className="flex flex-col">
                <CardContent className="flex flex-1 flex-col p-4">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold">{t(ar, en)}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('بيانات قابلة للمراجعة والتسوية من السجلات المسموحة.', 'Review and reconcile data from your permitted records.')}
                  </p>

                  <div className="mt-4 flex items-center gap-1.5 border-t border-border pt-3">
                    <Button variant="outline" size="sm" onClick={() => openRecords(key)}>
                      <Eye /> {t('عرض السجلات', 'View records')}
                    </Button>
                    <div className="ms-auto flex items-center gap-1">
                      {can('print') && (
                        <Button asChild variant="ghost" size="icon-sm" aria-label={t('عرض تقرير قابل للطباعة', 'Open printable report')}>
                          <a target="_blank" rel="noreferrer" href={href(key, 'html')}><Printer /></a>
                        </Button>
                      )}
                      {can('print') && can('exports') && (
                        <Button asChild variant="ghost" size="icon-sm" aria-label={t('تنزيل PDF', 'Download PDF')}>
                          <a target="_blank" rel="noreferrer" href={href(key, 'pdf')}><FileText /></a>
                        </Button>
                      )}
                      {can('exports') && (
                        <Button asChild variant="ghost" size="icon-sm" aria-label={t('تصدير CSV', 'Export CSV')}>
                          <a href={href(key, 'csv')}><Download /></a>
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}
