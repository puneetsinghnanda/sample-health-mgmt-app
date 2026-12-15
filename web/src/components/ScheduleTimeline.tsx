import { Link } from 'react-router-dom';
import type { DashboardSchedule, ScheduleAppointment, ScheduleDoctor } from '../api/types';
import { hhmm, initials, shortName } from '../lib/format';
import { STATUS_LABEL } from '../lib/format';

const AVATARS = [
  ['#E7F1F2', '#0B6B74'], ['#EEF0FB', '#3949AB'], ['#FBEFF3', '#A23A5E'], ['#FFF3E6', '#9A4B00'], ['#E9F5EC', '#1F7A45'],
] as const;

const BLOCK: Record<ScheduleAppointment['status'], string> = { SCHEDULED: 's', COMPLETED: 'c', NO_SHOW: 'n', CANCELLED: 'x' };

/** Parts of [lo, hi) not covered by any of the blocks. */
function gaps(blocks: Array<{ startMinute: number; endMinute: number }>, lo: number, hi: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let at = lo;
  for (const b of [...blocks].sort((x, y) => x.startMinute - y.startMinute)) {
    if (b.startMinute > at) out.push([at, Math.min(b.startMinute, hi)]);
    at = Math.max(at, b.endMinute);
  }
  if (at < hi) out.push([at, hi]);
  return out.filter(([a, b]) => b > a);
}

/** UX-2: today's schedule, one row per doctor from the real schedule and availability. */
export function ScheduleTimeline({ schedule, day }: { schedule: DashboardSchedule; day: string }) {
  const { startMinute: lo, endMinute: hi, nowMinute } = schedule;
  const span = hi - lo;
  const hours = Math.max(1, span / 60);
  const pct = (m: number) => `${(((m - lo) / span) * 100).toFixed(3)}%`;
  const width = (a: number, b: number) => `${(((b - a) / span) * 100).toFixed(3)}%`;
  const nowFraction = nowMinute !== null && nowMinute >= lo && nowMinute <= hi ? (nowMinute - lo) / span : null;
  const labels = Array.from({ length: hours }, (_, i) => lo + i * 60);

  return (
    <section className="card sched" aria-labelledby="sched">
      <div className="sched-head">
        <h2 id="sched">Today's schedule</h2>
        <ul className="legend" aria-label="Legend">
          <li><span className="sw sw-c" />Completed</li>
          <li><span className="sw sw-s" />Scheduled</li>
          <li><span className="sw sw-n" />No-show</li>
          <li><span className="sw sw-x" />Cancelled</li>
          <li><span className="sw sw-na" />Not available</li>
        </ul>
        <Link className="sched-link" to={`/appointments?from=${day}&to=${day}`}>Open day view →</Link>
      </div>
      {schedule.doctors.length === 0 ? (
        <p className="empty-note">No doctors are working today.</p>
      ) : (
        <div className="tl">
          <div className="tl-hours" aria-hidden="true">
            {labels.map((m, i) => (
              <span key={m} className={i === labels.length - 1 ? 'tl-hour tl-hour-last' : 'tl-hour'}>
                {i === labels.length - 1 ? (<><span>{hhmm(m)}</span><span>{hhmm(hi)}</span></>) : hhmm(m)}
              </span>
            ))}
          </div>
          {schedule.doctors.map((d, i) => (
            <DoctorRow key={d.id} doctor={d} index={i} lo={lo} hi={hi} hours={hours} pct={pct} width={width} nowMinute={nowMinute} />
          ))}
          {nowFraction !== null && (
            <div className="tl-now" aria-hidden="true" style={{ left: `calc(240px + (100% - 260px) * ${nowFraction.toFixed(4)})` }}>
              <span>{hhmm(nowMinute!)}</span>
            </div>
          )}
        </div>
      )}
      {schedule.totalDoctors > schedule.doctors.length && (
        <p className="sched-more">
          Showing {schedule.doctors.length} of {schedule.totalDoctors} doctors working today. <Link to="/doctors?status=ACTIVE">All doctors</Link>
        </p>
      )}
    </section>
  );
}

function DoctorRow({ doctor: d, index, lo, hi, hours, pct, width, nowMinute }: {
  doctor: ScheduleDoctor; index: number; lo: number; hi: number; hours: number;
  pct: (m: number) => string; width: (a: number, b: number) => string; nowMinute: number | null;
}) {
  const inactive = d.status === 'INACTIVE';
  const [bg, fg] = inactive ? (['#F1F2F4', '#5B6472'] as const) : AVATARS[index % AVATARS.length]!;
  return (
    <div className="tl-row" data-doctor={d.id}>
      <div className="tl-who">
        <span className="tl-avatar" style={{ background: bg, color: fg }} aria-hidden="true">{initials(d.fullName)}</span>
        <div className="tl-name">
          <Link to={`/doctors/${d.id}`} className={inactive ? 'tl-doc muted' : 'tl-doc'}>{d.fullName}</Link>
          {inactive ? (
            <span className="tl-sub tl-warn">Inactive · {d.toReschedule} to reschedule</span>
          ) : (
            <span className="tl-sub">{d.specialization} · {d.booked} booked</span>
          )}
        </div>
      </div>
      <div className={inactive ? 'tl-track tl-track-off' : 'tl-track'} style={{ backgroundSize: `${100 / hours}% 100%` }}>
        {!inactive && gaps(d.blocks, lo, hi).map(([a, b]) => (
          <div key={a} className="na" style={{ left: pct(a), width: width(a, b) }} />
        ))}
        {d.appointments.map((a) => {
          const current = a.status === 'SCHEDULED' && nowMinute !== null && a.startMinute <= nowMinute && nowMinute < a.endMinute;
          const long = a.endMinute - a.startMinute >= 30;
          const cls = `b ${BLOCK[a.status]}${inactive && a.status === 'SCHEDULED' ? ' b-warn' : ''}${current ? ' b-now' : ''}`;
          return (
            <Link
              key={a.id}
              to={`/appointments/${a.id}`}
              className={cls}
              style={{ left: pct(a.startMinute), width: width(a.startMinute, a.endMinute) }}
              title={`${hhmm(a.startMinute)}–${hhmm(a.endMinute)} · ${a.patientName} · ${STATUS_LABEL[a.status]}`}
              aria-label={`${hhmm(a.startMinute)} ${a.patientName}, ${STATUS_LABEL[a.status]}`}
            >
              {long ? shortName(a.patientName) : initials(a.patientName)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
