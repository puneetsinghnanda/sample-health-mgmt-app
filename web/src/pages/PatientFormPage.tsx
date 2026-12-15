import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import type { PatientDetail } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { ErrorSummary, fieldId } from '../components/ErrorSummary';
import { Field } from '../components/Field';
import { ListInput } from '../components/ListInput';
import { Loading } from '../components/Loading';
import { useAsync } from '../hooks/useAsync';
import { GENDER_LABEL } from '../lib/format';

/** HMS-49 REQ-9: field keys to labels, in form order, for the error summary. */
const LABELS = {
  fullName: 'Full name', dateOfBirth: 'Date of birth', gender: 'Gender', status: 'Status', phone: 'Phone', email: 'Email',
  address: 'Address', emergencyContact: 'Emergency contact name', bloodGroup: 'Blood group', medicalNotes: 'Medical notes',
};

const BLOOD_GROUPS =['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN'];

interface Form {
  fullName: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  email: string;
  address: string;
  emergencyName: string;
  emergencyPhone: string;
  bloodGroup: string;
  allergies: string[];
  chronicConditions: string[];
  currentMedications: string[];
  medicalNotes: string;
  status: string;
}

const EMPTY: Form = {
  fullName: '', dateOfBirth: '', gender: '', phone: '', email: '', address: '', emergencyName: '', emergencyPhone: '',
  bloodGroup: '', allergies: [], chronicConditions: [], currentMedications: [], medicalNotes: '', status: 'ACTIVE',
};

function fromPatient(p: PatientDetail): Form {
  return {
    fullName: p.fullName, dateOfBirth: p.dateOfBirth, gender: p.gender, phone: p.phone, email: p.email ?? '',
    address: p.address ?? '', emergencyName: p.emergencyContact.name ?? '', emergencyPhone: p.emergencyContact.phone ?? '',
    bloodGroup: p.medicalHistory.bloodGroup ?? '', allergies: p.medicalHistory.allergies,
    chronicConditions: p.medicalHistory.chronicConditions, currentMedications: p.medicalHistory.currentMedications,
    medicalNotes: p.medicalHistory.notes ?? '', status: p.status,
  };
}

/** PAT-1 (register, with the PAT-5 duplicate warning) and PAT-4 (edit). */
export function PatientFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = id !== undefined;
  const existing = useAsync(() => (editing ? api.patient(id) : Promise.resolve(undefined)), id ?? 'new');
  const [form, setForm] = useState<Form>(EMPTY);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [duplicate, setDuplicate] = useState<{ id: number; code: string }>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (existing.data) setForm(fromPatient(existing.data));
  }, [existing.data]);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  async function save(confirmDuplicate: boolean) {
    const body = {
      fullName: form.fullName, dateOfBirth: form.dateOfBirth, gender: form.gender, phone: form.phone, email: form.email,
      address: form.address, emergencyContact: { name: form.emergencyName, phone: form.emergencyPhone },
      bloodGroup: form.bloodGroup || null, allergies: form.allergies, chronicConditions: form.chronicConditions,
      currentMedications: form.currentMedications, medicalNotes: form.medicalNotes, status: form.status,
      ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    };
    setSaving(true);
    setError(undefined);
    setFields({});
    try {
      const patient = editing ? await api.updatePatient(Number(id), body) : await api.createPatient(body);
      navigate(`/patients/${patient.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.details.reason === 'POSSIBLE_DUPLICATE') {
        setDuplicate(err.details.existing as { id: number; code: string });
      } else {
        // HMS-49 REQ-9: field errors go to the summary and the fields; the banner keeps only the rest.
        if (err instanceof ApiError && Object.keys(err.fields).length > 0) setFields(err.fields);
        else setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setDuplicate(undefined);
    void save(false);
  }

  if (editing && existing.loading) return <Loading />;
  if (existing.error) return <ErrorBanner message={existing.error} />;

  return (
    <section>
      <h1>{editing ? `Edit ${existing.data?.code ?? 'patient'}` : 'Register patient'}</h1>
      {error && <ErrorBanner message={error} />}
      {duplicate && (
        <div className="warning" role="alert">
          A patient with the same name, date of birth and phone already exists:{' '}
          <Link to={`/patients/${duplicate.id}`}>{duplicate.code}</Link>.{' '}
          <button type="button" onClick={() => void save(true)} disabled={saving}>Register anyway</button>
        </div>
      )}
      <ErrorSummary errors={fields} labels={LABELS} />
      <form className="form" onSubmit={submit} noValidate>
        <fieldset className="form-section">
          <legend>Personal details</legend>
          <Field label="Full name" required error={fields.fullName} id={fieldId('fullName')}>
            <input value={form.fullName} maxLength={100} onChange={(e) => set({ fullName: e.target.value })} />
          </Field>
          <Field label="Date of birth" required error={fields.dateOfBirth} id={fieldId('dateOfBirth')}>
            <input type="date" value={form.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} />
          </Field>
          <Field label="Gender" required error={fields.gender} id={fieldId('gender')}>
            <select value={form.gender} onChange={(e) => set({ gender: e.target.value })}>
              <option value="">Choose…</option>
              {Object.entries(GENDER_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          {editing && (
            <Field label="Status" error={fields.status} id={fieldId('status')}>
              <select value={form.status} onChange={(e) => set({ status: e.target.value })}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </Field>
          )}
        </fieldset>
        <fieldset className="form-section">
          <legend>Contact</legend>
          <Field label="Phone" required error={fields.phone} id={fieldId('phone')}>
            <input type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="Email" error={fields.email} id={fieldId('email')}>
            <input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </Field>
          <Field label="Address" error={fields.address} id={fieldId('address')}>
            <textarea value={form.address} maxLength={300} onChange={(e) => set({ address: e.target.value })} />
          </Field>
        </fieldset>
        <fieldset className="form-section">
          <legend>Emergency contact</legend>
          <Field label="Emergency contact name" error={fields.emergencyContact} id={fieldId('emergencyContact')}>
            <input value={form.emergencyName} maxLength={100} onChange={(e) => set({ emergencyName: e.target.value })} />
          </Field>
          <Field label="Emergency contact phone">
            <input type="tel" value={form.emergencyPhone} onChange={(e) => set({ emergencyPhone: e.target.value })} />
          </Field>
        </fieldset>
        <fieldset className="form-section">
        <legend>Medical history</legend>
        <Field label="Blood group" error={fields.bloodGroup} id={fieldId('bloodGroup')}>
          <select value={form.bloodGroup} onChange={(e) => set({ bloodGroup: e.target.value })}>
            <option value="">Not recorded</option>
            {BLOOD_GROUPS.map((b) => <option key={b} value={b}>{b === 'UNKNOWN' ? 'Unknown' : b}</option>)}
          </select>
        </Field>
        <ListInput label="Allergies" items={form.allergies} onChange={(allergies) => set({ allergies })} />
        <ListInput label="Chronic conditions" items={form.chronicConditions} onChange={(chronicConditions) => set({ chronicConditions })} />
        <ListInput label="Current medications" items={form.currentMedications} onChange={(currentMedications) => set({ currentMedications })} />
        <Field label="Medical notes" error={fields.medicalNotes} id={fieldId('medicalNotes')}>
          <textarea value={form.medicalNotes} maxLength={2000} rows={4} onChange={(e) => set({ medicalNotes: e.target.value })} />
        </Field>
        </fieldset>
        <div className="actions">
          <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="secondary" onClick={() => navigate(-1)}>Cancel</button>
        </div>
      </form>
    </section>
  );
}
