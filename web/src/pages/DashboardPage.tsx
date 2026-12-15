import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, query } from '../api/client';
import type { Period } from '../api/types';
import { AppointmentTable } from '../components/AppointmentTable';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonDashboard } from '../components/Loading';
import { useAsync } from '../hooks/useAsync';

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

/** PRD §4.4. Every tile links to the list it counts (DSH-8). */
export function DashboardPage() {
  const [period, setPeriod] = useState<Period>('today');
  const { data, error, loading } = useAsync(() => api.dashboard(period), period);

  const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? '';

  return (
    <section className="dash page-fill">
      <div className="page-head dash-head">
        <div>
          <h1>Dashboard</h1>
          <p className="page-sub">Counts for the selected period</p>
        </div>
        <label className="period">
          Period{' '}
          <span className="select-wrap">
            <select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </label>
      </div>
      {error && <ErrorBanner message={error} />}
      {loading && !data && <SkeletonDashboard columns={['Appointment', 'When', 'Doctor', 'Patient', 'Status']} />}
      {data && (
        <>
          <div className="tile-groups">
            <section className="tile-group tile-group-3" aria-labelledby="dash-all-time">
              <h2 id="dash-all-time" className="group-title">All time</h2>
              <div className="tiles">
                <Tile label="Total patients" value={data.totals.patients} to="/patients?status=ACTIVE" />
                <Tile label="Total doctors" value={data.totals.doctors} to="/doctors?status=ACTIVE" />
                <Tile label="Upcoming appointments" value={data.totals.upcoming} to={`/appointments${query({ status: 'SCHEDULED', from: data.today })}`} />
              </div>
            </section>
            <section className="tile-group tile-group-4" aria-labelledby="dash-period">
              <h2 id="dash-period" className="group-title">{periodLabel}</h2>
              <div className="tiles">
                <Tile label="Appointments today" value={data.totals.appointmentsToday} to={`/appointments${query({ from: data.today, to: data.today })}`} />
                <Tile
                  label="Completed"
                  dot="completed"
                  value={data.totals.completed}
                  to={`/appointments${query({ status: 'COMPLETED', from: data.period.from, to: data.period.to })}`}
                />
                <Tile
                  label="Cancelled"
                  dot="cancelled"
                  value={data.totals.cancelled}
                  to={`/appointments${query({ status: 'CANCELLED', from: data.period.from, to: data.period.to })}`}
                />
                <Tile
                  label="No-shows"
                  dot="no_show"
                  value={data.totals.noShows}
                  to={`/appointments${query({ status: 'NO_SHOW', from: data.period.from, to: data.period.to })}`}
                />
              </div>
            </section>
          </div>
          <section className="card" aria-labelledby="dash-next">
            <div className="card-head">
              <h2 id="dash-next">Next appointments</h2>
            </div>
            <div className="card-body">
              <AppointmentTable items={data.next} />
            </div>
          </section>
        </>
      )}
    </section>
  );
}

function Tile({ label, value, to, dot }: { label: string; value: number; to: string; dot?: string }) {
  return (
    <Link className="tile" to={to}>
      <span className="tile-label">
        {dot && <span className={`dot dot-${dot}`} aria-hidden="true" />}
        {label}
      </span>
      <span className={value === 0 ? 'tile-value tile-value-zero' : 'tile-value'}>{value}</span>
    </Link>
  );
}
