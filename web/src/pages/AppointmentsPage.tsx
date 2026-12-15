import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { AppointmentTable } from '../components/AppointmentTable';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonTable } from '../components/Loading';
import { PlusIcon } from '../components/PlusIcon';
import { Pagination } from '../components/Pagination';
import { useAsync } from '../hooks/useAsync';
import { STATUS_LABEL } from '../lib/format';

/** APT-9: appointments for a doctor or patient, by date range and status, ordered by start. */
export function AppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(
    ['doctorId', 'patientId', 'status', 'from', 'to', 'page'].map((k) => [k, params.get(k) ?? undefined]),
  );
  const list = useAsync(() => api.appointments(filters), params.toString());
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <section className="page-fill">
      <div className="page-head">
        <div>
          <h1>Appointments</h1>
          {list.data && <p className="page-sub">{countLabel(list.data.total)}</p>}
        </div>
        <Link className="button" to="/appointments/new"><PlusIcon />Book appointment</Link>
      </div>
      <section className="card" aria-label="Appointment list">
        <form className="card-filters" onSubmit={(e) => e.preventDefault()}>
          <label className="filter">
            Status
            <select aria-label="Status" value={filters.status ?? ''} onChange={(e) => set('status', e.target.value)}>
              <option value="">Any status</option>
              {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="filter">From <input type="date" value={filters.from ?? ''} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="filter">To <input type="date" value={filters.to ?? ''} onChange={(e) => set('to', e.target.value)} /></label>
          {(filters.doctorId || filters.patientId) && (
            <button type="button" className="link" onClick={() => setParams(new URLSearchParams())}>
              Clear doctor / patient filter
            </button>
          )}
        </form>
        <div className="card-body">
          {list.error && <ErrorBanner message={list.error} />}
          {list.loading && !list.data && <SkeletonTable columns={['Appointment', 'When', 'Doctor', 'Patient', 'Status']} />}
          {list.data && (
            <>
              <AppointmentTable items={list.data.items} />
              <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onPage={(p) => set('page', String(p))} />
            </>
          )}
        </div>
      </section>
    </section>
  );
}

function countLabel(total: number): string {
  return total === 1 ? '1 appointment' : `${total.toLocaleString('en-IN')} appointments`;
}
