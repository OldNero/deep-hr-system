import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Paperclip, Save, X } from 'lucide-react';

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
    <div className="modal-overlay">
      <section className="modal att-editor" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>{existing ? t('تعديل سجل حضور','Edit attendance') : t('تسجيل حضور','Record attendance')}</h2>
            <p>{t('الموظف والتاريخ والوردية، ثم اختر الحالة. تُسجَّل التصحيحات اليدوية باسمك ووقتها.','Employee, date and shift, then pick the outcome. Manual corrections are recorded with your name and time.')}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label={t('إغلاق','Close')}><X size={20}/></button>
        </div>

        <div className="modal-body">
          <div className="form-grid">
            <label>
              <span>{t('الموظف','Employee')}</span>
              <select value={employeeId} onChange={event => setEmployeeId(event.currentTarget.value)}>
                <option value="">{t('اختر...','Choose...')}</option>
                {sortedEmployees.map(employee => <option key={employee.id} value={employee.id}>{displayName(employee)}</option>)}
              </select>
            </label>
            <label>
              <span>{t('التاريخ','Date')}</span>
              <input type="date" dir="ltr" value={workDate} onChange={event => setWorkDate(event.currentTarget.value)}/>
            </label>
            <label>
              <span>{t('الوردية','Shift')}</span>
              <select value={shiftId} onChange={event => setShiftId(event.currentTarget.value)}>
                <option value="">{t('اختر الوردية','Choose the shift')}</option>
                {shifts.map(item => <option key={item.id} value={item.id}>{lang === 'ar' ? String(item.nameAr || item.nameEn || '') : String(item.nameEn || item.nameAr || '')}</option>)}
              </select>
            </label>
          </div>

          <span className="att-editor-label">{t('الحالة','Outcome')}</span>
          <div className="att-editor-outcomes" role="radiogroup" aria-label={t('الحالة','Outcome')}>
            <button type="button" role="radio" aria-checked={outcome === 'present'} className={'att-choice' + (outcome === 'present' ? ' is-on' : '')} onClick={() => setOutcome('present')}>
              <bdi>{t('حاضر','Present')}</bdi>
            </button>
            <button type="button" role="radio" aria-checked={outcome === 'absent'} className={'att-choice' + (outcome === 'absent' ? ' is-on' : '')} onClick={() => setOutcome('absent')}>
              <bdi>{t('غياب','Absent')}</bdi>
            </button>
            <button type="button" role="radio" aria-checked={outcome === 'excused'} className={'att-choice' + (outcome === 'excused' ? ' is-on' : '')} onClick={() => setOutcome('excused')}>
              <bdi>{t('غياب بعذر طبي','Absent — medical excuse')}</bdi>
            </button>
          </div>

          {outcome === 'present' && (
            <div className="form-grid">
              <label>
                <span>{t('دقائق التأخير','Minutes late')}</span>
                <input dir="ltr" inputMode="numeric" value={late} placeholder="0" onChange={event => setLate(event.currentTarget.value.replace(/[^0-9]/g, '').slice(0, 4))}/>
              </label>
            </div>
          )}

          {outcome === 'excused' && (
            <div className="form-grid">
              <label className="att-file">
                <span>{t('تقرير صحتي (PDF)','Sehaty report (PDF)')}</span>
                <input ref={fileRef} type="file" accept="application/pdf" onChange={event => setFile(event.currentTarget.files?.[0] || null)}/>
                <span className="att-file-button"><Paperclip size={14}/>{t('اختر ملف PDF','Choose a PDF')}</span>
                <span className="att-file-name">{file ? file.name : t('لم يتم اختيار ملف','No file selected')}</span>
              </label>
            </div>
          )}

          {outcome === 'excused' && existing?.medicalReportFileId ? (
            <p className="att-report-link">
              <a href={`/api/files/${existing.medicalReportFileId}?inline=1`} target="_blank" rel="noopener">{t('عرض تقرير صحتي المحفوظ (PDF)','View the saved Sehaty report (PDF)')}</a>
              {existing.medicalReportFileName ? <span> · {String(existing.medicalReportFileName)}</span> : null}
            </p>
          ) : null}

          {whatsapp && outcome !== 'excused' && (
            <div className="form-grid">
              <label>
                <span>{t('مرجع التسجيل','Entry reference')}</span>
                <input dir="ltr" value={whatsappRef} onChange={event => setWhatsappRef(event.currentTarget.value.slice(0, 60))}/>
              </label>
            </div>
          )}

          <label className="att-editor-notes">
            <span>{t('ملاحظات','Notes')}</span>
            <textarea rows={3} value={notes} onChange={event => setNotes(event.currentTarget.value.slice(0, 600))} placeholder={t('أي ملاحظة على هذا السجل','Any note about this record')}/>
          </label>

          {error && <div className="notice danger" role="alert"><AlertCircle size={16}/><span>{error}</span></div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="button primary" disabled={busy} onClick={() => { void submit(); }}><Save size={16}/>{busy ? t('جارٍ الحفظ…','Saving…') : t('حفظ','Save')}</button>
          {existing && canClear && (confirmClear ? (
            <span className="att-clear-confirm">
              <span>{t('مسح هذا السجل؟','Clear this record?')}</span>
              <button type="button" className="button clear-danger" disabled={busy} onClick={() => { void clearRecord(); }}>{t('نعم، امسح','Yes, clear')}</button>
              <button type="button" className="button" disabled={busy} onClick={() => setConfirmClear(false)}>{t('لا','No')}</button>
            </span>
          ) : (
            <button type="button" className="button clear-danger" disabled={busy} onClick={() => setConfirmClear(true)}>{t('مسح السجل','Clear record')}</button>
          ))}
          <button type="button" className="button" disabled={busy} onClick={onClose}>{t('إلغاء','Cancel')}</button>
        </div>
      </section>
    </div>
  );
}
