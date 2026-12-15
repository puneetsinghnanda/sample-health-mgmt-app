import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, query } from '../api/client';
import type { AttentionItem, Dashboard, Period } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonDashboard } from '../components/Loading';
import { ScheduleTimeline } from '../components/ScheduleTimeline';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { dayLong, dayShort, instantDay, plural, time } from '../lib/format';

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

/** PRD §4.4 as redesigned (UX-1..3). Every tile links to the list it counts (DSH-8). */
export function DashboardPage() {
  const { timeZone } = useSettings();
  const [period, setPeriod] = useState<Period>('today');
  const { data, error, loading } = useAsync(() => api.dashboard(period), period);
  const schedule = useAsync(() => api.dashboardSchedule(), 'schedule');
  // The moment the figures arrived.
  const updated = useMemo(() => (data ? time(new Date().toISOString(), timeZone) : ''), [data, timeZone]);

  return (
    <section className="dash">
      <div className="page-head dash-head">
        <div>
          <p className="page-sub">{data ? dayLong(data.today) : ' '}</p>
          <h1>Dashboard</h1>
        </div>
        <p className="page-note">Live from the database{updated ? ` · updated ${updated}` : ''}</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {loading && !data && <SkeletonDashboard />}
      {data && (
        <>
          <Kpis data={data} />
          {schedule.error && <ErrorBanner message={schedule.error} />}
          {schedule.data && <ScheduleTimeline schedule={schedule.data} day={data.today} />}
          <div className="dash-split">
            <UpNext data={data} />
            <div className="dash-side">
              <Outcomes data={data} period={period} onPeriod={setPeriod} />
              <Attention items={data.attention} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function Kpi({ label, to, children }: { label: string; to: string; children: ReactNode }) {
  return (
    <Link className="kpi" to={to}>
      <span className="kpi-label">{label}</span>
      {children}
    </Link>
  );
}

function Kpis({ data }: { data: Dashboard }) {
  const { totals, insights } = data;
  const t = insights.todayBreakdown;
  const days = insights.upcomingByDay;
  const max = Math.max(1, ...days.map((d) => d.count));
  return (
    <div className="kpis">
      <Kpi label="Appointments today" to={`/appointments${query({ from: data.today, to: data.today })}`}>
        <span className="kpi-value">{totals.appointmentsToday.toLocaleString('en-IN')}</span>
        <span className="kpi-bar" aria-hidden="true">
          <span style={{ flex: t.completed, background: '#2E9E5B' }} />
          <span style={{ flex: t.noShows, background: '#E08A1E' }} />
          <span style={{ flex: t.scheduled, background: '#C9D8FB' }} />
        </span>
        <span className="kpi-sub">{t.completed} done · {t.noShows} no-show · {t.scheduled} to go</span>
      </Kpi>
      <Kpi label="Upcoming appointments" to={`/appointments${query({ status: 'SCHEDULED', from: data.today })}`}>
        <span className="kpi-row">
          <span className="kpi-value">{totals.upcoming.toLocaleString('en-IN')}</span>
          <span className="spark" aria-hidden="true">
            {days.map((d) => (
              <span key={d.date} style={{ height: `${Math.max(12, Math.round((d.count / max) * 100))}%`,
                background: d.count === 0 ? '#D6E0F7' : d.date === insights.busiestDay ? '#3D6FE0' : '#9FB8F3' }} />
            ))}
          </span>
        </span>
        <span className="kpi-sub">Scheduled after now{insights.busiestDay ? ` · busiest ${dayShort(insights.busiestDay)}` : ''}</span>
      </Kpi>
      <Kpi label="Active patients" to="/patients?status=ACTIVE">
        <span className="kpi-value">{totals.patients.toLocaleString('en-IN')}</span>
        <span className="kpi-sub"><b className="kpi-up">+{insights.newPatients7d.toLocaleString('en-IN')}</b> registered in the last 7 days</span>
      </Kpi>
      <Kpi label="Active doctors" to="/doctors?status=ACTIVE">
        <span className="kpi-value">{totals.doctors.toLocaleString('en-IN')}</span>
        <span className="kpi-sub">{insights.doctorsAvailableToday} available today · {plural(insights.departments, 'department')}</span>
      </Kpi>
    </div>
  );
}

function UpNext({ data }: { data: Dashboard }) {
  const { timeZone } = useSettings();
  return (
    <section className="card up-next" aria-labelledby="next">
      <div className="card-head">
        <h2 id="next">Up next</h2>
        <Link to="/appointments">All appointments →</Link>
      </div>
      {data.next.length === 0 ? (
        <p className="empty-note">No upcoming appointments.</p>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Patient</th>
                  <th scope="col">Doctor</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.next.map((a) => (
                  <tr key={a.id}>
                    <td className="when">
                      <Link to={`/appointments/${a.id}`}>{time(a.startsAt, timeZone)}</Link>
                      {instantDay(a.startsAt, timeZone) !== dayShort(data.today) && <span className="sub">{instantDay(a.startsAt, timeZone)}</span>}
                    </td>
                    <td>
                      <div className="stack"><Link to={`/patients/${a.patient.id}`} className="strong">{a.patient.fullName}</Link><span className="mono">{a.patient.code}</span></div>
                    </td>
                    <td>
                      <div className="stack"><Link to={`/doctors/${a.doctor.id}`}>{a.doctor.fullName}</Link><span className="sub">{a.doctor.specialization}</span></div>
                    </td>
                    <td><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function Outcomes({ data, period, onPeriod }: { data: Dashboard; period: Period; onPeriod: (p: Period) => void }) {
  const { completed, cancelled, noShows } = data.totals;
  const closed = completed + cancelled + noShows;
  const share = (n: number) => (closed === 0 ? '—' : `${Math.round((n / closed) * 100)}% of closed`);
  const link = (status: string) => `/appointments${query({ status, from: data.period.from, to: data.period.to })}`;
  return (
    <section className="card outcomes" aria-labelledby="out">
      <div className="outcomes-head">
        <h2 id="out">Outcomes</h2>
        <div className="seg" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p.value} type="button" aria-pressed={period === p.value} onClick={() => onPeriod(p.value)}>{p.label}</button>
          ))}
        </div>
      </div>
      <div className="outcome-bar" aria-hidden="true">
        {closed === 0 ? <span style={{ flex: 1, background: '#EEF0F3' }} /> : (
          <>
            <span style={{ flex: completed, background: '#2E9E5B' }} />
            <span style={{ flex: cancelled, background: '#98A2B3' }} />
            <span style={{ flex: noShows, background: '#E08A1E' }} />
          </>
        )}
      </div>
      <div className="outcome-items">
        <Link to={link('COMPLETED')}><span className="o-label"><i style={{ background: '#2E9E5B' }} />Completed</span><span className="o-value">{completed.toLocaleString('en-IN')}</span><span className="o-share">{share(completed)}</span></Link>
        <Link to={link('CANCELLED')}><span className="o-label"><i style={{ background: '#98A2B3' }} />Cancelled</span><span className="o-value">{cancelled.toLocaleString('en-IN')}</span><span className="o-share">{share(cancelled)}</span></Link>
        <Link to={link('NO_SHOW')}><span className="o-label"><i style={{ background: '#E08A1E' }} />No-shows</span><span className="o-value">{noShows.toLocaleString('en-IN')}</span><span className="o-share">{share(noShows)}</span></Link>
      </div>
    </section>
  );
}

function attentionRow(item: AttentionItem, timeZone: string): { key: string; icon: ReactNode; title: string; detail: string; to: string } {
  const svg = (children: ReactNode) => (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B54708" strokeWidth="2">{children}</svg>
  );
  if (item.kind === 'NEEDS_OUTCOME') {
    return {
      key: 'outcome',
      icon: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
      title: `${plural(item.count, 'past appointment')} still Scheduled`,
      detail: 'Mark them completed or no-show',
      to: '/appointments?needsOutcome=true',
    };
  }
  if (item.kind === 'INACTIVE_DOCTOR') {
    return {
      key: `inactive-${item.doctorId}`,
      icon: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6M3 3l18 18" /></>),
      title: `${item.doctorName} is Inactive`,
      detail: item.todayCount > 0
        ? `${plural(item.todayCount, 'appointment')} today need a new doctor or time`
        : `${plural(item.count, 'upcoming appointment')} need a new doctor or time`,
      to: `/appointments?doctorId=${item.doctorId}&status=SCHEDULED`,
    };
  }
  const changed = item.changedAt ? new Date(item.changedAt).toLocaleDateString('en-GB', { timeZone, day: 'numeric', month: 'short' }) : null;
  return {
    key: `outside-${item.doctorId}`,
    icon: svg(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M12 14v3" /></>),
    title: `${plural(item.count, 'booking')} outside new availability`,
    detail: changed ? `${item.doctorName} changed hours on ${changed}` : `${item.doctorName}'s hours no longer cover them`,
    to: `/doctors/${item.doctorId}`,
  };
}

function Attention({ items }: { items: AttentionItem[] }) {
  const { timeZone } = useSettings();
  return (
    <section className="card attention" aria-labelledby="att">
      <div className="attention-head">
        <h2 id="att">Needs attention</h2>
        {items.length > 0 && <span className="count-pill" aria-label={`${items.length} items`}>{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <p className="empty-note">Nothing needs attention right now.</p>
      ) : (
        items.map((i) => {
          const r = attentionRow(i, timeZone);
          return (
            <Link key={r.key} className="att-item" to={r.to}>
              {r.icon}
              <span><b>{r.title}</b><small>{r.detail}</small></span>
            </Link>
          );
        })
      )}
    </section>
  );
}
