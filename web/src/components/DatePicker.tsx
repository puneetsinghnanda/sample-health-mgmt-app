import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Select } from './Select';
import { usePopover } from './usePopover';

interface Props {
  /** YYYY-MM-DD, or '' for none. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  /** Offer "Clear" (filters); without it a date can only be changed, never emptied. */
  clearable?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (iso: string): Date | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
};
const addDays = (iso: string, n: number) => {
  const d = parse(iso)!;
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};
/** Same day of month in another month, clamped to that month's length. */
const addMonths = (iso: string, n: number) => {
  const d = parse(iso)!;
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const days = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, days));
  return toIso(target);
};
const localToday = () => {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
};
export const longDate = (iso: string) =>
  parse(iso)?.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) ?? iso;

/**
 * Replaces <input type="date">: the closed box looks like the other 40px controls and opens, on a click anywhere on it
 * (or Enter, Space, ArrowDown), a calendar dialog: month and year choosers with previous/next, a weekday row and a
 * day grid (WAI-ARIA APG date picker dialog). Grid keys: arrows, Home/End, PageUp/PageDown (+Shift: year), Enter/Space.
 */
export function DatePicker({ value, onChange, min, max, clearable, placeholder = 'Choose a date', id, className, ...aria }: Props) {
  const auto = useId();
  const base = id ?? auto;
  const dialogId = `${base}-dialog`;
  const valueId = `${base}-value`;
  const nameId = `${base}-name`;
  const { 'aria-label': ariaLabel, 'aria-labelledby': labelledBy, ...restAria } = aria;
  // The accessible name is the label followed by the shown date, e.g. "Date of birth 1 Jan 1990".
  const nameRefs = [labelledBy ?? (ariaLabel ? nameId : ''), valueId].filter(Boolean).join(' ');
  const [open, setOpen] = useState(false);
  const today = localToday();
  const [focus, setFocus] = useState(value || today);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLTableElement>(null);
  const moveFocus = useRef(false);
  const close = useCallback(() => setOpen(false), []);
  const style = usePopover(open, close, root, trigger, panel);

  const allowed = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const clampIso = (iso: string) => (min && iso < min ? min : max && iso > max ? max : iso);

  function show() {
    setFocus(clampIso(parse(value) ? value : today));
    moveFocus.current = true;
    setOpen(true);
  }
  function hide() {
    setOpen(false);
    trigger.current?.focus();
  }
  function pick(iso: string) {
    if (!allowed(iso)) return;
    if (iso !== value) onChange(iso);
    hide();
  }

  useEffect(() => {
    if (!open || !moveFocus.current) return;
    // After the popover has been placed (it is hidden, so not focusable, until then).
    const frame = requestAnimationFrame(() => {
      moveFocus.current = false;
      grid.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, focus]);

  const go = (iso: string) => {
    moveFocus.current = true;
    setFocus(clampIso(iso));
  };

  function onGridKey(e: KeyboardEvent<HTMLTableElement>) {
    const d = parse(focus)!;
    const dow = (d.getUTCDay() + 6) % 7;
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      Home: () => addDays(focus, -dow),
      End: () => addDays(focus, 6 - dow),
      PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    go(move());
  }

  function onDialogKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      hide();
    } else if (e.key === 'Tab' && panel.current) {
      // Keep Tab inside the dialog while it is open.
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled)')).filter((b) => b.tabIndex >= 0);
      if (items.length === 0) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        items[items.length - 1]?.focus();
      } else if (!e.shiftKey && i === items.length - 1) {
        e.preventDefault();
        items[0]?.focus();
      }
    }
  }

  // Six weeks from the Monday on or before the 1st of the shown month.
  const f = parse(focus) ?? parse(today)!;
  const year = f.getUTCFullYear();
  const month = f.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  const startIso = addDays(toIso(first), -((first.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(startIso, i));
  const minYear = Math.min(parse(min ?? '')?.getUTCFullYear() ?? 1900, year);
  const maxYear = Math.max(parse(max ?? '')?.getUTCFullYear() ?? new Date().getFullYear() + 10, year);
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => String(maxYear - i));
  const prevOk = !min || toIso(new Date(Date.UTC(year, month, 0))) >= min;
  const nextOk = !max || toIso(new Date(Date.UTC(year, month + 1, 1))) <= max;
  const shown = parse(value) ? longDate(value) : '';

  return (
    <div ref={root} className={className ? `date-picker ${className}` : 'date-picker'}>
      <button
        ref={trigger}
        type="button"
        id={id}
        className="date-trigger"
        // The ISO value, as on the native input it replaces (button.value).
        value={value}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-labelledby={nameRefs}
        {...restAria}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (!open && e.key === 'ArrowDown') {
            e.preventDefault();
            show();
          } else if (open && e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
          }
        }}
      >
        <svg className="select-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        {ariaLabel && <span id={nameId} hidden>{ariaLabel}</span>}
        <span id={valueId} className={shown ? 'select-value' : 'select-value select-placeholder'}>{shown || placeholder}</span>
      </button>
      {open && (
        <div
          ref={panel}
          id={dialogId}
          className="calendar"
          role="dialog"
          aria-modal="true"
          aria-label="Choose a date"
          style={style}
          onKeyDown={onDialogKey}
          // Clicks inside must not re-activate a wrapping <label>, which would toggle the dialog again.
          onClick={(e) => e.preventDefault()}
        >
          <div className="calendar-head">
            <button type="button" className="calendar-nav" aria-label="Previous month" disabled={!prevOk} onClick={() => go(addMonths(focus, -1))}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 6-6 6 6 6" /></svg>
            </button>
            <Select
              aria-label="Month"
              className="calendar-month"
              value={String(month)}
              options={MONTHS.map((m, i) => ({ value: String(i), label: m }))}
              onChange={(m) => setFocus(clampIso(addMonths(focus, Number(m) - month)))}
            />
            <Select
              aria-label="Year"
              className="calendar-year"
              value={String(year)}
              options={years.map((y) => ({ value: y, label: y }))}
              onChange={(y) => setFocus(clampIso(addMonths(focus, (Number(y) - year) * 12)))}
            />
            <button type="button" className="calendar-nav" aria-label="Next month" disabled={!nextOk} onClick={() => go(addMonths(focus, 1))}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
            </button>
          </div>
          <table ref={grid} className="calendar-grid" role="grid" aria-label={`${MONTHS[month]} ${year}`} onKeyDown={onGridKey}>
            <thead>
              <tr>
                {WEEK.map((w) => (
                  <th key={w} scope="col" abbr={w}>{w.slice(0, 2)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, r) => (
                <tr key={r}>
                  {days.slice(r * 7, r * 7 + 7).map((iso) => {
                    const d = parse(iso)!;
                    const cls = ['calendar-day'];
                    if (d.getUTCMonth() !== month) cls.push('outside');
                    if (iso === today) cls.push('today');
                    if (iso === value) cls.push('selected');
                    return (
                      <td key={iso} role="gridcell" aria-selected={iso === value}>
                        <button
                          type="button"
                          className={cls.join(' ')}
                          tabIndex={iso === focus ? 0 : -1}
                          disabled={!allowed(iso)}
                          aria-current={iso === today ? 'date' : undefined}
                          aria-label={longDate(iso)}
                          onClick={() => pick(iso)}
                          onFocus={() => iso !== focus && setFocus(iso)}
                        >
                          {d.getUTCDate()}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="calendar-foot">
            {clearable ? (
              <button type="button" className="link" onClick={() => { if (value) onChange(''); hide(); }}>Clear</button>
            ) : <span />}
            <button type="button" className="link" disabled={!allowed(today)} onClick={() => pick(today)}>Today</button>
          </div>
        </div>
      )}
    </div>
  );
}
