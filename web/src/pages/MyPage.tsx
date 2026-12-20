import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Clock3, Scale, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { type Translator } from '../i18n';

type Row = Record<string, any>;

const STATUS: Record<string, { ar: string; tone: 'outline' | 'secondary' | 'destructive' }> = {
  recorded: { ar: 'مسجلة', tone: 'outline' },
  investigating: { ar: 'قيد التحقيق', tone: 'secondary' },
  decided: { ar: 'معتمدة', tone: 'secondary' },
  objected: { ar: 'معترض عليها', tone: 'secondary' },
  cancelled: { ar: 'ملغاة', tone: 'destructive' },
};

/** Employee self-service: only the signed-in employee's own records are shown. */
export function MyPage({
  data, user, api, post, refresh, t, lang,
}: {
  data: Row;
  user: Row;
  api: (path: string, options?: RequestInit) => Promise<any>;
  post: (path: string, body?: Row) => Promise<any>;
  refresh: () => Promise<any>;
  t: Translator;
  lang: string;
}) {
  const me = (data.employees || [])[0] || {};
  const attendance = [...(data.attendance || [])].sort((a: Row, b: Row) => String(b.workDate).localeCompare(String(a.workDate))).slice(0, 14);
  const leave = [...(data.leave || [])].sort((a: Row, b: Row) => String(b.startDate).localeCompare(String(a.startDate)));
  const [events, setEvents] = useState<Row[]>([]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState<Row>({ type: 'annual', startDate: '', endDate: '', reason: '' });
  const [objectionFor, setObjectionFor] = useState<Row | null>(null);
  const [objectionText, setObjectionText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadViolations = useCallback(async () => {
    try {
      const result = await api('/api/violations');
      setEvents(Array.isArray(result?.events) ? result.events : []);
    } catch {
      setEvents([]);
    }
  }, [api]);

  useEffect(() => { loadViolations(); }, [loadViolations]);

  const submitLeave = async () => {
    setBusy(true);
    try {
      await post('/api/leave', leaveForm);
      setLeaveOpen(false);
      setLeaveForm({ type: 'annual', startDate: '', endDate: '', reason: '' });
      await refresh();
      setMessage(t('leave-request-submitted'));
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  const submitObjection = async () => {
    if (!objectionFor) return;
    setBusy(true);
    try {
      await post(`/api/violations/${objectionFor.id}/object`, { reason: objectionText });
      setObjectionFor(null);
      setObjectionText('');
      await loadViolations();
      setMessage(t('objection-submitted'));
    } catch (error: any) {
      setMessage(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('my-space')}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p className="font-medium text-foreground">{lang === 'ar' ? me.nameAr || me.nameEn : me.nameEn || me.nameAr}</p>
          <p className="mt-1 text-xs">{user.email}</p>
        </CardContent>
      </Card>

      {message && (
        <div className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">{message}</div>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><Clock3 className="size-4" />{t('my-attendance')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {attendance.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('date-3')}</TableHead>
                    <TableHead>{t('status')}</TableHead>
                    <TableHead>{t('late-minutes')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attendance.map((record: Row) => (
                    <TableRow key={record.id}>
                      <TableCell className="whitespace-nowrap text-xs" dir="ltr">{record.workDate}</TableCell>
                      <TableCell className="text-xs">{record.status}</TableCell>
                      <TableCell className="text-xs tabular-nums">{record.lateMinutes ?? 0}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">{t('no-attendance-records')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="size-4" />{t('my-leave')}</CardTitle>
          <Button size="sm" onClick={() => setLeaveOpen(true)}><Send />{t('request-leave')}</Button>
        </CardHeader>
        <CardContent className="p-0">
          {leave.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('leave-type')}</TableHead>
                    <TableHead>{t('from-date')}</TableHead>
                    <TableHead>{t('to-date')}</TableHead>
                    <TableHead>{t('status')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leave.map((record: Row) => (
                    <TableRow key={record.id}>
                      <TableCell className="text-xs">{record.type}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs" dir="ltr">{record.startDate}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs" dir="ltr">{record.endDate}</TableCell>
                      <TableCell><Badge variant="outline">{record.status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">{t('no-leave-requests')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><Scale className="size-4" />{t('my-violations')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {events.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('date-3')}</TableHead>
                    <TableHead>{t('violation')}</TableHead>
                    <TableHead>{t('penalty')}</TableHead>
                    <TableHead>{t('status')}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((event: Row) => (
                    <TableRow key={event.id}>
                      <TableCell className="whitespace-nowrap text-xs" dir="ltr">{event.occurredAt}</TableCell>
                      <TableCell className="max-w-[22rem] text-xs"><span className="line-clamp-2">{event.textAr}</span></TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{event.penalty}</TableCell>
                      <TableCell><Badge variant={STATUS[event.status]?.tone || 'outline'}>{STATUS[event.status]?.ar || event.status}</Badge></TableCell>
                      <TableCell>
                        {event.status === 'decided' && (
                          <Button size="sm" variant="outline" onClick={() => { setObjectionFor(event); setObjectionText(''); }}>
                            {t('object-to-violation')}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">{t('no-violations-recorded')}</p>
          )}
        </CardContent>
      </Card>

      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('request-leave')}</DialogTitle>
            <DialogDescription>{t('leave-request-submitted')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field>
              <FieldLabel>{t('leave-type')}</FieldLabel>
              <Select value={leaveForm.type} onValueChange={value => setLeaveForm({ ...leaveForm, type: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="annual">{t('annual-leave-2')}</SelectItem>
                  <SelectItem value="sick">{t('sick-leave-2')}</SelectItem>
                  <SelectItem value="other">{t('other-review-required')}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t('from-date')}</FieldLabel>
              <Input type="date" value={leaveForm.startDate} onChange={event => setLeaveForm({ ...leaveForm, startDate: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel>{t('to-date')}</FieldLabel>
              <Input type="date" value={leaveForm.endDate} onChange={event => setLeaveForm({ ...leaveForm, endDate: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel>{t('notes')}</FieldLabel>
              <Input value={leaveForm.reason} onChange={event => setLeaveForm({ ...leaveForm, reason: event.target.value })} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>{t('cancel')}</Button>
            <Button disabled={busy || !leaveForm.startDate || !leaveForm.endDate} onClick={submitLeave}>{t('confirm-action')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!objectionFor} onOpenChange={open => { if (!open) setObjectionFor(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('object-to-violation')}</DialogTitle>
            <DialogDescription>{objectionFor?.textAr}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>{t('objection-reason')}</FieldLabel>
            <Input value={objectionText} onChange={event => setObjectionText(event.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setObjectionFor(null)}>{t('cancel')}</Button>
            <Button disabled={busy || !objectionText.trim()} onClick={submitObjection}>{t('confirm-action')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
