import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';

export type SelectOption = { value: string; label: string; disabled?: boolean };

/** Language used for the built-in strings (search placeholder, empty state). */
let controlLanguage: 'ar' | 'en' = 'ar';
export function setControlLanguage(language: 'ar' | 'en') { controlLanguage = language === 'en' ? 'en' : 'ar'; }
const ui = (ar: string, en: string) => (controlLanguage === 'ar' ? ar : en);

const normalize = (value: unknown) => String(value ?? '')
  .replace(/[\u0660-\u0669]/g, character => String(character.charCodeAt(0) - 1632))
  .replace(/[\u06F0-\u06F9]/g, character => String(character.charCodeAt(0) - 1776))
  .toLowerCase();
const compact = (value: string) => value.replace(/[^0-9a-z\u0600-\u06FF]/g, '');

function textOf(node: unknown): string {
  if (node == null || node === true || node === false) return '';
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (React.isValidElement(node)) return textOf((node as any).props?.children);
  return '';
}

/** Reads <option> children (including mapped or fragmented ones) into plain data. */
export function optionsFromChildren(children: React.ReactNode): SelectOption[] {
  const collected: SelectOption[] = [];
  const visit = (node: any) => {
    if (node == null || node === false) return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!React.isValidElement(node)) return;
    const element: any = node;
    if (element.type === React.Fragment || element.type === 'optgroup') { visit(element.props.children); return; }
    const label = textOf(element.props.children).replace(/\s+/g, ' ').trim();
    const raw = element.props.value == null ? label : element.props.value;
    collected.push({ value: String(raw), label: label || String(raw), disabled: Boolean(element.props.disabled) });
  };
  React.Children.forEach(children, visit);
  return collected;
}

export type SelectChange = { target: { value: string } };

type SelectProps = {
  value?: string | number | null;
  onChange?: (event: SelectChange) => void;
  children?: React.ReactNode;
  options?: SelectOption[];
  className?: string;
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  title?: string;
  style?: React.CSSProperties;
  'aria-label'?: string;
};

/**
 * Drop-in replacement for a native <select>: same value/onChange contract, but with a
 * visible chevron and a built-in search box once the list grows past five options.
 */
export function Select({ value, onChange, children, options, className = '', placeholder, searchable, disabled = false, required = false, id, title, style, 'aria-label': ariaLabel }: SelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const items: SelectOption[] = useMemo(() => options || optionsFromChildren(children), [options, children]);
  const currentValue = value == null ? '' : String(value);
  const selected = items.find(item => item.value === currentValue);
  const canSearch = searchable ?? items.length > 5;
  const term = normalize(query).trim();
  const compactTerm = compact(term);
  const visible = (term ? items.filter(item => {
    const label = normalize(item.label);
    return label.includes(term) || (compactTerm.length >= 3 && compact(label).includes(compactTerm));
  }) : items).slice(0, 200);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  useEffect(() => {
    if (open && canSearch) searchRef.current?.focus();
    if (open) listRef.current?.querySelector<HTMLElement>('.select-option[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, canSearch]);

  const chosen = selected ? selected.label : (placeholder ?? ui('اختر...', 'Select…'));
  const openMenu = () => { setQuery(''); setActive(Math.max(0, items.findIndex(item => item.value === currentValue))); setOpen(true); };
  const pick = (item: SelectOption) => { setOpen(false); setQuery(''); if (item.value !== currentValue) onChange?.({ target: { value: item.value } }); };
  const onMenuKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();
      if (!visible.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(index => (index + step + visible.length) % visible.length);
      return;
    }
    if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); const item = visible[active]; if (item && !item.disabled) pick(item); return; }
    if (event.key === 'Tab') setOpen(false);
  };

  return <div className="relative block min-w-0 max-w-full" ref={wrapRef} style={style}>
    <button type="button" id={id} className={'group flex w-full min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-background px-2.5 py-1.5 text-start text-[13px] text-foreground transition-colors hover:border-ring/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-55 aria-expanded:border-ring aria-expanded:ring-3 aria-expanded:ring-ring/50 ' + className} disabled={disabled}
      aria-haspopup="listbox" aria-expanded={open} aria-required={required || undefined}
      aria-label={ariaLabel} title={title} onClick={() => (open ? setOpen(false) : openMenu())}
      onKeyDown={event => { if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); openMenu(); } else if (open) onMenuKey(event); }}>
      <span className={'min-w-0 flex-1 truncate' + (selected ? '' : ' text-muted-foreground')}>{chosen}</span>
      <ChevronDown size={16} className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180" aria-hidden="true"/>
    </button>
    {open && <div className="absolute inset-x-0 top-[calc(100%+5px)] z-70 flex max-h-[290px] min-w-full flex-col overflow-hidden rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg" role="listbox" aria-label={ariaLabel} tabIndex={-1} onKeyDown={onMenuKey}>
      {canSearch && <div className="mb-1 flex h-8 shrink-0 items-center gap-2 rounded-md border border-border bg-muted/40 px-2 text-muted-foreground"><Search size={15} aria-hidden="true"/><input ref={searchRef} value={query} type="text" autoComplete="off"
        className="h-auto min-h-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-[12.5px] leading-relaxed text-foreground outline-none"
        aria-label={ui('بحث في القائمة', 'Search this list')} placeholder={ui('بحث...', 'Search…')}
        onChange={event => { setQuery(event.target.value); setActive(0); }}/></div>}
      <div className="flex min-h-0 flex-col gap-px overflow-y-auto overflow-x-hidden" ref={listRef}>
        {visible.map((item, index) => <button type="button" key={item.value} role="option" aria-selected={item.value === currentValue}
          disabled={item.disabled} className={'flex w-full shrink-0 items-center justify-start rounded-md px-2.5 py-1.5 text-start text-[13px] leading-relaxed transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-45 aria-selected:bg-accent aria-selected:font-semibold aria-selected:text-accent-foreground' + (index === active ? ' bg-accent/60' : '')}
          onMouseEnter={() => setActive(index)} onClick={() => pick(item)}>{item.label}</button>)}
        {!visible.length && <div className="p-3 text-center text-xs text-muted-foreground">{ui('لا توجد نتائج مطابقة', 'No matching option')}</div>}
      </div>
    </div>}
  </div>;
}
