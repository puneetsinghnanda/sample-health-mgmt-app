import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { Slot } from '../api/types';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { addDays, mondayOf, todayIn, weekdayName } from '../lib/format';
import { ErrorBanner } from './ErrorBanner';

/** HMS-47: one doctor's Monday-to-Sunday week as a grid, one column per day and one row per slot time. */
export function WeekCalendar({ doctorId, date }: { doctorId: number; date: string }) {
  const { timeZone } = useSettings();
  const [anchor, setAnchor] = useState(date);
  // Following a day link (or any change of the page's date) brings that day's week into view.
  useEffect(() => setAnchor(date), [date]);
  const week = useAsync(() => api.week(doctorId, anchor), `${doctorId}:${anchor}`);
  const data = week.data;
  const start = data?.weekStart ?? mondayOf(anchor);
  const rows = data ? [...new Set(data.days.flatMap((d) => d.slots.map((s) => s.label)))].sort() : [];

  function cell(day: string, slot: Slot | undefined) {
    if (!slot) return <td key={day} className="week-cell week-unavailable" aria-label="Unavailable" />;
    if (slot.appointment) {
      return (
        <td key={day} className="week-cell slot-booked">
          <Link to={`/appointments/${slot.appointment.id}`}>{slot.appointment.patient.fullName}</Link>
        </td>
      );
    }
    if (slot.state === 'FREE') {
      return (
        <td key={day} className="week-cell slot-free">
          <Link to={`/appointments/new?doctorId=${doctorId}&date=${day}&start=${encodeURIComponent(slot.start)}`}>Free</Link>
        </td>
      );
    }
    return <td key={day} className="week-cell slot-past"><span className="muted">Past</span></td>;
  }

  return (
    <>
      <h2>Week calendar</h2>
      <div className="actions">
        <button type="button" className="secondary" onClick={() => setAnchor(addDays(start, -7))}>Previous week</button>
        <button type="button" className="secondary" onClick={() => setAnchor(todayIn(timeZone))}>This week</button>
        <button type="button" className="secondary" onClick={() => setAnchor(addDays(start, 7))}>Next week</button>
      </div>
      {week.error && <ErrorBanner message={week.error} />}
      {data && (
        <table className="week-calendar">
          <thead>
            <tr>
              <th scope="col">Time</th>
              {data.days.map((d) => (
                <th key={d.date} scope="col">
                  <Link to={`/doctors/${doctorId}?date=${d.date}`}>{weekdayName(data.days.indexOf(d) + 1).slice(0, 3)} {d.date.slice(5)}</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((label) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {data.days.map((d) => cell(d.date, d.slots.find((s) => s.label === label)))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && rows.length === 0 && <p className="muted">No availability this week.</p>}
    </>
  );
}
