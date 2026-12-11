import React from 'react';
import { Pencil, Plus, RefreshCw, ShieldCheck, Undo2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

type Row = Record<string, any>;

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  approved: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200',
  rejected: 'bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200',
  withdrawn: 'bg-muted text-muted-foreground',
};

function daysText(milli: number) {
  const value = (Number(milli) || 0) / 1000;
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '');
}

function toMilli(text: string) {
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(String(text || '').trim());
  if (!match) return null;
  return Number(match[1]) * 1000 + Number((match[2] || '').padEnd(3, '0'));
}

/**
 * The opening balance is written once from a reviewed file. Anything after that is a
 * request a second administrator has to approve, and approval posts a reversal plus a
 * new opening entry — the leave ledger itself stays append-only.
 */
export function OpeningBalancePanel({
  employeeId, isAdmin, currentUserId, api, post, t, fmtDate, onChanged, onImportOpening,
}: {
  employeeId: string;
  isAdmin: boolean;
  currentUserId?: string;
  api: (path: string, options?: RequestInit) => Promise<any>;
  post: (path: string, body?: Row) => Promise<any>;
  t: (key: string, ...rest: any[]) => string;
  fmtDate: (value?: string) => string;
  onChanged?: () => void | Promise<void>;
  onImportOpening?: () => void;
}) {
  const [state, setState] = React.useState<{ opening: Row | null; requests: Row[] } | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Row | null>(null);
  const [days, setDays] = React.useState('');
  const [asOf, setAsOf] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [deciding, setDeciding] = React.useState<{ row: Row; decision: 'approve' | 'reject' } | null>(null);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [toast, setToast] = React.useState('');

  const load = React.useCallback(async () => {
    const body = await api(`/api/employees/${employeeId}/leave-opening-requests`);
    const payload = body?.data ?? body ?? {};
    setState({ opening: payload.opening || null, requests: Array.isArray(payload.requests) ? payload.requests : [] });
  }, [api, employeeId]);

  React.useEffect(() => {
    setState(null);
    load().catch(() => {});
  }, [load]);

  React.useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!state) return null;

  const pending = state.requests.find((row: Row) => row.status === 'pending');
  const history = state.requests.filter((row: Row) => row.status !== 'pending');

  const openForm = (row: Row | null) => {
    setEditing(row);
    setDays(row ? daysText(row.daysMilli) : state.opening ? daysText(state.opening.daysMilli) : '');
    setAsOf(row?.asOf || state.opening?.asOf || '');
    setReason(row?.reason || '');
    setError('');
    setFormOpen(true);
  };

  const run = async (work: () => Promise<any>, message: string) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await load();
      await onChanged?.();
      setFormOpen(false);
      setDeciding(null);
      setNote('');
      setToast(message);
    } catch (problem: any) {
      setError(problem?.message || String(problem));
    } finally {
      setBusy(false);
    }
  };

  const submitRequest = (event: React.FormEvent) => {
    event.preventDefault();
    const milli = toMilli(days);
    if (milli === null) return setError(t('enter-days-with-up-to-3-decimal-places'));
    if (!asOf) return setError(t('choose-a-date'));
    if (!reason.trim()) return setError(t('reason-is-required'));
    const body = { daysMilli: milli, asOf, reason: reason.trim() };
    run(
      () => (editing
        ? post(`/api/employees/${employeeId}/leave-opening-request-edit`, { ...body, requestId: editing.id })
        : post(`/api/employees/${employeeId}/leave-opening-request`, body)),
      editing ? t('request-edited') : t('correction-requested'),
    );
  };

  const submitDecision = () => {
    if (!deciding) return;
    run(
      () => post(`/api/employees/${employeeId}/leave-opening-request-decide`, {
        requestId: deciding.row.id,
        decision: deciding.decision,
        note: note.trim(),
      }),
      deciding.decision === 'approve' ? t('request-approved') : t('request-rejected'),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t('opening-balance')}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {state.opening
              ? `${daysText(state.opening.daysMilli)} ${t('days')} · ${fmtDate(state.opening.asOf)}`
              : t('no-opening-balance-yet')}
          </p>
        </div>
        {isAdmin && state.opening && (
          <Button type="button" variant="outline" size="sm" onClick={() => openForm(null)} disabled={Boolean(pending) || busy}>
            <Plus /> {t('opening-balance-request')}
          </Button>
        )}
        {isAdmin && !state.opening && onImportOpening && (
          <Button type="button" variant="outline" size="sm" onClick={onImportOpening} disabled={busy}>
            <Plus /> {t('opening-balance')}
          </Button>
        )}
      </div>

      {pending && (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {t('awaiting-approval')}: {daysText(pending.daysMilli)} {t('days')} · {fmtDate(pending.asOf)}
            </p>
            <span className="text-xs text-muted-foreground">
              {t('requested-by')}: {pending.requestedBy === currentUserId ? t('you') : String(pending.requestedBy || '').slice(0, 8)}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{pending.reason}</p>
          {isAdmin && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => { setNote(''); setDeciding({ row: pending, decision: 'approve' }); }}>
                <ShieldCheck /> {t('approve')}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setNote(''); setDeciding({ row: pending, decision: 'reject' }); }}>
                <Undo2 /> {t('reject')}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => openForm(pending)}>
                <Pencil /> {t('edit')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => run(() => post(`/api/employees/${employeeId}/leave-opening-request-withdraw`, { requestId: pending.id }), t('request-withdrawn'))}
              >
                <RefreshCw /> {t('withdraw')}
              </Button>
            </div>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground">
            <Users className="size-3.5" /> {t('opening-balance-corrections')}
          </div>
          <ul className="divide-y divide-border">
            {history.map((row: Row) => (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-2 text-sm">
                <div className="min-w-0">
                  <p>
                    <span className={`me-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[row.status] || STATUS_STYLE.withdrawn}`}>
                      {t(row.status)}
                    </span>
                    {daysText(row.daysMilli)} {t('days')} · {fmtDate(row.asOf)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{row.reason}</p>
                  {row.decisionNote && <p className="mt-0.5 text-xs text-muted-foreground">{t('decision-note')}: {row.decisionNote}</p>}
                </div>
                <span className="text-xs text-muted-foreground">{fmtDate(row.decidedAt || row.requestedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {toast && <p className="rounded-lg border border-emerald-300/60 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">{toast}</p>}
      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</p>}

      <Dialog open={formOpen} onOpenChange={open => { if (!open) setFormOpen(false); }}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={submitRequest} className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">{editing ? t('edit-request') : t('opening-balance-request')}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{t('the-correction-applies-to-the-balance-once-approved')}</p>
            </div>
            <label className="block space-y-1">
              <span className="text-sm">{t('days')}</span>
              <input
                className="h-9 w-full rounded-md border border-border bg-card px-3 text-sm"
                inputMode="decimal"
                value={days}
                onChange={e => setDays(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm">{t('as-of-date')}</span>
              <input
                className="h-9 w-full rounded-md border border-border bg-card px-3 text-sm"
                type="date"
                value={asOf}
                onChange={e => setAsOf(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm">{t('reason')}</span>
              <Textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} required />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>{t('cancel')}</Button>
              <Button type="submit" disabled={busy}>{t('save')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deciding)} onOpenChange={open => { if (!open) setDeciding(null); }}>
        <DialogContent className="sm:max-w-md">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">
                {deciding?.decision === 'approve' ? t('approve-opening-balance-correction') : t('reject-opening-balance-correction')}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {deciding ? `${daysText(deciding.row.daysMilli)} ${t('days')} · ${fmtDate(deciding.row.asOf)}` : ''}
              </p>
            </div>
            <label className="block space-y-1">
              <span className="text-sm">{t('decision-note')}</span>
              <Textarea rows={3} value={note} onChange={e => setNote(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeciding(null)} disabled={busy}>{t('cancel')}</Button>
              <Button type="button" onClick={submitDecision} disabled={busy}>{deciding?.decision === 'approve' ? t('approve') : t('reject')}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
