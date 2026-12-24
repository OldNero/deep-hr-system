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
  objected: { ar: 'معترض عليها', en: 'Objected', tone: 'secondary' },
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
  const [objectionFor, setObjectionFor] = useState<{ event: Row; mode: 'object' | 'uphold-objection' | 'reverse-objection' } | null>(null);
  const [objectionText, setObjectionText] = useState('');
  const [confirmDecideFor, setConfirmDecideFor] = useState<Row | null>(null);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);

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

  useEffect(() => { load().catch(() => setMessage(t('could-not-load-the-violation-history'))); }, [load, t]);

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
        ? t('violation-recorded-and-notified')
        : t('this-violation-is-already-recorded'));
      setOpen(false);
      setNotes('');
      await load();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  const act = async (id: string, action: 'investigate' | 'decide' | 'cancel', extra: Row = {}) => {
    setBusy(true);
    try {
      await api(`/api/violations/${id}/${action}`, { method: 'POST', body: JSON.stringify({ note: '', decidedBy: null, ...extra }) });
      await load();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  const submitObjection = async () => {
    if (!objectionFor) return;
    const { event, mode } = objectionFor;
    setBusy(true);
    try {
      await api(`/api/violations/${event.id}/${mode}`, { method: 'POST', body: JSON.stringify({ reason: objectionText, note: objectionText }) });
      setObjectionFor(null);
      setObjectionText('');
      await load();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  const confirmLateDecision = async () => {
    if (!confirmDecideFor) return;
    setBusy(true);
    try {
      await api(`/api/violations/${confirmDecideFor.id}/decide`, { method: 'POST', body: JSON.stringify({ note: '', decidedBy: null, reviewConfirmed: true }) });
      setConfirmDecideFor(null);
      setReviewConfirmed(false);
      await load();
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-5">
        {[
          [t('this-month'), forDisplay(summary?.count)],
          [t('fine-days'), `${forDisplay(summary?.fineDays)} / ${forDisplay(summary?.fineCapDays ?? 5)}`],
          [t('left-this-month'), forDisplay(summary?.remainingDays)],
          [t('need-investigation'), forDisplay(summary?.requiringInvestigation)],
          [t('fines-deducted'), summary?.deductedHalala ? money(summary.deductedHalala) : '—'],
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
          {t('the-penalty-escalates-on-a-repeat-of-the-same-row-and-resets-180-days-af')}
        </p>
        {isAdmin && (
          <Button size="sm" onClick={() => { setOpen(true); setPreview(null); }}>
            <Plus /> {t('record-a-violation')}
          </Button>
        )}
      </div>

      {message && (
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1">{message}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label={t('dismiss')}><X className="size-3.5" /></button>
        </div>
      )}

      {events.length ? (
        <div className="overflow-hidden rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('date-3')}</TableHead>
                <TableHead>{t('violation')}</TableHead>
                <TableHead>{t('occurrence')}</TableHead>
                <TableHead>{t('penalty')}</TableHead>
                <TableHead>{t('amount')}</TableHead>
                <TableHead>{t('status')}</TableHead>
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
                  <TableCell className="whitespace-nowrap text-xs">
                    <span className="tabular-nums" dir="ltr">{event.amountHalala ? money(event.amountHalala) : '—'}</span>
                    {event.deductionId && (
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {event.deductionStatus === 'draft' ? t('awaiting-investigation-before-deduction') : event.deductionStatus === 'reversed' ? t('deduction-reversed') : t('posts-to-payroll')}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS[event.status]?.tone || 'outline'}>{STATUS[event.status]?.ar || event.status}</Badge>
                    {event.deadline && ['recorded', 'investigating', 'objected'].includes(event.status) && (
                      <span className={`mt-1 block text-[11px] ${event.deadline.expired ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {event.deadline.expired ? t('accountability-window-expired') : `${t('prescription-days-left')}: ${event.deadline.daysRemaining}`}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {isAdmin && (
                      <div className="flex justify-end gap-1">
                        {event.status === 'recorded' && event.requiresInvestigation && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => act(event.id, 'investigate')}>
                            <Search /> {t('investigate')}
                          </Button>
                        )}
                        {['recorded', 'investigating'].includes(event.status) && (
                          <>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => (event.deadline?.expired ? setConfirmDecideFor(event) : act(event.id, 'decide'))}>
                              <BadgeCheck /> {t('decide')}
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(event.id, 'cancel')}>
                              <X /> {t('cancel')}
                            </Button>
                          </>
                        )}
                        {event.status === 'decided' && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => { setObjectionFor({ event, mode: 'object' }); setObjectionText(''); }}>
                            <Scale /> {t('object-to-violation')}
                          </Button>
                        )}
                        {event.status === 'objected' && (
                          <>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setObjectionFor({ event, mode: 'uphold-objection' }); setObjectionText(''); }}>
                              <BadgeCheck /> {t('uphold-penalty')}
                            </Button>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setObjectionFor({ event, mode: 'reverse-objection' }); setObjectionText(''); }}>
                              <Scale /> {t('accept-objection')}
                            </Button>
                          </>
                        )}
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
            <p className="font-medium">{t('no-violations-recorded')}</p>
            <p className="text-sm text-muted-foreground">{t('attendance-violations-are-detected-from-the-attendance-page-the-rest-are')}</p>
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('record-a-violation')}</DialogTitle>
            <DialogDescription>{t('the-occurrence-and-penalty-are-derived-from-the-employee-history-and-the')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t('section')}</FieldLabel>
              <Select value={sectionKey} onValueChange={value => { setSectionKey(value); setRowNo('1'); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {catalog.map(item => <SelectItem key={item.key} value={item.key}>{item.titleAr}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t('row-2')}</FieldLabel>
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
              <FieldLabel>{t('violation-date')}</FieldLabel>
              <Input type="date" value={occurredAt} onChange={event => setOccurredAt(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel>{t('notes')}</FieldLabel>
              <Input value={notes} onChange={event => setNotes(event.target.value)} placeholder={t('optional')} />
            </Field>
          </div>
          {preview && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{t('occurrence')}: <b>{preview.occurrenceLabelAr}</b></span>
                <span>{t('penalty')}: <b>{preview.penalty}</b></span>
                <span>{t('amount')}: <b dir="ltr">{money(preview.amountHalala)}</b></span>
                <span>{t('fine-days')}: <b>{preview.fineDays}</b> / 5</span>
              </div>
              {preview.requiresInvestigation && (
                <p className="mt-2 flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                  <Gavel className="size-3.5" /> {t('the-penalty-exceeds-one-day-of-wage-and-requires-an-investigation-before')}
                </p>
              )}
              {preview.overMonthlyCap && (
                <p className="mt-2 flex items-center gap-1.5 text-destructive">
                  <AlertTriangle className="size-3.5" /> {t('the-five-day-monthly-fine-cap-is-already-used-up')}
                </p>
              )}
              {preview.expired && (
                <p className="mt-2 flex items-center gap-1.5 text-destructive">
                  <AlertTriangle className="size-3.5" /> {t('the-30-day-accountability-window-has-passed')}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('cancel')}</Button>
            <Button disabled={busy || !preview || preview.expired || preview.overMonthlyCap} onClick={record}>
              {t('record-and-notify')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!objectionFor} onOpenChange={open => { if (!open) setObjectionFor(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{objectionFor?.mode === 'object' ? t('object-to-violation') : t('objection-review-note')}</DialogTitle>
            <DialogDescription>{objectionFor?.event.textAr}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>{objectionFor?.mode === 'object' ? t('objection-reason') : t('objection-review-note')}</FieldLabel>
            <Input value={objectionText} onChange={event => setObjectionText(event.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setObjectionFor(null)}>{t('cancel')}</Button>
            <Button disabled={busy || (objectionFor?.mode === 'object' && !objectionText.trim())} onClick={submitObjection}>
              {t('confirm-action')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmDecideFor} onOpenChange={open => { if (!open) { setConfirmDecideFor(null); setReviewConfirmed(false); } }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('decide')}</DialogTitle>
            <DialogDescription>{t('accountability-window-expired')}</DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={reviewConfirmed} onChange={event => setReviewConfirmed(event.target.checked)} />
            <span>{t('confirm-late-decision')}</span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setConfirmDecideFor(null); setReviewConfirmed(false); }}>{t('cancel')}</Button>
            <Button disabled={busy || !reviewConfirmed} onClick={confirmLateDecision}>
              {t('confirm-action')}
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
