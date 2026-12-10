import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Radio, RefreshCw, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type Row = Record<string, any>;

type Props = {
  lang: string;
  t: (ar: string, en: string) => string;
  api: (path: string, options?: RequestInit) => Promise<any>;
  data: Row;
  isAdmin: boolean;
};

const WEEKDAYS = [
  { value: 0, ar: 'الأحد', en: 'Sunday' },
  { value: 1, ar: 'الإثنين', en: 'Monday' },
  { value: 2, ar: 'الثلاثاء', en: 'Tuesday' },
  { value: 3, ar: 'الأربعاء', en: 'Wednesday' },
  { value: 4, ar: 'الخميس', en: 'Thursday' },
  { value: 5, ar: 'الجمعة', en: 'Friday' },
  { value: 6, ar: 'السبت', en: 'Saturday' },
];

const STATUS_STYLE: Row = {
  present: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30',
  late: 'bg-amber-500/10 text-amber-600 border-amber-500/30',
  early_leave: 'bg-sky-500/10 text-sky-600 border-sky-500/30',
  missing_check_in: 'bg-orange-500/10 text-orange-600 border-orange-500/30',
  missing_check_out: 'bg-orange-500/10 text-orange-600 border-orange-500/30',
  absent: 'bg-destructive/10 text-destructive border-destructive/30',
  weekend: 'bg-muted text-muted-foreground border-border',
  leave: 'bg-indigo-500/10 text-indigo-600 border-indigo-500/30',
  excused: 'bg-purple-500/10 text-purple-600 border-purple-500/30',
  holiday: 'bg-teal-500/10 text-teal-600 border-teal-500/30',
};

