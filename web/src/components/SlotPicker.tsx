import type { Slot } from '../api/types';

interface Props {
  slots: Slot[];
  selected: string | undefined;
  onSelect: (start: string) => void;
}

/**
 * APT-1: only free slots can be chosen; booked and past ones are shown but disabled.
 * HMS-49 REQ-12: states differ by text and shape, not colour alone: selected shows a check mark and a
 * thicker border, booked is struck through and says "Booked", past says "Past". The visible words repeat
 * what disabled, aria-pressed and the title already tell assistive tech, so they stay out of the name.
 */
export function SlotPicker({ slots, selected, onSelect }: Props) {
  if (slots.length === 0) return <p className="muted">The doctor has no availability on this day.</p>;
  return (
    <div className="slots" role="group" aria-label="Time slots">
      {slots.map((s) => {
        const isSelected = selected === s.start;
        const word = s.state === 'BOOKED' ? 'Booked' : s.state === 'PAST' ? 'Past' : undefined;
        return (
          <button
            type="button"
            key={s.start}
            className={`slot slot-${s.state.toLowerCase()}${isSelected ? ' slot-selected' : ''}`}
            disabled={s.state !== 'FREE'}
            aria-pressed={isSelected}
            title={s.state === 'BOOKED' ? 'Booked' : s.state === 'PAST' ? 'In the past' : 'Free'}
            onClick={() => onSelect(s.start)}
          >
            {isSelected && <span className="slot-mark" aria-hidden="true">✓ </span>}
            <span className="slot-time">{s.label}</span>
            {word && <span className="slot-state" aria-hidden="true">{word}</span>}
          </button>
        );
      })}
    </div>
  );
}
