// The copy a document was issued with. It is read from the bytes the server
// captured on the day of issuance, never re-rendered from the current template,
// so what the owner opens years later is the sheet that was actually signed.
import { useEffect, useState } from 'react';
import { renderPdfPages } from './pdf-print';

const SHEET_SCALE = 2.1;

export function IssuedSheet({ issuedId, hasSheet, lang, t }: {
  issuedId: string;
  hasSheet: boolean;
  lang: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}) {
  const [pages, setPages] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!hasSheet) return;
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const response = await fetch(`/api/issued/${issuedId}/pdf?inline=1`, {
          credentials: 'same-origin',
          signal: controller.signal
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          throw new Error(payload?.error || `HTTP ${response.status}`);
        }
        const images = await renderPdfPages(await response.arrayBuffer(), SHEET_SCALE);
        if (!cancelled) setPages(images);
      } catch (caught) {
        if (cancelled) return;
        const message = caught instanceof Error ? caught.message : String(caught);
        if (message !== 'The operation was aborted.') setError(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [issuedId, hasSheet, attempt]);

  if (!hasSheet) return null;

  return (
    <section className="issued-sheet">
      <div className="issued-sheet-head">
        <span className="issued-sheet-title">
          {t('نسخة محفوظة من الملف الأصلي', 'Frozen copy of the original file')}
        </span>
        <span className={'issued-sheet-state' + (error ? ' is-error' : '')}>
          {error
            ? t('تعذر عرض النسخة المحفوظة', 'The frozen copy could not be shown')
            : loading
              ? t('جارٍ التحميل…', 'Loading…')
              : t('محفوظة عند الإصدار', 'Saved at issuance')}
        </span>
      </div>
      {error
        ? <div className="notice danger issued-sheet-error" role="alert">
            <span>{error}</span>
            <button type="button" className="button" onClick={() => setAttempt(value => value + 1)}>
              {t('إعادة المحاولة', 'Try again')}
            </button>
          </div>
        : <div className={'issued-sheet-pages' + (loading ? ' is-loading' : '')}>
            {pages.map((src, index) => <img key={index} src={src} alt="" dir={lang === 'en' ? 'ltr' : 'rtl'} />)}
          </div>}
    </section>
  );
}
