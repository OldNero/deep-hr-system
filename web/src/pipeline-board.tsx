import { useMemo, useState } from 'react';
import { Input } from './components/ui/input';
import { Badge } from './components/ui/badge';

type Row = any;

const STAGES = [
  { key: 'applied', labelAr: 'مُقدَّم', labelEn: 'Applied', tone: 'border-t-sky-400/70' },
  { key: 'screening', labelAr: 'فرز أولي', labelEn: 'Screening', tone: 'border-t-indigo-400/70' },
  { key: 'shortlisted', labelAr: 'قائمة مختصرة', labelEn: 'Shortlisted', tone: 'border-t-violet-400/70' },
  { key: 'interview', labelAr: 'مقابلة', labelEn: 'Interview', tone: 'border-t-amber-400/70' },
  { key: 'offer', labelAr: 'عرض عمل', labelEn: 'Offer', tone: 'border-t-emerald-400/70' },
  { key: 'hired', labelAr: 'تم التوظيف', labelEn: 'Hired', tone: 'border-t-emerald-600/80' },
  { key: 'rejected', labelAr: 'مرفوض', labelEn: 'Rejected', tone: 'border-t-rose-400/70' },
  { key: 'withdrawn', labelAr: 'منسحب', labelEn: 'Withdrawn', tone: 'border-t-slate-400/70' },
];

