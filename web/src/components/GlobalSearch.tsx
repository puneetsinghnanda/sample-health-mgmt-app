import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { SearchResults } from '../api/types';
import { useSettings } from '../hooks/useSettings';
import { dateTime, GENDER_LABEL, STATUS_LABEL } from '../lib/format';

interface Row {
  key: string;
  to: string;
  main: string;
  sub: string;
}

function rows(r: SearchResults, timeZone: string): Array<{ group: string; items: Row[] }> {
  return [
    { group: 'Patients', items: r.patients.map((p) => ({ key: `p${p.id}`, to: `/patients/${p.id}`, main: `${p.fullName} ${p.code}`,
      sub: `${p.age} yrs · ${GENDER_LABEL[p.gender] ?? p.gender}${p.status === 'INACTIVE' ? ' · Inactive' : ''}` })) },
    { group: 'Doctors', items: r.doctors.map((d) => ({ key: `d${d.id}`, to: `/doctors/${d.id}`, main: `${d.fullName} ${d.code}`,
      sub: `${d.specialization}${d.status === 'INACTIVE' ? ' · Inactive' : ''}` })) },
    { group: 'Appointments', items: r.appointments.map((a) => ({ key: `a${a.id}`, to: `/appointments/${a.id}`, main: `${a.code} · ${a.patientName}`,
      sub: `${dateTime(a.startsAt, timeZone)} · ${a.doctorName} · ${STATUS_LABEL[a.status]}` })) },
  ].filter((g) => g.items.length > 0);
}

/** UX-6: search patients, doctors and appointments by name or code from any page. "/" focuses it. */
export function GlobalSearch() {
  const navigate = useNavigate();
  const { timeZone } = useSettings();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<SearchResults>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults(undefined);
      setFailed(false);
      return;
    }
    let current = true;
    const t = window.setTimeout(() => {
      api.search(term).then(
        (r) => current && (setResults(r), setFailed(false), setActive(0)),
        () => current && setFailed(true),
      );
    }, 200);
    return () => {
      current = false;
      window.clearTimeout(t);
    };
  }, [q]);

  // "/" jumps to the search box unless the user is typing somewhere.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = document.activeElement;
      const typing = el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const groups = results ? rows(results, timeZone) : [];
  const flat = groups.flatMap((g) => g.items);
  const go = (to: string) => {
    setOpen(false);
    setQ('');
    setResults(undefined);
    input.current?.blur();
    navigate(to);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (flat.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length);
    } else if (e.key === 'Enter' && open && flat[active]) {
      e.preventDefault();
      go(flat[active]!.to);
    } else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    }
  };

  const term = q.trim();
  const showPanel = open && term.length >= 2 && (results !== undefined || failed);
  let index = -1;
  return (
    <div className="gsearch" ref={box} role="search">
      <label className="gsearch-box">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={input}
          className="gsearch-input"
          role="combobox"
          aria-label="Search"
          aria-expanded={showPanel}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && flat[active] ? `${id}-${flat[active]!.key}` : undefined}
          placeholder="Search patients, doctors or IDs like P-000214"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <kbd aria-hidden="true">/</kbd>
      </label>
      {showPanel && (
        <div className="gsearch-panel" id={`${id}-list`} role="listbox" aria-label="Search results">
          {failed && <p className="gsearch-empty">Search failed. Try again.</p>}
          {!failed && flat.length === 0 && <p className="gsearch-empty">No matches for “{term}”.</p>}
          {groups.map((g) => (
            <div key={g.group} role="group" aria-label={g.group}>
              <p className="gsearch-group" aria-hidden="true">{g.group}</p>
              {g.items.map((it) => {
                index += 1;
                const i = index;
                return (
                  <a
                    key={it.key}
                    id={`${id}-${it.key}`}
                    role="option"
                    aria-selected={i === active}
                    href={it.to}
                    className={`gsearch-item${i === active ? ' active' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={(e) => { e.preventDefault(); go(it.to); }}
                  >
                    <span className="gs-main">{it.main}</span>
                    <span className="gs-sub">{it.sub}</span>
                  </a>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
