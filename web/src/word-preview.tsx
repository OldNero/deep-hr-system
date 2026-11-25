import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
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
  const [state, setState] = useState<'waiting' | 'working' | 'ready'>('waiting');
  const signature = JSON.stringify({ templateId, employeeId: employeeId || '', inputs, refreshKey });

  useEffect(() => {
    if (!enabled) {
      setState('waiting');
      return;
    }
    let cancelled = false;
    let controller: AbortController | null = null;
    setState('working');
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
          setState('waiting');
          return;
        }
        const pages = await renderPdfPages(await response.arrayBuffer(), PREVIEW_SCALE);
        if (cancelled) return;
        setImages(pages);
        setState('ready');
      } catch (error) {
        if (!cancelled && (error as Error).name !== 'AbortError') setState('waiting');
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
    };
    // The signature changes only when the answers or the employee change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, enabled, templateId]);

  return <section className="word-preview">
    <div className="word-preview-head">
      <h3>{t('المعاينة المطابقة للطباعة', 'Preview as printed')}</h3>
      <span className={'word-preview-state is-' + state}>
        {state === 'ready' ? t('محدَّثة', 'Up to date') : state === 'working' ? t('جارٍ التحديث…', 'Updating…') : t('بانتظار اكتمال البيانات', 'Waiting for the data')}
      </span>
    </div>
    <p className="dialog-note">{t('هذه هي الورقة التي ستُطبع من ملف Word الأصلي، وتُحدَّث بعد كل تعديل.', 'This is the sheet that prints from the original Word file; it refreshes after every change.')}</p>
    {images.length > 0
      ? <div className={'word-preview-pages' + (state === 'working' ? ' is-working' : '')}>
        {images.map((source, index) => <img key={index} src={source} alt="" />)}
      </div>
      : <div className="word-preview-empty">
        <FileText size={20} />
        <span>{enabled ? t('جارٍ تجهيز المعاينة…', 'Preparing the preview…') : t('أكمل البيانات المطلوبة أعلاه لتظهر المعاينة.', 'Complete the required data above to see the preview.')}</span>
      </div>}
  </section>;
}
