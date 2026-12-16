import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { AppointmentStatus, StatusCounts } from '../api/types';
import { AppointmentPanel } from '../components/AppointmentPanel';
import { DatePicker } from '../components/DatePicker';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonTable } from '../components/Loading';
import { Pagination } from '../components/Pagination';
import { Picker } from '../components/Picker';
import { Select } from '../components/Select';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { loadAllDoctors } from '../lib/doctors';
import { addDaysTo, dayShort, plural, time, todayIn } from '../lib/format';

const CHIPS: Array<{ value: '' | AppointmentStatus; label: string; count: keyof StatusCounts }> = [
  { value: '', label: 'All', count: 'ALL' },
  { value: 'SCHEDULED', label: 'Scheduled', count: 'SCHEDULED' },
  { value: 'COMPLETED', label: 'Completed', count: 'COMPLETED' },
  { value: 'CANCELLED', label: 'Cancelled', count: 'CANCELLED' },
  { value: 'NO_SHOW', label: 'No-show', count: 'NO_SHOW' },
];

type Preset = 'any' | 'today' | 'tomorrow' | 'next7' | 'last7' | 'last30' | 'custom';

function presetRange(preset: Exclude<Preset, 'any' | 'custom'>, today: string): { from: string; to: string } {
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'tomorrow': return { from: addDaysTo(today, 1), to: addDaysTo(today, 1) };
    case 'next7': return { from: today, to: addDaysTo(today, 6) };
    case 'last7': return { from: addDaysTo(today, -6), to: today };
    case 'last30': return { from: addDaysTo(today, -29), to: today };
  }
}

