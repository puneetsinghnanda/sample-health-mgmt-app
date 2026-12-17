import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { Slot } from '../api/types';
import { useAsync } from '../hooks/useAsync';
import { addDaysTo, WEEKDAYS } from '../lib/format';
import { weekDays } from '../lib/week';
import { ErrorBanner } from './ErrorBanner';
import { SkeletonTable } from './Loading';

interface Props {
  doctorId: number;
  /** The selected date (YYYY-MM-DD); the week shown is the Monday-to-Sunday week that contains it. */
  date: string;
  /** Today in the hospital time zone (YYYY-MM-DD). */
  today: string;
  onDateChange: (date: string) => void;
}

/** HMS-47: one doctor's week as a grid, built from the day schedule of each day (same slot states as APT-10). */
export function WeekCalendar({ doctorId, date, today, onDateChange }: Props) {
  const days = weekDays(date);
  const start = days[0]!;
  const week = useAsync(
    async () => ({ start, schedules: await Promise.all(days.map((d) => api.schedule(doctorId, d))) }),
    `${doctorId}:${start}`,
  );
  const loaded = week.data && week.data.start === start ? week.data.schedules : undefined;

  // One row per distinct slot label (local HH:MM) across the week, in time order.
  const bySlot = days.map((_, i) => new Map<string, Slot>((loaded?.[i]?.slots ?? []).map((s) => [s.label, s])));
  const labels = [...new Set(bySlot.flatMap((m) => [...m.keys()]))].sort();

  return (
    <>
      <div className="section-head">
        <h2>Week calendar</h2>
        <div className="actions">
          <button type="button" className="button secondary" onClick={() => onDateChange(addDaysTo(date, -7))}>Previous week</button>
          <button type="button" className="button secondary" onClick={() => onDateChange(today)}>This week</button>
          <button type="button" className="button secondary" onClick={() => onDateChange(addDaysTo(date, 7))}>Next week</button>
        </div>
      </div>
      {week.error && <ErrorBanner message={week.error} />}
      {!loaded && !week.error && <SkeletonTable columns={['Time', ...WEEKDAYS]} rows={4} />}
      {loaded && (
        <>
          <div className="table-wrap">
            <div className="table-scroll">
              <table className="week-calendar">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    {days.map((day, i) => (
                      <th scope="col" key={day}>
                        <Link to={`/doctors/${doctorId}?date=${day}`} onClick={() => onDateChange(day)}>{WEEKDAYS[i]} {day}</Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {labels.map((label) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      {days.map((day, i) => {
                        const slot = bySlot[i]!.get(label);
                        if (!slot) return <td key={day} className="slot-unavailable" />;
                        return (
                          <td key={day} className={`slot-${slot.state.toLowerCase()}`}>
                            {slot.appointment ? (
                              <Link to={`/appointments/${slot.appointment.id}`}>Booked: {slot.appointment.patient.fullName}</Link>
                            ) : slot.state === 'FREE' ? (
                              <Link className="cell-link" to={`/appointments/new?doctorId=${doctorId}&date=${day}&start=${encodeURIComponent(slot.start)}`}>Free</Link>
                            ) : (
                              <span className="muted">Past</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {labels.length === 0 && <p className="muted">No availability this week.</p>}
        </>
      )}
    </>
  );
}
