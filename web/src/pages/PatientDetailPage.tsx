import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { AppointmentSummary } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { SkeletonDetail } from '../components/Loading';
import { StatusBadge } from '../components/StatusBadge';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { dayShort, GENDER_LABEL, initials, plural, time, todayIn } from '../lib/format';

function dateLong(iso: string, timeZone: string, withYear = true): string {
  return `${dayShort(todayIn(timeZone, new Date(iso)))}${withYear ? ` ${new Date(iso).toLocaleDateString('en-GB', { timeZone, year: 'numeric' })}` : ''}`;
}

function Chips({ title, items, tone }: { title: string; items: string[]; tone: 'allergy' | 'plain' | 'med' }) {
  return (
    <div className="mh-group">
      <span className={tone === 'allergy' ? 'mh-title mh-danger' : 'mh-title'}>{title}</span>
      {items.length === 0 ? <span className="sub">None recorded</span> : (
        <div className="chip-list">{items.map((x) => <span key={x} className={`tag tag-${tone}`}>{x}</span>)}</div>
      )}
    </div>
  );
}

/** PAT-3: the patient record as designed (UX-13). Medical history is shown only here (PAT-8). */
export function PatientDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { timeZone } = useSettings();
  const [error, setError] = useState<string>();
  const patient = useAsync(() => api.patient(id), id);

  async function remove() {
    if (!window.confirm('Delete this patient? This cannot be undone.')) return;
    try {
      await api.deletePatient(Number(id));
      navigate('/patients');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (patient.loading && !patient.data) return <SkeletonDetail sections={[6, 5]} />;
  if (patient.error || !patient.data) return <ErrorBanner message={patient.error ?? 'Patient not found'} />;
  const p = patient.data;
  const h = p.medicalHistory;
  const now = Date.now();
  // PAT-3: split by time, so a future Cancelled appointment is shown in Upcoming with its badge.
  const upcoming = p.appointments.filter((a) => Date.parse(a.startsAt) >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const upcomingIds = new Set(upcoming.map((a) => a.id));
  const past = p.appointments.filter((a) => !upcomingIds.has(a.id));
  const visits = past.filter((a) => a.status === 'COMPLETED').length;
  const noShows = past.filter((a) => a.status === 'NO_SHOW').length;
  const contact = [p.emergencyContact.name, p.emergencyContact.phone].filter(Boolean).join(' · ');

  return (
    <section className="patient">
      <nav aria-label="Breadcrumb" className="crumbs"><Link to="/patients">Patients</Link> <span aria-hidden="true">/</span> {p.fullName}</nav>
      <section className="card profile">
        <span className="avatar-xl" aria-hidden="true">{initials(p.fullName)}</span>
        <div className="profile-text">
          <div className="profile-line">
            <h1>{p.fullName}</h1>
            <span className="mono">{p.code}</span>
            <StatusBadge status={p.status} />
          </div>
          <div className="profile-facts">
            <span>{p.age} yrs · {GENDER_LABEL[p.gender] ?? p.gender}</span>
            <span>Born {new Date(`${p.dateOfBirth}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })}</span>
            <span>Blood group <strong>{h.bloodGroup === 'UNKNOWN' || !h.bloodGroup ? 'Unknown' : h.bloodGroup}</strong></span>
            <span>Registered {new Date(p.registeredAt).toLocaleDateString('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </div>
        </div>
        <div className="profile-actions">
          <Link className="button secondary" to={`/patients/${p.id}/edit`}>Edit details</Link>
          {p.status === 'ACTIVE' && <Link className="button" to={`/appointments/new?patientId=${p.id}`}>Book appointment</Link>}
          {p.appointments.length === 0 && <button type="button" className="secondary danger-outline" onClick={remove}>Delete</button>}
        </div>
      </section>
      {error && <ErrorBanner message={error} />}
      <div className="patient-cols">
        <div className="patient-left">
          <section className="card" aria-labelledby="med">
            <div className="card-head">
              <h2 id="med">Medical history</h2>
              <span className="lock-note">
                <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                Shown on this page only
              </span>
            </div>
            <div className="mh" aria-label="Medical history">
              <Chips title="Allergies" items={h.allergies} tone="allergy" />
              <Chips title="Chronic conditions" items={h.chronicConditions} tone="plain" />
              <Chips title="Current medications" items={h.currentMedications} tone="med" />
              <div className="mh-group">
                <span className="mh-title">Notes</span>
                <p className="prewrap mh-notes">{h.notes ?? '—'}</p>
              </div>
            </div>
          </section>
          <section className="card" aria-labelledby="con">
            <div className="card-head"><h2 id="con">Contact</h2></div>
            <dl className="kv">
              <dt>Phone</dt><dd>{p.phone}</dd>
              <dt>Email</dt><dd>{p.email ?? '—'}</dd>
              <dt>Address</dt><dd>{p.address ?? '—'}</dd>
              <dt>Emergency contact</dt><dd>{contact || '—'}</dd>
            </dl>
          </section>
        </div>
        <div className="patient-right">
          <section className="card upcoming" aria-labelledby="up">
            <h2 id="up">Upcoming</h2>
            {upcoming.length === 0 && <p className="sub">No upcoming appointments.</p>}
            {upcoming.map((a) => <UpcomingCard key={a.id} a={a} timeZone={timeZone} />)}
          </section>
          <section className="card" aria-labelledby="past">
            <div className="card-head">
              <h2 id="past">Past appointments</h2>
              <span className="sub">{plural(visits, 'visit')} · {plural(noShows, 'no-show')}</span>
            </div>
            {past.length === 0 ? <p className="empty-note">No past appointments.</p> : (
              <div className="table-wrap">
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th scope="col">ID</th><th scope="col">Date</th><th scope="col">Doctor</th><th scope="col">Status</th></tr>
                    </thead>
                    <tbody>
                      {past.map((a) => (
                        <tr key={a.id}>
                          <td><Link to={`/appointments/${a.id}`} className="mono ink">{a.code}</Link></td>
                          <td><div className="stack"><span>{dateLong(a.startsAt, timeZone)}</span><span className="sub">{time(a.startsAt, timeZone)}</span></div></td>
                          <td><div className="stack"><Link to={`/doctors/${a.doctor.id}`}>{a.doctor.fullName}</Link><span className="sub">{a.doctor.specialization}</span></div></td>
                          <td><StatusBadge status={a.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}

function UpcomingCard({ a, timeZone }: { a: AppointmentSummary; timeZone: string }) {
  const d = new Date(a.startsAt);
  return (
    <div className="up-card">
      <div className="date-tile" aria-hidden="true">
        <span>{d.toLocaleDateString('en-GB', { timeZone, month: 'short' })}</span>
        <b>{d.toLocaleDateString('en-GB', { timeZone, day: 'numeric' })}</b>
      </div>
      <div className="up-text">
        <span className="up-when">{dateLong(a.startsAt, timeZone)} · {time(a.startsAt, timeZone)}–{time(a.endsAt, timeZone)}</span>
        <span className="sub">{a.doctor.fullName} · {a.doctor.specialization} · <span className="mono">{a.code}</span></span>
      </div>
      <StatusBadge status={a.status} />
      <Link className="button secondary small" to={`/appointments/${a.id}`}>{a.status === 'SCHEDULED' ? 'Reschedule' : 'View'}</Link>
    </div>
  );
}