function hhmm(value: number | null | undefined) {
  if (value == null) return '—';
  return `${String(Math.floor(value / 60) % 24).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function today() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function firstOfMonth() {
  return `${today().slice(0, 8)}01`;
}

function lastOfMonth() {
  const [year, month] = today().split('-').map(Number);
  return `${today().slice(0, 8)}${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
}

export function ZktecoPage({ lang, t, api, data, isAdmin }: Props) {
  const [tab, setTab] = useState<'overview' | 'reports' | 'punches' | 'overrides' | 'employees' | 'settings'>('overview');
  const [live, setLive] = useState(false);
  const [directory, setDirectory] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [settings, setSettings] = useState<Row | null>(null);
  const [device, setDevice] = useState<Row | null>(null);
  const [todayReport, setTodayReport] = useState<Row | null>(null);
  const [recentPunches, setRecentPunches] = useState<Row[]>([]);
  const [report, setReport] = useState<Row | null>(null);
  const [filters, setFilters] = useState({ from: firstOfMonth(), to: lastOfMonth(), acNo: '', department: '', status: '' });
  const [punchForm, setPunchForm] = useState({ acNo: '', date: today(), time: '10:00', kind: 'in', note: '' });
  const [punchRows, setPunchRows] = useState<Row[]>([]);
  const [overrideForm, setOverrideForm] = useState({ acNo: '', date: today(), status: 'leave', note: '' });
  const [overrideRows, setOverrideRows] = useState<Row[]>([]);
  const [settingsForm, setSettingsForm] = useState<Row | null>(null);

  const employees = useMemo(
    () => (Array.isArray(data.employees) ? data.employees.filter((employee: Row) => employee.zktecoId) : []),
    [data.employees],
  );
  const departments = useMemo(() => (Array.isArray(data.departments) ? data.departments : []), [data.departments]);

  const client = (path: string, options?: RequestInit) => (api ? api(path, options) : Promise.reject(new Error('API unavailable')));
  const guarded = async (action: () => Promise<void>, success?: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
      if (success) setNotice(success);
    } catch (caught: any) {
      setError(caught?.message || String(caught));
    } finally {
      setBusy(false);
    }
  };

  const loadOverview = () =>
    guarded(async () => {
      const attempt = async () => {
        const [settingsResult, deviceResult, reportResult, punchesResult] = await Promise.all([
          client('/api/zkteco/settings'),
          client('/api/zkteco/device'),
          client(`/api/zkteco/report?from=${today()}&to=${today()}`),
          client(`/api/zkteco/punches?from=${today()}&to=${today()}&limit=15`),
        ]);
        setSettings(settingsResult.settings);
        setDevice(deviceResult);
        setTodayReport(reportResult);
        setRecentPunches(punchesResult.punches || []);
      };
      try {
        await attempt();
      } catch {
        // A server restart or a busy terminal can fail the very first load;
        // retry once before showing the error to the user.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await attempt();
      }
    });

  useEffect(() => {
    if (isAdmin) loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !settings) return;
    setSettingsForm({
      ip: settings.ip,
      port: settings.port,
      commKey: settings.commKey,
      timeoutMs: settings.timeoutMs,
      autoSyncTimes: (settings.autoSyncTimes || []).join(', '),
      duplicateMinutes: settings.duplicateMinutes,
      defaultShiftStart: settings.defaultShiftStart,
      defaultShiftEnd: settings.defaultShiftEnd,
      defaultGraceMinutes: settings.defaultGraceMinutes,
      defaultEarlyToleranceMinutes: settings.defaultEarlyToleranceMinutes,
      defaultWeekendDays: settings.defaultWeekendDays || [],
    });
  }, [settings, isAdmin]);

  const runReport = () =>
    guarded(async () => {
      const query = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== '' && value != null) query.set(key, String(value));
      });
      const result = await client(`/api/zkteco/report?${query}`);
      setReport(result);
    });

  const loadPunches = () =>
    guarded(async () => {
      const result = await client(`/api/zkteco/punches?from=${today().slice(0, 8)}01&to=${today()}&limit=300`);
      setPunchRows(result.punches || []);
    });

  const loadOverrides = () =>
    guarded(async () => {
      const result = await client(`/api/zkteco/overrides?from=${today().slice(0, 8)}01&to=${today()}`);
      setOverrideRows(result.overrides || []);
    });

  const loadDirectory = () =>
    guarded(async () => {
      const result = await client('/api/zkteco/employees');
      setDirectory(result);
    });

  const mapEmployee = (employeeId: string, acNo: string) =>
    guarded(async () => {
      await client('/api/zkteco/employees/map', { method: 'POST', body: JSON.stringify({ employeeId, acNo }) });
      await loadDirectory();
    }, t('تم تحديث ربط الموظف.', 'Employee link updated.'));

  useEffect(() => {
    if (tab === 'punches' && isAdmin) loadPunches();
    if (tab === 'overrides' && isAdmin) loadOverrides();
    if (tab === 'employees' && isAdmin) loadDirectory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, isAdmin]);

  // Live feed = read-only re-polling of the punch log; no device session is held open.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(async () => {
      try {
        const result = await client(`/api/zkteco/punches?from=${today()}&to=${today()}&limit=15`);
        setRecentPunches(result.punches || []);
      } catch {
        /* a failed poll simply retries on the next tick */
      }
    }, 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const syncNow = () =>
    guarded(async () => {
      const result = await client('/api/zkteco/sync', { method: 'POST', body: '{}' });
      setNotice(
        t(
          `تمت المزامنة: ${result.created ?? 0} بصمة جديدة من أصل ${result.fetchedPunches ?? 0}.`,
          `Sync complete: ${result.created ?? 0} new punches out of ${result.fetchedPunches ?? 0}.`,
        ),
      );
      const [deviceResult, reportResult, punchesResult] = await Promise.all([
        client('/api/zkteco/device'),
        client(`/api/zkteco/report?from=${today()}&to=${today()}`),
        client(`/api/zkteco/punches?from=${today()}&to=${today()}&limit=15`),
      ]);
      setDevice(deviceResult);
      setTodayReport(reportResult);
      setRecentPunches(punchesResult.punches || []);
    });

  const saveSettings = () =>
    guarded(async () => {
      if (!settingsForm) return;
      const payload = {
        ...settingsForm,
        port: Number(settingsForm.port),
        commKey: Number(settingsForm.commKey),
        timeoutMs: Number(settingsForm.timeoutMs),
        duplicateMinutes: Number(settingsForm.duplicateMinutes),
        defaultGraceMinutes: Number(settingsForm.defaultGraceMinutes),
        defaultEarlyToleranceMinutes: Number(settingsForm.defaultEarlyToleranceMinutes),
        autoSyncTimes: String(settingsForm.autoSyncTimes || '')
          .split(',')
          .map((value: string) => value.trim())
          .filter(Boolean),
      };
      const result = await client('/api/zkteco/settings', { method: 'PUT', body: JSON.stringify(payload) });
      setSettings(result.settings);
      setNotice(t('تم حفظ إعدادات الجهاز.', 'Device settings saved.'));
    }, t('تم حفظ الإعدادات.', 'Settings saved.'));

  const downloadBackup = () =>
    guarded(async () => {
      // The shared api() helper parses JSON, so the binary snapshot uses fetch directly.
      const response = await fetch('/api/zkteco/backup', { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const blob = await response.blob();
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(blob);
      anchor.download = `attendance-${today()}.db`;
      anchor.click();
      URL.revokeObjectURL(anchor.href);
    }, t('تم تنزيل النسخة الاحتياطية.', 'Backup downloaded.'));

  const addPunch = () =>
    guarded(async () => {
      await client('/api/zkteco/punches', { method: 'POST', body: JSON.stringify(punchForm) });
      setPunchForm({ ...punchForm, note: '', time: punchForm.time });
      await loadPunches();
      setNotice(t('أُضيفت البصمة اليدوية إلى السجل.', 'Manual punch added to the log.'));
    });

  const deletePunch = (id: string) =>
    guarded(async () => {
      await client(`/api/zkteco/punches/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadPunches();
    });

  const addOverride = () =>
    guarded(async () => {
      await client('/api/zkteco/overrides', { method: 'POST', body: JSON.stringify(overrideForm) });
      setOverrideForm({ ...overrideForm, note: '' });
      await loadOverrides();
      setNotice(t('تم حفظ التجاوز اليومي.', 'Daily override saved.'));
    });

  const deleteOverride = (id: string) =>
    guarded(async () => {
      await client(`/api/zkteco/overrides/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadOverrides();
    });

  const download = (format: 'csv' | 'xlsx') =>
    guarded(async () => {
      const query = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== '' && value != null) query.set(key, String(value));
      });
      query.set('format', format);
      query.set('lang', lang === 'en' ? 'en' : 'ar');
      const response = await fetch(`/api/zkteco/report/export?${query}`, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`${t('فشل التصدير', 'Export failed')} (${response.status})`);
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = `attendance-${filters.from}-${filters.to}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
    });

  const statusLabel = (value: string) =>
    ({
      present: t('حاضر', 'Present'),
      late: t('متأخر', 'Late'),
      early_leave: t('انصراف مبكر', 'Early leave'),
      missing_check_in: t('بصمة خروج فقط', 'Missing check-in'),
      missing_check_out: t('بصمة دخول فقط', 'Missing check-out'),
      absent: t('غائب', 'Absent'),
      weekend: t('عطلة أسبوعية', 'Weekly off'),
      leave: t('إجازة معتمدة', 'Approved leave'),
      excused: t('غياب بعذر', 'Excused absence'),
      holiday: t('عطلة', 'Holiday'),
    })[value] || value;

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          {t('وحدة البصمة متاحة لمدير النظام فقط.', 'The attendance module is available to administrators only.')}
        </CardContent>
      </Card>
    );
  }

  const tabs: Array<[typeof tab, string, string]> = [
    ['overview', 'نظرة عامة', 'Overview'],
    ['reports', 'التقارير', 'Reports'],
    ['punches', 'البصمات اليدوية', 'Manual punches'],
    ['overrides', 'التجاوزات', 'Overrides'],
    ['employees', 'الموظفون والجهاز', 'Employees & device'],
    ['settings', 'إعدادات الجهاز', 'Device settings'],
  ];

  const counts = todayReport?.counts || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1">
          {tabs.map(([value, ar, en]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={tab === value ? 'default' : 'ghost'}
              onClick={() => {
                setTab(value);
                setError('');
              }}
            >
              {t(ar, en)}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant={live ? 'default' : 'outline'} onClick={() => { setLive((value) => !value); if (!live) syncNow(); }} disabled={busy}>
            <Radio className="size-4" /> {live ? t('إيقاف البث المباشر', 'Stop live feed') : t('بدء البث المباشر', 'Start live feed')}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={loadOverview} disabled={busy}>
            <RefreshCw className="size-4" /> {t('تحديث', 'Refresh')}
          </Button>
          <Button type="button" size="sm" onClick={syncNow} disabled={busy}>
            <Download className="size-4" /> {t('مزامنة البصمات الآن', 'Sync logs now')}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="size-4" /> {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" /> {notice}
        </div>
      )}

      {tab === 'overview' && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  {device?.connected ? <Wifi className="size-4 text-emerald-600" /> : <WifiOff className="size-4 text-destructive" />}
                  {t('حالة الجهاز', 'Terminal status')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p className="text-lg font-semibold">
                  {device?.connected ? t('متصل', 'Connected') : t('غير متصل', 'Offline')}
                </p>
                <p className="tabular-nums text-muted-foreground" dir="ltr">
                  {(device?.ip || settings?.ip || '192.168.2.201') + ':' + (device?.port || settings?.port || 4370)}
                </p>
                <p className="text-muted-foreground">
                  {device?.model || 'ZKTeco MB20-VL'} · {settings?.commKey != null ? t('مفتاح الاتصال ', 'Comm key ') : ''}
                  <bdi className="tabular-nums">{settings?.commKey ?? 0}</bdi>
                </p>
                {device?.error && <p className="text-xs text-destructive">{device.error}</p>}
                <p className="text-xs text-muted-foreground">
                  {t('الدخول للقراءة فقط: لا تُكتب أي بيانات إلى الجهاز.', 'Read-only connection: no data is ever written to the terminal.')}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t('سجلات الجهاز', 'Device records')}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground">{t('المستخدمون', 'Users')}</p>
                  <strong className="text-2xl tabular-nums">{device?.users ?? '—'}</strong>
                </div>
                <div>
                  <p className="text-muted-foreground">{t('سجلات البصمة', 'Stored logs')}</p>
                  <strong className="text-2xl tabular-nums">{device?.logs ?? '—'}</strong>
                </div>
                <p className="col-span-2 text-xs text-muted-foreground">
                  {t('آخر مزامنة: ', 'Last sync: ')}
                  {settings?.updatedAt ? String(settings.updatedAt).replace('T', ' ').slice(0, 16) : t('لا توجد', 'none')}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t('مؤشرات اليوم', 'Today')}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground">{t('حاضر', 'Present')}</p>
                  <strong className="text-2xl tabular-nums text-emerald-600">{counts.present ?? 0}</strong>
                </div>
                <div>
                  <p className="text-muted-foreground">{t('متأخر', 'Late')}</p>
                  <strong className="text-2xl tabular-nums text-amber-600">{counts.late ?? 0}</strong>
                </div>
                <div>
                  <p className="text-muted-foreground">{t('بصمة ناقصة', 'Missing punch')}</p>
                  <strong className="text-2xl tabular-nums text-orange-600">{counts.missingPunch ?? 0}</strong>
                </div>
                <div>
                  <p className="text-muted-foreground">{t('غائب', 'Absent')}</p>
                  <strong className="text-2xl tabular-nums text-destructive">{counts.absent ?? 0}</strong>
                </div>
                <p className="col-span-2 text-xs text-muted-foreground">
                  {t('عطلة أسبوعية: ', 'Weekly off: ')}
                  {counts.weekend ?? 0} · {t('أيام العمل: ', 'Workdays: ')}
                  {counts.workdays ?? 0}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('أحدث البصمات', 'Latest punches')}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="px-2 py-2 text-start font-medium">{t('الوقت', 'Time')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('الرقم', 'No.')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('الاسم', 'Name')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('المصدر', 'Source')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('ملاحظة', 'Note')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentPunches.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-2 py-4 text-center text-muted-foreground">
                          {t('لا توجد بصمات اليوم بعد.', 'No punches recorded today yet.')}
                        </td>
                      </tr>
                    )}
                    {recentPunches.map((punch) => (
                      <tr key={punch.id} className="border-b border-border/60">
                        <td className="px-2 py-2 tabular-nums" dir="ltr">
                          {String(punch.punchTime).replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="px-2 py-2 tabular-nums">{punch.acNo}</td>
                        <td className="px-2 py-2">{punch.name || '—'}</td>
                        <td className="px-2 py-2">
                          <Badge variant={punch.source === 'manual' ? 'outline' : 'secondary'}>
                            {punch.source === 'manual' ? t('يدوي', 'Manual') : t('جهاز', 'Device')}
                          </Badge>
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">{punch.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {tab === 'reports' && (
        <>
          <Card>
            <CardContent className="space-y-4 p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('من', 'From')}</span>
                  <Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('إلى', 'To')}</span>
                  <Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('الموظف', 'Employee')}</span>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={filters.acNo}
                    onChange={(event) => setFilters({ ...filters, acNo: event.target.value })}
                  >
                    <option value="">{t('الكل', 'All')}</option>
                    {employees.map((employee: Row) => (
                      <option key={employee.id} value={employee.zktecoId}>
                        {`${employee.nameAr || employee.nameEn || ''} · ${employee.zktecoId}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('القسم', 'Department')}</span>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={filters.department}
                    onChange={(event) => setFilters({ ...filters, department: event.target.value })}
                  >
                    <option value="">{t('الكل', 'All')}</option>
                    {departments.map((department: Row) => (
                      <option key={department.id} value={department.nameAr}>
                        {department.nameAr || department.nameEn}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('الحالة', 'Status')}</span>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={filters.status}
                    onChange={(event) => setFilters({ ...filters, status: event.target.value })}
                  >
                    <option value="">{t('الكل', 'All')}</option>
                    <option value="present">{t('حاضر', 'Present')}</option>
                    <option value="late">{t('متأخر', 'Late')}</option>
                    <option value="early_leave">{t('انصراف مبكر', 'Early leave')}</option>
                    <option value="missing_check_in,missing_check_out">{t('بصمة ناقصة', 'Missing punch')}</option>
                    <option value="absent">{t('غائب', 'Absent')}</option>
                    <option value="weekend">{t('عطلة أسبوعية', 'Weekly off')}</option>
                    <option value="leave,excused,holiday">{t('التجاوزات', 'Overrides')}</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={runReport} disabled={busy}>
                  {t('عرض التقرير', 'Show report')}
                </Button>
                <Button type="button" variant="outline" onClick={() => download('csv')} disabled={busy}>
                  <Download className="size-4" /> CSV
                </Button>
                <Button type="button" variant="outline" onClick={() => download('xlsx')} disabled={busy}>
                  <Download className="size-4" /> Excel
                </Button>
              </div>
            </CardContent>
          </Card>

          {report && (
            <>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    {t('ملخص الفترة', 'Period summary')} · {report.from} → {report.to}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="px-2 py-2 text-start font-medium">{t('الرقم', 'No.')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الاسم', 'Name')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('أيام العمل', 'Workdays')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الحضور', 'Present')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('التأخير', 'Late min')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الانصراف المبكر', 'Early min')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('البصمات الناقصة', 'Missing')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الغياب', 'Absent')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الساعات', 'Hours')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.summary.map((row: Row) => (
                          <tr key={row.acNo} className="border-b border-border/60">
                            <td className="px-2 py-2 tabular-nums">{row.acNo}</td>
                            <td className="px-2 py-2">{row.name}</td>
                            <td className="px-2 py-2 tabular-nums">{row.workdays}</td>
                            <td className="px-2 py-2 tabular-nums">{row.presentDays}</td>
                            <td className="px-2 py-2 tabular-nums">{row.lateMinutes}</td>
                            <td className="px-2 py-2 tabular-nums">{row.earlyMinutes}</td>
                            <td className="px-2 py-2 tabular-nums">{row.missingPunches}</td>
                            <td className="px-2 py-2 tabular-nums">{row.absentDays}</td>
                            <td className="px-2 py-2 tabular-nums">{row.workedHours}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{t('التفاصيل اليومية', 'Daily detail')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-card">
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="px-2 py-2 text-start font-medium">{t('التاريخ', 'Date')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الاسم', 'Name')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الوردية', 'Shift')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الدخول', 'In')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الخروج', 'Out')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('التأخير', 'Late')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('المبكر', 'Early')}</th>
                          <th className="px-2 py-2 text-start font-medium">{t('الحالة', 'Status')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.rows.map((row: Row) => (
                          <tr key={`${row.acNo}-${row.date}`} className="border-b border-border/60">
                            <td className="px-2 py-2 tabular-nums">{row.date}</td>
                            <td className="px-2 py-2">
                              {row.name}
                              {row.department && <span className="text-xs text-muted-foreground"> · {row.department}</span>}
                            </td>
                            <td className="px-2 py-2 text-xs text-muted-foreground">{row.shiftName || '—'}</td>
                            <td className="px-2 py-2 tabular-nums">{hhmm(row.clockInMinutes)}</td>
                            <td className="px-2 py-2 tabular-nums">{hhmm(row.clockOutMinutes)}</td>
                            <td className="px-2 py-2 tabular-nums">{row.lateMinutes ?? '—'}</td>
                            <td className="px-2 py-2 tabular-nums">{row.earlyMinutes ?? '—'}</td>
                            <td className="px-2 py-2">
                              <span className={`rounded border px-2 py-0.5 text-xs ${STATUS_STYLE[row.status] || ''}`}>{statusLabel(row.status)}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </>
      )}

      {tab === 'punches' && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('إضافة بصمة يدوية', 'Add a manual punch')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('الرقم (AC No.)', 'Employee no.')}</span>
                  <Input value={punchForm.acNo} onChange={(event) => setPunchForm({ ...punchForm, acNo: event.target.value })} dir="ltr" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('التاريخ', 'Date')}</span>
                  <Input type="date" value={punchForm.date} onChange={(event) => setPunchForm({ ...punchForm, date: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('الوقت', 'Time')}</span>
                  <Input type="time" value={punchForm.time} onChange={(event) => setPunchForm({ ...punchForm, time: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('النوع', 'Direction')}</span>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={punchForm.kind}
                    onChange={(event) => setPunchForm({ ...punchForm, kind: event.target.value })}
                  >
                    <option value="in">{t('دخول', 'Check-in')}</option>
                    <option value="out">{t('خروج', 'Check-out')}</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('السبب (مطلوب)', 'Reason (required)')}</span>
                  <Input value={punchForm.note} onChange={(event) => setPunchForm({ ...punchForm, note: event.target.value })} />
                </label>
              </div>
              <Button type="button" onClick={addPunch} disabled={busy || punchForm.note.trim().length < 3}>
                {t('إضافة البصمة', 'Add punch')}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('سجل البصمات', 'Punch log')}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="px-2 py-2 text-start font-medium">{t('الوقت', 'Time')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('الرقم', 'No.')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('الاسم', 'Name')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('المصدر', 'Source')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('ملاحظة', 'Note')}</th>
                      <th className="px-2 py-2 text-start font-medium">{t('إجراء', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {punchRows.map((punch) => (
                      <tr key={punch.id} className="border-b border-border/60">
                        <td className="px-2 py-2 tabular-nums" dir="ltr">
                          {String(punch.punchTime).replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="px-2 py-2 tabular-nums">{punch.acNo}</td>
                        <td className="px-2 py-2">{punch.name || '—'}</td>
                        <td className="px-2 py-2">
                          <Badge variant={punch.source === 'manual' ? 'outline' : 'secondary'}>
                            {punch.source === 'manual' ? t('يدوي', 'Manual') : t('جهاز', 'Device')}
                          </Badge>
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">{punch.note || '—'}</td>
                        <td className="px-2 py-2">
                          {punch.source === 'manual' && (
                            <Button type="button" size="sm" variant="ghost" onClick={() => deletePunch(punch.id)} disabled={busy}>
                              {t('حذف', 'Delete')}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {tab === 'overrides' && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('تجاوز يوم لموظف', 'Daily override')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('الرقم (AC No.)', 'Employee no.')}</span>
                  <Input value={overrideForm.acNo} onChange={(event) => setOverrideForm({ ...overrideForm, acNo: event.target.value })} dir="ltr" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('التاريخ', 'Date')}</span>
                  <Input type="date" value={overrideForm.date} onChange={(event) => setOverrideForm({ ...overrideForm, date: event.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('الحالة', 'Status')}</span>
                  <select
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={overrideForm.status}
                    onChange={(event) => setOverrideForm({ ...overrideForm, status: event.target.value })}
                  >
                    <option value="leave">{t('إجازة معتمدة', 'Approved leave')}</option>
                    <option value="excused">{t('غياب بعذر', 'Excused absence')}</option>
                    <option value="holiday">{t('عطلة', 'Holiday')}</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">{t('ملاحظة (مطلوبة)', 'Note (required)')}</span>
                  <Input value={overrideForm.note} onChange={(event) => setOverrideForm({ ...overrideForm, note: event.target.value })} />
                </label>
              </div>
              <Button type="button" onClick={addOverride} disabled={busy || overrideForm.note.trim().length < 3}>
                {t('حفظ التجاوز', 'Save override')}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('التجاوزات المسجلة', 'Recorded overrides')}</CardTitle>
            </CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="px-2 py-2 text-start font-medium">{t('التاريخ', 'Date')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('الرقم', 'No.')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('الاسم', 'Name')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('الحالة', 'Status')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('ملاحظة', 'Note')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('إجراء', 'Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {overrideRows.map((row) => (
                    <tr key={row.id} className="border-b border-border/60">
                      <td className="px-2 py-2 tabular-nums">{row.date}</td>
                      <td className="px-2 py-2 tabular-nums">{row.acNo}</td>
                      <td className="px-2 py-2">{row.name || '—'}</td>
                      <td className="px-2 py-2">{statusLabel(row.status)}</td>
                      <td className="px-2 py-2 text-muted-foreground">{row.note}</td>
                      <td className="px-2 py-2">
                        <Button type="button" size="sm" variant="ghost" onClick={() => deleteOverride(row.id)} disabled={busy}>
                          {t('حذف', 'Delete')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}

      {tab === 'employees' && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                {directory?.device?.connected ? <Wifi className="size-4 text-emerald-600" /> : <WifiOff className="size-4 text-destructive" />}
                {t('مستخدمو الجهاز', 'Device users')}
                <Badge variant="outline">{t('قراءة فقط', 'Read-only')}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 overflow-x-auto">
              {directory?.device?.error && <p className="text-sm text-destructive">{directory.device.error}</p>}
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 text-start">{t('رقم البصمة', 'AC No')}</th>
                    <th className="py-2 text-start">{t('UID', 'UID')}</th>
                    <th className="py-2 text-start">{t('اسم الجهاز', 'Device name')}</th>
                    <th className="py-2 text-start">{t('الدور', 'Role')}</th>
                    <th className="py-2 text-start">{t('الموظف المرتبط', 'Linked employee')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(directory?.device?.users || []).map((user: Row) => (
                    <tr key={user.acNo} className="border-b border-border/60">
                      <td className="py-2 font-mono tabular-nums">{user.acNo}</td>
                      <td className="py-2 font-mono tabular-nums">{user.uid}</td>
                      <td className="py-2" title={user.nameAr ? user.name : undefined}>{user.nameAr || user.name || '—'}</td>
                      <td className="py-2">{user.role === 14 ? t('مدير', 'Admin') : t('مستخدم', 'User')}</td>
                      <td className="py-2">
                        {user.localName ? <Badge variant="secondary">{user.localName}</Badge> : <span className="text-muted-foreground">{t('غير مرتبط', 'Unlinked')}</span>}
                      </td>
                    </tr>
                  ))}
                  {!(directory?.device?.users || []).length && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-muted-foreground">
                        {directory?.device?.connected ? t('لا يوجد مستخدمون على الجهاز.', 'No users on the device.') : t('الجهاز غير متصل؛ اعرض الروابط المحلية أدناه.', 'Device offline; local links are listed below.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t('ربط الموظفين بأرقام البصمة', 'Link employees to badge numbers')}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <p className="mb-3 text-xs text-muted-foreground">
                {t('الربط يُحفظ محلياً فقط؛ لا يغير الجهاز ولا أسماءه.', 'The link is stored locally only; the device and its names stay unchanged.')}
              </p>
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 text-start">{t('الموظف', 'Employee')}</th>
                    <th className="py-2 text-start">{t('القسم', 'Department')}</th>
                    <th className="py-2 text-start">{t('رقم البصمة المرتبط', 'Linked badge')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(directory?.employees || []).map((employee: Row) => (
                    <tr key={employee.id} className="border-b border-border/60">
                      <td className="py-2">{employee.name}</td>
                      <td className="py-2">{employee.department || '—'}</td>
                      <td className="py-2">
                        <select
                          className="h-9 min-w-44 rounded-md border border-input bg-background px-2 text-sm"
                          value={employee.zktecoId || ''}
                          onChange={(event) => mapEmployee(employee.id, event.target.value)}
                          disabled={busy}
                        >
                          <option value="">{t('— غير مرتبط —', '— unlinked —')}</option>
                          {(directory?.device?.users || []).map((user: Row) => (
                            <option key={user.acNo} value={user.acNo}>
                              {user.acNo} — {user.name || t('بدون اسم', 'no name')}
                            </option>
                          ))}
                          {employee.zktecoId && !(directory?.device?.users || []).some((user: Row) => user.acNo === employee.zktecoId) && (
                            <option value={employee.zktecoId}>{employee.zktecoId}</option>
                          )}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}

      {tab === 'settings' && settingsForm && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" /> {t('إعدادات الاتصال والقواعد', 'Connection and rules')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {t(
                'الاتصال بالجهاز عبر الشبكة المحلية للقراءة فقط. لا يوجد أي أمر كتابة، ولا تُرسل أسماء أو بصمات إلى الجهاز.',
                'The terminal is reached over the local network for reading only. No write command exists, and no names or biometrics are pushed to it.',
              )}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('عنوان IP', 'Device IP')}</span>
                <Input dir="ltr" value={settingsForm.ip} onChange={(event) => setSettingsForm({ ...settingsForm, ip: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('المنفذ', 'Port')}</span>
                <Input type="number" dir="ltr" value={settingsForm.port} onChange={(event) => setSettingsForm({ ...settingsForm, port: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('مفتاح الاتصال', 'Comm key')}</span>
                <Input type="number" dir="ltr" value={settingsForm.commKey} onChange={(event) => setSettingsForm({ ...settingsForm, commKey: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('مهلة الاتصال (مللي)', 'Timeout (ms)')}</span>
                <Input type="number" dir="ltr" value={settingsForm.timeoutMs} onChange={(event) => setSettingsForm({ ...settingsForm, timeoutMs: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('تصفية التكرار (دقائق)', 'Duplicate filter (min)')}</span>
                <Input
                  type="number"
                  dir="ltr"
                  value={settingsForm.duplicateMinutes}
                  onChange={(event) => setSettingsForm({ ...settingsForm, duplicateMinutes: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('مزامنة تلقائية (أوقات مفصولة بفاصلة)', 'Auto sync (comma separated)')}</span>
                <Input
                  dir="ltr"
                  value={settingsForm.autoSyncTimes}
                  onChange={(event) => setSettingsForm({ ...settingsForm, autoSyncTimes: event.target.value })}
                  placeholder="10:30, 18:30"
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('بداية الوردية', 'Shift start')}</span>
                <Input type="time" value={settingsForm.defaultShiftStart} onChange={(event) => setSettingsForm({ ...settingsForm, defaultShiftStart: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('نهاية الوردية', 'Shift end')}</span>
                <Input type="time" value={settingsForm.defaultShiftEnd} onChange={(event) => setSettingsForm({ ...settingsForm, defaultShiftEnd: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('سماح التأخير (دقائق)', 'Grace (min)')}</span>
                <Input
                  type="number"
                  dir="ltr"
                  value={settingsForm.defaultGraceMinutes}
                  onChange={(event) => setSettingsForm({ ...settingsForm, defaultGraceMinutes: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t('سماح الانصراف المبكر (دقائق)', 'Early tolerance (min)')}</span>
                <Input
                  type="number"
                  dir="ltr"
                  value={settingsForm.defaultEarlyToleranceMinutes}
                  onChange={(event) => setSettingsForm({ ...settingsForm, defaultEarlyToleranceMinutes: event.target.value })}
                />
              </label>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t('أيام نهاية الأسبوع', 'Weekend days')}</p>
              <div className="flex flex-wrap gap-3">
                {WEEKDAYS.map((day) => (
                  <label key={day.value} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={(settingsForm.defaultWeekendDays || []).includes(day.value)}
                      onChange={(event) => {
                        const current = new Set<number>(settingsForm.defaultWeekendDays || []);
                        if (event.target.checked) current.add(day.value);
                        else current.delete(day.value);
                        setSettingsForm({ ...settingsForm, defaultWeekendDays: [...current].sort((a: number, b: number) => a - b) });
                      }}
                    />
                    {t(day.ar, day.en)}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={saveSettings} disabled={busy}>
                {t('حفظ الإعدادات', 'Save settings')}
              </Button>
              <Button type="button" variant="outline" onClick={downloadBackup} disabled={busy}>
                <Download className="size-4" /> {t('نسخة احتياطية لقاعدة البيانات', 'Backup database')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
