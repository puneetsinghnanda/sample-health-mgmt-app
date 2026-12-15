import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { book, loadFixture, MONDAY, NOW, testApp, TUESDAY } from './helpers';

/** HMS-47 REQ-9: the week endpoint reuses the day-schedule slot rule (APT-2, APT-10). */
describe.skipIf(!pgAvailable())('doctor week calendar (HMS-47)', () => {
  let db: TestDb;
  let app: Express;
  let clock = NOW;

  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    await book(app, 1, 1, MONDAY, '10:00');
    await book(app, 1, 2, TUESDAY, '10:00');
  });
  afterAll(async () => {
    await db.drop();
  });

  const week = (id: number, date: string) => request(app).get(`/api/doctors/${id}/week?date=${date}`);

  it('HMS-47 REQ-1: returns Monday to Sunday of the week containing the date', async () => {
    for (const date of [MONDAY, '2026-10-22', '2026-10-25']) {
      const res = await week(1, date);
      expect(res.status).toBe(200);
      expect(res.body.weekStart).toBe(MONDAY);
      expect(res.body.days.map((d: { date: string }) => d.date)).toEqual([
        '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25',
      ]);
    }
  });

  it('HMS-47 REQ-2/REQ-9: every day equals the day schedule for that date', async () => {
    const res = await week(1, MONDAY);
    for (const d of res.body.days) {
      const day = (await request(app).get(`/api/doctors/1/slots?date=${d.date}`)).body;
      expect(d.slots).toEqual(day.slots);
    }
  });

  it('HMS-47 REQ-2: shows Booked with the patient, Free, and Past', async () => {
    const before = clock;
    try {
      clock = new Date('2026-10-19T05:00:00Z'); // 10:30 hospital time on Monday
      const days = (await week(1, MONDAY)).body.days;
      const state = (i: number, label: string) => days[i].slots.find((s: { label: string }) => s.label === label);
      expect(state(0, '09:00').state).toBe('PAST');
      expect(state(0, '10:45').state).toBe('FREE');
      expect(state(0, '10:00').state).toBe('BOOKED');
      expect(state(0, '10:00').appointment.patient.fullName).toBe('Test Patient One');
      expect(state(1, '10:00').appointment.patient.fullName).toBe('Test Patient Two');
      expect(days[2].slots.every((s: { state: string }) => s.state === 'FREE')).toBe(true);
    } finally {
      clock = before;
    }
  });

  it('HMS-47 REQ-3: days without availability have no slots', async () => {
    const days = (await week(1, MONDAY)).body.days;
    expect(days[5].slots).toEqual([]);
    expect(days[6].slots).toEqual([]);
    const two = (await week(2, MONDAY)).body.days;
    expect(two.map((d: { slots: unknown[] }) => d.slots.length)).toEqual([2, 0, 0, 0, 0, 0, 0]);
  });

  it('HMS-47 REQ-4: a past week has no Free slots', async () => {
    const days = (await week(1, '2026-10-12')).body.days;
    const states = days.flatMap((d: { slots: Array<{ state: string }> }) => d.slots.map((s) => s.state));
    expect(states.length).toBeGreaterThan(0);
    expect(states).not.toContain('FREE');
  });

  it('HMS-47 REQ-4: a future week shows Free slots', async () => {
    const days = (await week(1, '2026-10-26')).body.days;
    expect(days[0].slots.every((s: { state: string }) => s.state === 'FREE')).toBe(true);
  });

  it('HMS-47 REQ-2 (zone): the week follows the hospital zone across UTC midnight', async () => {
    const before = clock;
    try {
      // 2026-10-25T19:00Z is 00:30 on Monday 26 Oct in Asia/Kolkata; the free slot of that Monday is not Past yet.
      clock = new Date('2026-10-25T19:00:00Z');
      const res = await week(1, '2026-10-26');
      expect(res.body.weekStart).toBe('2026-10-26');
      expect(res.body.days[0].slots[0].state).toBe('FREE');
    } finally {
      clock = before;
    }
  });

  it('HMS-47 REQ-9: validates date and doctor', async () => {
    expect((await request(app).get('/api/doctors/1/week')).status).toBe(400);
    expect((await week(1, '2026-13-40')).status).toBe(400);
    expect((await week(999, MONDAY)).status).toBe(404);
  });
});
