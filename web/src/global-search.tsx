import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { nationalityLabel } from './nationalities';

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
  showEmployeeNumber: boolean;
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

function Status({ value, label }: { value: string; label: string }) {
  return (
    <span className={'badge status-' + value}>
      <i />
      {label}
    </span>
  );
}

export function GlobalSearch({ employees, lang, t, can, displayName, branchName, statusLabel, showEmployeeNumber, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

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
              employee.number,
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
      if (!field.current?.contains(event.target as Node) && !resultsRef.current?.parentElement?.contains(event.target as Node)) {
        setOpen(false);
      }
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
    <div className="global-search" ref={field}>
      <div className={'global-search-field' + (open && trimmed ? ' open' : '')}>
        <Search size={16} />
        <input
          ref={input}
          type="search"
          autoComplete="off"
          value={query}
          aria-label={t('البحث الشامل', 'Global search')}
          placeholder={t('ابحث عن موظف: اسم، رقم، إقامة…', 'Search people: name, number, iqama…')}
          onChange={event => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {trimmed ? (
          <button
            type="button"
            className="global-search-clear"
            aria-label={t('مسح البحث', 'Clear search')}
            onClick={() => {
              setQuery('');
              setOpen(false);
              input.current?.focus();
            }}
          >
            <X size={14} />
          </button>
        ) : (
          <kbd className="global-search-kbd">/</kbd>
        )}
      </div>
      {open && trimmed && (
        <div className="global-search-panel">
          <div className="global-search-head">
            <span>
              {results.length
                ? t(`${results.length} نتيجة`, `${results.length} ${results.length === 1 ? 'match' : 'matches'}`)
                : t('لا توجد نتائج', 'No matches')}
            </span>
            <span>{t('Enter للفتح · Esc للإغلاق', 'Enter to open · Esc to close')}</span>
          </div>
          {results.length ? (
            <>
              <div className="global-search-list" role="listbox" aria-label={t('نتائج البحث', 'Search results')}>
                {preview.map((employee, index) => (
                  <button
                    type="button"
                    key={employee.id || index}
                    role="option"
                    aria-selected={index === active}
                    className={'global-search-result' + (index === active ? ' active' : '')}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(employee)}
                  >
                    <span className="global-search-avatar">{initials(displayName(employee))}</span>
                    <span className="global-search-result-body">
                      <strong>{displayName(employee) || '—'}</strong>
                      <small>
                        <span>{employee.jobTitle || t('بدون مسمى', 'No job title')}</span>
                        <i />
                        <span>{branchName(employee.branchId)}</span>
                        {showEmployeeNumber && employee.number && (
                          <>
                            <i />
                            <span dir="ltr">{employee.number}</span>
                          </>
                        )}
                      </small>
                    </span>
                    <Status value={status(employee)} label={statusLabel(status(employee))} />
                  </button>
                ))}
              </div>
              <div className="global-search-foot">
                <button type="button" className="button secondary small" onClick={() => setShowAll(true)}>
                  {t(`عرض كل النتائج (${results.length})`, `View all ${results.length} matches`)}
                </button>
              </div>
            </>
          ) : (
            <p className="global-search-empty">
              {t('جرّب الاسم أو رقم الموظف أو آخر أربعة أرقام من الإقامة.', 'Try a name, an employee number or the last four digits of an iqama.')}
            </p>
          )}
        </div>
      )}
      {showAll && createPortal(
        (
        <div className="search-overlay" onClick={() => setShowAll(false)}>
          <section
            className="search-results"
            role="dialog"
            aria-modal="true"
            aria-label={t('نتائج البحث', 'Search results')}
            onClick={event => event.stopPropagation()}
          >
            <header className="search-results-head">
              <div>
                <h2>{t('نتائج البحث', 'Search results')}</h2>
                <p>
                  {t(`«${trimmed}» · ${results.length} موظف`, `“${trimmed}” · ${results.length} ${results.length === 1 ? 'person' : 'people'}`)}
                </p>
              </div>
              <button type="button" className="icon-button" aria-label={t('إغلاق', 'Close')} onClick={() => setShowAll(false)}>
                <X size={20} />
              </button>
            </header>
            <div className="search-results-body">
              <table>
                <thead>
                  <tr>
                    <th>{t('الموظف', 'Employee')}</th>
                    <th>{t('المسمى الوظيفي', 'Job title')}</th>
                    <th>{t('الفرع', 'Branch')}</th>
                    <th>{t('الجنسية', 'Nationality')}</th>
                    <th>{t('الجوال', 'Mobile')}</th>
                    {can('identity') && <th>{t('رقم الهوية / الإقامة', 'ID / iqama')}</th>}
                    <th>{t('الحالة', 'Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((employee, index) => (
                    <tr key={employee.id || index} onClick={() => choose(employee)}>
                      <td>
                        <div className="employee-cell">
                          <span className="avatar">{initials(displayName(employee))}</span>
                          <span>
                            <strong>{displayName(employee) || '—'}</strong>
                            {showEmployeeNumber && employee.number && <small dir="ltr">{employee.number}</small>}
                          </span>
                        </div>
                      </td>
                      <td>{employee.jobTitle || '—'}</td>
                      <td>{branchName(employee.branchId)}</td>
                      <td>{nationalityLabel(employee.nationality, lang) || '—'}</td>
                      <td dir="ltr">{employee.phone || '—'}</td>
                      {can('identity') && <td dir="ltr">{employee.iqamaNumber || '—'}</td>}
                      <td>
                        <Status value={status(employee)} label={statusLabel(status(employee))} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="search-results-foot">
              {t('اختر صفاً لفتح ملف الموظف', 'Select a row to open the employee profile')}
            </footer>
          </section>
        </div>
        ),
        document.body
      )}
    </div>
  );
}
