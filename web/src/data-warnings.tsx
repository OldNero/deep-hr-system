/**
 * Caution markers for data-quality issues.
 *
 * These are advisory only: nothing is blocked, corrected or hidden. A value with
 * an issue keeps its exact stored text and gains a marker whose tooltip explains
 * the problem.
 */
import { TriangleAlert } from 'lucide-react';
import type { FieldIssue } from './validation';

type Lang = 'ar' | 'en';

function message(issue: FieldIssue, lang: Lang) {
  return lang === 'ar' ? issue.ar : issue.en;
}

/** Icon-only marker for use beside a displayed value (profile, tables). */
export function WarningBadge({ issue, lang }: { issue: FieldIssue | null; lang: Lang }) {
  if (!issue) return null;
  const text = message(issue, lang);
  return (
    <span className={'inline-flex size-4 items-center justify-center ' + (issue.level === 'error' ? 'text-destructive' : 'text-amber-600')} role="img" aria-label={text} title={text}>
      <TriangleAlert size={13} aria-hidden="true" />
    </span>
  );
}

/** Inline note for use under a form field, where the message should be readable. */
export function FieldWarning({ issue, lang }: { issue: FieldIssue | null; lang: Lang }) {
  if (!issue) return null;
  return (
    <small className={'flex items-start gap-1.5 text-xs ' + (issue.level === 'error' ? 'text-destructive' : 'text-amber-600')} role="status">
      <TriangleAlert size={12} aria-hidden="true" />
      <span>{message(issue, lang)}</span>
    </small>
  );
}
