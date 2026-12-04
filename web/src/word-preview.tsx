import { Button } from './components/ui/button';
import { useEffect, useState } from 'react';
import { FileText, RefreshCw, TriangleAlert } from 'lucide-react';
import { renderPdfPages } from './pdf-print';

// On-screen preview: A4 at about 110 dpi is sharp enough and much cheaper than
// the 250 dpi sheets the print dialog gets.
const PREVIEW_SCALE = 1.6;
const DEBOUNCE_MS = 800;

/** The real Word form, rendered from the same PDF the print button uses. */
export function WordPreview({ templateId, employeeId, inputs, lang, enabled, refreshKey = 0 }: {
  templateId: string; employeeId?: string; inputs: Record<string, unknown>;
  lang: 'ar' | 'en'; enabled: boolean; refreshKey?: number;
}) {
  const t = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [images, setImages] = useState<string[]>([]);
  const [state, setState] = useState<'waiting' | 'working' | 'ready' | 'error'>('waiting');
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  const signature = JSON.stringify({ templateId, employeeId: employeeId || '', inputs, refreshKey });

  useEffect(() => {
    if (!enabled) {
      setState('waiting');
      setProblem('');
      return;
    }
    let cancelled = false;
    let controller: AbortController | null = null;
    setState('working');
    setProblem('');
    const timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/templates/${templateId}/word-pdf?preview=1`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ employeeId: employeeId || undefined, inputs }),
          signal: controller.signal
        });
        if (cancelled) return;
        if (!response.ok) {
          // A 5xx from the server hides its reason, so the operator needs to see
          // what the server said rather than an endless "waiting".
          let message = t('تعذر تجهيز المعاينة', 'The preview could not be prepared');
          try {
            const payload = await response.json();
            if (payload?.error) message = String(payload.error);
          } catch { /* the body was not JSON */ }
          setImages([]);
          setProblem(message);
          setState('error');
          return;
        }
        const pages = await renderPdfPages(await response.arrayBuffer(), PREVIEW_SCALE);
        if (cancelled) return;
        setImages(pages);
        setState('ready');
      } catch (error) {
        if (!cancelled && (error as Error).name !== 'AbortError') {
          setProblem((error as Error).message);
          setState('error');
        }
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
    };
    // The signature changes only when the answers or the employee change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, enabled, templateId, attempt]);

  return <section className="space-y-3 rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{t('المعاينة المطابقة للطباعة', 'Preview as printed')}</h3>
      <span className={'word-preview-state is-' + state}>
        {state === 'ready' ? t('محدَّثة', 'Up to date')
          : state === 'working' ? t('جارٍ التحديث…', 'Updating…')
            : state === 'error' ? t('تعذرت المعاينة', 'Preview unavailable')
              : t('بانتظار اكتمال البيانات', 'Waiting for the data')}
      </span>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">{t('هذه هي الورقة التي ستُطبع من ملف Word الأصلي، وتُحدَّث بعد كل تعديل.', 'This is the sheet that prints from the original Word file; it refreshes after every change.')}</p>
    {state === 'error' && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
      <TriangleAlert size={17} />
      <span>{problem || t('تعذر تجهيز المعاينة', 'The preview could not be prepared')}</span>
      <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(value => value + 1)}>
        <RefreshCw size={15} /> {t('إعادة المحاولة', 'Try again')}
      </Button>
    </div>}
    {images.length > 0
      ? <div className={'word-preview-pages' + (state === 'working' ? ' is-working' : '')}>
        {images.map((source, index) => <img key={index} src={source} alt="" />)}
      </div>
      : <div className="word-preview-empty">
        <FileText size={20} />
        <span>{state === 'error'
          ? t('لم تُرسم الورقة. أصلح المشكلة أعلاه ثم أعد المحاولة.', 'The sheet was not drawn. Fix the problem above, then try again.')
          : enabled ? t('جارٍ تجهيز المعاينة…', 'Preparing the preview…') : t('أكمل البيانات المطلوبة أعلاه لتظهر المعاينة.', 'Complete the required data above to see the preview.')}</span>
      </div>}
  </section>;
}
