import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { nationalityLabel } from './nationalities';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Row = Record<string, any>;

type Lang = 'ar' | 'en';

type Props = {
  employees: Row[];
  lang: Lang;
  t: (ar: string, en: string) => string;
  can: (permission: string) => boolean;
  displayName: (employee: Row) => string;
  branchName: (id: string) => string;
  statusLabel: (value: string) => string;
  onOpen: (employee: Row) => void;
};

const PREVIEW_LIMIT = 6;
const MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

// Search is forgiving on purpose: Arabic diacritics, alef/ya/ta-marbuta forms and
// Arabic-Indic digits all collapse, so «إبراهيم» finds «ابراهيم» and «٢» finds «2».
function normalize(value: unknown) {
  return String(value ?? '')
    .toLowerCase()
    .replace(MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, ' ')
    .trim();
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0])
    .join('');
}

const STATUS_TONES: Record<string, string> = {
  active: 'bg-emerald-500',
  approved: 'bg-emerald-500',
  posted: 'bg-sky-500',
  paid: 'bg-emerald-500',
  pending: 'bg-amber-500',
  review: 'bg-amber-500',
  draft: 'bg-muted-foreground',
  rejected: 'bg-destructive',
  archived: 'bg-muted-foreground',
  ended: 'bg-muted-foreground',
};

function Status({ value, label }: { value: string; label: string }) {
  return (
    <Badge variant="outline" className="gap-1.5 font-normal">
      <span className={`size-1.5 rounded-full ${STATUS_TONES[value] || 'bg-muted-foreground'}`} />
      {label}
    </Badge>
  );
}

