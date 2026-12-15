import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useAsync } from '../hooks/useAsync';

interface Option {
  id: number;
  label: string;
}

interface Props {
  label: string;
  value: number | undefined;
  selectedLabel?: string;
  hint?: string;
  search: (q: string) => Promise<Option[]>;
  onChange: (id: number | undefined, label: string) => void;
  error?: string;
}

/**
 * Search-then-choose for doctors and patients (lists are paged, so a plain select cannot hold them all).
 * A search box (combobox) opens a list of matches; the chosen one shows in a box with a Change button.
 */
export function Picker({ label, value, selectedLabel, hint, search, onChange, error }: Props) {
  const id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const results = useAsync(() => search(q), q);
  const items = results.data ?? [];
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const chosen = value !== undefined && !!selectedLabel;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;

  function choose(o: Option) {
    setOpen(false);
    setActive(-1);
    onChange(o.id, o.label);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      if (items.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === 'Enter' && open && active >= 0 && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className="field picker">
      <label id={`${id}-label`} htmlFor={chosen ? undefined : id}>{label}</label>
      {hint && <small id={hintId} className="field-hint">{hint}</small>}
      {chosen ? (
        <div className="picker-selected" role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
          <span className="picker-value">{selectedLabel}</span>
          <button
            type="button"
            className="link"
            aria-label={`Change ${label.toLowerCase()}`}
            onClick={() => {
              onChange(undefined, '');
              setTimeout(() => input.current?.focus());
            }}
          >
            Change
          </button>
        </div>
      ) : (
        <div className="picker-box">
          <input
            ref={input}
            id={id}
            className="search-input picker-input"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            autoComplete="off"
            placeholder={`Search ${label.toLowerCase()}s`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
          />
          <svg className="picker-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
          {open && (
            <ul className="picker-results" id={listId} role="listbox" aria-label={`${label} matches`}>
              {items.map((o, i) => (
                <li
                  key={o.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'picker-option active' : 'picker-option'}
                  // Keep focus in the search box so the list does not close before the click lands.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                >
                  {o.label}
                </li>
              ))}
              {results.data?.length === 0 && <li className="picker-empty muted" role="presentation">No matches</li>}
              {results.loading && !results.data && <li className="picker-empty muted" role="presentation">Searching</li>}
            </ul>
          )}
        </div>
      )}
      {error && (
        <small id={errorId} className="field-error with-icon">
          <ErrorIcon />
          {error}
        </small>
      )}
    </div>
  );
}

export function ErrorIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5h.01" />
    </svg>
  );
}
