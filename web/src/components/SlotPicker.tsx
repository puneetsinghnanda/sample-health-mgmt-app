import type { Slot } from '../api/types';

interface Props {
  slots: Slot[];
  selected: string | undefined;
  onSelect: (start: string) => void;
}

/** Morning before 12:00, afternoon from 12:00 to before 17:00, evening after that. */
function part(label: string): 'Morning' | 'Afternoon' | 'Evening' {
  const h = Number(label.slice(0, 2));
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
}

/** APT-1: only free slots can be chosen; booked and past ones are shown but disabled. Grouped by part of the day (UX-15). */
export function SlotPicker({ slots, selected, onSelect }: Props) {
  if (slots.length === 0) return <p className="muted">The doctor has no availability on this day.</p>;
  const groups = (['Morning', 'Afternoon', 'Evening'] as const)
    .map((name) => ({ name, items: slots.filter((s) => part(s.label) === name) }))
    .filter((g) => g.items.length > 0);
  return (
    <div className="slot-groups" role="group" aria-label="Time slots">
      {groups.map((g) => (
        <div key={g.name} className="slot-group">
          <span className="slot-group-title">{g.name}</span>
          <div className="slots">
            {g.items.map((s) => (
              <button
                type="button"
                key={s.start}
                className={`slot slot-${s.state.toLowerCase()}${selected === s.start ? ' slot-selected' : ''}`}
                disabled={s.state !== 'FREE'}
                aria-pressed={selected === s.start}
                aria-label={`${s.label}, ${s.state === 'BOOKED' ? 'booked' : s.state === 'PAST' ? 'past' : 'free'}`}
                onClick={() => onSelect(s.start)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <ul className="slot-legend" aria-hidden="true">
        <li><span className="sw sw-free" />Free</li>
        <li><span className="sw sw-sel" />Selected</li>
        <li><span className="sw sw-off" />Booked or past</li>
      </ul>
    </div>
  );
}