export function GlobalSearch({ employees, lang, t, can, displayName, branchName, statusLabel, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);

  const term = normalize(query);
  const tokens = term ? term.split(' ') : [];
  const status = (employee: Row) => String(employee.status || 'active');

  const results = term
    ? employees
        .map(employee => {
          const name = normalize(displayName(employee));
          const haystack = normalize(
            [
              name,
              employee.nameAr,
              employee.nameEn,
              employee.iqamaNumber,
              employee.passportNumber,
              employee.phone,
              employee.email,
              employee.jobTitle,
              employee.nationality,
              nationalityLabel(employee.nationality, 'ar'),
              nationalityLabel(employee.nationality, 'en'),
              branchName(employee.branchId),
              statusLabel(status(employee))
            ].join(' ')
          );
          const rank = name.startsWith(tokens[0]) ? 2 : name.includes(tokens[0]) ? 1 : 0;
          return { employee, name, haystack, rank };
        })
        .filter(item => tokens.every(token => item.haystack.includes(token)))
        .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name))
        .map(item => item.employee)
    : [];

  const preview = results.slice(0, PREVIEW_LIMIT);
  const trimmed = query.trim();

  useEffect(() => {
    setActive(0);
  }, [term]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!field.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setShowAll(false);
        input.current?.blur();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(input|textarea|select)$/i.test(target.tagName)) return;
      if (target?.isContentEditable) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, []);

  function choose(employee: Row) {
    setOpen(false);
    setShowAll(false);
    setQuery('');
    onOpen(employee);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive(index => Math.min(preview.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(index => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      if (preview[active]) {
        event.preventDefault();
        choose(preview[active]);
      } else if (results.length) {
        event.preventDefault();
        setShowAll(true);
      }
    }
  }

  return (
    <div className="relative w-full" ref={field}>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          type="search"
          autoComplete="off"
          value={query}
          aria-label={t('البحث الشامل', 'Global search')}
          placeholder={t('ابحث عن موظف: اسم، رقم الهوية / الإقامة…', 'Search people: name, ID/Iqama number…')}
          className="h-10 bg-card ps-9 pe-14 shadow-none"
          onChange={event => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {trimmed ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-1 top-1/2 size-8 -translate-y-1/2 text-muted-foreground"
            aria-label={t('مسح البحث', 'Clear search')}
            onClick={() => {
              setQuery('');
              setOpen(false);
              input.current?.focus();
            }}
          >
            <X className="size-4" />
          </Button>
        ) : (
          <kbd className="pointer-events-none absolute end-2 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-flex">
            /
          </kbd>
        )}
      </div>

      {open && trimmed && (
        <Card className="absolute inset-x-0 top-[calc(100%+0.5rem)] z-50 gap-0 overflow-hidden py-0 shadow-lg">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground">
            <span>
              {results.length
                ? t(`${results.length} نتيجة`, `${results.length} ${results.length === 1 ? 'match' : 'matches'}`)
                : t('لا توجد نتائج', 'No matches')}
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <CornerDownLeft className="size-3" />
              {t('Enter للفتح · Esc للإغلاق', 'Enter to open · Esc to close')}
            </span>
          </div>
          {results.length ? (
            <>
              <div className="max-h-[min(420px,60vh)] overflow-y-auto p-1" role="listbox" aria-label={t('نتائج البحث', 'Search results')}>
                {preview.map((employee, index) => (
                  <button
                    type="button"
                    key={employee.id || index}
                    role="option"
                    aria-selected={index === active}
                    className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors ${index === active ? 'bg-muted' : 'hover:bg-muted/60'}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(employee)}
                  >
                    <Avatar className="size-9">
                      <AvatarFallback className="text-xs">{initials(displayName(employee))}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-medium">{displayName(employee) || '—'}</strong>
                      <small className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{employee.jobTitle || t('بدون مسمى', 'No job title')}</span>
                        <i className="size-0.5 rounded-full bg-muted-foreground" />
                        <span>{branchName(employee.branchId)}</span>
                      </small>
                    </span>
                    <Status value={status(employee)} label={statusLabel(status(employee))} />
                  </button>
                ))}
              </div>
              <div className="border-t border-border p-2">
                <Button type="button" variant="ghost" size="sm" className="w-full justify-center" onClick={() => setShowAll(true)}>
                  {t(`عرض كل النتائج (${results.length})`, `View all ${results.length} matches`)}
                </Button>
              </div>
            </>
          ) : (
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              {t('جرّب الاسم أو آخر أربعة أرقام من رقم الهوية / الإقامة.', 'Try a name or the last four digits of an ID/Iqama number.')}
            </CardContent>
          )}
        </Card>
      )}

      <Dialog open={showAll} onOpenChange={setShowAll}>
        <DialogContent className="max-h-[85vh] gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="border-b border-border p-5 pe-12">
            <DialogTitle>{t('نتائج البحث', 'Search results')}</DialogTitle>
            <DialogDescription>
              {t(`«${trimmed}» · ${results.length} موظف`, `“${trimmed}” · ${results.length} ${results.length === 1 ? 'person' : 'people'}`)}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[65vh] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead>{t('الموظف', 'Employee')}</TableHead>
                  <TableHead>{t('المسمى الوظيفي', 'Job title')}</TableHead>
                  <TableHead>{t('الفرع', 'Branch')}</TableHead>
                  <TableHead>{t('الجنسية', 'Nationality')}</TableHead>
                  <TableHead>{t('الجوال', 'Mobile')}</TableHead>
                  {can('identity') && <TableHead>{t('رقم الهوية / الإقامة', 'ID / iqama')}</TableHead>}
                  <TableHead>{t('الحالة', 'Status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((employee, index) => (
                  <TableRow key={employee.id || index} className="cursor-pointer" onClick={() => choose(employee)}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar className="size-8">
                          <AvatarFallback className="text-[11px]">{initials(displayName(employee))}</AvatarFallback>
                        </Avatar>
                        <strong className="truncate text-sm">{displayName(employee) || '—'}</strong>
                      </div>
                    </TableCell>
                    <TableCell>{employee.jobTitle || '—'}</TableCell>
                    <TableCell>{branchName(employee.branchId)}</TableCell>
                    <TableCell>{nationalityLabel(employee.nationality, lang) || '—'}</TableCell>
                    <TableCell dir="ltr">{employee.phone || '—'}</TableCell>
                    {can('identity') && <TableCell dir="ltr">{employee.iqamaNumber || '—'}</TableCell>}
                    <TableCell>
                      <Status value={status(employee)} label={statusLabel(status(employee))} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
            {t('اختر صفاً لفتح ملف الموظف', 'Select a row to open the employee profile')}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