/** APT-9 as redesigned (UX-5, UX-12): filters, status chips with counts, the table and a detail side panel. */
export function AppointmentsPage() {
  const { timeZone } = useSettings();
  const today = todayIn(timeZone);
  const [params, setParams] = useSearchParams();
  // With no filter at all the list shows today; "Any date" is range=any.
  const untouched = [...params.keys()].every((k) => k === 'selected');
  const anyDate = params.get('range') === 'any';
  const from = anyDate ? undefined : (params.get('from') ?? (untouched ? today : undefined));
  const to = anyDate ? undefined : (params.get('to') ?? (untouched ? today : undefined));
  const filters = {
    doctorId: params.get('doctorId') ?? undefined,
    patientId: params.get('patientId') ?? undefined,
    status: params.get('status') ?? undefined,
    needsOutcome: params.get('needsOutcome') ?? undefined,
    from, to,
    page: params.get('page') ?? undefined,
  };
  const selected = params.get('selected') ? Number(params.get('selected')) : undefined;
  const [version, setVersion] = useState(0);
  const list = useAsync(() => api.appointments(filters), `${JSON.stringify(filters)}:${version}`);
  const doctors = useAsync(() => loadAllDoctors(), 'all-doctors');
  const patient = useAsync(() => (filters.patientId ? api.patient(filters.patientId) : Promise.resolve(undefined)), `p:${filters.patientId}`);

  const set = (updates: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    // Writing the defaults out, so that a later change does not bring today's default back.
    if (untouched) {
      if (from) next.set('from', from);
      if (to) next.set('to', to);
    }
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in updates) && !('selected' in updates)) next.delete('page');
    setParams(next);
  };

  const preset: Preset = useMemo(() => {
    if (!from && !to) return 'any';
    for (const p of ['today', 'tomorrow', 'next7', 'last7', 'last30'] as const) {
      const r = presetRange(p, today);
      if (r.from === from && r.to === to) return p;
    }
    return 'custom';
  }, [from, to, today]);

  const setPreset = (value: string) => {
    if (value === 'any') set({ from: undefined, to: undefined, range: 'any' });
    else if (value === 'custom') set({ from: from ?? today, to: to ?? today, range: undefined });
    else {
      const r = presetRange(value as Exclude<Preset, 'any' | 'custom'>, today);
      set({ from: r.from, to: r.to, range: undefined });
    }
  };

  const counts = list.data?.counts;
  const multiDay = !(from && to && from === to);
  const filtered = Boolean(filters.doctorId || filters.patientId || filters.needsOutcome);

  return (
    <section className="appts">
      <div className="page-head">
        <div>
          <p className="page-sub">Ordered by start time · 20 per page</p>
          <h1>Appointments</h1>
        </div>
      </div>
      <form className="card filterbar" onSubmit={(e) => e.preventDefault()} aria-label="Filters">
        <label className="filter">
          Date range
          <Select aria-label="Date range" value={preset} onChange={setPreset}
            options={[
              { value: 'today', label: `Today, ${dayShort(today).split(' ').slice(1).join(' ')}` },
              { value: 'tomorrow', label: 'Tomorrow' },
              { value: 'next7', label: 'Next 7 days' },
              { value: 'last7', label: 'Last 7 days' },
              { value: 'last30', label: 'Last 30 days' },
              { value: 'any', label: 'Any date' },
              { value: 'custom', label: 'Custom range' },
            ]} />
        </label>
        {preset === 'custom' && (
          <>
            <label className="filter">From <DatePicker aria-label="From" clearable placeholder="Any date" value={from ?? ''} onChange={(v) => set({ from: v || undefined, range: v || to ? undefined : 'any' })} /></label>
            <label className="filter">To <DatePicker aria-label="To" clearable placeholder="Any date" value={to ?? ''} onChange={(v) => set({ to: v || undefined, range: v || from ? undefined : 'any' })} /></label>
          </>
        )}
        <label className="filter">
          Doctor
          <Select aria-label="Doctor" value={filters.doctorId ?? ''} onChange={(v) => set({ doctorId: v || undefined })}
            options={[{ value: '', label: 'All doctors' }, ...(doctors.data ?? []).map((d) => ({ value: String(d.id), label: d.fullName }))]} />
        </label>
        <div className="filter patient-filter">
          <Picker
            label="Patient"
            value={filters.patientId ? Number(filters.patientId) : undefined}
            selectedLabel={patient.data ? `${patient.data.fullName} (${patient.data.code})` : filters.patientId ? '…' : ''}
            search={async (q) => (await api.patients({ q })).items.map((x) => ({ id: x.id, label: `${x.fullName} (${x.code})` }))}
            onChange={(id) => set({ patientId: id ? String(id) : undefined })}
          />
        </div>
        <div className="chips" role="group" aria-label="Status">
          {CHIPS.map((c) => {
            const on = (filters.status ?? '') === c.value;
            return (
              <button key={c.label} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on}
                disabled={Boolean(filters.needsOutcome)}
                onClick={() => set({ status: c.value || undefined })}>
                {c.label}<span>{counts ? counts[c.count].toLocaleString('en-IN') : '–'}</span>
              </button>
            );
          })}
        </div>
        {filters.needsOutcome && (
          <p className="filter-note">Showing Scheduled appointments whose start time has passed. <button type="button" className="link" onClick={() => set({ needsOutcome: undefined })}>Show all</button></p>
        )}
        {filtered && !filters.needsOutcome && (
          <button type="button" className="link clear-link" onClick={() => setParams(new URLSearchParams())}>Reset filters</button>
        )}
      </form>

      <div className="appts-split">
        <section className="card list-card" aria-label="Appointment list">
          {list.error && <ErrorBanner message={list.error} />}
          {list.loading && !list.data && <SkeletonTable columns={['ID', 'Time', 'Patient', 'Doctor', 'Status']} />}
          {list.data && (
            <>
              {list.data.items.length === 0 ? (
                <p className="empty-note">No appointments match.</p>
              ) : (
                <div className="table-wrap">
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">ID</th>
                          <th scope="col">Time</th>
                          <th scope="col">Patient</th>
                          <th scope="col">Doctor</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.data.items.map((a) => {
                          const needsOutcome = a.status === 'SCHEDULED' && Date.parse(a.startsAt) <= Date.now();
                          return (
                            <tr key={a.id} className={a.id === selected ? 'selected' : undefined}>
                              <td>
                                <button type="button" className="rowlink mono" aria-pressed={a.id === selected} aria-label={`Open ${a.code}`}
                                  onClick={() => set({ selected: String(a.id) })}>{a.code}</button>
                              </td>
                              <td className="when">
                                {time(a.startsAt, timeZone)}
                                {multiDay && <span className="sub">{dayShort(todayIn(timeZone, new Date(a.startsAt)))}</span>}
                              </td>
                              <td>
                                <div className="stack"><Link to={`/patients/${a.patient.id}`} className="strong">{a.patient.fullName}</Link><span className="mono">{a.patient.code}</span></div>
                              </td>
                              <td><Link to={`/doctors/${a.doctor.id}`}>{a.doctor.fullName}</Link></td>
                              <td className="nowrap">
                                <StatusBadge status={a.status} />
                                {needsOutcome && <span className="needs-outcome">Needs outcome</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onPage={(p) => set({ page: String(p) })} />
            </>
          )}
        </section>
        {selected ? (
          <AppointmentPanel key={selected} id={selected} onClose={() => set({ selected: undefined })} onChanged={() => setVersion((v) => v + 1)} />
        ) : (
          <aside className="card panel-side panel-empty" aria-label="Appointment details">
            <p className="empty-note">{list.data ? `Select an appointment (${plural(list.data.total, 'match', 'matches')}) to see its details, history and actions.` : ' '}</p>
          </aside>
        )}
      </div>
    </section>
  );
}
