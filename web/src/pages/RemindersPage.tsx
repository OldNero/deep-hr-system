import {type Translator} from '../i18n';
import React from 'react';
import {
  ArrowUpRight, Bell, CalendarClock, Check, RefreshCw, Settings,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type Row = Record<string, any>;

type Props = {
  data: any;
  t: Translator;
  lang: string;
  isAdmin: boolean;
  busy: boolean;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
  setPage: (value: string) => void;
  setSettingsTab: (value: string) => void;
  fmtDate: (value: any) => string;
  notifications: Row[];
  orderedNotifications: Row[];
  findEmployee: (id: string) => Row | undefined;
  name: (employee: Row | undefined) => string;
  branchName: (id: string) => string;
  setProfile: (value: Row | null) => void;
  setProfileTab: (value: string) => void;
  openAction: (collection: string, record: Row, action: string) => void;
  Badge: React.ComponentType<{ value: any }>;
  Empty: React.ComponentType<any>;
  PageHeading: React.ComponentType<any>;
};

export function RemindersPage(props: Props) {
  const {
    data, t, lang, isAdmin, busy, run, post, refresh, setPage, setSettingsTab,
    fmtDate, notifications, orderedNotifications, findEmployee, name, branchName,
    setProfile, setProfileTab, openAction, Badge, Empty, PageHeading,
  } = props;

  return (
    <>
      <PageHeading
        description={t('document-and-deadline-reminders-even-when-the-browser')}
        extra={isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setPage('settings'); setSettingsTab('reminderRules'); }}>
              <Settings /> {t('reminder-settings')}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run(async () => { await post('/api/jobs/run'); await refresh(); }, t('deadline-check-completed'))}
            >
              <RefreshCw /> {t('check-deadlines-now')}
            </Button>
          </div>
        ) : null}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-sm">
        <span className="size-2 rounded-full bg-emerald-500" />
        <strong>{t('scheduler-health')}</strong>
        <span className="text-muted-foreground">{data.jobHealth?.lastRun ? fmtDate(data.jobHealth.lastRun) : t('not-run-yet')}</span>
        <span className="text-xs text-muted-foreground">{t('in-app-delivery')}</span>
      </div>

      <Card>
        <CardContent className="p-0">
          {notifications.length ? (
            <div className="divide-y divide-border">
              {orderedNotifications.map((notification) => {
                const employee = findEmployee(notification.employeeId);
                const employeeName = name(employee);
                const title = lang === 'ar'
                  ? notification.titleAr || notification.title || t('deadline-to-follow-up')
                  : notification.titleEn || notification.title || 'Deadline to follow up';
                const subtitle = `${title.includes(employeeName) ? '' : `${employeeName} · `}${employee?.branchId ? `${branchName(employee.branchId)} · ` : ''}${fmtDate(notification.dueDate)}`;
                return (
                  <article key={notification.id} className="flex flex-wrap items-start gap-3 p-4">
                    <span className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full ${notification.daysRemaining < 0 ? 'bg-destructive/10 text-destructive' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'}`}>
                      <CalendarClock className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="leading-snug font-medium">{title}</h3>
                      <p className="text-sm text-muted-foreground">{subtitle}</p>
                      <span className="text-xs text-muted-foreground">
                        {notification.daysRemaining != null
                          ? t(`${Math.abs(notification.daysRemaining)} يوم ${notification.daysRemaining < 0 ? 'بعد الموعد' : 'متبقٍ'}`, `${Math.abs(notification.daysRemaining)} days ${notification.daysRemaining < 0 ? 'overdue' : 'remaining'}`)
                          : notification.bodyAr || notification.body || ''}
                      </span>
                    </div>
                    <Badge value={notification.status || 'pending'} />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={notification.status === 'acknowledged'}
                        onClick={() => run(async () => { await post(`/api/notifications/${notification.id}/acknowledge`); await refresh(); }, t('marked-as-read'))}
                      >
                        <Check /> {t('acknowledge')}
                      </Button>
                      {isAdmin && (
                        <Button size="sm" variant="ghost" onClick={() => openAction('notifications', notification, 'snooze')}>
                          {t('snooze')}
                        </Button>
                      )}
                      {isAdmin && (
                        <Button size="sm" variant="ghost" onClick={() => openAction('notifications', notification, 'resolve')}>
                          {t('resolve')}
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t('view-employee')}
                        onClick={() => { setProfile(findEmployee(notification.employeeId) || null); setProfileTab('documents'); }}
                      >
                        <ArrowUpRight />
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="p-6">
              <Empty
                icon={Bell}
                title={t('no-open-reminders')}
                text={t('add-document-expiry-dates-to-begin-monitoring')}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
