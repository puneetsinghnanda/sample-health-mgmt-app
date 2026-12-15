import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { AppointmentTable } from '../components/AppointmentTable';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonTable } from '../components/Loading';
import { PlusIcon } from '../components/PlusIcon';
import { Pagination } from '../components/Pagination';
import { useAsync } from '../hooks/useAsync';
import { STATUS_LABEL } from '../lib/format';
import { DatePicker } from '../components/DatePicker';
import { Select } from '../components/Select';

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
          {/* Always rendered, so the header keeps its height while the list loads. */}
          <p className="page-sub">{list.data && countLabel(list.data.total)}</p>
        </div>
        <Link className="button" to="/appointments/new"><PlusIcon />Book appointment</Link>
      </div>
      <section className="card" aria-label="Appointment list">
        <form className="card-filters" onSubmit={(e) => e.preventDefault()}>
          <label className="filter">
            Status
            <Select aria-label="Status" value={filters.status ?? ''} onChange={(v) => set('status', v)}
              options={[{ value: '', label: 'Any status' }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))]} />
          </label>
          <label className="filter">From <DatePicker aria-label="From" clearable placeholder="Any date" value={filters.from ?? ''} onChange={(v) => set('from', v)} /></label>
          <label className="filter">To <DatePicker aria-label="To" clearable placeholder="Any date" value={filters.to ?? ''} onChange={(v) => set('to', v)} /></label>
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
