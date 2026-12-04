import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Paperclip, Save, X } from 'lucide-react';
import { Alert, AlertDescription } from './components/ui/alert';
import { Button } from './components/ui/button';
import { Dialog, DialogContent } from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Textarea } from './components/ui/textarea';

type Row = Record<string, any>;
type T = (ar: string, en: string) => string;
type Api = (path: string, options?: RequestInit) => Promise<any>;

type Props = {
  record?: Row | null;
  initialEmployeeId?: string;
  initialWorkDate?: string;
  employees: Row[];
  shifts: Row[];
  lang: 'ar' | 'en';
  t: T;
  api: Api;
  canClear?: boolean;
  onClose: () => void;
  onSaved: (message?: string) => void;
};

type Outcome = 'present' | 'absent' | 'excused';

const displayName = (employee: Row) => String(employee?.nameAr || employee?.nameEn || employee?.name || '').trim();

function outcomeOf(record: Row | null | undefined): Outcome {
  const status = String(record?.status || '');
  if (status === 'excused') return 'excused';
  if (['absent', 'unpaid', 'leave_conflict'].includes(status)) return 'absent';
  return 'present';
}

async function readBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export function AttendanceEditor({ record, initialEmployeeId, initialWorkDate, employees, shifts, lang, t, api, canClear = false, onClose, onSaved }: Props) {
  const existing = record && record.id ? record : null;
  const [employeeId, setEmployeeId] = useState(String(existing?.employeeId || initialEmployeeId || ''));
  const [workDate, setWorkDate] = useState(String(existing?.workDate || initialWorkDate || new Date().toISOString().slice(0, 10)));
  const [shiftId, setShiftId] = useState(String(existing?.shiftId || ''));
  const [outcome, setOutcome] = useState<Outcome>(outcomeOf(existing));
  const [late, setLate] = useState(String(existing?.manualLateMinutes ?? existing?.policyLateMinutes ?? ''));
  const [notes, setNotes] = useState(String(existing?.reason || ''));
  const [whatsappRef, setWhatsappRef] = useState(String(existing?.whatsappReference || ''));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const sortedEmployees = useMemo(() => [...employees].sort((a, b) => displayName(a).localeCompare(displayName(b), 'ar')), [employees]);
  const shift = shifts.find(item => item.id === shiftId) || null;
  const whatsapp = String(shift?.attendanceMethod || existing?.scheduleSnapshot?.attendanceMethod || existing?.attendanceMethod || '') === 'whatsapp';

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const submit = async () => {
    if (busy) return;
    setError('');
    if (!employeeId) { setError(t('اختر الموظف','Choose the employee')); return; }
    if (!workDate) { setError(t('أدخل التاريخ','Enter the date')); return; }
    if (!shiftId) { setError(t('اختر الوردية','Choose the shift')); return; }
    if (outcome === 'excused' && !file && !existing?.medicalReportFileId) { setError(t('أرفق تقرير صحتي بصيغة PDF','Attach the Sehaty report as a PDF')); return; }
    setBusy(true);
    try {
      const payload: Row = {
        employeeId,
        workDate,
        shiftId,
        manualStatus: outcome,
        reason: notes.trim()
      };
      if (outcome === 'present') payload.manualLateMinutes = Math.max(0, Math.min(1440, Math.round(Number(late) || 0)));
      if (whatsapp && whatsappRef.trim()) payload.whatsappReference = whatsappRef.trim();
      if (outcome === 'excused') {
        payload.medicalExcuse = true;
        if (file) {
          if (file.type !== 'application/pdf') throw new Error(t('يجب أن يكون الملف PDF','The file must be a PDF'));
          const content = await readBase64(file);
          const uploaded = await api('/api/files', { method: 'POST', body: JSON.stringify({ name: file.name, mime: 'application/pdf', content, employeeId, classification: 'medical' }) });
          const fileId = uploaded?.id || uploaded?.data?.id;
          if (!fileId) throw new Error(t('تعذّر رفع الملف','Could not upload the file'));
          payload.medicalReportFileId = fileId;
          payload.medicalReportFileName = file.name;
          payload.medicalReportReviewed = true;
          payload.medicalReportProvider = 'sehaty';
          payload.medicalReportDate = workDate;
        }
      }
      if (existing) await api(`/api/attendance/${existing.id}`, { method: 'PUT', body: JSON.stringify({ ...payload, version: existing.version }) });
      else await api('/api/attendance', { method: 'POST', body: JSON.stringify(payload) });
      onSaved();
    } catch (caught: any) {
      setError(String(caught?.message || caught));
      setBusy(false);
    }
  };

  const clearRecord = async () => {
    if (busy || !existing) return;
    setError('');
    setBusy(true);
    try {
      const hasPunches = Boolean(existing.checkIn || existing.checkOut || (Array.isArray(existing.segments) && existing.segments.some((segment: Row) => segment?.checkIn || segment?.checkOut)));
      if (hasPunches) {
        // The day still has real punches: drop the manual correction and let the
        // calculation rebuild the status from the recorded times.
        await api(`/api/attendance/${existing.id}`, { method: 'PUT', body: JSON.stringify({
          employeeId, workDate, shiftId, manualStatus: '', manualLateMinutes: null,
          reason: t('إلغاء التصحيح اليدوي — إعادة الحساب من البصمة','Manual correction cleared — recalculated from the punches'),
          whatsappReference: '', medicalExcuse: false, medicalReportNumber: '', medicalReportProvider: '',
          medicalEvidenceType: '', medicalReportPending: false, medicalReportFileId: null, medicalReportFileName: '',
          version: existing.version
        }) });
        onSaved(t('أُعيد حساب اليوم من البصمة','The day was recalculated from the punches'));
      } else {
        await api('/api/trash', { method: 'POST', body: JSON.stringify({ collection: 'attendance', recordId: existing.id, reason: notes.trim() || t('مسح سجل حضور يدوي','Manual attendance record cleared') }) });
        onSaved(t('تم مسح السجل','The record was cleared'));
      }
    } catch (caught: any) {
      setError(String(caught?.message || caught));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open)=>{if(!open)onClose();}}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100vh-48px)] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{existing ? t('تعديل سجل حضور','Edit attendance') : t('تسجيل حضور','Record attendance')}</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('الموظف والتاريخ والوردية، ثم اختر الحالة. تُسجَّل التصحيحات اليدوية باسمك ووقتها.','Employee, date and shift, then pick the outcome. Manual corrections are recorded with your name and time.')}</p>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label={t('إغلاق','Close')}><X/></Button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{t('الموظف','Employee')}</span>
              <select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={employeeId} onChange={event => setEmployeeId(event.currentTarget.value)}>
                <option value="">{t('اختر...','Choose...')}</option>
                {sortedEmployees.map(employee => <option key={employee.id} value={employee.id}>{displayName(employee)}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{t('التاريخ','Date')}</span>
              <Input type="date" dir="ltr" value={workDate} onChange={event => setWorkDate(event.currentTarget.value)}/>
            </label>
            <label className="grid gap-2 text-sm sm:col-span-2">
              <span className="font-medium">{t('الوردية','Shift')}</span>
              <select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={shiftId} onChange={event => setShiftId(event.currentTarget.value)}>
                <option value="">{t('اختر الوردية','Choose the shift')}</option>
                {shifts.map(item => <option key={item.id} value={item.id}>{lang === 'ar' ? String(item.nameAr || item.nameEn || '') : String(item.nameEn || item.nameAr || '')}</option>)}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-sm font-medium">{t('الحالة','Outcome')}</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t('الحالة','Outcome')}>
              <Button type="button" role="radio" aria-checked={outcome === 'present'} variant={outcome === 'present' ? 'default' : 'outline'} onClick={() => setOutcome('present')}><bdi>{t('حاضر','Present')}</bdi></Button>
              <Button type="button" role="radio" aria-checked={outcome === 'absent'} variant={outcome === 'absent' ? 'destructive' : 'outline'} onClick={() => setOutcome('absent')}><bdi>{t('غياب','Absent')}</bdi></Button>
              <Button type="button" role="radio" aria-checked={outcome === 'excused'} variant={outcome === 'excused' ? 'secondary' : 'outline'} onClick={() => setOutcome('excused')}><bdi>{t('غياب بعذر طبي','Absent — medical excuse')}</bdi></Button>
            </div>
          </div>

          {outcome === 'present' && (
            <label className="grid max-w-xs gap-2 text-sm">
              <span className="font-medium">{t('دقائق التأخير','Minutes late')}</span>
              <Input dir="ltr" inputMode="numeric" value={late} placeholder="0" onChange={event => setLate(event.currentTarget.value.replace(/[^0-9]/g, '').slice(0, 4))}/>
            </label>
          )}

          {outcome === 'excused' && (
            <label className="flex cursor-pointer flex-col gap-2 rounded-lg border border-dashed border-border p-4 text-sm">
              <span className="font-medium">{t('تقرير صحتي (PDF)','Sehaty report (PDF)')}</span>
              <input ref={fileRef} type="file" className="sr-only" accept="application/pdf" onChange={event => setFile(event.currentTarget.files?.[0] || null)}/>
              <span className="inline-flex items-center gap-2 text-primary"><Paperclip className="size-4"/>{t('اختر ملف PDF','Choose a PDF')}</span>
              <span className="text-xs text-muted-foreground">{file ? file.name : t('لم يتم اختيار ملف','No file selected')}</span>
            </label>
          )}

          {outcome === 'excused' && existing?.medicalReportFileId ? (
            <p className="text-sm">
              <a className="font-medium text-primary hover:underline" href={`/api/files/${existing.medicalReportFileId}?inline=1`} target="_blank" rel="noopener">{t('عرض تقرير صحتي المحفوظ (PDF)','View the saved Sehaty report (PDF)')}</a>
              {existing.medicalReportFileName ? <span className="text-xs text-muted-foreground"> · {String(existing.medicalReportFileName)}</span> : null}
            </p>
          ) : null}

          {whatsapp && outcome !== 'excused' && (
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{t('مرجع التسجيل','Entry reference')}</span>
              <Input dir="ltr" value={whatsappRef} onChange={event => setWhatsappRef(event.currentTarget.value.slice(0, 60))}/>
            </label>
          )}

          <label className="grid gap-2 text-sm">
            <span className="font-medium">{t('ملاحظات','Notes')}</span>
            <Textarea rows={3} value={notes} onChange={event => setNotes(event.currentTarget.value.slice(0, 600))} placeholder={t('أي ملاحظة على هذا السجل','Any note about this record')}/>
          </label>

          {error && <Alert variant="destructive"><AlertCircle/><AlertDescription>{error}</AlertDescription></Alert>}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" disabled={busy} onClick={() => { void submit(); }}><Save/>{busy ? t('جارٍ الحفظ…','Saving…') : t('حفظ','Save')}</Button>
          {existing && canClear && (confirmClear ? (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t('مسح هذا السجل؟','Clear this record?')}</span>
              <Button type="button" variant="destructive" disabled={busy} onClick={() => { void clearRecord(); }}>{t('نعم، امسح','Yes, clear')}</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmClear(false)}>{t('لا','No')}</Button>
            </span>
          ) : (
            <Button type="button" variant="outline" className="text-destructive" disabled={busy} onClick={() => setConfirmClear(true)}>{t('مسح السجل','Clear record')}</Button>
          ))}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t('إلغاء','Cancel')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
