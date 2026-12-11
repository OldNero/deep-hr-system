import {type Translator} from './i18n';
﻿import React, { useMemo, useState } from 'react';
import { CalendarCheck, CalendarClock, Check, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type Row = Record<string, any>;

type Props = {
  interviews: Row[];
  applications: Row[];
  candidates: Row[];
  vacancies: Row[];
  t: Translator;
  lang: string;
  isAdmin: boolean;
  busy: boolean;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
  openForm: (collection: string, record?: Row, prefill?: Row) => void;
  fmtDate: (value: any) => string;
  Badge: React.ComponentType<{ value: any }>;
  Empty: React.ComponentType<any>;
  PageHeading: React.ComponentType<any>;
  dateToday: () => string;
};

const modeLabel = (lang: string, mode: string) =>
  ({
    in_person: lang === 'ar' ? 'حضورية' : 'In person',
    phone: lang === 'ar' ? 'هاتفية' : 'Phone',
    video: lang === 'ar' ? 'مرئية' : 'Video',
  }[mode] || mode);

export function InterviewsPage(props: Props) {
  const {
    interviews, applications, candidates, vacancies, t, lang, isAdmin, busy,
    run, post, refresh, openForm, fmtDate, Badge, Empty, PageHeading, dateToday,
  } = props;
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [pendingId, setPendingId] = useState<string | null>(null);

  const byId = (rows: Row[], id: any) => rows.find((row) => row.id === id);
  const candidateFor = (row: Row) => byId(candidates, byId(applications, row.applicationId)?.candidateId);
  const vacancyFor = (row: Row) => byId(vacancies, byId(applications, row.applicationId)?.vacancyId);
  const dayOf = (row: Row) => String(row.scheduledAt || '').slice(0, 10);
  const timeOf = (row: Row) => String(row.scheduledAt || '').slice(11, 16);
  const today = dateToday();
  const isUpcoming = (row: Row) => row.status === 'scheduled' && dayOf(row) >= today;
  const rows = useMemo(
    () => [...interviews].sort((a, b) => String(a.scheduledAt || '').localeCompare(String(b.scheduledAt || ''))),
    [interviews],
  );
  const shown = rows.filter((row) => (filter === 'all' ? true : filter === 'upcoming' ? isUpcoming(row) : !isUpcoming(row)));
  const candidateName = (row: Row) => {
    const candidate = candidateFor(row);
    return lang === 'ar' ? candidate?.nameAr || candidate?.nameEn || '—' : candidate?.nameEn || candidate?.nameAr || '—';
  };
  const vacancyTitle = (row: Row) => {
    const vacancy = vacancyFor(row);
    return lang === 'ar' ? vacancy?.titleAr || vacancy?.titleEn || '—' : vacancy?.titleEn || vacancy?.titleAr || '—';
  };
  const resultLabel = (value: string) =>
    ({
      pending: t('pending-2'),
      passed: t('passed'),
      failed: t('failed'),
      no_show: t('no-show'),
      cancelled: t('cancelled'),
    }[value] || value);
  const canRecord = (row: Row) => isAdmin && row.status === 'scheduled' && !busy && !pendingId;

  async function record(row: Row, result: string) {
    if (!canRecord(row)) return;
    setPendingId(row.id);
    await run(async () => {
      await post(`/api/interviews/${row.id}/result`, { result, version: row.version });
      await refresh();
    }, result === 'cancelled' ? t('interview-cancelled') : t('interview-result-saved'));
    setPendingId(null);
  }

  return (
    <>
      <PageHeading
        title={t('interviews')}
        description={t('interview-schedule-and-outcomes-reminders-are-sent')}
        extra={
          isAdmin ? (
            <Button disabled={busy} onClick={() => openForm('interviews')}>
              <Plus className="size-4" />
              {t('schedule-interview')}
            </Button>
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(['upcoming', 'past', 'all'] as const).map((key) => (
          <Button key={key} size="sm" variant={filter === key ? 'default' : 'outline'} onClick={() => setFilter(key)}>
            {key === 'upcoming' ? t('upcoming') : key === 'past' ? t('past') : t('all')}
          </Button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty
          icon={CalendarCheck}
          title={t('no-interviews-yet')}
          text={t('schedule-one-using-the-schedule-interview-button')}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-xs text-muted-foreground">
                    <th className="px-4 py-3 text-start">{t('candidate')}</th>
                    <th className="px-4 py-3 text-start">{t('vacancy')}</th>
                    <th className="px-4 py-3 text-start">{t('when')}</th>
                    <th className="px-4 py-3 text-start">{t('mode')}</th>
                    <th className="px-4 py-3 text-start">{t('interviewer')}</th>
                    <th className="px-4 py-3 text-start">{t('status')}</th>
                    <th className="px-4 py-3 text-start">{t('result')}</th>
                    <th className="px-4 py-3 text-start">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={row.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">{candidateName(row)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{vacancyTitle(row)}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5 text-muted-foreground" />
                          {dayOf(row) ? fmtDate(dayOf(row)) : '—'}
                          {timeOf(row) ? ` · ${timeOf(row)}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{modeLabel(lang, String(row.mode || 'in_person'))}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.interviewerName || '—'}</td>
                      <td className="px-4 py-3">
                        <Badge value={String(row.status || 'scheduled')} />
                      </td>
                      <td className="px-4 py-3">
                        <span className={row.result === 'pending' ? 'text-muted-foreground' : 'font-medium'}>{resultLabel(String(row.result || 'pending'))}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canRecord(row) ? (
                            <>
                              <Button size="sm" variant="outline" disabled={pendingId === row.id} onClick={() => record(row, 'passed')}>
                                <Check className="size-3.5" />
                                {t('passed')}
                              </Button>
                              <Button size="sm" variant="outline" disabled={pendingId === row.id} onClick={() => record(row, 'failed')}>
                                {t('failed')}
                              </Button>
                              <Button size="sm" variant="outline" disabled={pendingId === row.id} onClick={() => record(row, 'no_show')}>
                                {t('no-show')}
                              </Button>
                              <Button size="sm" variant="ghost" disabled={pendingId === row.id} onClick={() => record(row, 'cancelled')}>
                                <X className="size-3.5" />
                                {t('cancel')}
                              </Button>
                            </>
                          ) : null}
                          {isAdmin ? (
                            <Button size="sm" variant="ghost" onClick={() => openForm('interviews', row)}>
                              {t('edit')}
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
    </>
  );
}
