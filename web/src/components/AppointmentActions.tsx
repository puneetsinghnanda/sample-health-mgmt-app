import { useState } from 'react';
import { api } from '../api/client';
import type { AppointmentDetail } from '../api/types';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { todayIn } from '../lib/format';
import { DatePicker } from './DatePicker';
import { SlotPicker } from './SlotPicker';

/** APT-5: move a Scheduled appointment to another free slot of the same doctor. */
export function Reschedule({ appointment, onDone }: { appointment: AppointmentDetail; onDone: (start: string) => void }) {
  const { timeZone } = useSettings();
  const [date, setDate] = useState(todayIn(timeZone, new Date(appointment.startsAt)));
  const [start, setStart] = useState<string>();
  const day = useAsync(() => api.schedule(appointment.doctor.id, date), `${appointment.id}:${date}`);
  return (
    <fieldset className="panel">
      <legend>Reschedule with {appointment.doctor.fullName}</legend>
      <label>
        Date <DatePicker aria-label="Date" value={date} min={todayIn(timeZone)} onChange={(v) => v && setDate(v)} />
      </label>
      {day.data && <SlotPicker slots={day.data.slots} selected={start} onSelect={setStart} />}
      <button type="button" disabled={!start} onClick={() => start && onDone(start)}>Move to this slot</button>
    </fieldset>
  );
}

/** APT-6: cancel with a required reason. */
export function Cancel({ onDone }: { onDone: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <fieldset className="panel">
      <legend>Cancel appointment</legend>
      <label>
        Reason (required) <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      </label>
      <button type="button" className="danger" disabled={!reason.trim()} onClick={() => onDone(reason.trim())}>
        Cancel appointment
      </button>
    </fieldset>
  );
}

export const EVENT_LABEL: Record<string, string> = {
  BOOKED: 'Booked',
  RESCHEDULED: 'Rescheduled',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Marked completed',
  NO_SHOW: 'Marked no-show',
};
