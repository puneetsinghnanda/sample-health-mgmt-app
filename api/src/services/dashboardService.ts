import type { AppConfig } from '../config';
import type { Database } from '../db';
import { formatCode } from '../lib/codes';
import { lastDays } from '../lib/periods';
import { addDays, dayBounds, isoWeekday, localDay, localParts } from '../lib/time';
import { Fields } from '../lib/validate';
import { SUMMARY_SELECT, toSummary } from '../repositories/appointmentRepo';
import type { AppointmentStatus, AppointmentSummary, RecordStatus } from '../types';

export const PERIODS = ['today', '7d', '30d'] as const;
export type Period = (typeof PERIODS)[number];
const PERIOD_DAYS: Record<Period, number> = { today: 1, '7d': 7, '30d': 30 };

/** UX-3: one row of the dashboard's "Needs attention" list. The web app words it and links it. */
export type AttentionItem =
  | { kind: 'NEEDS_OUTCOME'; count: number }
  | { kind: 'INACTIVE_DOCTOR'; doctorId: number; doctorName: string; count: number; todayCount: number }
  | { kind: 'OUTSIDE_AVAILABILITY'; doctorId: number; doctorName: string; count: number; changedAt: string | null };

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
  /** UX-1: the extra figures on the redesigned tiles. Counts only. */
  insights: {
    /** Active patients registered in the last 7 days (today and the 6 days before). */
    newPatients7d: number;
    /** Active doctors whose weekly availability includes today's weekday. */
    doctorsAvailableToday: number;
    /** Departments that have at least one Active doctor. */
    departments: number;
    /** Today's appointments (not cancelled) by outcome so far. */
    todayBreakdown: { completed: number; noShows: number; scheduled: number };
    /** Scheduled appointments after now, per hospital-local day for today and the next 6 days. */
    upcomingByDay: Array<{ date: string; count: number }>;
    /** The day with the most upcoming appointments in upcomingByDay, or null when there are none. */
    busiestDay: string | null;
  };
  /** UX-3 */
  attention: AttentionItem[];
  next: AppointmentSummary[];
}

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
  /** The doctor's availability blocks that day, as minutes after local midnight. */
  blocks: Array<{ startMinute: number; endMinute: number }>;
  appointments: ScheduleAppointment[];
  /** Appointments of the day that are not cancelled. */
  booked: number;
  /** Scheduled appointments of the day an Inactive doctor still holds (they need a new doctor or time). */
  toReschedule: number;
}

/** UX-2: the doctor-day timeline. */
export interface DashboardSchedule {
  date: string;
  /** Visible window, whole hours as minutes after local midnight (09:00-17:00 unless the data reaches beyond). */
  startMinute: number;
  endMinute: number;
  /** The current minute of the day in the hospital zone when `date` is today, otherwise null. */
  nowMinute: number | null;
  totalDoctors: number;
  doctors: ScheduleDoctor[];
}

