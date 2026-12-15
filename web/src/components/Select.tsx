import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePopover } from './usePopover';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string | number;
  options: SelectOption[];
  onChange: (value: string) => void;
  id?: string;
  className?: string;
  placeholder?: string;
  icon?: ReactNode;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[:\s]/g, '');

/**
 * A select-only combobox (WAI-ARIA APG) that replaces the native <select>: the closed box looks like the other
 * 40px controls; the open list is a rounded panel with hover, active and selected (checked) states.
 * Keys: arrows, Home/End, PageUp/PageDown, Enter/Space choose, Escape closes, Tab chooses and moves on, typing jumps.
 */
export function Select({ value, options, onChange, id, className, placeholder, icon, ...aria }: SelectProps) {
  const auto = useId();
  const listId = `${id ?? auto}-listbox`;
  const current = String(value);
  const selectedIndex = options.findIndex((o) => o.value === current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const close = useCallback(() => setOpen(false), []);
  const style = usePopover(open, close, root, trigger, panel, 280);

  useEffect(() => {
    if (!open || active < 0) return;
    // After the panel has been placed and sized.
    const frame = requestAnimationFrame(() => document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [open, active, listId]);

  const enabled = (i: number) => i >= 0 && i < options.length && !options[i]?.disabled;
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (enabled(i)) return i;
    return from;
  };
  const first = () => step(-1, 1);
  const last = () => step(options.length, -1);

  function show(at: number) {
    setActive(enabled(at) ? at : first());
    setOpen(true);
  }
  function choose(i: number) {
    const o = options[i];
    if (o && enabled(i) && o.value !== current) onChange(o.value);
    setOpen(false);
  }
  function typeahead(key: string) {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > 600 ? key : t.text + key;
    t.at = now;
    const q = norm(t.text);
    const start = open ? active : selectedIndex;
    const order = options.map((_, k) => (Math.max(start, 0) + (t.text.length === 1 ? 1 : 0) + k) % options.length);
    const hit = order.find((i) => enabled(i) && norm(options[i]?.label ?? '').startsWith(q));
    if (hit !== undefined) show(hit);
    else if (!open) show(selectedIndex);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') {
        e.preventDefault();
        show(selectedIndex);
      } else if (k === 'Home' || k === 'End') {
        e.preventDefault();
        show(k === 'Home' ? first() : last());
      } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        typeahead(k);
      }
      return;
    }
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      if (e.altKey && k === 'ArrowUp') choose(active);
      else setActive((a) => step(a, k === 'ArrowDown' ? 1 : -1));
    } else if (k === 'PageDown' || k === 'PageUp') {
      e.preventDefault();
      setActive((a) => {
        let i = a;
        for (let n = 0; n < 10; n += 1) i = step(i, k === 'PageDown' ? 1 : -1);
        return i;
      });
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault();
      setActive(k === 'Home' ? first() : last());
    } else if (k === 'Enter' || (k === ' ' && Date.now() - typed.current.at > 600)) {
      e.preventDefault();
      choose(active);
    } else if (k === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (k === 'Tab') {
      choose(active);
    } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      typeahead(k);
    }
  }

  const label = selectedIndex >= 0 ? options[selectedIndex]?.label ?? '' : placeholder ?? '';
  return (
    <div ref={root} className={className ? `select ${className}` : 'select'}>
      <button
        ref={trigger}
        type="button"
        id={id}
        className="select-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        {...aria}
        onClick={() => (open ? setOpen(false) : show(selectedIndex))}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
        }}
      >
        {icon}
        <span className={selectedIndex >= 0 ? 'select-value' : 'select-value select-placeholder'}>{label}</span>
      </button>
      {open && (
        <ul
          ref={panel}
          id={listId}
          className="select-panel"
          role="listbox"
          tabIndex={-1}
          aria-label={aria['aria-label']}
          aria-labelledby={aria['aria-label'] ? undefined : aria['aria-labelledby']}
          style={style}
          // Clicks inside must not re-activate a wrapping <label>, which would toggle the list again.
          onClick={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === selectedIndex}
              aria-disabled={o.disabled || undefined}
              className={`select-option${i === active ? ' active' : ''}${i === selectedIndex ? ' selected' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => enabled(i) && i !== active && setActive(i)}
              onClick={() => {
                if (!enabled(i)) return;
                choose(i);
                trigger.current?.focus();
              }}
            >
              <span>{o.label}</span>
              <svg className="select-check" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5 10 17 19 7.5" />
              </svg>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Time of day (HH:MM) as a Select: every 5 minutes, plus the current value if it is off that grid. */
export function TimeSelect({ value, ...rest }: Omit<SelectProps, 'options' | 'icon'>) {
  const times: string[] = [];
  for (let m = 0; m < 24 * 60; m += 5) times.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  const v = String(value);
  if (v && !times.includes(v)) times.push(v);
  times.sort();
  return (
    <Select
      {...rest}
      value={v}
      className={rest.className ? `time-select ${rest.className}` : 'time-select'}
      options={times.map((t) => ({ value: t, label: t }))}
      icon={
        <svg className="select-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      }
    />
  );
}

/** Status filter on list pages. */
export const STATUS_FILTER: SelectOption[] = [
  { value: '', label: 'Any status' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];
/** Status field on edit forms. */
export const STATUS_CHOICES: SelectOption[] = STATUS_FILTER.slice(1);
