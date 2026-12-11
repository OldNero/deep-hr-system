import {type Translator} from '../i18n';
import { useEffect, useState } from 'react';
import { Download, FileText, Mail, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type Row = Record<string, any>;

export function PayslipsPanel({
  payrollId,
  employeeId,
  payrollStatus,
  api,
  post,
  t,
  money,
  fmtDate,
  canIssue,
}: {
  payrollId?: string;
  employeeId?: string;
  payrollStatus?: string;
  api: (path: string) => Promise<any>;
  post: (path: string, body?: Row) => Promise<any>;
  t: Translator;
  money: (value: any) => string;
  fmtDate: (value: any) => string;
  canIssue?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyAll, setBusyAll] = useState(false);
  const [voiding, setVoiding] = useState<{ row: Row; reason: string } | null>(null);

  const load = async () => {
    try {
      const result = payrollId
        ? await api(`/api/payroll/${payrollId}/payslips`)
        : await api(`/api/payslips?employeeId=${encodeURIComponent(employeeId || '')}`);
      setRows(Array.isArray(result) ? result : result?.data || []);
      setError('');
    } catch (err: any) {
      setError(err?.message || t('could-not-load-payslips'));
    }
  };

  useEffect(() => {
    void load();
  }, [payrollId, employeeId]);

  const issue = async () => {
    if (!payrollId) return;
    setBusy(true);
    setError('');
    try {
      await post(`/api/payroll/${payrollId}/payslips/issue`);
      await load();
    } catch (err: any) {
      setError(err?.message || t('could-not-issue-payslips'));
    } finally {
      setBusy(false);
    }
  };

  const voidPayslip = async (row: Row) => {
    setVoiding({ row, reason: '' });
  };

  const confirmVoid = async () => {
    if (!voiding) return;
    const reason = voiding.reason.trim();
    if (reason.length < 5) return;
    setBusy(true);
    try {
      await post(`/api/payslips/${voiding.row.id}/void`, { reason });
      setVoiding(null);
      await load();
    } catch (err: any) {
      setError(err?.message || t('could-not-void-payslip'));
    } finally {
      setBusy(false);
    }
  };

  const emailAll = async () => {
    if (!payrollId) return;
    setBusyAll(true); setError(''); setNotice('');
    try {
      const result = await post(`/api/payroll/${payrollId}/payslips/email`);
      setNotice(t(`تم إرسال ${result.sent} قسيمة${result.failed ? ` وفشل ${result.failed}` : ''}${result.skipped ? ` وتخطي ${result.skipped} بلا بريد` : ''}.`, `Sent ${result.sent} payslip(s)${result.failed ? `, ${result.failed} failed` : ''}${result.skipped ? `, ${result.skipped} skipped without email` : ''}.`));
      await load();
    } catch (err: any) {
      setError(err?.message || t('could-not-email-payslips'));
    } finally { setBusyAll(false); }
  };

  const emailOne = async (row: Row) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await post(`/api/payslips/${row.id}/email`);
      setNotice(t('payslip-emailed'));
      await load();
    } catch (err: any) {
      setError(err?.message || t('could-not-email-payslip'));
    } finally { setBusy(false); }
  };

  const canIssueNow = Boolean(canIssue && payrollId && rows.length === 0 && ['locked', 'settled'].includes(String(payrollStatus || '')));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileText className="size-4" />
          {t('payslips')}
          <Badge variant="secondary">{rows.length}</Badge>
        </CardTitle>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon-sm" onClick={() => void load()} aria-label={t('refresh')} disabled={busy}>
            <RefreshCw />
          </Button>
          {Boolean(payrollId && rows.length) && (
            <Button variant="outline" size="sm" onClick={() => void emailAll()} disabled={busy || busyAll}>
              <Mail />
              {t('email')}
            </Button>
          )}
          {Boolean(payrollId && rows.length) && (
            <Button asChild variant="outline" size="sm">
              <a href={`/api/payroll/${payrollId}/payslips/zip`} aria-label={t('download-all-payslips-zip')}>
                <Download />
                {t('zip')}
              </a>
            </Button>
          )}
          {canIssueNow && (
            <Button size="sm" onClick={() => void issue()} disabled={busy}>
              {t('issue-payslips')}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {!rows.length ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            {payrollId && !['locked', 'settled'].includes(String(payrollStatus || ''))
              ? t('lock-the-payroll-first-then-issue-payslips')
              : t('no-payslips-yet')}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('period')}</TableHead>
                  {!employeeId && <TableHead>{t('employee')}</TableHead>}
                  <TableHead>{t('net')}</TableHead>
                  <TableHead>{t('issued')}</TableHead>
                  <TableHead>{t('status')}</TableHead>
                  <TableHead className="w-24">{t('download')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell dir="ltr" className="font-medium">{row.period}</TableCell>
                    {!employeeId && (
                      <TableCell>
                        <span className="block font-medium">{row.employee?.nameAr || row.employee?.nameEn}</span>
                        <span className="block text-xs text-muted-foreground" dir="ltr">{row.employee?.iqamaNumber}</span>
                      </TableCell>
                    )}
                    <TableCell className="font-semibold">{money(row.amounts?.netHalala ?? row.netHalala)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fmtDate(row.issuedAt)}</TableCell>
                    <TableCell>
                      {row.status === 'voided' ? (
                        <div className="space-y-1">
                          <Badge variant="destructive">{t('voided')}</Badge>
                          {row.voidReason && <p className="max-w-40 text-[11px] text-muted-foreground">{row.voidReason}</p>}
                        </div>
                      ) : (
                        <Badge variant="outline">{t('issued-3')}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button asChild variant="ghost" size="icon-sm">
                          <a href={`/api/payslips/${row.id}/pdf`} target="_blank" rel="noreferrer" aria-label={t('download-pdf-2')}>
                            <Download />
                          </a>
                        </Button>
                        {row.status === 'issued' && (
                          <Button variant="ghost" size="icon-sm" onClick={() => void emailOne(row)} disabled={busy} aria-label={t('email-payslip')}>
                            <Mail />
                          </Button>
                        )}
                        {row.status === 'issued' && !employeeId && (
                          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void voidPayslip(row)} disabled={busy}>
                            {t('void')}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      <Dialog open={Boolean(voiding)} onOpenChange={open => { if (!open) setVoiding(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('void')}</DialogTitle>
            <DialogDescription>{t('reason-for-voiding-this-payslip')}</DialogDescription>
          </DialogHeader>
          <Input
            value={voiding?.reason || ''}
            onChange={event => setVoiding(current => (current ? { ...current, reason: event.target.value } : current))}
            placeholder={t('reason-for-voiding-this-payslip')}
            aria-label={t('reason-for-voiding-this-payslip')}
          />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setVoiding(null)} disabled={busy}>
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void confirmVoid()}
              disabled={busy || (voiding?.reason.trim().length || 0) < 5}
            >
              {t('void')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
