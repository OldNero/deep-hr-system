import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Translator } from '@/i18n';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';

type Employee = { id: string; nameAr?: string; nameEn?: string; iqamaNumber?: string };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: Employee[];
  lang: string;
  t: Translator;
  today: string;
};

function firstDayOfMonth(today: string) {
  return `${today.slice(0, 7)}-01`;
}

export function AttendanceExportDialog({ open, onOpenChange, employees, lang, t, today }: Props) {
  const [fromDate, setFromDate] = useState(() => firstDayOfMonth(today));
  const [toDate, setToDate] = useState(today);
  const [everyone, setEveryone] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const name = (employee: Employee) => (lang === 'en' ? employee.nameEn || employee.nameAr : employee.nameAr || employee.nameEn) || '';

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const rows = [...employees].sort((a, b) => name(a).localeCompare(name(b), lang === 'en' ? 'en' : 'ar'));
    if (!needle) return rows;
    return rows.filter(employee => `${name(employee)} ${employee.iqamaNumber || ''}`.toLowerCase().includes(needle));
  }, [employees, search, lang]);

  const toggle = (id: string) => setSelected(previous => (previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]));

  const reset = () => {
    setFromDate(firstDayOfMonth(today));
    setToDate(today);
    setEveryone(true);
    setSelected([]);
    setSearch('');
    setError('');
  };

  const run = async () => {
    setError('');
    if (!fromDate || !toDate || fromDate > toDate) {
      setError(t('export-invalid-period'));
      return;
    }
    if (!everyone && !selected.length) {
      setError(t('export-choose-employees'));
      return;
    }
    setBusy(true);
    try {
      const query = new URLSearchParams({ fromDate, toDate, lang });
      if (!everyone) query.set('ids', selected.join(','));
      const response = await fetch(`/api/attendance/export.xlsx?${query.toString()}`, { credentials: 'same-origin' });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new Error(detail?.message || t('export-failed'));
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `attendance-${fromDate}-${toDate}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onOpenChange(false);
    } catch (failure) {
      setError(String((failure as Error)?.message || t('export-failed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) { onOpenChange(next); if (!next) reset(); } }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('export-attendance-records')}</DialogTitle>
          <DialogDescription>{t('export-attendance-records-description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="export-from">{t('from')}</Label>
              <Input id="export-from" type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="export-to">{t('to')}</Label>
              <Input id="export-to" type="date" value={toDate} onChange={event => setToDate(event.target.value)} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={everyone} onCheckedChange={value => setEveryone(Boolean(value))} />
            {t('export-all-employees')}
          </label>

          {!everyone && (
            <div className="space-y-2">
              <Input value={search} onChange={event => setSearch(event.target.value)} placeholder={t('export-search-employees')} />
              <div className="max-h-56 overflow-y-auto rounded-md border border-border">
                <div className="divide-y divide-border">
                  {visible.map(employee => (
                    <button
                      key={employee.id}
                      type="button"
                      onClick={() => toggle(employee.id)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-muted/50"
                    >
                      <Checkbox checked={selected.includes(employee.id)} tabIndex={-1} className="pointer-events-none" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{name(employee)}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{employee.iqamaNumber || ''}</span>
                    </button>
                  ))}
                  {!visible.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('no-results')}</p>}
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t('selected-count', [selected.length])}</span>
                <div className="flex gap-3">
                  <button type="button" className="font-medium text-foreground hover:underline" onClick={() => setSelected(visible.map(employee => employee.id))}>{t('select-visible')}</button>
                  <button type="button" className="hover:underline" onClick={() => setSelected([])}>{t('clear-selection')}</button>
                </div>
              </div>
            </div>
          )}

          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('cancel')}</Button>
          <Button onClick={run} disabled={busy}>
            {busy ? <Spinner /> : <Download />} {busy ? t('exporting') : t('export-excel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