const DEFAULT_START = 9 * 60;
const DEFAULT_END = 17 * 60;
const MINUTES_PER_DAY = 24 * 60;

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
    const weekStart = dayBounds(addDays(today, -6), tz).start;
    const { rows } = await this.db.query<Record<string, string>>(
      `SELECT
         (SELECT count(*) FROM patient WHERE status = 'ACTIVE') AS patients,
         (SELECT count(*) FROM doctor WHERE status = 'ACTIVE') AS doctors,
         (SELECT count(*) FROM appointment WHERE starts_at >= $1 AND starts_at < $2 AND status <> 'CANCELLED') AS today,
         (SELECT count(*) FROM appointment WHERE status = 'SCHEDULED' AND starts_at > $3) AS upcoming,
         (SELECT count(*) FROM appointment WHERE status = 'COMPLETED' AND starts_at >= $4 AND starts_at < $2) AS completed,
         (SELECT count(*) FROM appointment WHERE status = 'CANCELLED' AND starts_at >= $4 AND starts_at < $2) AS cancelled,
         (SELECT count(*) FROM appointment WHERE status = 'NO_SHOW' AND starts_at >= $4 AND starts_at < $2) AS no_shows,
         (SELECT count(*) FROM patient WHERE status = 'ACTIVE' AND created_at >= $5 AND created_at < $2) AS new_patients,
         (SELECT count(DISTINCT d.id) FROM doctor d JOIN availability_block b ON b.doctor_id = d.id
           WHERE d.status = 'ACTIVE' AND b.weekday = $6) AS doctors_today,
         (SELECT count(DISTINCT department_id) FROM doctor WHERE status = 'ACTIVE') AS departments,
         (SELECT count(*) FROM appointment WHERE starts_at >= $1 AND starts_at < $2 AND status = 'COMPLETED') AS t_completed,
         (SELECT count(*) FROM appointment WHERE starts_at >= $1 AND starts_at < $2 AND status = 'NO_SHOW') AS t_no_show,
         (SELECT count(*) FROM appointment WHERE starts_at >= $1 AND starts_at < $2 AND status = 'SCHEDULED') AS t_scheduled`,
      [todayBounds.start, todayBounds.end, now, periodStart, weekStart, isoWeekday(today)],
    );
    const r = rows[0]!;
    const next = (
      await this.db.query<Parameters<typeof toSummary>[0]>(
        `${SUMMARY_SELECT} WHERE a.status = 'SCHEDULED' AND a.starts_at > $1 ORDER BY a.starts_at, a.id LIMIT 10`,
        [now],
      )
    ).rows.map(toSummary);
    const upcomingByDay = await this.upcomingByDay(today, now);
    const busiest = upcomingByDay.reduce<{ date: string; count: number } | null>(
      (best, d) => (d.count > 0 && (best === null || d.count > best.count) ? d : best), null);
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
      insights: {
        newPatients7d: Number(r.new_patients),
        doctorsAvailableToday: Number(r.doctors_today),
        departments: Number(r.departments),
        todayBreakdown: { completed: Number(r.t_completed), noShows: Number(r.t_no_show), scheduled: Number(r.t_scheduled) },
        upcomingByDay,
        busiestDay: busiest?.date ?? null,
      },
      attention: await this.attention(today, now),
      next,
    };
  }

  private async upcomingByDay(today: string, now: Date): Promise<Array<{ date: string; count: number }>> {
    const tz = this.config.timeZone;
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
    const { rows } = await this.db.query<{ d: string; n: string }>(
      `SELECT to_char(a.starts_at AT TIME ZONE $3::text, 'YYYY-MM-DD') AS d, count(*) AS n
         FROM appointment a
        WHERE a.status = 'SCHEDULED' AND a.starts_at > $1 AND a.starts_at < $2
        GROUP BY 1`,
      [now, dayBounds(addDays(today, 7), tz).start, tz],
    );
    const byDay = new Map(rows.map((x) => [x.d, Number(x.n)]));
    return days.map((date) => ({ date, count: byDay.get(date) ?? 0 }));
  }

  /** UX-3: things staff should look at, from live data. */
  private async attention(today: string, now: Date): Promise<AttentionItem[]> {
    const tz = this.config.timeZone;
    const todayBounds = dayBounds(today, tz);
    const items: AttentionItem[] = [];
    const outcome = Number(
      (await this.db.query<{ n: string }>(`SELECT count(*) AS n FROM appointment WHERE status = 'SCHEDULED' AND starts_at <= $1`, [now]))
        .rows[0]?.n ?? 0,
    );
    if (outcome > 0) items.push({ kind: 'NEEDS_OUTCOME', count: outcome });
    const inactive = await this.db.query<{ id: number; full_name: string; n: string; today_n: string }>(
      `SELECT d.id, d.full_name, count(*) AS n,
              count(*) FILTER (WHERE a.starts_at >= $2 AND a.starts_at < $3) AS today_n
         FROM appointment a JOIN doctor d ON d.id = a.doctor_id
        WHERE d.status = 'INACTIVE' AND a.status = 'SCHEDULED' AND a.starts_at > $1
        GROUP BY d.id, d.full_name ORDER BY count(*) DESC, lower(d.full_name) LIMIT 3`,
      [now, todayBounds.start, todayBounds.end],
    );
    for (const x of inactive.rows) {
      items.push({ kind: 'INACTIVE_DOCTOR', doctorId: x.id, doctorName: x.full_name, count: Number(x.n), todayCount: Number(x.today_n) });
    }
    // DOC-7: Scheduled appointments of Active doctors that no longer sit inside one availability block.
    const outside = await this.db.query<{ id: number; full_name: string; n: string; changed: Date | null }>(
      `SELECT d.id, d.full_name, count(*) AS n, d.availability_changed_at AS changed
         FROM appointment a JOIN doctor d ON d.id = a.doctor_id
        WHERE d.status = 'ACTIVE' AND a.status = 'SCHEDULED' AND a.starts_at > $1
          AND NOT (
            (a.starts_at AT TIME ZONE $2::text)::date = ((a.ends_at - interval '1 minute') AT TIME ZONE $2::text)::date
            AND EXISTS (
              SELECT 1 FROM availability_block b
               WHERE b.doctor_id = a.doctor_id
                 AND b.weekday = extract(isodow FROM a.starts_at AT TIME ZONE $2::text)
                 AND b.start_time <= (a.starts_at AT TIME ZONE $2::text)::time
                 AND b.end_time > ((a.ends_at - interval '1 minute') AT TIME ZONE $2::text)::time))
        GROUP BY d.id, d.full_name, d.availability_changed_at ORDER BY count(*) DESC, lower(d.full_name) LIMIT 3`,
      [now, tz],
    );
    for (const x of outside.rows) {
      items.push({ kind: 'OUTSIDE_AVAILABILITY', doctorId: x.id, doctorName: x.full_name, count: Number(x.n), changedAt: x.changed?.toISOString() ?? null });
    }
    return items;
  }

  /** UX-2: one hospital-local day, doctor by doctor, for the dashboard timeline. */
  async schedule(query: Record<string, unknown>): Promise<DashboardSchedule> {
    const f = new Fields(query);
    const dateParam = f.day('date');
    const rawLimit = query.limit === undefined || query.limit === '' ? 10 : Number(query.limit);
    if (!(query.limit === undefined || query.limit === '' || /^\d+$/.test(String(query.limit))) || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 50) f.fail('limit', 'must be a whole number from 1 to 50');
    f.done();
    const tz = this.config.timeZone;
    const now = this.clock();
    const date = dateParam ?? localDay(now, tz);
    const { start, end } = dayBounds(date, tz);
    const weekday = isoWeekday(date);
    // Active doctors who work that weekday or hold a (not cancelled) appointment that day, then Inactive doctors who
    // still hold Scheduled appointments that day.
    const picked = await this.db.query<{ id: number; full_name: string; status: RecordStatus; spec: string }>(
      `SELECT d.id, d.full_name, d.status, sp.name AS spec
         FROM doctor d JOIN specialization sp ON sp.id = d.specialization_id
        WHERE (d.status = 'ACTIVE' AND (
                 EXISTS (SELECT 1 FROM availability_block b WHERE b.doctor_id = d.id AND b.weekday = $1)
                 OR EXISTS (SELECT 1 FROM appointment a WHERE a.doctor_id = d.id AND a.status <> 'CANCELLED'
                             AND a.starts_at >= $2 AND a.starts_at < $3)))
           OR (d.status = 'INACTIVE' AND EXISTS (SELECT 1 FROM appointment a WHERE a.doctor_id = d.id
                             AND a.status = 'SCHEDULED' AND a.starts_at >= $2 AND a.starts_at < $3))
        ORDER BY (d.status = 'ACTIVE') DESC, lower(d.full_name), d.id`,
      [weekday, start, end],
    );
    const chosen = picked.rows.slice(0, rawLimit);
    const ids = chosen.map((d) => d.id);
    const blocks = ids.length === 0 ? [] : (
      await this.db.query<{ doctor_id: number; s: string; e: string }>(
        `SELECT doctor_id, to_char(start_time, 'HH24:MI') AS s, to_char(end_time, 'HH24:MI') AS e
           FROM availability_block WHERE doctor_id = ANY($1::int[]) AND weekday = $2 ORDER BY start_time`,
        [ids, weekday],
      )
    ).rows;
    const appts = ids.length === 0 ? [] : (
      await this.db.query<{ id: number; doctor_id: number; patient_name: string; starts_at: Date; ends_at: Date; status: AppointmentStatus }>(
        `SELECT a.id, a.doctor_id, p.full_name AS patient_name, a.starts_at, a.ends_at, a.status
           FROM appointment a JOIN patient p ON p.id = a.patient_id
          WHERE a.doctor_id = ANY($1::int[]) AND a.starts_at >= $2 AND a.starts_at < $3
          ORDER BY a.starts_at, a.id`,
        [ids, start, end],
      )
    ).rows;
    const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    const endMinute = (d: Date): number => {
      const p = localParts(d, tz);
      return p.day === date ? p.minutes : MINUTES_PER_DAY; // an end past midnight is clipped to the day
    };
    const doctors: ScheduleDoctor[] = chosen.map((d) => {
      const mine = appts
        .filter((a) => a.doctor_id === d.id)
        .map((a): ScheduleAppointment => ({
          id: a.id, code: formatCode('A', a.id), patientName: a.patient_name, status: a.status,
          startMinute: localParts(a.starts_at, tz).minutes, endMinute: endMinute(a.ends_at),
        }));
      return {
        id: d.id,
        code: formatCode('D', d.id),
        fullName: d.full_name,
        specialization: d.spec,
        status: d.status,
        blocks: blocks.filter((b) => b.doctor_id === d.id).map((b) => ({ startMinute: minutes(b.s), endMinute: minutes(b.e) })),
        appointments: mine,
        booked: mine.filter((a) => a.status !== 'CANCELLED').length,
        toReschedule: d.status === 'INACTIVE' ? mine.filter((a) => a.status === 'SCHEDULED').length : 0,
      };
    });
    let lo = DEFAULT_START;
    let hi = DEFAULT_END;
    for (const d of doctors) {
      for (const b of d.blocks) { lo = Math.min(lo, b.startMinute); hi = Math.max(hi, b.endMinute); }
      for (const a of d.appointments) { lo = Math.min(lo, a.startMinute); hi = Math.max(hi, a.endMinute); }
    }
    const nowParts = localParts(now, tz);
    return {
      date,
      startMinute: Math.floor(lo / 60) * 60,
      endMinute: Math.min(MINUTES_PER_DAY, Math.ceil(hi / 60) * 60),
      nowMinute: nowParts.day === date ? nowParts.minutes : null,
      totalDoctors: picked.rows.length,
      doctors,
    };
  }
}
