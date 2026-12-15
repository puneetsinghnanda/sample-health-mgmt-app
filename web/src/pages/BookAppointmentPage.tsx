import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { ErrorBanner } from '../components/ErrorBanner';
import { Field } from '../components/Field';
import { ErrorIcon, Picker } from '../components/Picker';
import { SlotPicker } from '../components/SlotPicker';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { todayIn } from '../lib/format';

const numberOrUndefined = (v: string | null) => (v ? Number(v) : undefined);

/** APT-1: choose a doctor, a patient, a date and one of the free slots. */
export function BookAppointmentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { timeZone } = useSettings();
  const [doctorId, setDoctorId] = useState(numberOrUndefined(params.get('doctorId')));
  const [patientId, setPatientId] = useState(numberOrUndefined(params.get('patientId')));
  const [labels, setLabels] = useState({ doctor: '', patient: '' });
  const [date, setDate] = useState(params.get('date') ?? todayIn(timeZone));
  const [start, setStart] = useState<string | undefined>(params.get('start') ?? undefined);
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  // Labels for ids that arrive in the URL (from a doctor's or patient's page).
  useAsync(async () => {
    const [d, p] = await Promise.all([
      doctorId && !labels.doctor ? api.doctor(doctorId) : undefined,
      patientId && !labels.patient ? api.patient(patientId) : undefined,
    ]);
    setLabels((l) => ({
      doctor: l.doctor || (d ? `${d.fullName} (${d.code}) · ${d.specialization.name}` : ''),
      patient: l.patient || (p ? `${p.fullName} (${p.code})` : ''),
    }));
  }, `${doctorId}:${patientId}`);
  const day = useAsync(() => (doctorId ? api.schedule(doctorId, date) : Promise.resolve(undefined)), `${doctorId}:${date}`);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!doctorId || !patientId || !start) {
      setFields({
        ...(doctorId ? {} : { doctorId: 'Choose a doctor' }),
        ...(patientId ? {} : { patientId: 'Choose a patient' }),
        ...(start ? {} : { startsAt: 'Choose a free slot' }),
      });
      return;
    }
    setSaving(true);
    setError(undefined);
    setFields({});
    try {
      const appt = await api.book({ doctorId, patientId, startsAt: start, reason });
      navigate(`/appointments/${appt.id}`);
    } catch (err) {
      if (err instanceof ApiError) setFields(err.fields);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const doctorName = labels.doctor.split(' (')[0];

  return (
    <section>
      <h1>Book appointment</h1>
      {error && <ErrorBanner message={error} />}
      <form className="form card book-form" onSubmit={submit} noValidate>
        <div className="card-section">
          <h2>Doctor and patient</h2>
          <Picker
            label="Doctor"
            value={doctorId}
            selectedLabel={labels.doctor}
            error={fields.doctorId}
            search={async (q) =>
              (await api.doctors({ q, status: 'ACTIVE' })).items.map((d) => ({ id: d.id, label: `${d.fullName} (${d.code}) · ${d.specialization.name}` }))
            }
            onChange={(id, label) => {
              setDoctorId(id);
              setLabels((l) => ({ ...l, doctor: label }));
              setStart(undefined);
            }}
          />
          <Picker
            label="Patient"
            hint="Search by name or patient code, for example P-000200"
            value={patientId}
            selectedLabel={labels.patient}
            error={fields.patientId}
            search={async (q) =>
              (await api.patients({ q, status: 'ACTIVE' })).items.map((p) => ({ id: p.id, label: `${p.fullName} (${p.code})` }))
            }
            onChange={(id, label) => {
              setPatientId(id);
              setLabels((l) => ({ ...l, patient: label }));
            }}
          />
        </div>
        <div className="card-section">
          <h2>Date and time</h2>
          <Field label="Date">
            <input type="date" value={date} min={todayIn(timeZone)} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setStart(undefined); } }} />
          </Field>
          <fieldset className="time-field">
            <legend>Time</legend>
            {doctorId ? (
              doctorName && <p className="field-hint">Free slots for {doctorName} on {longDate(date)}</p>
            ) : (
              <p className="field-hint">Choose a doctor to see free slots.</p>
            )}
            {day.error && <ErrorBanner message={day.error} />}
            {day.data && <SlotPicker slots={day.data.slots} selected={start} onSelect={setStart} />}
            {fields.startsAt && <small className="field-error with-icon"><ErrorIcon />{fields.startsAt}</small>}
          </fieldset>
        </div>
        <div className="card-section">
          <h2>Visit details</h2>
          <Field label="Reason for visit" optional error={fields.reason}>
            <textarea rows={3} value={reason} maxLength={300} placeholder="For example: follow-up on blood pressure" onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <div className="card-section form-actions">
          <button type="button" className="secondary" onClick={() => navigate(-1)}>Cancel</button>
          <button type="submit" disabled={saving}>{saving ? 'Booking…' : 'Book appointment'}</button>
        </div>
      </form>
    </section>
  );
}

/** "2026-12-25" as "25 Dec 2026". */
function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}
