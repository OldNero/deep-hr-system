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
    <span className={'value-warning ' + issue.level} role="img" aria-label={text} title={text}>
      <TriangleAlert size={13} aria-hidden="true" />
    </span>
  );
}

/** Inline note for use under a form field, where the message should be readable. */
export function FieldWarning({ issue, lang }: { issue: FieldIssue | null; lang: Lang }) {
  if (!issue) return null;
  return (
    <small className={'field-warning ' + issue.level} role="status">
      <TriangleAlert size={12} aria-hidden="true" />
      <span>{message(issue, lang)}</span>
    </small>
  );
}
