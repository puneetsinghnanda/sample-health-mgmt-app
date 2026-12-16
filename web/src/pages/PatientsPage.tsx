import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonTable } from '../components/Loading';
import { Pagination } from '../components/Pagination';
import { PlusIcon } from '../components/PlusIcon';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { addDaysTo, dateTime, GENDER_LABEL, todayIn } from '../lib/format';
import { Select, STATUS_FILTER } from '../components/Select';

/** HMS-1: the hospital zone from settings; an invalid or missing zone falls back to the default. */
function startsAt(iso: string, timeZone: string | undefined): string {
  try {
    return dateTime(iso, timeZone || 'Asia/Kolkata');
  } catch {
    return dateTime(iso, 'Asia/Kolkata');
  }
}

/** HMS-50: the hospital-local day (YYYY-MM-DD) of an instant, with the same zone fallback as startsAt. */
function localDay(at: Date, timeZone: string | undefined): string {
  try {
    return todayIn(timeZone || 'Asia/Kolkata', at);
  } catch {
    return todayIn('Asia/Kolkata', at);
  }
}

/** HMS-50: registered today or on one of the 6 days before, by hospital-local date (the Dashboard tile's window). */
function isNewPatient(registeredAt: string, today: string, timeZone: string | undefined): boolean {
  const at = new Date(registeredAt);
  if (Number.isNaN(at.getTime())) return false;
  const day = localDay(at, timeZone);
  return day >= addDaysTo(today, -6) && day <= today;
}

/** PAT-2: newest first, 20 per page; search name, code or phone. No medical history here (PAT-8). */
export function PatientsPage() {
  const { timeZone } = useSettings();
  const [params, setParams] = useSearchParams();
  const filters = { q: params.get('q') ?? '', status: params.get('status') ?? '', page: params.get('page') ?? '1' };
  const list = useAsync(() => api.patients(filters), params.toString());
  const today = localDay(new Date(), timeZone);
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
          <h1>Patients</h1>
          {/* LIVE-1: every patient that matches the search, not only this page (total from the list response). */}
          {/* Always rendered, so the header keeps its height while the list loads. */}
          <p className="page-sub" aria-live="polite">
            {list.data && (list.data.total === 1 ? '1 patient' : `${list.data.total.toLocaleString('en-IN')} patients`)}
          </p>
        </div>
        <Link className="button" to="/patients/new"><PlusIcon />Register patient</Link>
      </div>
      <section className="card" aria-label="Patient list">
        <form className="card-filters" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="filter">
            Search
            <input className="search-input" aria-label="Search by name, code or phone" placeholder="Search name, P-000001 or phone" defaultValue={filters.q}
              onChange={(e) => set('q', e.target.value)} />
          </label>
          <label className="filter">
            Status
            <Select aria-label="Status" value={filters.status} onChange={(v) => set('status', v)} options={STATUS_FILTER} />
          </label>
        </form>
        <div className="card-body">
          {list.error && <ErrorBanner message={list.error} />}
          {list.loading && !list.data && <SkeletonTable columns={['Code', 'Name', 'Age', 'Gender', 'Phone', 'Status', 'Next appointment']} />}
          {list.data && (
            <>
              <div className="table-wrap">
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Code</th>
                        <th scope="col">Name</th>
                        <th scope="col" className="num">Age</th>
                        <th scope="col">Gender</th>
                        <th scope="col">Phone</th>
                        <th scope="col">Status</th>
                        <th scope="col">Next appointment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.items.map((p) => (
                        <tr key={p.id}>
                          <td className="code">{p.code}</td>
                          <td>
                            <Link className="cell-link" to={`/patients/${p.id}`}>{p.fullName}</Link>
                            {isNewPatient(p.registeredAt, today, timeZone) && (
                              <span className="badge badge-new">
                                <span aria-hidden="true">New</span>
                                <span className="sr-only">New patient</span>
                              </span>
                            )}
                          </td>
                          <td className="num">{p.age}</td>
                          <td>{GENDER_LABEL[p.gender] ?? p.gender}</td>
                          <td>{p.phone}</td>
                          <td><StatusBadge status={p.status} /></td>
                          <td>
                            {p.next_appointment ? (
                              <Link to={`/appointments/${p.next_appointment.id}`}>
                                {startsAt(p.next_appointment.starts_at, timeZone)} · {p.next_appointment.doctor_name}
                              </Link>
                            ) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {list.data.items.length === 0 && <p className="muted">No patients match.</p>}
              <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onPage={(p) => set('page', String(p))} />
            </>
          )}
        </div>
      </section>
    </section>
  );
}
