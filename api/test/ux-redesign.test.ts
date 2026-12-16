import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { at, book, loadFixture, MONDAY, NOW, testApp, TUESDAY } from './helpers';

/** The UX redesign's API additions (UX-1 .. UX-8). Fixture: see helpers.loadFixture. Monday 19 Oct 2026, 08:00 IST. */
describe.skipIf(!pgAvailable())('UX redesign API', () => {
  let db: TestDb;
  let app: Express;
  let clock = NOW;
  let a1: number;
  let a2: number;
  let a3: number;

  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    // Monday: 09:00 (doc 1, patient 1), 09:15 (doc 1, patient 2), 09:00 (doc 2, patient 2 is busy at 09:15? no: 09:00-09:30).
    a1 = (await book(app, 1, 1, MONDAY, '09:00')).body.id;
    a2 = (await book(app, 1, 2, MONDAY, '10:00')).body.id;
    a3 = (await book(app, 1, 1, TUESDAY, '09:00')).body.id;
    await book(app, 1, 1, TUESDAY, '10:30');
    await book(app, 2, 2, MONDAY, '09:30');
    // Patient 1 registered on Monday morning, patient 2 ten days before.
    await db.pool.query('UPDATE patient SET created_at = $1 WHERE id = 1', [at(MONDAY, '07:00')]);
    await db.pool.query('UPDATE patient SET created_at = $1 WHERE id = 2', [at('2026-10-09', '07:00')]);
  });
  afterAll(async () => {
    await db.drop();
  });

  it('UX-1: the dashboard carries the figures for the redesigned tiles', async () => {
    clock = new Date(at(MONDAY, '09:20'));
    await request(app).post(`/api/appointments/${a1}/complete`);
    const d = (await request(app).get('/api/dashboard')).body;
    expect(d.insights.newPatients7d).toBe(1);
    expect(d.insights.doctorsAvailableToday).toBe(2);
    expect(d.insights.departments).toBe(2);
    expect(d.insights.todayBreakdown).toEqual({ completed: 1, noShows: 0, scheduled: 2 });
    expect(d.insights.upcomingByDay).toHaveLength(7);
    expect(d.insights.upcomingByDay[0]).toEqual({ date: MONDAY, count: 2 });
    expect(d.insights.upcomingByDay[1]).toEqual({ date: TUESDAY, count: 2 });
    expect(d.insights.busiestDay).toBe(MONDAY);
    expect(d.totals.upcoming).toBe(4);
  });

  it('UX-1: the extra figures hold no contact details or medical history', async () => {
    const text = JSON.stringify((await request(app).get('/api/dashboard')).body.insights);
    expect(text).not.toMatch(/phone|email|allerg|medical|Penicillin/i);
  });

  it('UX-2: the day timeline lists doctors with their blocks, appointments and a visible window', async () => {
    clock = new Date(at(MONDAY, '09:20'));
    const s = (await request(app).get('/api/dashboard/schedule')).body;
    expect(s).toMatchObject({ date: MONDAY, startMinute: 540, endMinute: 1020, nowMinute: 9 * 60 + 20, totalDoctors: 2 });
    const one = s.doctors.find((d: { id: number }) => d.id === 1);
    expect(one.blocks).toEqual([{ startMinute: 540, endMinute: 720 }]);
    expect(one.appointments.map((a: { startMinute: number; status: string }) => [a.startMinute, a.status])).toEqual([
      [540, 'COMPLETED'],
      [600, 'SCHEDULED'],
    ]);
    expect(one.booked).toBe(2);
    expect(one.specialization).toBe('General Medicine');
  });

  it('UX-2: another day has no now-line; the window grows to hold early or late appointments', async () => {
    const s = (await request(app).get(`/api/dashboard/schedule?date=${TUESDAY}`)).body;
    expect(s.nowMinute).toBeNull();
    expect(s.doctors.map((d: { id: number }) => d.id)).toEqual([1]);
    expect((await request(app).get('/api/dashboard/schedule?date=nope')).status).toBe(400);
    expect((await request(app).get('/api/dashboard/schedule?limit=0')).status).toBe(400);
    expect((await request(app).get('/api/dashboard/schedule?limit=1')).body.doctors).toHaveLength(1);
    expect((await request(app).get('/api/dashboard/schedule?limit=1e1')).status).toBe(400);
    expect((await request(app).get('/api/doctors/1/availability-days?days=1e1')).status).toBe(400);
  });

  it('UX-3: needs attention lists past Scheduled appointments, Inactive doctors with bookings and bookings outside new hours', async () => {
    clock = new Date(at(MONDAY, '10:30'));
    // 10:00 appointment (a2) has started and is still Scheduled.
    let d = (await request(app).get('/api/dashboard')).body;
    expect(d.attention).toEqual([{ kind: 'NEEDS_OUTCOME', count: 2 }]);

    // Doctor 2 goes Inactive while holding a future booking.
    await book(app, 2, 1, '2026-10-26', '09:00');
    await request(app).patch('/api/doctors/2').send({ status: 'INACTIVE' });
    // A booking that ends exactly when the new hours end (11:30-12:00) still fits and is not flagged.
    await book(app, 1, 2, TUESDAY, '11:30');
    // Doctor 1's hours change to 10:00-12:00; the Tuesday 09:00 booking no longer fits.
    clock = new Date(at(MONDAY, '10:45'));
    const put = await request(app).put('/api/doctors/1/availability')
      .send({ availability: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '10:00', end: '12:00' })) });
    expect(put.status).toBe(200);
    d = (await request(app).get('/api/dashboard')).body;
    const kinds = d.attention.map((x: { kind: string }) => x.kind);
    expect(kinds).toEqual(['NEEDS_OUTCOME', 'INACTIVE_DOCTOR', 'OUTSIDE_AVAILABILITY']);
    expect(d.attention[1]).toMatchObject({ doctorId: 2, count: 1, todayCount: 0 });
    expect(d.attention[2]).toMatchObject({ doctorId: 1, count: 1, changedAt: clock.toISOString() });
  });

  it('UX-4: changing availability records when; a doctor who never changed it has none', async () => {
    const one = (await request(app).get('/api/doctors/1')).body;
    expect(one.availabilityChangedAt).toBe(clock.toISOString());
    expect((await request(app).get('/api/doctors/2')).body.availabilityChangedAt).toBeNull();
  });

  it('UX-5: the appointment list carries a count per status for the same filters, ignoring the status filter', async () => {
    clock = new Date(at(MONDAY, '10:45'));
    const all = (await request(app).get('/api/appointments')).body;
    expect(all.counts).toEqual({ ALL: 7, SCHEDULED: 6, COMPLETED: 1, CANCELLED: 0, NO_SHOW: 0 });
    const mondayScheduled = (await request(app).get(`/api/appointments?from=${MONDAY}&to=${MONDAY}&status=SCHEDULED`)).body;
    expect(mondayScheduled.total).toBe(2);
    expect(mondayScheduled.counts).toMatchObject({ ALL: 3, SCHEDULED: 2, COMPLETED: 1 });
  });

  it('UX-5: needsOutcome=true lists Scheduled appointments whose start has passed', async () => {
    const res = (await request(app).get('/api/appointments?needsOutcome=true')).body;
    expect(res.items.map((a: { id: number }) => a.id)).toEqual([5, a2]);
    // The chip counts follow the same filter as the list.
    expect(res.counts).toEqual({ ALL: 2, SCHEDULED: 2, COMPLETED: 0, CANCELLED: 0, NO_SHOW: 0 });
    expect(res.counts.ALL).toBe(res.total);
    expect((await request(app).get('/api/appointments?needsOutcome=maybe')).status).toBe(400);
  });

  it('UX-6: global search finds patients, doctors and appointments by name or code, and returns no contact details', async () => {
    const byName = (await request(app).get('/api/search?q=patient%20one')).body;
    expect(byName.patients.map((p: { fullName: string }) => p.fullName)).toEqual(['Test Patient One']);
    expect(byName.doctors).toEqual([]);
    const doctor = (await request(app).get('/api/search?q=D-0002')).body;
    expect(doctor.doctors[0]).toMatchObject({ code: 'D-0002', specialization: 'Cardiology', status: 'INACTIVE' });
    const appt = (await request(app).get(`/api/search?q=A-${String(a3).padStart(6, '0')}`)).body;
    expect(appt.appointments[0]).toMatchObject({ id: a3, patientName: 'Test Patient One', doctorName: 'Dr. Test Doctor One' });
    expect(JSON.stringify(byName)).not.toMatch(/phone|email|allerg|Penicillin|Invented note|\+91/i);
    expect((await request(app).get('/api/search?q=a')).status).toBe(400);
    expect((await request(app).get('/api/search')).status).toBe(400);
  });

  it('UX-7: availability-days counts booked and free slots per day for the booking date strip', async () => {
    clock = new Date(at(MONDAY, '08:00'));
    // Doctor 1 again: Mon-Fri 10:00-12:00 now, 15-minute slots = 8 per day.
    const res = await request(app).get(`/api/doctors/1/availability-days?from=${MONDAY}&days=7`);
    expect(res.status).toBe(200);
    const days = res.body.days as Array<{ date: string; available: boolean; booked: number | null; free: number | null }>;
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({ date: MONDAY, available: true, booked: 1, free: 7 });
    expect(days[5]).toEqual({ date: '2026-10-24', available: false, booked: null, free: null });
    expect(days[6]?.available).toBe(false);
    expect((await request(app).get('/api/doctors/1/availability-days?days=99')).status).toBe(400);
    expect((await request(app).get('/api/doctors/999/availability-days')).status).toBe(404);
  });

  it('UX-8: an appointment carries its doctor’s specialization and fee for the side panel', async () => {
    const res = (await request(app).get(`/api/appointments/${a2}`)).body;
    expect(res.doctor.specialization).toBe('General Medicine');
    expect(res.feePaise).toBe(50000);
    const list = (await request(app).get('/api/appointments')).body.items[0];
    expect(list.doctor.specialization).toBeTruthy();
  });
});
