import type { AppConfig } from '../config';
import type { Database } from '../db';
import { lastDays } from '../lib/periods';
import { slotStates } from '../lib/slots';
import { dayBounds, isoWeekday } from '../lib/time';
import { Fields } from '../lib/validate';
import { AppointmentRepo, SUMMARY_SELECT, toSummary } from '../repositories/appointmentRepo';
import { DoctorRepo } from '../repositories/doctorRepo';
import type { AppointmentSummary, RecordStatus } from '../types';

export const PERIODS = ['today', '7d', '30d'] as const;
export type Period = (typeof PERIODS)[number];
const PERIOD_DAYS: Record<Period, number> = { today: 1, '7d': 7, '30d': 30 };

export interface Dashboard {
  today: string;
  period: { name: Period; from: string; to: string };
  totals: {
    patients: number;
    doctors: number;
    appointmentsToday: number;
    upcoming: number;
    completed: number;
    cancelled: number;
    noShows: number;
  };
  next: AppointmentSummary[];
  /** HMS-23: doctors on duty today, not filtered by period. */
  onDuty: OnDutyRow[];
}

/** HMS-23: one doctor's slots today, counted as the day schedule shows them. No contact details (DSH-9). */
export interface OnDutyRow {
  doctorId: number;
  doctorName: string;
  department: { name: string; status: RecordStatus };
  booked: number;
  free: number;
  /** HH:MM hospital-local start of the earliest free slot; null when no slot is free. */
  nextFree: string | null;
}

/** PRD §4.4. Counts only: no contact details or medical history (DSH-9). */
export class DashboardService {
  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
    private readonly clock: () => Date,
  ) {}

  async get(query: Record<string, unknown>): Promise<Dashboard> {
    const f = new Fields(query);
    const name: Period = f.oneOf('period', PERIODS) ?? 'today';
    f.done();
    const tz = this.config.timeZone;
    const now = this.clock();
    const window = lastDays(now, tz, PERIOD_DAYS[name]);
    const today = window.to;
    const from = window.from;
    const todayBounds = dayBounds(today, tz);
    const periodStart = window.start;
    const { rows } = await this.db.query<Record<string, string>>(
      `SELECT
         (SELECT count(*) FROM patient WHERE status = 'ACTIVE') AS patients,
         (SELECT count(*) FROM doctor WHERE status = 'ACTIVE') AS doctors,
         (SELECT count(*) FROM appointment WHERE starts_at >= $1 AND starts_at < $2 AND status <> 'CANCELLED') AS today,
         (SELECT count(*) FROM appointment WHERE status = 'SCHEDULED' AND starts_at > $3) AS upcoming,
         (SELECT count(*) FROM appointment WHERE status = 'COMPLETED' AND starts_at >= $4 AND starts_at < $2) AS completed,
         (SELECT count(*) FROM appointment WHERE status = 'CANCELLED' AND starts_at >= $4 AND starts_at < $2) AS cancelled,
         (SELECT count(*) FROM appointment WHERE status = 'NO_SHOW' AND starts_at >= $4 AND starts_at < $2) AS no_shows`,
      [todayBounds.start, todayBounds.end, now, periodStart],
    );
    const r = rows[0]!;
    const next = (
      await this.db.query<Parameters<typeof toSummary>[0]>(
        `${SUMMARY_SELECT} WHERE a.status = 'SCHEDULED' AND a.starts_at > $1 ORDER BY a.starts_at, a.id LIMIT 10`,
        [now],
      )
    ).rows.map(toSummary);
    return {
      today,
      period: { name, from, to: today },
      totals: {
        patients: Number(r.patients),
        doctors: Number(r.doctors),
        appointmentsToday: Number(r.today),
        upcoming: Number(r.upcoming),
        completed: Number(r.completed),
        cancelled: Number(r.cancelled),
        noShows: Number(r.no_shows),
      },
      next,
      onDuty: await this.onDuty(today, now),
    };
  }

  /**
   * HMS-23: Active doctors with at least one slot today (hospital zone), with booked, free and next free slot.
   * Sorted by free slots, most first, then by name, then by id.
   */
  private async onDuty(today: string, now: Date): Promise<OnDutyRow[]> {
    const tz = this.config.timeZone;
    const candidates = await new DoctorRepo(this.db).onDuty(isoWeekday(today));
    const { start, end } = dayBounds(today, tz);
    const appointments = await new AppointmentRepo(this.db).occupyingBetweenForDoctors(candidates.map((c) => c.id), start, end);
    const rows: OnDutyRow[] = [];
    for (const c of candidates) {
      const own = appointments.filter((a) => a.doctor.id === c.id);
      const states = slotStates(c.blocks, c.slotMinutes, today, own, now.getTime(), tz);
      // A block shorter than the slot length gives no slots: such a doctor is not on duty.
      if (states.length === 0) continue;
      const free = states.filter((x) => x.state === 'FREE');
      rows.push({
        doctorId: c.id,
        doctorName: c.fullName,
        department: c.department,
        booked: states.filter((x) => x.state === 'BOOKED').length,
        free: free.length,
        nextFree: free[0]?.s.label ?? null,
      });
    }
    return rows.sort((a, b) => {
      if (a.free !== b.free) return b.free - a.free;
      const x = a.doctorName.toLowerCase();
      const y = b.doctorName.toLowerCase();
      if (x !== y) return x < y ? -1 : 1;
      return a.doctorId - b.doctorId;
    });
  }
}
