import type { AppConfig } from '../config';
import type { Database } from '../db';
import { idFromCode } from '../lib/codes';
import { localDay } from '../lib/time';
import { Fields } from '../lib/validate';
import { AppointmentRepo } from '../repositories/appointmentRepo';
import { DoctorRepo } from '../repositories/doctorRepo';
import { PatientRepo } from '../repositories/patientRepo';
import type { AppointmentStatus, RecordStatus } from '../types';

const PER_GROUP = 5;

export interface SearchResults {
  q: string;
  patients: Array<{ id: number; code: string; fullName: string; age: number; gender: string; status: RecordStatus }>;
  doctors: Array<{ id: number; code: string; fullName: string; specialization: string; status: RecordStatus }>;
  appointments: Array<{ id: number; code: string; patientName: string; doctorName: string; startsAt: string; status: AppointmentStatus }>;
}

/**
 * UX-6: one search box for the top bar. Patients match name, code or phone (as the patient list does), doctors name or
 * code, appointments their code. Results carry names and codes only: no phone, email or medical history (PAT-8, DSH-9).
 */
export class SearchService {
  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
    private readonly clock: () => Date,
  ) {}

  async search(query: Record<string, unknown>): Promise<SearchResults> {
    const f = new Fields(query);
    const q = f.text('q', { required: true, min: 2, max: 100 });
    f.done();
    const text = q ?? '';
    const today = localDay(this.clock(), this.config.timeZone);
    const patients = await new PatientRepo(this.db).list(
      { q: { text, id: idFromCode('P', text) }, limit: PER_GROUP, offset: 0 }, today, this.clock());
    const doctors = await new DoctorRepo(this.db).list(
      { q: { text, id: idFromCode('D', text) }, limit: PER_GROUP, offset: 0 });
    const apptId = idFromCode('A', text);
    const appt = apptId === null ? null : await new AppointmentRepo(this.db).get(apptId);
    return {
      q: text,
      patients: patients.items.map((p) => ({ id: p.id, code: p.code, fullName: p.fullName, age: p.age, gender: p.gender, status: p.status })),
      doctors: doctors.items.map((d) => ({ id: d.id, code: d.code, fullName: d.fullName, specialization: d.specialization.name, status: d.status })),
      appointments: appt
        ? [{ id: appt.id, code: `A-${String(appt.id).padStart(6, '0')}`, patientName: appt.patient_name, doctorName: appt.doctor_name,
            startsAt: appt.starts_at.toISOString(), status: appt.status }]
        : [],
    };
  }
}