export function PipelineBoard({
  applications,
  candidates,
  vacancies,
  t,
  lang,
  setDialog,
  onMove,
  canEdit = false,
}: {
  applications: Row[];
  candidates: Row[];
  vacancies: Row[];
  t: (ar: string, en: string) => string;
  lang: string;
  setDialog: (dialog: Row) => void;
  onMove: (record: Row, stage: string) => Promise<void> | void;
  canEdit?: boolean;
}) {
  const [vacancyId, setVacancyId] = useState('');
  const [query, setQuery] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const candidateById = useMemo(() => new Map(candidates.map(candidate => [candidate.id, candidate])), [candidates]);
  const vacancyById = useMemo(() => new Map(vacancies.map(vacancy => [vacancy.id, vacancy])), [vacancies]);
  const nameOf = (record: Row, field: 'nameAr' | 'nameEn' | 'titleAr' | 'titleEn') => record?.[field] || record?.[field === 'nameAr' ? 'nameEn' : field === 'nameEn' ? 'nameAr' : field === 'titleAr' ? 'titleEn' : 'titleAr'] || record?.id || '';

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return applications
      .filter(application => application.status !== 'archived')
      .filter(application => !vacancyId || application.vacancyId === vacancyId)
      .filter(application => {
        if (!needle) return true;
        const candidate = candidateById.get(application.candidateId);
        const vacancy = vacancyById.get(application.vacancyId);
        return [candidate && nameOf(candidate, 'nameAr'), candidate && nameOf(candidate, 'nameEn'), vacancy && nameOf(vacancy, 'titleAr'), vacancy && nameOf(vacancy, 'titleEn')]
          .filter(Boolean)
          .some(value => String(value).toLowerCase().includes(needle));
      });
  }, [applications, candidateById, vacancyById, vacancyId, query]);

  const byStage = useMemo(() => {
    const grouped = new Map<string, Row[]>(STAGES.map(stage => [stage.key, []]));
    for (const application of visible) {
      if (!grouped.has(application.stage)) grouped.set(application.stage, []);
      grouped.get(application.stage)!.push(application);
    }
    for (const rows of grouped.values()) rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    return grouped;
  }, [visible]);

  async function commit(record: Row, stage: string) {
    if (!stage || stage === record.stage) return;
    setPendingId(record.id);
    try {
      await onMove(record, stage);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">{t('الوظيفة','Vacancy')}</span>
          <select
            aria-label={t('تصفية حسب الوظيفة','Filter by vacancy')}
            className="h-9 w-60 rounded-md border border-border bg-background px-2 text-sm"
            value={vacancyId}
            onChange={event => setVacancyId(event.target.value)}
          >
            <option value="">{t('كل الوظائف','All vacancies')}</option>
            {vacancies.filter(vacancy => vacancy.status !== 'archived').map(vacancy => (
              <option key={vacancy.id} value={vacancy.id}>{nameOf(vacancy, 'titleAr')}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">{t('بحث','Search')}</span>
          <Input
            className="h-9 w-64"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={t('اسم المرشح أو الوظيفة','Candidate or vacancy')}
            aria-label={t('بحث في الطلبات','Search applications')}
          />
        </label>
        <div className="ms-auto flex flex-wrap items-center gap-5 text-sm text-muted-foreground">
          <span>{t(`${visible.length} طلباً في اللوحة`,`${visible.length} applications on the board`)}</span>
          <span className="hidden items-center gap-1.5 sm:inline-flex"><Badge variant="outline">{t('اسحب البطاقة','Drag a card')}</Badge>{t('كل نقل يُسجَّل في سجل الطلب','Every move is written to the application trail')}</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-max items-start gap-3">
          {STAGES.map(stage => {
            const rows = byStage.get(stage.key) || [];
            const isOver = overStage === stage.key && dragging !== null;
            return (
              <section
                key={stage.key}
                aria-label={lang === 'ar' ? stage.labelAr : stage.labelEn}
                className={`flex w-64 shrink-0 flex-col rounded-xl border border-t-2 border-border bg-muted/30 transition-colors ${stage.tone} ${isOver ? 'bg-primary/5 ring-2 ring-primary/40' : ''}`}
                onDragOver={event => {
                  if (!dragging) return;
                  event.preventDefault();
                  setOverStage(stage.key);
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setOverStage(current => (current === stage.key ? null : current));
                }}
                onDrop={event => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData('text/plain') || dragging;
                  setOverStage(null);
                  const record = applications.find(application => application.id === id);
                  if (record && canEdit) void commit(record, stage.key);
                }}
              >
                <header className="flex items-center justify-between px-3 py-2">
                  <h3 className="text-sm font-semibold">{lang === 'ar' ? stage.labelAr : stage.labelEn}</h3>
                  <span className="rounded-full bg-background px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{rows.length}</span>
                </header>
                <div className="flex min-h-24 flex-col gap-2 px-2 pb-2">
                  {rows.map(application => {
                    const candidate = candidateById.get(application.candidateId);
                    const vacancy = vacancyById.get(application.vacancyId);
                    const pending = pendingId === application.id;
                    return (
                      <article
                        key={application.id}
                        draggable={canEdit && !pending}
                        onDragStart={event => {
                          event.dataTransfer.setData('text/plain', application.id);
                          event.dataTransfer.effectAllowed = 'move';
                          setDragging(application.id);
                        }}
                        onDragEnd={() => {
                          setDragging(null);
                          setOverStage(null);
                        }}
                        className={`group rounded-lg border border-border bg-card p-3 text-sm shadow-sm transition ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''} ${pending ? 'opacity-60' : ''}`}
                      >
                        <button
                          type="button"
                          className="block w-full text-start"
                          onClick={() => setDialog({ kind: 'details', record: { ...application, candidateName: candidate ? nameOf(candidate, 'nameAr') : application.candidateId, vacancyTitle: vacancy ? nameOf(vacancy, 'titleAr') : application.vacancyId } })}
                        >
                          <strong className="block truncate">{candidate ? nameOf(candidate, 'nameAr') : application.candidateId}</strong>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{vacancy ? nameOf(vacancy, 'titleAr') : application.vacancyId}</span>
                        </button>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          {application.score == null ? (
                            <span className="text-xs text-muted-foreground">{t('بدون درجة','No score')}</span>
                          ) : (
                            <Badge variant={application.score >= 70 ? 'default' : 'secondary'} className="tabular-nums">{application.score}/100</Badge>
                          )}
                          {canEdit ? (
                            <select
                              aria-label={t('نقل المرشح إلى مرحلة','Move candidate to stage')}
                              title={t('نقل المرشح إلى مرحلة','Move candidate to stage')}
                              className="h-7 max-w-28 rounded-md border border-border bg-background px-1 text-xs"
                              value={application.stage}
                              disabled={pending}
                              onClick={event => event.stopPropagation()}
                              onChange={event => void commit(application, event.target.value)}
                            >
                              {STAGES.map(option => (
                                <option key={option.key} value={option.key}>{lang === 'ar' ? option.labelAr : option.labelEn}</option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                  {!rows.length && (
                    <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">{t('لا توجد طلبات هنا','No applications here')}</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
