import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { loadConfig } from '../src/config';
import { AppointmentService } from '../src/services/appointmentService';
import { at, loadFixture, testApp } from './helpers';

/**
 * HMS-34: a Scheduled appointment still Scheduled 24h after its start is marked Stale by the job.
 * Each test gets its own database, because markStale touches every eligible row.
 * Times are local Asia/Kolkata (UTC+05:30) via `at`.
 */
describe.skipIf(!pgAvailable())('Stale appointments (HMS-34)', () => {
  let db: TestDb;
  let app: Express;
  let clock = new Date(at('2026-11-01', '08:00'));
  const service = () => new AppointmentService(db.pool, loadConfig({ HOSPITAL_TZ: 'Asia/Kolkata' }), () => clock);
  const markStale = (day: string, hhmm: string) => service().markStale(new Date(at(day, hhmm)));
  const detail = async (id: number) => (await request(app).get(`/api/appointments/${id}`)).body;

  /** Inserts a Scheduled appointment directly, so its start can be any instant (even in the past). */
  async function insert(day: string, hhmm: string, doctorId = 1, patientId = 1, minutes = 15): Promise<number> {
    const start = new Date(at(day, hhmm));
    const { rows } = await db.pool.query<{ id: number }>(
      `INSERT INTO appointment (doctor_id, patient_id, starts_at, ends_at, created_by, updated_by)
       VALUES ($1, $2, $3, $4, 'staff', 'staff') RETURNING id`,
      [doctorId, patientId, start, new Date(start.getTime() + minutes * 60_000)],
    );
    return rows[0]!.id;
  }

  beforeEach(async () => {
    db = await freshDatabase();
    clock = new Date(at('2026-11-01', '08:00'));
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
  });
  afterEach(async () => {
    await db.drop();
  });

  describe('S-1: the job marks an appointment left open 24h after its start', () => {
    it('HMS-34 REQ-1/REQ-2 (S-1 AC1): one minute past 24h after a 02:00 local start (20:30 UTC the day before) it is Stale', async () => {
      const id = await insert('2026-11-11', '02:00');
      expect(at('2026-11-11', '02:00')).toBe('2026-11-10T20:30:00.000Z');
      expect(await markStale('2026-11-12', '02:01')).toBe(1);
      expect((await detail(id)).status).toBe('STALE');
    });

    it('HMS-34 REQ-2 edge (S-1 AC2): at 01:59 local the next day (after local midnight, before 24h) it is still Scheduled; at 02:00 it is Stale', async () => {
      const id = await insert('2026-11-11', '02:00');
      expect(await markStale('2026-11-12', '00:00')).toBe(0);
      expect(await markStale('2026-11-12', '01:59')).toBe(0);
      expect((await detail(id)).status).toBe('SCHEDULED');
      expect(await markStale('2026-11-12', '02:00')).toBe(1);
      expect((await detail(id)).status).toBe('STALE');
    });

    it('HMS-34 REQ-8 (S-1 AC3): writes one STALE event by actor system with the time; updated_by is system', async () => {
      const id = await insert('2026-11-11', '02:00');
      await markStale('2026-11-12', '02:01');
      await markStale('2026-11-12', '03:01');
      const stale = (await detail(id)).history.filter((e: { event: string }) => e.event === 'STALE');
      expect(stale).toHaveLength(1);
      expect(stale[0]).toMatchObject({ event: 'STALE', actor: 'system' });
      expect(typeof stale[0].at).toBe('string');
      const row = (await db.pool.query('SELECT updated_by, updated_at FROM appointment WHERE id = $1', [id])).rows[0];
      expect(row.updated_by).toBe('system');
      expect(row.updated_at.toISOString()).toBe(at('2026-11-12', '02:01'));
    });

    it('HMS-34 REQ-2 edge (S-1 AC4): a future Scheduled appointment stays Scheduled with no event', async () => {
      const id = await insert('2026-11-20', '10:00');
      expect(await markStale('2026-11-19', '10:00')).toBe(0);
      const d = await detail(id);
      expect(d.status).toBe('SCHEDULED');
      expect(d.history.some((e: { event: string }) => e.event === 'STALE')).toBe(false);
    });

    it('HMS-34 REQ-6: STALE is a listable status', async () => {
      const id = await insert('2026-11-11', '02:00');
      await insert('2026-11-30', '10:00');
      await markStale('2026-11-12', '02:01');
      const list = await request(app).get('/api/appointments?status=STALE');
      expect(list.status).toBe(200);
      expect(list.body.items.map((a: { id: number }) => a.id)).toEqual([id]);
    });
  });

  describe('S-2: closed within 24h is never Stale', () => {
    it.each([
      ['COMPLETED', 'complete', {}],
      ['NO_SHOW', 'no-show', {}],
      ['CANCELLED', 'cancel', { reason: 'Patient called' }],
    ] as const)('HMS-34 REQ-3/REQ-5 (S-2 AC1-3): %s at 06:00 local stays %s when the job runs at 02:01 next day', async (status, action, body) => {
      const id = await insert('2026-11-11', '02:00');
      clock = new Date(at('2026-11-11', '06:00'));
      expect((await request(app).post(`/api/appointments/${id}/${action}`).send(body)).status).toBe(200);
      expect(await markStale('2026-11-12', '02:01')).toBe(0);
      const d = await detail(id);
      expect(d.status).toBe(status);
      expect(d.history.some((e: { event: string }) => e.event === 'STALE')).toBe(false);
    });
  });

  describe('S-3: a rescheduled appointment is judged against its new start', () => {
    // Doctor 1 sees patients Mon–Fri 09:00–12:00; 16 November 2026 is a Monday.
    it('HMS-34 REQ-4/REQ-10 (S-3 AC1-3): rescheduled within 24h it stays Scheduled; Stale only 24h after the new start', async () => {
      const id = await insert('2026-11-11', '02:00');
      clock = new Date(at('2026-11-11', '06:00'));
      const moved = await request(app).post(`/api/appointments/${id}/reschedule`).send({ startsAt: at('2026-11-16', '10:00') });
      expect(moved.status).toBe(200);
      expect(await markStale('2026-11-12', '02:01')).toBe(0);
      expect((await detail(id)).status).toBe('SCHEDULED');
      expect(await markStale('2026-11-17', '09:59')).toBe(0);
      expect((await detail(id)).status).toBe('SCHEDULED');
      expect(await markStale('2026-11-17', '10:01')).toBe(1);
      expect((await detail(id)).status).toBe('STALE');
    });
  });

  describe('S-4/S-5: a Stale appointment can still be changed', () => {
    async function staleAppointment(): Promise<number> {
      const id = await insert('2026-11-11', '02:00');
      await markStale('2026-11-12', '02:01');
      clock = new Date(at('2026-11-13', '08:00'));
      return id;
    }

    it('HMS-34 REQ-7 (S-4 AC1): a Stale appointment can be marked Completed', async () => {
      const id = await staleAppointment();
      const res = await request(app).post(`/api/appointments/${id}/complete`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('COMPLETED');
    });

    it('HMS-34 REQ-7 (S-4 AC2): a Stale appointment can be marked No-show', async () => {
      const id = await staleAppointment();
      const res = await request(app).post(`/api/appointments/${id}/no-show`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('NO_SHOW');
    });

    it('HMS-34 REQ-7 (S-4 AC3): a Stale appointment can be cancelled with a reason, which is stored', async () => {
      const id = await staleAppointment();
      const res = await request(app).post(`/api/appointments/${id}/cancel`).send({ reason: 'Test reason 001' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Test reason 001' });
    });

    it('HMS-34 REQ-7 error (S-4 AC4): cancelling a Stale appointment without a reason is refused and it stays Stale', async () => {
      const id = await staleAppointment();
      const res = await request(app).post(`/api/appointments/${id}/cancel`).send({});
      expect(res.status).toBe(400);
      expect((await detail(id)).status).toBe('STALE');
    });

    it('HMS-34 REQ-11 (S-5 AC1): rescheduling a Stale appointment to a free future slot makes it Scheduled at the new time', async () => {
      const id = await staleAppointment();
      const res = await request(app).post(`/api/appointments/${id}/reschedule`).send({ startsAt: at('2026-11-16', '10:00') });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'SCHEDULED', startsAt: at('2026-11-16', '10:00') });
    });

    it("HMS-34 REQ-12 error (S-5 AC2): a slot held by the doctor's other Scheduled appointment is a 409 and it stays Stale at its old time", async () => {
      const id = await staleAppointment();
      await insert('2026-11-16', '10:00', 1, 2);
      const res = await request(app).post(`/api/appointments/${id}/reschedule`).send({ startsAt: at('2026-11-16', '10:00') });
      expect(res.status).toBe(409);
      const d = await detail(id);
      expect(d).toMatchObject({ status: 'STALE', startsAt: at('2026-11-11', '02:00') });
    });

    it("HMS-34 REQ-12 error (S-5 AC3): overlapping the patient's Scheduled appointment with another doctor is a 409 and it stays Stale", async () => {
      const id = await staleAppointment();
      await insert('2026-11-16', '09:00', 2, 1, 30);
      const res = await request(app).post(`/api/appointments/${id}/reschedule`).send({ startsAt: at('2026-11-16', '09:15') });
      expect(res.status).toBe(409);
      expect((await detail(id)).status).toBe('STALE');
    });

    it('HMS-34 REQ-12 error (S-5 AC4): a past slot or one outside availability is refused and it stays Stale', async () => {
      const id = await staleAppointment();
      const past = await request(app).post(`/api/appointments/${id}/reschedule`).send({ startsAt: at('2026-11-12', '10:00') });
      expect(past.status).toBe(400);
      const outside = await request(app).post(`/api/appointments/${id}/reschedule`).send({ startsAt: at('2026-11-16', '13:00') });
      expect(outside.status).toBe(400);
      expect((await detail(id)).status).toBe('STALE');
    });
  });
});
