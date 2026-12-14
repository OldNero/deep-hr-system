import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (value: number) => String(value).padStart(2, '0');

function parseMonth(value: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value || '');
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  lang?: string;
  className?: string;
  ariaLabel?: string;
};

/**
 * Compact month picker: a fixed-width trigger showing the selected month and a
 * twelve-month grid popover with year navigation. Replaces the native month
 * input whose calendar indicator clipped in the RTL layout.
 */
export function MonthPicker({ value, onChange, lang = 'ar', className, ariaLabel }: Props) {
  const now = new Date();
  const parsed = parseMonth(value);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsed?.year ?? now.getFullYear());
  const rootRef = useRef<HTMLDivElement>(null);
  const months = lang === 'ar' ? AR_MONTHS : EN_MONTHS;

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open) setViewYear(parsed?.year ?? now.getFullYear());
    setOpen(current => !current);
  };

  const currentLabel = parsed ? `${months[parsed.month - 1]} ${parsed.year}` : '—';

  return (
    <div ref={rootRef} className={cn('relative inline-block', className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className="flex h-9 w-full items-center justify-between gap-1.5 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="truncate">{currentLabel}</span>
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={ariaLabel}
          className="absolute start-0 top-full z-50 mt-1 w-60 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg"
        >
          <div className="mb-1.5 flex items-center justify-between gap-1">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={lang === 'ar' ? 'السنة السابقة' : 'Previous year'} onClick={() => setViewYear(year => year - 1)}>
              <ChevronRight />
            </Button>
            <strong className="text-sm tabular-nums">{viewYear}</strong>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={lang === 'ar' ? 'السنة التالية' : 'Next year'} onClick={() => setViewYear(year => year + 1)}>
              <ChevronLeft />
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {months.map((name, index) => {
              const month = index + 1;
              const selected = parsed?.year === viewYear && parsed?.month === month;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    onChange(`${viewYear}-${pad(month)}`);
                    setOpen(false);
                  }}
                  className={cn(
                    'h-8 rounded-md px-1 text-xs transition-colors hover:bg-muted',
                    selected && 'bg-primary text-primary-foreground hover:bg-primary/90',
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 border-t border-border pt-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                const today = new Date();
                const target = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
                onChange(target);
                setOpen(false);
              }}
            >
              {lang === 'ar' ? 'الشهر الحالي' : 'This month'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
