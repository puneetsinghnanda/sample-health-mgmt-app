import { Link, useSearchParams } from 'react-router-dom';
import { api, query } from '../api/client';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonTable } from '../components/Loading';
import { Pagination } from '../components/Pagination';
import { PlusIcon } from '../components/PlusIcon';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { rupees, todayIn } from '../lib/format';
import { Select, STATUS_FILTER } from '../components/Select';

/**
 * DOC-2: 20 per page by name; filter by department, specialization and status; search name or code.
 * HMS-6: "Today" counts each doctor's appointments today and links to them.
 */
export function DoctorsPage() {
  const [params, setParams] = useSearchParams();
  const { timeZone } = useSettings();
  const today = todayIn(timeZone);
  const filters = {
    q: params.get('q') ?? '',
    departmentId: params.get('departmentId') ?? '',
    specializationId: params.get('specializationId') ?? '',
    status: params.get('status') ?? '',
    page: params.get('page') ?? '1',
  };
  const list = useAsync(() => api.doctorsWithToday(filters), params.toString());
  const refs = useAsync(() => Promise.all([api.references('departments'), api.references('specializations')]), 'refs');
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
          <h1>Doctors</h1>
          {/* Always rendered, so the header keeps its height while the list loads. */}
          <p className="page-sub">{list.data && (list.data.total === 1 ? '1 doctor' : `${list.data.total.toLocaleString('en-IN')} doctors`)}</p>
        </div>
        <Link className="button" to="/doctors/new">
          <PlusIcon />
          Add doctor
        </Link>
      </div>
      <section className="card" aria-label="Doctor list">
        <form className="card-filters" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="filter">
            Search
            <input className="search-input" aria-label="Search by name or code" placeholder="Search name or D-0001" defaultValue={filters.q}
              onChange={(e) => set('q', e.target.value)} />
          </label>
          <label className="filter">
            Department
            <Select aria-label="Department" value={filters.departmentId} onChange={(v) => set('departmentId', v)}
              options={[{ value: '', label: 'All departments' }, ...(refs.data?.[0] ?? []).map((d) => ({ value: String(d.id), label: d.name }))]} />
          </label>
          <label className="filter">
            Specialization
            <Select aria-label="Specialization" value={filters.specializationId} onChange={(v) => set('specializationId', v)}
              options={[{ value: '', label: 'All specializations' }, ...(refs.data?.[1] ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} />
          </label>
          <label className="filter">
            Status
            <Select aria-label="Status" value={filters.status} onChange={(v) => set('status', v)} options={STATUS_FILTER} />
          </label>
        </form>
        <div className="card-body">
          {list.error && <ErrorBanner message={list.error} />}
          {list.loading && !list.data && <SkeletonTable columns={['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']} />}
          {list.data && (
            <>
              <div className="table-wrap">
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Code</th>
                        <th scope="col">Name</th>
                        <th scope="col">Specialization</th>
                        <th scope="col">Department</th>
                        <th scope="col" className="num">Fee</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="num">Today</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.items.map((d) => (
                        <tr key={d.id}>
                          <td className="code">{d.code}</td>
                          <td><Link className="cell-link" to={`/doctors/${d.id}`}>{d.fullName}</Link></td>
                          <td>{d.specialization.name}</td>
                          <td>{d.department.name}</td>
                          <td className="num">{rupees(d.feePaise)}</td>
                          <td><StatusBadge status={d.status} /></td>
                          <td className="num">{d.today_count === 0 ? '0' : <Link className="cell-link" to={`/appointments${query({ doctorId: d.id, from: today, to: today })}`}>{d.today_count}</Link>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {list.data.items.length === 0 && <p className="muted">No doctors match.</p>}
              <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onPage={(p) => set('page', String(p))} />
            </>
          )}
        </div>
      </section>
    </section>
  );
}
