import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ScanSearch, BellRing } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Row = Record<string, any>;

/**
 * The attendance page's violation radar: scans the visible payroll period for
 * late arrivals, early departures and unexcused absence, records what the
 * schedule covers, and raises a notification for each new event.
 */
export function AttendanceViolations({
  from, to, t, employeeName, isAdmin, post, refresh,
}: {
  from: string;
  to: string;
  t: (ar: string, en?: string | Record<string, unknown>) => string;
  employeeName: (employeeId: string) => string;
  isAdmin: boolean;
  post: (path: string, body?: any) => Promise<any>;
  refresh: () => void;
}) {
  const [events, setEvents] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/violations?from=${from}&to=${to}`, { credentials: 'same-origin' });
    const body = await response.json();
    setEvents(Array.isArray(body?.events) ? body.events : []);
  }, [from, to]);

  useEffect(() => { load().catch(() => undefined); }, [load]);

  const scan = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const body = await post('/api/violations/detect', { from, to });
      setResult(body);
      setOpen(true);
      await load();
      if (body?.created?.length) refresh();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  const critical = events.filter(event => event.terminated || event.requiresInvestigation);
  const byEmployee = new Map<string, number>();
  for (const event of events) byEmployee.set(event.employeeId, (byEmployee.get(event.employeeId) || 0) + 1);

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <BellRing className="size-4 text-muted-foreground" />
                {t('مخالفات الفترة', 'Period violations')}
              </CardTitle>
              <CardDescription>
                {t('يُفحص التأخر والانصراف المبكر والغياب وفق جدول المخالفات، ويُحسب التكرار من سجل الموظف', 'Late arrival, early departure and absence are mapped to the schedule; repeats come from the employee history')}
              </CardDescription>
            </div>
            {isAdmin && (
              <Button size="sm" onClick={scan} disabled={busy}>
                <ScanSearch /> {busy ? t('جارٍ الفحص', 'Scanning') : t('فحص ورصد المخالفات', 'Scan and record')}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline">{t('مسجلة في الفترة', 'Recorded in period')}: {events.length}</Badge>
            <Badge variant="outline">{t('موظفون', 'Employees')}: {byEmployee.size}</Badge>
            {critical.length > 0 && (
              <Badge variant="destructive">
                {t('تحتاج تحقيقاً أو تنتهي بفصل', 'Investigation or termination')}: {critical.length}
              </Badge>
            )}
          </div>
          {message && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {message}
            </p>
          )}
          {events.length > 0 ? (
            <ul className="divide-y divide-border text-sm">
              {events.slice(0, 6).map(event => (
                <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block truncate">{employeeName(event.employeeId)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{event.textAr}</span>
                  </span>
                  <span className="flex items-center gap-2 text-xs">
                    <span dir="ltr">{event.occurredAt}</span>
                    <Badge variant="outline">{event.occurrenceLabelAr}</Badge>
                    <Badge variant={event.terminated ? 'destructive' : 'secondary'}>{event.penalty}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('لا توجد مخالفات مسجلة في هذه الفترة بعد؛ استخدم زر الفحص لرصدها', 'Nothing recorded in this period yet — use the scan button to detect it')}
            </p>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('نتيجة الفحص', 'Scan result')}</DialogTitle>
            <DialogDescription>
              {t('المخالفات الجديدة تُسجل وتُرسل إشعاراً، والمكررة تُتجاهل', 'New violations are recorded and notified; duplicates are skipped')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <p>{t('مخالفات مرصودة', 'Detected')}: <b>{result?.detected?.length ?? 0}</b></p>
            <p>{t('مخالفات جديدة سُجلت', 'Newly recorded')}: <b>{result?.created?.length ?? 0}</b></p>
            {(result?.created?.length ?? 0) > 0 && (
              <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border p-2 text-xs">
                {result!.created.map((event: Row) => (
                  <li key={event.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{event.textAr}</span>
                    <span className="shrink-0 text-muted-foreground">{event.occurrenceLabelAr} · {event.penalty}</span>
                  </li>
                ))}
              </ul>
            )}
            {(result?.detected?.length ?? 0) > 0 && (result?.created?.length ?? 0) === 0 && (
              <p className="text-xs text-muted-foreground">{t('كل المخالفات المرصودة مسجلة مسبقاً', 'Everything detected was already recorded')}</p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>{t('تم', 'Done')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
