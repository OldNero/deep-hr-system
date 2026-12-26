import {createT} from './i18n';
import { Button } from './components/ui/button';
import { Spinner } from './components/ui/spinner';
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
  const t=createT(lang);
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
          let message = t('the-preview-could-not-be-prepared');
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
      <h3 className="text-sm font-semibold">{t('preview-as-printed')}</h3>
      <span className={'word-preview-state is-' + state + ' inline-flex items-center gap-1.5'}>
        {enabled && (state === 'working' || state === 'waiting') && <Spinner className="size-3.5" />}
        {state === 'ready' ? t('up-to-date')
          : state === 'working' ? t('updating')
            : state === 'error' ? t('preview-unavailable')
              : t('waiting-for-the-data')}
      </span>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">{t('this-is-the-sheet-that-prints-from-the-original-word')}</p>
    {state === 'error' && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
      <TriangleAlert size={17} />
      <span>{problem || t('the-preview-could-not-be-prepared')}</span>
      <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(value => value + 1)}>
        <RefreshCw size={15} /> {t('try-again')}
      </Button>
    </div>}
    {images.length > 0
      ? <div className={'word-preview-pages relative' + (state === 'working' ? ' is-working' : '')}>
        {images.map((source, index) => <img key={index} src={source} alt="" />)}
        {state === 'working' && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background/60"><Spinner className="size-7 text-primary" /></div>}
      </div>
      : <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        {enabled && (state === 'working' || state === 'waiting') ? <Spinner className="size-6 text-primary" /> : <FileText size={20} />}
        <span>{state === 'error'
          ? t('the-sheet-was-not-drawn-fix-the-problem-above-then-try')
          : enabled ? t('preparing-the-preview') : t('complete-the-required-data-above-to-see-the-preview')}</span>
      </div>}
  </section>;
}
