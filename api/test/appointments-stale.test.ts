import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import type { AppContext } from '../src/services';
import { at, loadFixture, testApp } from './helpers';

/**
 * HMS-34: Scheduled appointments become Stale 24h after their start (hourly in-process sweep, actor system).
 * Kolkata is UTC+05:30, so 01:00 local on 10 March is 19:30 UTC on 9 March.
 * 10 March 2027 is a Wednesday and 12 March 2027 a Friday, inside doctor 1's Mon–Fri 09:00–12:00 availability.
 */
const DAY_1 = '2027-03-10';
const DAY_2 = '2027-03-11';
const DAY_3 = '2027-03-12';

async function insertAppointment(
  db: TestDb, doctorId: number, patientId: number, day: string, from: string, to: string,
  status = 'SCHEDULED', cancellationReason: string | null = null,
): Promise<number> {
  const { rows } = await db.pool.query<{ id: number }>(
    `INSERT INTO appointment (doctor_id, patient_id, starts_at, ends_at, reason, status, cancellation_reason, created_by, updated_by)
     VALUES ($1, $2, $3, $4, 'Check-up', $5, $6, 'staff', 'staff') RETURNING id`,
    [doctorId, patientId, at(day, from), at(day, to), status, cancellationReason],
  );
  return rows[0]!.id;
}

describe.skipIf(!pgAvailable())('Stale sweep window (HMS-34)', () => {
  let db: TestDb;
  let app: Express;
  let clock = new Date(at('2027-03-09', '09:00'));
  let sweep: (now: Date) => Promise<number>;
  const status = async (id: number) => (await request(app).get(`/api/appointments/${id}`)).body.status as string;
  let night: number; // S-1 AC1/AC2: 01:00–02:00 local on 10 March
  let cancelled: number; // S-1 AC3
  let noShow: number; // S-1 AC4
  let toComplete: number; // S-2 AC1
  let toMove: number; // S-2 AC2

  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    const service = (app.locals.ctx as AppContext).services.appointments;
    sweep = (now) => service.sweepStale(now);
    night = await insertAppointment(db, 2, 1, DAY_1, '01:00', '02:00');
    cancelled = await insertAppointment(db, 1, 2, DAY_1, '10:00', '10:15', 'CANCELLED', 'Test reason 001');
    noShow = await insertAppointment(db, 2, 2, DAY_1, '10:00', '10:30', 'NO_SHOW');
    toComplete = await insertAppointment(db, 2, 2, DAY_1, '10:00', '10:30');
    toMove = await insertAppointment(db, 1, 1, DAY_1, '10:00', '10:15');
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-34 REQ-2 edge (S-1 AC2): at 00:59 local on 11 March (19:29 UTC), one minute before 24h after start, it is still Scheduled', async () => {
    expect(new Date(at(DAY_2, '00:59')).toISOString()).toBe('2027-03-10T19:29:00.000Z');
    expect(await sweep(new Date('2027-03-10T19:29:00Z'))).toBe(0);
    expect(await status(night)).toBe('SCHEDULED');
  });

  it('HMS-34 REQ-1/REQ-2 (S-1 AC1): at 01:01 local on 11 March (19:31 UTC), past 24h after start but before 24h after end, it is Stale', async () => {
    expect(await sweep(new Date('2027-03-10T19:31:00Z'))).toBe(1);
    expect(await status(night)).toBe('STALE');
    // The 10:00 appointments are not yet 24h past their start.
    expect(await status(toComplete)).toBe('SCHEDULED');
    expect(await status(toMove)).toBe('SCHEDULED');
  });

  it('HMS-34 REQ-3/REQ-4 (S-2 AC1, S-2 AC2): completed or rescheduled at 09:00 local on 11 March, neither is Stale at 11:00', async () => {
    clock = new Date(at(DAY_2, '09:00'));
    const done = await request(app).post(`/api/appointments/${toComplete}/complete`);
    expect(done.body.status).toBe('COMPLETED');
    const moved = await request(app).post(`/api/appointments/${toMove}/reschedule`).send({ startsAt: at(DAY_3, '10:00') });
    expect(moved.status).toBe(200);
    clock = new Date(at(DAY_2, '11:00'));
    expect(await sweep(clock)).toBe(0);
    expect(await status(toComplete)).toBe('COMPLETED');
    const after = (await request(app).get(`/api/appointments/${toMove}`)).body;
    expect(after).toMatchObject({ status: 'SCHEDULED', startsAt: at(DAY_3, '10:00') });
  });

  it('HMS-34 REQ-5 (S-1 AC3, S-1 AC4): at 11:00 local on 11 March a Cancelled and a No-show appointment are not Stale', async () => {
    expect(await sweep(new Date(at(DAY_2, '11:00')))).toBe(0);
    expect(await status(cancelled)).toBe('CANCELLED');
    expect(await status(noShow)).toBe('NO_SHOW');
  });

  it('HMS-34 REQ-7 edge: running the sweep again adds no second STALE event', async () => {
    expect(await sweep(new Date(at(DAY_2, '12:00')))).toBe(0);
    const history = (await request(app).get(`/api/appointments/${night}`)).body.history as Array<{ event: string }>;
    expect(history.filter((e) => e.event === 'STALE')).toHaveLength(1);
  });

  it('HMS-34 REQ-1: the list filters status=STALE; an unknown status is still rejected', async () => {
    const list = await request(app).get('/api/appointments?status=STALE');
    expect(list.status).toBe(200);
    expect(list.body.items.map((a: { id: number }) => a.id)).toEqual([night]);
    expect(list.body.total).toBe(1);
    expect((await request(app).get('/api/appointments?status=STALEISH')).status).toBe(400);
  });
});

