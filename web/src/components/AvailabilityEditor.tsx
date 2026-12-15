import type { AvailabilityBlock } from '../api/types';
import { WEEKDAYS } from '../lib/format';
import { Select, TimeSelect } from './Select';

interface Props {
  blocks: AvailabilityBlock[];
  onChange: (blocks: AvailabilityBlock[]) => void;
  error?: string;
}

/** Weekly availability: blocks of weekday + start + end (PRD DOC fields). */
export function AvailabilityEditor({ blocks, onChange, error }: Props) {
  const set = (i: number, patch: Partial<AvailabilityBlock>) => onChange(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <fieldset className="availability">
      <legend>Weekly availability</legend>
      {blocks.length === 0 && <p className="muted">No availability yet: the doctor cannot be booked.</p>}
      {blocks.map((b, i) => (
        <div className="row" key={i}>
          <Select aria-label={`Block ${i + 1} weekday`} className="weekday-select" value={b.weekday} onChange={(v) => set(i, { weekday: Number(v) })}
            options={WEEKDAYS.map((name, d) => ({ value: String(d + 1), label: name }))} />
          <TimeSelect aria-label={`Block ${i + 1} start`} value={b.start} onChange={(v) => set(i, { start: v })} />
          <span>to</span>
          <TimeSelect aria-label={`Block ${i + 1} end`} value={b.end} onChange={(v) => set(i, { end: v })} />
          <button type="button" className="link" onClick={() => onChange(blocks.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...blocks, { weekday: 1, start: '09:00', end: '13:00' }])}>
        Add block
      </button>
      {error && <small className="field-error">{error}</small>}
    </fieldset>
  );
}
