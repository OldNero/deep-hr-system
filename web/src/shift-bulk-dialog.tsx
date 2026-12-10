import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Search, Users } from 'lucide-react';
import { Alert, AlertDescription } from './components/ui/alert';
import { Button } from './components/ui/button';
import { Checkbox } from './components/ui/checkbox';
import { Dialog, DialogContent } from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Select } from './select-control';

type Row = Record<string, any>;
type T = (ar: string, en: string) => string;
type Api = (path: string, options?: RequestInit) => Promise<any>;

type Props = {
  employees: Row[];
  shifts: Row[];
  assignments: Row[];
  t: T;
  api: Api;
  onClose: () => void;
  onDone: (created: number, failed: number) => void;
};

const WEEKDAYS: Array<[number, string, string]> = [
  [0, 'الأحد', 'Sunday'],
  [1, 'الإثنين', 'Monday'],
  [2, 'الثلاثاء', 'Tuesday'],
  [3, 'الأربعاء', 'Wednesday'],
  [4, 'الخميس', 'Thursday'],
  [5, 'الجمعة', 'Friday'],
  [6, 'السبت', 'Saturday'],
];

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function ShiftBulkDialog({ employees, shifts, assignments, t, api, onClose, onDone }: Props) {
  const activeShifts = useMemo(() => shifts.filter((shift) => shift.status !== 'archived'), [shifts]);
  const activeEmployees = useMemo(
    () => employees.filter((employee) => !['archived', 'terminated'].includes(employee.status)),
    [employees],
  );
  const [shiftId, setShiftId] = useState(String(activeShifts[0]?.id || ''));
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');

  const nameOf = (employee: Row) =>
    employee.nameAr || employee.name || employee.nameEn || employee.idNumber || employee.id;

  const people = useMemo(() => {
    const term = query.trim().toLowerCase();
    return activeEmployees.filter((employee) => {
      if (!term) return true;
      return [nameOf(employee), employee.nameEn, employee.idNumber, employee.zktecoId]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [activeEmployees, query]);

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const visibleSelected = people.filter((employee) => selected.has(employee.id)).length;

  const submit = async () => {
    setError('');
    if (!shiftId) { setError(t('اختر الوردية أولاً.','Choose a shift first.')); return; }
    if (!selected.size) { setError(t('اختر موظفاً واحداً على الأقل.','Choose at least one employee.')); return; }
    if (!startDate) { setError(t('حدد تاريخ بداية التكليف.','Set the assignment start date.')); return; }
    if (endDate && endDate < startDate) { setError(t('تاريخ النهاية يجب أن يلي تاريخ البداية.','The end date must follow the start date.')); return; }
    setBusy(true);
    let created = 0;
    let failed = 0;
    let index = 0;
    for (const employee of activeEmployees.filter((person) => selected.has(person.id))) {
      index += 1;
      setProgress(t(`جارٍ التعيين ${index}/${selected.size} — ${nameOf(employee)}`, `Assigning ${index}/${selected.size} — ${nameOf(employee)}`));
      try {
        const existing = assignments.filter(
          (assignment) => assignment.employeeId === employee.id && assignment.status === 'active',
        );
        for (const assignment of existing) {
          await api(`/api/shiftAssignments/${assignment.id}`, {
            method: 'PUT',
            body: JSON.stringify({ version: assignment.version, status: 'archived' }),
          });
        }
        await api('/api/shiftAssignments', {
          method: 'POST',
          body: JSON.stringify({
            employeeId: employee.id,
            shiftId,
            startDate,
            ...(endDate ? { endDate } : {}),
            weekdays: weekdays.length ? weekdays : [0, 1, 2, 3, 4, 5, 6],
            status: 'active',
            source: 'manual',
            changeReason: t('تعيين جماعي للورديات','Bulk shift assignment'),
          }),
        });
        created += 1;
      } catch (issue: any) {
        failed += 1;
        setError((current) => `${current ? `${current}\n` : ''}${nameOf(employee)}: ${issue?.message || t('فشل التعيين','Assignment failed')}`);
      }
    }
    setBusy(false);
    setProgress('');
    if (created) onDone(created, failed);
    else if (!failed) setError(t('لم يتم تعيين أي موظف.','No employee was assigned.'));
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100vh-48px)] gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold">{t('تعيين وردية لعدة موظفين','Assign a shift to several employees')}</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {t(
              'يعيّن الوردية للفترة المحددة. أي تكليف نشط سابق لنفس الموظف يُؤرشف تلقائياً قبل التعيين الجديد.',
              'Assigns the shift for the chosen period. Any earlier active assignment for the same employee is archived automatically before the new one.',
            )}
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{t('الوردية','Shift')}</span>
              <Select value={shiftId} onChange={(event) => setShiftId(event.target.value)}>
                {activeShifts.map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shift.nameAr || shift.nameEn || shift.id}
                    {shift.startTime ? ` (${shift.startTime}–${shift.endTime || '?'})` : ''}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{t('تاريخ بداية التكليف','Assignment start')}</span>
              <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{t('تاريخ النهاية (اتركه فارغاً للمفتوح)','End date (leave empty for open-ended)')}</span>
              <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
            </label>
            <div className="grid gap-2 text-sm">
              <span className="font-medium">{t('أيام تطبيق الوردية','Days this shift applies')}</span>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map(([value, ar, en]) => (
                  <label key={value} className={'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ' + (weekdays.includes(value) ? 'border-primary bg-primary/5' : 'border-border')}>
                    <Checkbox
                      checked={weekdays.includes(value)}
                      onCheckedChange={(checked) => setWeekdays((current) => (
                        checked ? [...new Set([...current, value])].sort() : current.filter((day) => day !== value)
                      ))}
                    />
                    {t(ar, en)}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
              <span className="inline-flex items-center gap-2 text-sm font-medium"><Users className="size-4" />{t('الموظفون','Employees')}</span>
              <span className="text-xs text-muted-foreground">
                {t(`المحددون ${selected.size} من ${activeEmployees.length}`, `${selected.size} of ${activeEmployees.length} selected`)}
              </span>
            </div>
            <div className="relative px-3 pt-2">
              <Search className="pointer-events-none absolute start-5 top-4 size-4 text-muted-foreground" />
              <Input className="ps-8" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('بحث بالاسم أو الهوية','Search name or ID')} />
            </div>
            <div className="flex flex-wrap gap-2 px-3 py-2 text-xs">
              <Button type="button" variant="outline" size="sm" onClick={() => setSelected(new Set(people.map((person) => person.id)))}>
                {t('تحديد الظاهرين', 'Select visible')}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setSelected(new Set())}>
                {t('إلغاء التحديد', 'Clear selection')}
              </Button>
              {visibleSelected > 0 && <span className="self-center text-muted-foreground">{t(`ظاهر محدد: ${visibleSelected}`, `visible selected: ${visibleSelected}`)}</span>}
            </div>
            <div className="max-h-64 overflow-y-auto border-t border-border">
              {people.map((employee) => (
                <label key={employee.id} className="flex cursor-pointer items-center gap-3 border-b border-border/50 px-3 py-2 text-sm last:border-0 hover:bg-muted/30">
                  <Checkbox checked={selected.has(employee.id)} onCheckedChange={() => toggle(employee.id)} />
                  <span className="min-w-0 flex-1 truncate">{nameOf(employee)}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{employee.idNumber || ''}</span>
                </label>
              ))}
              {!people.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('لا يوجد موظفون مطابقون.','No matching employees.')}</p>}
            </div>
          </div>

          {progress && <p className="text-xs text-muted-foreground">{progress}</p>}
          {error && <Alert variant="destructive"><AlertCircle /><AlertDescription className="whitespace-pre-line">{error}</AlertDescription></Alert>}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              'الوردية هنا للدوام البشري فقط؛ لا يُكتب أي شيء إلى جهاز البصمة.',
              'This assignment is for HR scheduling only; nothing is written to the fingerprint terminal.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{t('إلغاء','Cancel')}</Button>
          <Button type="button" onClick={submit} disabled={busy || !selected.size || !shiftId}>
            <CheckCircle2 className="size-4" />
            {busy ? t('جارٍ التعيين…','Assigning…') : t(`تعيين ${selected.size || ''} موظف`, `Assign ${selected.size || ''} employee(s)`)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