describe.skipIf(!pgAvailable())('changing a Stale appointment (HMS-34)', () => {
  let db: TestDb;
  let app: Express;
  const clock = new Date(at(DAY_2, '12:00'));
  let swept: number;
  let sweepStartedMs: number;
  let sweepEndedMs: number;
  let toComplete: number;
  let toNoShow: number;
  let toCancel: number;
  let toMove: number;
  const detail = async (id: number) => (await request(app).get(`/api/appointments/${id}`)).body;

  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    toComplete = await insertAppointment(db, 1, 1, DAY_1, '10:00', '10:15');
    toNoShow = await insertAppointment(db, 1, 2, DAY_1, '10:15', '10:30');
    toCancel = await insertAppointment(db, 2, 1, DAY_1, '10:30', '11:00');
    toMove = await insertAppointment(db, 1, 1, DAY_1, '11:00', '11:15');
    sweepStartedMs = Date.now();
    swept = await (app.locals.ctx as AppContext).services.appointments.sweepStale(clock);
    sweepEndedMs = Date.now();
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-34 REQ-7/REQ-8 (S-4 AC1): the latest history event is STALE by actor system, and updated_by is system', async () => {
    expect(swept).toBe(4);
    const a = await detail(toComplete);
    expect(a.status).toBe('STALE');
    expect(a.history.at(-1)).toMatchObject({ event: 'STALE', actor: 'system' });
    const { rows } = await db.pool.query<{ updated_by: string }>('SELECT updated_by FROM appointment WHERE id = $1', [toComplete]);
    expect(rows[0]!.updated_by).toBe('system');
  });

  it('HMS-34 REQ-7 (A-08): the STALE event time is when the sweep ran, not the 24h deadline', async () => {
    const at24h = new Date(new Date(at(DAY_1, '10:00')).getTime() + 24 * 60 * 60 * 1000).toISOString();
    const event = (await detail(toComplete)).history.at(-1) as { at: string };
    expect(event.at).not.toBe(at24h);
    const ms = Date.parse(event.at);
    expect(ms).toBeGreaterThanOrEqual(sweepStartedMs - 60_000);
    expect(ms).toBeLessThanOrEqual(sweepEndedMs + 60_000);
  });

  it('HMS-34 REQ-6/REQ-8 (S-3 AC1, S-4 AC2): staff mark a Stale appointment Completed, logged by staff after the system STALE event', async () => {
    const res = await request(app).post(`/api/appointments/${toComplete}/complete`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('COMPLETED');
    const tail = res.body.history.slice(-2).map((e: { event: string; actor: string }) => [e.event, e.actor]);
    expect(tail).toEqual([['STALE', 'system'], ['COMPLETED', 'staff']]);
  });

  it('HMS-34 REQ-6 error: once Completed, the former Stale appointment can no longer change', async () => {
    const res = await request(app).post(`/api/appointments/${toComplete}/reschedule`).send({ startsAt: at(DAY_3, '10:30') });
    expect(res.status).toBe(409);
  });

  it('HMS-34 REQ-6 (S-3 AC2): staff mark a Stale appointment No-show', async () => {
    expect((await detail(toNoShow)).status).toBe('STALE');
    const res = await request(app).post(`/api/appointments/${toNoShow}/no-show`);
    expect(res.body.status).toBe('NO_SHOW');
  });

  it('HMS-34 REQ-6 (S-3 AC3): staff cancel a Stale appointment with a reason, which is stored; without one it is refused', async () => {
    expect((await detail(toCancel)).status).toBe('STALE');
    expect((await request(app).post(`/api/appointments/${toCancel}/cancel`).send({})).status).toBe(400);
    const res = await request(app).post(`/api/appointments/${toCancel}/cancel`).send({ reason: 'Test reason 002' });
    expect(res.body).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Test reason 002' });
  });

  it('HMS-34 REQ-6 (S-3 AC4): staff reschedule a Stale appointment to a free future slot; a past slot is refused', async () => {
    expect((await detail(toMove)).status).toBe('STALE');
    const past = await request(app).post(`/api/appointments/${toMove}/reschedule`).send({ startsAt: at(DAY_2, '10:00') });
    expect(past.status).toBe(400);
    expect(past.body.error.fields.startsAt).toMatch(/future/);
    const res = await request(app).post(`/api/appointments/${toMove}/reschedule`).send({ startsAt: at(DAY_3, '10:00') });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: toMove, startsAt: at(DAY_3, '10:00'), status: 'SCHEDULED' });
    expect(res.body.history.at(-1)).toMatchObject({ event: 'RESCHEDULED', actor: 'staff', toStartsAt: at(DAY_3, '10:00') });
    expect(await (app.locals.ctx as AppContext).services.appointments.sweepStale(clock)).toBe(0);
  });
});
