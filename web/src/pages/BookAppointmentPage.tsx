import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import type { AppointmentSummary, NextDay, PatientDetail } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { Picker } from '../components/Picker';
import { SlotPicker } from '../components/SlotPicker';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { summarizeAvailability } from '../lib/availability';
import { loadAllDoctors } from '../lib/doctors';
import { addDaysTo, dateTime, dayShort, GENDER_LABEL, initials, rupees, time, todayIn } from '../lib/format';

const numberOrUndefined = (v: string | null) => (v ? Number(v) : undefined);

type CheckState = 'ok' | 'fail' | 'pending';

function Check({ state, children }: { state: CheckState; children: string }) {
  return (
    <li className={`check check-${state}`}>
      {state === 'ok' && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2E9E5B" strokeWidth="2.6" strokeLinecap="round"><path d="m5 12 4 4 10-10" /></svg>}
      {state === 'fail' && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#D92D20" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>}
      {state === 'pending' && <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#98A2B3" strokeWidth="2.2"><circle cx="12" cy="12" r="7" /></svg>}
      <span>{children}</span>
    </li>
  );
}

/** The patient's own Scheduled appointments that overlap [start, end), for the rule checks (APT-3 stays enforced by the API). */
export function overlaps(appointments: AppointmentSummary[], start: number, end: number): AppointmentSummary[] {
  return appointments.filter((a) => a.status === 'SCHEDULED' && Date.parse(a.startsAt) < end && Date.parse(a.endsAt) > start);
}

/** APT-1: choose a patient, a doctor, a date and one of the free slots; the summary shows the booking rules (UX-11). */
export function BookAppointmentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { timeZone } = useSettings();
  const today = todayIn(timeZone);
  const [doctorId, setDoctorId] = useState(numberOrUndefined(params.get('doctorId')));
  const [patientId, setPatientId] = useState(numberOrUndefined(params.get('patientId')));
  const [date, setDate] = useState(params.get('date') ?? today);
  const [stripStart, setStripStart] = useState(params.get('date') && params.get('date')! > today ? params.get('date')! : today);
  const [start, setStart] = useState<string | undefined>(params.get('start') ?? undefined);
  const [reason, setReason] = useState('');
  const [find, setFind] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);

  const doctors = useAsync(() => loadAllDoctors('ACTIVE'), 'doctors');
  const patient = useAsync(() => (patientId ? api.patient(patientId) : Promise.resolve(undefined)), `patient:${patientId}`);
  const doctor = useAsync(() => (doctorId ? api.doctor(doctorId) : Promise.resolve(undefined)), `doctor:${doctorId}`);
  const strip = useAsync(() => (doctorId ? api.availabilityDays(doctorId, stripStart, 7) : Promise.resolve(undefined)), `strip:${doctorId}:${stripStart}:${version}`);
  const day = useAsync(() => (doctorId ? api.schedule(doctorId, date) : Promise.resolve(undefined)), `day:${doctorId}:${date}:${version}`);

  const p: PatientDetail | undefined = patient.data;
  const d = doctor.data;
  const visibleDoctors = useMemo(() => {
    const needle = find.trim().toLowerCase();
    const list = doctors.data ?? [];
    if (!needle) return list;
    return list.filter((x) => `${x.fullName} ${x.specialization.name} ${x.department.name} ${x.code}`.toLowerCase().includes(needle));
  }, [doctors.data, find]);

  const chosenSlot = day.data?.slots.find((s) => s.start === start);
  const slotMs = (d?.slotMinutes ?? 0) * 60_000;
  const clash = p && start && d ? overlaps(p.appointments, Date.parse(start), Date.parse(start) + slotMs) : [];
  const upcoming = (p?.appointments ?? []).filter((a) => a.status === 'SCHEDULED' && Date.parse(a.startsAt) > Date.now())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const inactive = [p?.status === 'INACTIVE' ? 'Patient is Inactive' : '', d?.status === 'INACTIVE' ? 'Doctor is Inactive' : ''].filter(Boolean).join(' · ');
  const ready = Boolean(doctorId && patientId && start && chosenSlot && clash.length === 0 && !inactive);
  const firstName = p?.fullName.split(' ')[0] ?? 'the patient';
  const doctorLabel = d ? d.fullName.replace(/^Dr\.?\s+/i, 'Dr ') : '';

  async function submit() {
    if (!doctorId || !patientId || !start) return;
    setSaving(true);
    setError(undefined);
    setFields({});
    try {
      const appt = await api.book({ doctorId, patientId, startsAt: start, reason });
      navigate(`/appointments/${appt.id}`);
    } catch (err) {
      if (err instanceof ApiError) setFields(err.fields);
      setError(err instanceof Error ? err.message : String(err));
      if (err instanceof ApiError && err.status === 409) {
        setStart(undefined);
        setVersion((v) => v + 1);
      }
    } finally {
      setSaving(false);
    }
  }

  const days: NextDay[] = strip.data ?? [];

  return (
    <section className="book">
      <div className="page-head">
        <div>
          <nav aria-label="Breadcrumb" className="crumbs"><Link to="/appointments">Appointments</Link> <span aria-hidden="true">/</span> New</nav>
          <h1>Book an appointment</h1>
        </div>
      </div>
      {error && <ErrorBanner message={error} />}
      <div className="book-grid">
        <div className="book-main">
          <section className="card step" aria-labelledby="s1">
            <div className="step-head"><span className="step-no">1</span><h2 id="s1">Patient</h2></div>
            {p ? (
              <div className="patient-chip">
                <span className="avatar-lg" aria-hidden="true">{initials(p.fullName)}</span>
                <div className="patient-chip-text">
                  <span className="pc-name">{p.fullName} <span className="mono">{p.code}</span></span>
                  <span className="pc-sub">{p.age} yrs · {GENDER_LABEL[p.gender] ?? p.gender} · {p.phone}</span>
                </div>
                <span className={`badge badge-${p.status.toLowerCase()}`}>{p.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span>
                <button type="button" className="secondary small" aria-label="Change patient" onClick={() => setPatientId(undefined)}>Change</button>
              </div>
            ) : (
              <Picker
                label="Patient"
                hint="Search by name, phone or patient code, for example P-000200"
                value={patientId}
                error={fields.patientId}
                search={async (q) => (await api.patients({ q, status: 'ACTIVE' })).items.map((x) => ({ id: x.id, label: `${x.fullName} (${x.code})` }))}
                onChange={(id) => setPatientId(id)}
              />
            )}
            {p && (
              <p className="step-note">
                {upcoming.length > 0
                  ? <>Already booked: {upcoming.slice(0, 3).map((a) => `${dayShort(todayIn(timeZone, new Date(a.startsAt)))}, ${time(a.startsAt, timeZone)} with ${a.doctor.fullName.replace(/^Dr\.?\s+/i, 'Dr ')}`).join('; ')}. </>
                  : <>No other upcoming bookings. </>}
                Overlapping bookings for this patient are blocked automatically.
              </p>
            )}
          </section>

          <section className="card step" aria-labelledby="s2">
            <div className="step-head">
              <span className="step-no">2</span><h2 id="s2">Doctor</h2>
              <label className="mini-search">
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                <input aria-label="Find a doctor" placeholder="Name or specialization" value={find} onChange={(e) => setFind(e.target.value)} />
              </label>
            </div>
            {fields.doctorId && <small className="field-error">{fields.doctorId}</small>}
            <div className="doctor-grid" role="group" aria-label="Doctors">
              {doctors.loading && !doctors.data && <p className="muted">Loading doctors…</p>}
              {visibleDoctors.map((x) => (
                <button type="button" key={x.id} className={`doctor-card${x.id === doctorId ? ' on' : ''}`} aria-pressed={x.id === doctorId}
                  onClick={() => { setDoctorId(x.id); setStart(undefined); }}>
                  <span className="dc-name">{x.fullName}</span>
                  <span className="dc-sub">{x.specialization.name} · {x.department.name}</span>
                  <span className="dc-fee">{rupees(x.feePaise)} · {x.slotMinutes} min slots</span>
                </button>
              ))}
              {doctors.data && visibleDoctors.length === 0 && <p className="muted">No doctors match.</p>}
            </div>
          </section>

          <section className="card step" aria-labelledby="s3">
            <div className="step-head">
              <span className="step-no">3</span><h2 id="s3">Date and time</h2>
              {d && <span className="step-aside">{summarizeAvailability(d.availability)}</span>}
            </div>
            {!doctorId ? (
              <p className="muted">Choose a doctor to see free slots.</p>
            ) : (
              <>
                <div className="strip-wrap">
                  <button type="button" className="secondary small strip-nav" aria-label="Earlier days" disabled={stripStart <= today}
                    onClick={() => setStripStart((s) => { const n = addDaysTo(s, -7); return n < today ? today : n; })}>‹</button>
                  <div className="strip" role="group" aria-label="Days">
                    {days.map((x) => {
                      const on = x.date === date;
                      const off = !x.available;
                      const dow = dayShort(x.date).split(' ');
                      return (
                        <button type="button" key={x.date} className={`strip-day${on ? ' on' : ''}${off ? ' off' : ''}`} disabled={off} aria-pressed={on}
                          aria-label={`${dayShort(x.date)}, ${off ? 'not available' : `${x.free} free`}`}
                          onClick={() => { setDate(x.date); setStart(undefined); }}>
                          <span className="sd-dow">{dow[0]}</span>
                          <span className="sd-num">{dow[1]}</span>
                          <span className="sd-note">{off ? 'Not available' : `${x.free} free`}</span>
                        </button>
                      );
                    })}
                    {strip.loading && days.length === 0 && Array.from({ length: 7 }, (_, i) => <span key={i} className="strip-day skel-day" />)}
                  </div>
                  <button type="button" className="secondary small strip-nav" aria-label="Later days" onClick={() => setStripStart((s) => addDaysTo(s, 7))}>›</button>
                </div>
                {day.error && <ErrorBanner message={day.error} />}
                {day.data && <SlotPicker slots={day.data.slots} selected={start} onSelect={setStart} />}
                {fields.startsAt && <small className="field-error">{fields.startsAt}</small>}
              </>
            )}
            <label className="reason">
              <span>Reason for visit <span className="label-optional">(optional)</span></span>
              <textarea rows={2} value={reason} maxLength={300} placeholder="e.g. Follow-up after ECG" onChange={(e) => setReason(e.target.value)} />
              {fields.reason && <small className="field-error">{fields.reason}</small>}
            </label>
          </section>
        </div>

        <aside className="card summary" aria-labelledby="sum">
          <div className="summary-head"><h2 id="sum">Summary</h2></div>
          <dl className="summary-list">
            <dt>Patient</dt><dd className="strong">{p ? p.fullName : <span className="muted">Not chosen</span>}</dd>
            <dt>Doctor</dt><dd className="strong">{d ? (<>{doctorLabel}<br /><span className="sub">{d.specialization.name}</span></>) : <span className="muted">Not chosen</span>}</dd>
            <dt>When</dt><dd className="strong tnum">{start ? `${dayShort(date)} ${date.slice(0, 4)}, ${time(start, timeZone)}` : 'Choose a time'}</dd>
            <dt>Length</dt><dd>{d ? `${d.slotMinutes} minutes` : '—'}</dd>
            <dt>Fee</dt><dd>{d ? rupees(d.feePaise) : '—'}</dd>
          </dl>
          <ul className="checks" aria-label="Booking rules">
            <Check state={start && chosenSlot ? 'ok' : 'pending'}>{d ? `Inside ${doctorLabel}'s availability` : 'Inside the doctor’s availability'}</Check>
            <Check state={!p || !start ? 'pending' : clash.length ? 'fail' : 'ok'}>
              {clash.length && clash[0]
                ? `Overlaps ${firstName}'s booking: ${dateTime(clash[0].startsAt, timeZone)} with ${clash[0].doctor.fullName.replace(/^Dr\.?\s+/i, 'Dr ')}`
                : `No overlap with ${firstName}'s other bookings`}
            </Check>
            <Check state={!p || !d ? 'pending' : inactive ? 'fail' : 'ok'}>{inactive || 'Doctor and patient are Active'}</Check>
          </ul>
          <div className="summary-foot">
            <button type="button" className="confirm" disabled={!ready || saving} onClick={() => void submit()}>{saving ? 'Booking…' : 'Confirm booking'}</button>
            <Link className="summary-cancel" to="/appointments">Cancel</Link>
            <p>If someone books this slot first, you'll be asked to choose another. The patient is never double-booked.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}
