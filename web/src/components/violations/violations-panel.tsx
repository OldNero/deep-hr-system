import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BadgeCheck, Gavel, Plus, Scale, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Row = Record<string, any>;

const STATUS: Record<string, { ar: string; en: string; tone: 'outline' | 'secondary' | 'destructive' }> = {
  recorded: { ar: 'مسجلة', en: 'Recorded', tone: 'outline' },
  investigating: { ar: 'قيد التحقيق', en: 'Investigating', tone: 'secondary' },
  decided: { ar: 'معتمدة', en: 'Decided', tone: 'secondary' },
  cancelled: { ar: 'ملغاة', en: 'Cancelled', tone: 'destructive' },
};

export function ViolationsTracker({
  employeeId, api, t, money, fmtDate, isAdmin,
}: {
  employeeId: string;
  api: (path: string, options?: RequestInit) => Promise<any>;
  t: (ar: string, en?: string) => string;
  money: (value?: number | null) => string;
  fmtDate: (value?: string) => string;
  isAdmin: boolean;
}) {
  const [events, setEvents] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Row | null>(null);
  const [catalog, setCatalog] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [sectionKey, setSectionKey] = useState('attendance');
  const [rowNo, setRowNo] = useState('1');
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const [preview, setPreview] = useState<Row | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const month = new Date().toISOString().slice(0, 7);
    const [list, totals, rows] = await Promise.all([
      api(`/api/violations?employeeId=${employeeId}`),
      api(`/api/violations/summary?employeeId=${employeeId}&month=${month}`),
      api(`/api/violations/catalog?employeeId=${employeeId}`),
    ]);
    setEvents(Array.isArray(list?.events) ? list.events : []);
    setSummary(totals || null);
    setCatalog(Array.isArray(rows) ? rows : []);
  }, [api, employeeId]);

  useEffect(() => { load().catch(() => setMessage(t('تعذر تحميل سجل المخالفات', 'Could not load the violation history'))); }, [load, t]);

  useEffect(() => {
    if (!open) return;
    api('/api/violations/preview', { method: 'POST', body: JSON.stringify({ employeeId, sectionKey, rowNo: Number(rowNo), occurredAt }) })
      .then(result => setPreview(result))
      .catch(() => setPreview(null));
  }, [api, employeeId, occurredAt, open, rowNo, sectionKey]);

  const section = catalog.find(item => item.key === sectionKey);
  const rows: Row[] = section?.rows || [];

  const record = async () => {
    setBusy(true);
    try {
      const result = await api('/api/violations', {
        method: 'POST',
        body: JSON.stringify({ employeeId, sectionKey, rowNo: Number(rowNo), occurredAt, notes }),
      });
      setMessage(result?.created
        ? t('تم تسجيل المخالفة وإشعارك بها', 'Violation recorded and notified')
        : t('هذه المخالفة مسجلة مسبقاً', 'This violation is already recorded'));
      setOpen(false);
      setNotes('');
      await load();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  const act = async (id: string, action: 'investigate' | 'decide' | 'cancel') => {
    setBusy(true);
    try {
      await api(`/api/violations/${id}/${action}`, { method: 'POST', body: JSON.stringify({ note: '', decidedBy: null }) });
      await load();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-4">
        {[
          [t('المخالفات هذا الشهر', 'This month'), forDisplay(summary?.count)],
          [t('أيام الغرامة', 'Fine days'), `${forDisplay(summary?.fineDays)} / ${forDisplay(summary?.fineCapDays ?? 5)}`],
          [t('المتبقي في الشهر', 'Left this month'), forDisplay(summary?.remainingDays)],
          [t('تحتاج تحقيقاً', 'Need investigation'), forDisplay(summary?.requiringInvestigation)],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardContent className="px-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums" dir="ltr">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t('يتصاعد الجزاء مع تكرار المخالفة نفسها، ويُصفَّر بعد 180 يوماً من الإبلاغ', 'The penalty escalates on a repeat of the same row and resets 180 days after notification')}
        </p>
        {isAdmin && (
          <Button size="sm" onClick={() => { setOpen(true); setPreview(null); }}>
            <Plus /> {t('رصد مخالفة', 'Record a violation')}
          </Button>
        )}
      </div>

      {message && (
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1">{message}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('إغلاق', 'Dismiss')}><X className="size-3.5" /></button>
        </div>
      )}

      {events.length ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('التاريخ', 'Date')}</TableHead>
                <TableHead>{t('المخالفة', 'Violation')}</TableHead>
                <TableHead>{t('التكرار', 'Occurrence')}</TableHead>
                <TableHead>{t('الجزاء', 'Penalty')}</TableHead>
                <TableHead>{t('المبلغ', 'Amount')}</TableHead>
                <TableHead>{t('الحالة', 'Status')}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.map((event: Row) => (
                <TableRow key={event.id}>
                  <TableCell className="whitespace-nowrap text-xs" dir="ltr">{event.occurredAt}</TableCell>
                  <TableCell className="max-w-[26rem] text-xs">
                    <span className="line-clamp-2">{event.textAr}</span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{event.titleAr}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{event.occurrenceLabelAr}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{event.penalty}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs tabular-nums" dir="ltr">{event.amountHalala ? money(event.amountHalala) : '—'}</TableCell>
                  <TableCell><Badge variant={STATUS[event.status]?.tone || 'outline'}>{STATUS[event.status]?.ar || event.status}</Badge></TableCell>
                  <TableCell>
                    {isAdmin && event.status !== 'decided' && event.status !== 'cancelled' && (
                      <div className="flex justify-end gap-1">
                        {event.requiresInvestigation && event.status === 'recorded' && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => act(event.id, 'investigate')}>
                            <Search /> {t('تحقيق', 'Investigate')}
                          </Button>
                        )}
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => act(event.id, 'decide')}>
                          <BadgeCheck /> {t('اعتماد', 'Decide')}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(event.id, 'cancel')}>
                          <X /> {t('إلغاء', 'Cancel')}
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Scale className="size-6 text-muted-foreground" />
            <p className="font-medium">{t('لا توجد مخالفات مسجلة', 'No violations recorded')}</p>
            <p className="text-sm text-muted-foreground">{t('تُرصد مخالفات الحضور تلقائياً من صفحة الحضور، وتُسجل المخالفات الأخرى يدوياً', 'Attendance violations are detected from the attendance page; the rest are recorded here')}</p>
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('رصد مخالفة', 'Record a violation')}</DialogTitle>
            <DialogDescription>{t('يُحسب التكرار والجزاء تلقائياً من سجل الموظف والجدول المعتمد', 'The occurrence and penalty are derived from the employee history and the official schedule')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t('القسم', 'Section')}</FieldLabel>
              <Select value={sectionKey} onValueChange={value => { setSectionKey(value); setRowNo('1'); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {catalog.map(item => <SelectItem key={item.key} value={item.key}>{item.titleAr}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t('البند', 'Row')}</FieldLabel>
              <Select value={rowNo} onValueChange={setRowNo}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent className="max-w-[36rem]">
                  {rows.map(row => (
                    <SelectItem key={row.no} value={String(row.no)}>
                      <span className="line-clamp-1">{row.no}. {row.textAr}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t('تاريخ المخالفة', 'Violation date')}</FieldLabel>
              <Input type="date" value={occurredAt} onChange={event => setOccurredAt(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel>{t('ملاحظات', 'Notes')}</FieldLabel>
              <Input value={notes} onChange={event => setNotes(event.target.value)} placeholder={t('اختياري', 'Optional')} />
            </Field>
          </div>
          {preview && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{t('التكرار', 'Occurrence')}: <b>{preview.occurrenceLabelAr}</b></span>
                <span>{t('الجزاء', 'Penalty')}: <b>{preview.penalty}</b></span>
                <span>{t('المبلغ', 'Amount')}: <b dir="ltr">{money(preview.amountHalala)}</b></span>
                <span>{t('أيام الغرامة', 'Fine days')}: <b>{preview.fineDays}</b> / 5</span>
              </div>
              {preview.requiresInvestigation && (
                <p className="mt-2 flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                  <Gavel className="size-3.5" /> {t('الجزاء يتجاوز أجر يوم، ويستلزم تحقيقاً قبل التوقيع', 'The penalty exceeds one day of wage and requires an investigation before it is imposed')}
                </p>
              )}
              {preview.overMonthlyCap && (
                <p className="mt-2 flex items-center gap-1.5 text-destructive">
                  <AlertTriangle className="size-3.5" /> {t('الحد الشهري للغرامات خمسة أيام، وقد استُنفد', 'The five-day monthly fine cap is already used up')}
                </p>
              )}
              {preview.expired && (
                <p className="mt-2 flex items-center gap-1.5 text-destructive">
                  <AlertTriangle className="size-3.5" /> {t('مضت مدة المساءلة (30 يوماً) على هذه المخالفة', 'The 30-day accountability window has passed')}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('إلغاء', 'Cancel')}</Button>
            <Button disabled={busy || !preview || preview.expired || preview.overMonthlyCap} onClick={record}>
              {t('تسجيل وإشعار', 'Record and notify')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function forDisplay(value: unknown) {
  return value == null ? '—' : String(value);
}
