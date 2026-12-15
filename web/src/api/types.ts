// Mirrors api/src/types.ts (the API's response shapes).
export type RecordStatus = 'ACTIVE' | 'INACTIVE';
export type AppointmentStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface Settings {
  timeZone: string;
  currency: string;
  pageSize: number;
}

export interface RefEntry {
  id: number;
  name: string;
  status: RecordStatus;
  doctorCount: number;
}

export interface AvailabilityBlock {
  weekday: number;
  start: string;
  end: string;
}

export interface DoctorSummary {
  id: number;
  code: string;
  fullName: string;
  specialization: { id: number; name: string; status: RecordStatus };
  department: { id: number; name: string; status: RecordStatus };
  phone: string;
  email: string | null;
  feePaise: number;
  slotMinutes: number;
  status: RecordStatus;
  /** UX-4: when the weekly availability was last changed; null if never. */
  availabilityChangedAt: string | null;
}

export interface DoctorListRow extends DoctorSummary {
  today_count: number;
}

export interface AppointmentSummary {
  id: number;
  code: string;
  doctor: { id: number; code: string; fullName: string; specialization: string };
  patient: { id: number; code: string; fullName: string };
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
}

export interface DoctorDetail extends DoctorSummary {
  availability: AvailabilityBlock[];
  upcoming: AppointmentSummary[];
  outsideAvailability: number[];
  appointmentCount: number;
  noShowsLast30Days: number;
  noShowsWindow: { from: string; to: string };
  /** HMS-9: null when the doctor is Inactive. */
  nextSevenDays: NextDay[] | null;
}

/** HMS-9: one day of the doctor's next 7 days. booked and free are null when the day has no slots. */
export interface NextDay {
  date: string;
  available: boolean;
  booked: number | null;
  free: number | null;
}

export interface PatientSummary {
  id: number;
  code: string;
  fullName: string;
  dateOfBirth: string;
  age: number;
  gender: string;
  phone: string;
  status: RecordStatus;
  registeredAt: string;
}

/** HMS-1: the earliest Scheduled appointment that starts after now. */
export interface NextAppointment {
  id: number;
  starts_at: string;
  doctor_name: string;
}

export interface PatientListItem extends PatientSummary {
  next_appointment: NextAppointment | null;
}

export interface PatientDetail extends PatientSummary {
  email: string | null;
  address: string | null;
  emergencyContact: { name: string | null; phone: string | null };
  medicalHistory: {
    bloodGroup: string | null;
    allergies: string[];
    chronicConditions: string[];
    currentMedications: string[];
    notes: string | null;
  };
  appointments: AppointmentSummary[];
}

export interface AppointmentDetail extends AppointmentSummary {
  /** UX-8: the doctor's consultation fee. */
  feePaise: number;
  reason: string | null;
  cancellationReason: string | null;
  history: Array<{ event: string; fromStartsAt: string | null; toStartsAt: string | null; note: string | null; actor: string; at: string }>;
}

export interface Slot {
  start: string;
  end: string;
  label: string;
  state: 'FREE' | 'BOOKED' | 'PAST';
  appointment?: AppointmentSummary;
}

export interface DaySchedule {
  doctorId: number;
  date: string;
  slotMinutes: number;
  slots: Slot[];
  appointments: AppointmentSummary[];
}

export type Period = 'today' | '7d' | '30d';

export type AttentionItem =
  | { kind: 'NEEDS_OUTCOME'; count: number }
  | { kind: 'INACTIVE_DOCTOR'; doctorId: number; doctorName: string; count: number; todayCount: number }
  | { kind: 'OUTSIDE_AVAILABILITY'; doctorId: number; doctorName: string; count: number; changedAt: string | null };

export interface Dashboard {
  today: string;
  period: { name: Period; from: string; to: string };
  totals: { patients: number; doctors: number; appointmentsToday: number; upcoming: number; completed: number; cancelled: number; noShows: number };
  /** UX-1 */
  insights: {
    newPatients7d: number;
    doctorsAvailableToday: number;
    departments: number;
    todayBreakdown: { completed: number; noShows: number; scheduled: number };
    upcomingByDay: Array<{ date: string; count: number }>;
    busiestDay: string | null;
  };
  /** UX-3 */
  attention: AttentionItem[];
  next: AppointmentSummary[];
}

/** UX-2 */
export interface ScheduleAppointment {
  id: number;
  code: string;
  patientName: string;
  startMinute: number;
  endMinute: number;
  status: AppointmentStatus;
}

export interface ScheduleDoctor {
  id: number;
  code: string;
  fullName: string;
  specialization: string;
  status: RecordStatus;
  blocks: Array<{ startMinute: number; endMinute: number }>;
  appointments: ScheduleAppointment[];
  booked: number;
  toReschedule: number;
}

export interface DashboardSchedule {
  date: string;
  startMinute: number;
  endMinute: number;
  nowMinute: number | null;
  totalDoctors: number;
  doctors: ScheduleDoctor[];
}

/** UX-5 */
export type StatusCounts = Record<AppointmentStatus | 'ALL', number>;
export interface AppointmentPage extends Page<AppointmentSummary> {
  counts: StatusCounts;
}

/** UX-6 */
export interface SearchResults {
  q: string;
  patients: Array<{ id: number; code: string; fullName: string; age: number; gender: string; status: RecordStatus }>;
  doctors: Array<{ id: number; code: string; fullName: string; specialization: string; status: RecordStatus }>;
  appointments: Array<{ id: number; code: string; patientName: string; doctorName: string; startsAt: string; status: AppointmentStatus }>;
}
