import React, { useMemo, useState } from 'react';
import { Check, FileSignature, Plus, Send, UserCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type Row = Record<string, any>;

type Props = {
  offers: Row[];
  applications: Row[];
  candidates: Row[];
  vacancies: Row[];
  t: (ar: string, en: string) => string;
  lang: string;
  isAdmin: boolean;
  busy: boolean;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
  openForm: (collection: string, record?: Row, prefill?: Row) => void;
  fmtDate: (value: any) => string;
  money: (value: any) => string;
  showToast: (message: string) => void;
  Badge: React.ComponentType<{ value: any }>;
  Empty: React.ComponentType<any>;
  PageHeading: React.ComponentType<any>;
};

const statusLabel = (lang: string, status: string) =>
  ({
    draft: lang === 'ar' ? 'مسودة' : 'Draft',
    sent: lang === 'ar' ? 'مُرسل' : 'Sent',
    accepted: lang === 'ar' ? 'مقبول' : 'Accepted',
    declined: lang === 'ar' ? 'مرفوض' : 'Declined',
    withdrawn: lang === 'ar' ? 'مسحوب' : 'Withdrawn',
    hired: lang === 'ar' ? 'تم التوظيف' : 'Hired',
    expired: lang === 'ar' ? 'منتهي' : 'Expired',
  }[status] || status);

export function OffersPage(props: Props) {
  const {
    offers, applications, candidates, vacancies, t, lang, isAdmin, busy, run,
    post, refresh, openForm, fmtDate, money, showToast, Badge, Empty, PageHeading,
  } = props;
  const [filter, setFilter] = useState<'active' | 'closed' | 'all'>('active');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Row | null>(null);
  const [declineReason, setDeclineReason] = useState('');

  const byId = (rows: Row[], id: any) => rows.find((row) => row.id === id);
  const applicationFor = (row: Row) => byId(applications, row.applicationId);
  const candidateFor = (row: Row) => byId(candidates, applicationFor(row)?.candidateId);
  const vacancyFor = (row: Row) => byId(vacancies, applicationFor(row)?.vacancyId);
  const candidateName = (row: Row) => {
    const candidate = candidateFor(row);
    return lang === 'ar' ? candidate?.nameAr || candidate?.nameEn || '—' : candidate?.nameEn || candidate?.nameAr || '—';
  };
  const vacancyTitle = (row: Row) => {
    const vacancy = vacancyFor(row);
    return lang === 'ar' ? vacancy?.titleAr || vacancy?.titleEn || '—' : vacancy?.titleEn || vacancy?.titleAr || '—';
  };
  const isActive = (row: Row) => ['draft', 'sent', 'accepted'].includes(String(row.status));
  const rows = useMemo(() => [...offers].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [offers]);
  const shown = rows.filter((row) => (filter === 'all' ? true : filter === 'active' ? isActive(row) : !isActive(row)));
  const canAct = (row: Row) => isAdmin && !busy && !pendingId;

  async function transition(row: Row, action: 'send' | 'accept' | 'withdraw' | 'hire') {
    if (!canAct(row)) return;
    setPendingId(row.id);
    const messages: Record<string, string> = {
      send: t('أُرسل العرض إلى المرشح', 'Offer sent to the candidate'),
      accept: t('سُجل قبول العرض', 'Offer acceptance recorded'),
      withdraw: t('سُحب العرض', 'Offer withdrawn'),
      hire: t('تم توظيف المرشح وإنشاء ملف الموظف', 'Candidate hired and employee record created'),
    };
    const result = await run(async () => {
      const response = await post(`/api/offers/${row.id}/${action}`, { version: row.version });
      await refresh();
      return response;
    }, messages[action]);
    if (action === 'hire' && result?.employee) {
      showToast(t('تم إنشاء ملف الموظف', 'Employee record created'));
    }
    setPendingId(null);
  }

  async function decline(row: Row) {
    if (!canAct(row) || !declineReason.trim()) return;
    setPendingId(row.id);
    await run(async () => {
      await post(`/api/offers/${row.id}/decline`, { version: row.version, reason: declineReason.trim() });
      await refresh();
    }, t('سُجل رفض العرض', 'Offer decline recorded'));
    setPendingId(null);
    setDeclining(null);
    setDeclineReason('');
  }

  return (
    <>
      <PageHeading
        title={t('عروض العمل', 'Job offers')}
        description={t(
          'أنشئ عرضاً من طلب توظيف، أرسله للمرشح، وسجّل القبول أو الرفض. عند القبول استخدم «توظيف» لإنشاء ملف الموظف.',
          'Create an offer from an application, send it to the candidate and record the answer. Once accepted, use “Hire” to create the employee record.',
        )}
        extra={
          isAdmin ? (
            <Button disabled={busy} onClick={() => openForm('offers')}>
              <Plus className="size-4" />
              {t('عرض جديد', 'New offer')}
            </Button>
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(['active', 'closed', 'all'] as const).map((key) => (
          <Button key={key} size="sm" variant={filter === key ? 'default' : 'outline'} onClick={() => setFilter(key)}>
            {key === 'active' ? t('الجارية', 'Active') : key === 'closed' ? t('المغلقة', 'Closed') : t('الكل', 'All')}
          </Button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty
          icon={FileSignature}
          title={t('لا توجد عروض عمل', 'No offers yet')}
          text={t('أنشئ عرضاً واربطه بطلب توظيف.', 'Create one and link it to an application.')}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-3 text-start">{t('المرشح', 'Candidate')}</th>
                    <th className="px-4 py-3 text-start">{t('الوظيفة', 'Vacancy')}</th>
                    <th className="px-4 py-3 text-start">{t('المسمى', 'Title')}</th>
                    <th className="px-4 py-3 text-start">{t('الراتب', 'Salary')}</th>
                    <th className="px-4 py-3 text-start">{t('المباشرة', 'Start')}</th>
                    <th className="px-4 py-3 text-start">{t('الحالة', 'Status')}</th>
                    <th className="px-4 py-3 text-start">{t('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={row.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">{candidateName(row)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{vacancyTitle(row)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.title || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{row.salaryHalala ? money(row.salaryHalala) : '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{row.startDate ? fmtDate(row.startDate) : '—'}</td>
                      <td className="px-4 py-3">
                        <span title={statusLabel(lang, String(row.status))}>
                          <Badge value={String(row.status || 'draft')} />
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.status === 'draft' && canAct(row) ? (
                            <Button size="sm" variant="outline" onClick={() => transition(row, 'send')}>
                              <Send className="size-3.5" />
                              {t('إرسال', 'Send')}
                            </Button>
                          ) : null}
                          {row.status === 'sent' && canAct(row) ? (
                            <>
                              <Button size="sm" variant="outline" onClick={() => transition(row, 'accept')}>
                                <Check className="size-3.5" />
                                {t('قبول', 'Accept')}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => { setDeclining(row); setDeclineReason(''); }}>
                                <X className="size-3.5" />
                                {t('رفض', 'Decline')}
                              </Button>
                            </>
                          ) : null}
                          {row.status === 'accepted' && canAct(row) ? (
                            <Button size="sm" onClick={() => transition(row, 'hire')}>
                              <UserCheck className="size-3.5" />
                              {t('توظيف', 'Hire')}
                            </Button>
                          ) : null}
                          {['draft', 'sent', 'accepted'].includes(String(row.status)) && canAct(row) ? (
                            <Button size="sm" variant="ghost" onClick={() => transition(row, 'withdraw')}>
                              {t('سحب', 'Withdraw')}
                            </Button>
                          ) : null}
                          {isAdmin ? (
                            <Button size="sm" variant="ghost" onClick={() => openForm('offers', row)}>
                              {t('تعديل', 'Edit')}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
      {declining ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
            <h2 className="text-lg font-semibold">{t('رفض العرض', 'Decline offer')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {candidateName(declining)} — {vacancyTitle(declining)}
            </p>
            <label className="mt-4 block text-sm font-medium">{t('سبب الرفض *', 'Decline reason *')}</label>
            <textarea
              className="mt-1 min-h-24 w-full rounded-md border border-border bg-background p-2 text-sm"
              value={declineReason}
              onChange={(event) => setDeclineReason(event.target.value)}
              placeholder={t('مثال: رفض المرشح تاريخ المباشرة', 'Example: candidate declined the start date')}
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeclining(null)} disabled={!!pendingId}>
                {t('إلغاء', 'Cancel')}
              </Button>
              <Button onClick={() => declining && decline(declining)} disabled={!declineReason.trim() || !!pendingId}>
                {t('تأكيد الرفض', 'Confirm decline')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
