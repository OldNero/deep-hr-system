import {type Translator} from './i18n';
// The copy a document was issued with. It is read from the bytes the server
// captured on the day of issuance, never re-rendered from the current template,
// so what the owner opens years later is the sheet that was actually signed.
import { useEffect, useState } from 'react';
import { renderPdfPages } from './pdf-print';
import { Button } from './components/ui/button';
import { Spinner } from './components/ui/spinner';

const SHEET_SCALE = 2.1;

export function IssuedSheet({ issuedId, hasSheet, lang, t }: {
  issuedId: string;
  hasSheet: boolean;
  lang: 'ar' | 'en';
  t: Translator;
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
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          {t('frozen-copy-of-the-original-file')}
        </span>
        <span className={'text-xs ' + (error ? 'text-destructive' : 'text-muted-foreground')}>
          {error
            ? t('the-frozen-copy-could-not-be-shown')
            : loading
              ? <span className="inline-flex items-center gap-1.5"><Spinner className="size-3.5" />{t('loading')}</span>
              : t('saved-at-issuance')}
        </span>
      </div>
      {error
        ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            <span>{error}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(value => value + 1)}>
              {t('try-again')}
            </Button>
          </div>
        : <div className={'issued-sheet-pages relative' + (loading ? ' is-loading' : '')}>
            {pages.map((src, index) => <img key={index} src={src} alt="" dir={lang === 'en' ? 'ltr' : 'rtl'} />)}
            {loading && pages.length === 0 && <div className="grid min-h-40 place-items-center"><Spinner className="size-7 text-primary" /></div>}
          </div>}
    </section>
  );
}
