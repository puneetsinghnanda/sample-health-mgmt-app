import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { at, book, loadFixture, MONDAY, NOW, testApp } from './helpers';

interface Row {
  doctorId: number;
  doctorName: string;
  department: { name: string; status: string };
  booked: number;
  free: number;
  nextFree: string | null;
}

const WEDNESDAY = '2026-10-21';
const THURSDAY = '2026-10-22';
const SATURDAY = '2026-10-24';

async function newDoctor(app: Express, fullName: string, slotMinutes: number, availability: object[]): Promise<number> {
  const res = await request(app).post('/api/doctors').send({
    fullName, specializationId: 1, departmentId: 1, phone: '+91 00000 19999', feePaise: 50000, slotMinutes, availability,
  });
  if (res.status !== 201) throw new Error(`doctor: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

/*
 * Fixture (helpers.ts): doctor 1 "Dr. Test Doctor One", Outpatient, 15-minute slots Mon–Fri 09:00–12:00;
 * doctor 2 "Dr. Test Doctor Two", Surgery, 30-minute slots Mon 09:00–10:00.
 * Monday bookings: doctor 1 at 09:00 and 10:00; doctor 2 at 09:00 and 09:30 (both of its slots).
 */
describe.skipIf(!pgAvailable())('HMS-23 dashboard On duty today (Monday)', () => {
  let db: TestDb;
  let app: Express;
  let clock = NOW;
  let tenOClock = 0;
  const onDuty = async (query = ''): Promise<Row[]> => (await request(app).get(`/api/dashboard${query}`)).body.onDuty;
  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    await book(app, 1, 2, MONDAY, '09:00');
    tenOClock = (await book(app, 1, 1, MONDAY, '10:00')).body.id;
    await book(app, 2, 1, MONDAY, '09:00');
    await book(app, 2, 2, MONDAY, '09:30');
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-23 REQ-2/REQ-3/REQ-4/REQ-5/REQ-6/REQ-7/REQ-9/REQ-10/REQ-11: at 09:45 each row has name, department, booked, free and next free slot, most free first', async () => {
    clock = new Date(at(MONDAY, '09:45'));
    expect(await onDuty()).toEqual([
      // 12 slots; booked 09:00 and 10:00; 09:15, 09:30 and 09:45 (starts exactly now) have passed; 7 free from 10:15.
      { doctorId: 1, doctorName: 'Dr. Test Doctor One', department: { name: 'Outpatient', status: 'ACTIVE' }, booked: 2, free: 7, nextFree: '10:15' },
      { doctorId: 2, doctorName: 'Dr. Test Doctor Two', department: { name: 'Surgery', status: 'ACTIVE' }, booked: 2, free: 0, nextFree: null },
    ]);
  });

  it('HMS-23 REQ-13: before the shift, a doctor whose every later slot is booked has free 0 and no next free slot', async () => {
    clock = NOW; // 08:00
    const rows = await onDuty();
    expect(rows.find((r) => r.doctorId === 2)).toMatchObject({ booked: 2, free: 0, nextFree: null });
    expect(rows.find((r) => r.doctorId === 1)).toMatchObject({ booked: 2, free: 10, nextFree: '09:15' });
  });

  it('HMS-23 REQ-9/REQ-10 edge: a slot starting exactly now is not free and not the next free slot', async () => {
    clock = new Date(at(MONDAY, '10:15'));
    expect((await onDuty()).find((r) => r.doctorId === 1)).toMatchObject({ booked: 2, free: 6, nextFree: '10:30' });
  });

  it('HMS-23 REQ-2/REQ-13 (A-01): after every shift has ended, both doctors are still listed as fully booked, ties by name', async () => {
    clock = new Date(at(MONDAY, '18:00'));
    const rows = await onDuty();
    expect(rows.map((r) => [r.doctorId, r.free, r.nextFree])).toEqual([[1, 0, null], [2, 0, null]]);
  });

  it('HMS-23 REQ-8: booked and free equal the day schedule for today', async () => {
    clock = new Date(at(MONDAY, '09:45'));
    for (const row of await onDuty()) {
      const slots: Array<{ state: string }> = (await request(app).get(`/api/doctors/${row.doctorId}/slots?date=${MONDAY}`)).body.slots;
      expect(row.booked).toBe(slots.filter((s) => s.state === 'BOOKED').length);
      expect(row.free).toBe(slots.filter((s) => s.state === 'FREE').length);
    }
  });

  it('HMS-23 REQ-17: the period does not change the rows', async () => {
    clock = new Date(at(MONDAY, '09:45'));
    const today = await onDuty();
    expect(await onDuty('?period=30d')).toEqual(today);
    expect(await onDuty('?period=7d')).toEqual(today);
  });

  it('HMS-23 REQ-18: rows carry no contact details', async () => {
    clock = new Date(at(MONDAY, '09:45'));
    const text = JSON.stringify(await onDuty());
    expect(text).not.toMatch(/phone|email|\+91|example\.com/i);
  });

  it('HMS-23 REQ-8: a Cancelled appointment frees its slot, as in the day schedule', async () => {
    clock = new Date(at(MONDAY, '09:45'));
    await request(app).post(`/api/appointments/${tenOClock}/cancel`).send({ reason: 'Test cancellation' });
    expect((await onDuty()).find((r) => r.doctorId === 1)).toMatchObject({ booked: 1, free: 8, nextFree: '10:00' });
  });

  it('HMS-23 REQ-4 (A-02): an Inactive department is returned with its status', async () => {
    await request(app).patch('/api/departments/2').send({ status: 'INACTIVE' });
    expect((await onDuty()).find((r) => r.doctorId === 2)?.department).toEqual({ name: 'Surgery', status: 'INACTIVE' });
  });

  it('HMS-23 REQ-16: an Inactive doctor is not listed, even with the most free slots', async () => {
    clock = new Date(at(MONDAY, '09:45'));
    await request(app).patch('/api/doctors/1').send({ status: 'INACTIVE' });
    expect((await onDuty()).map((r) => r.doctorId)).toEqual([2]);
  });
});

describe.skipIf(!pgAvailable())('HMS-23 dashboard On duty today (other days)', () => {
  let db: TestDb;
  let app: Express;
  let clock = NOW;
  let short = 0;
  let aaa = 0;
  let zed = 0;
  const onDuty = async (): Promise<Row[]> => (await request(app).get('/api/dashboard')).body.onDuty;
  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    // Wednesday: a block shorter than the slot length, and two full-day doctors that tie on free slots.
    short = await newDoctor(app, 'Dr. Test Doctor Short', 30, [{ weekday: 3, start: '09:00', end: '09:15' }]);
    // Zed is created first, so Aaa has the higher id: a tie broken by id instead of name fails.
    zed = await newDoctor(app, 'Dr. Test Doctor Zed', 15, [{ weekday: 3, start: '09:00', end: '12:00' }]);
    aaa = await newDoctor(app, 'Dr. Test Doctor Aaa', 15, [{ weekday: 3, start: '09:00', end: '12:00' }]);
    await book(app, 1, 1, WEDNESDAY, '09:00');
    await book(app, 1, 1, WEDNESDAY, '09:15');
    // Thursday: ten more doctors, so eleven are on duty with doctor 1.
    for (let i = 1; i <= 10; i++) {
      await newDoctor(app, `Dr. Test Extra ${String(i).padStart(3, '0')}`, 15, [{ weekday: 4, start: '09:00', end: '12:00' }]);
    }
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-23 REQ-21: "today" is the hospital-local day: 04:30 Tuesday in Kolkata is still Monday in UTC', async () => {
    clock = new Date('2026-10-19T23:00:00Z'); // Asia/Kolkata = UTC+05:30, so 04:30 on Tuesday 20 October.
    expect((await onDuty()).map((r) => r.doctorId)).toEqual([1]); // doctor 2 works Mondays only
  });

  it('HMS-23 REQ-15: with no doctor on duty the list is empty', async () => {
    clock = new Date(at(SATURDAY, '08:00'));
    expect(await onDuty()).toEqual([]);
  });

  it('HMS-23 REQ-2 (A-04): a doctor whose only block is shorter than the slot length has no slots and is not listed', async () => {
    clock = new Date(at(WEDNESDAY, '08:00'));
    expect((await onDuty()).map((r) => r.doctorId)).not.toContain(short);
  });

  it('HMS-23 REQ-11/REQ-12: most free first, ties by name, whatever the id order', async () => {
    clock = new Date(at(WEDNESDAY, '08:00'));
    // Aaa and Zed have 12 free; doctor 1 ("One") has 10 after two bookings. Aaa's id is higher than Zed's.
    expect(aaa).toBeGreaterThan(zed);
    expect((await onDuty()).map((r) => [r.doctorId, r.free])).toEqual([[aaa, 12], [zed, 12], [1, 10]]);
  });

  it('HMS-23 REQ-20 (A-03): no cap: all eleven on-duty doctors are listed, one past the next 10 limit', async () => {
    clock = new Date(at(THURSDAY, '08:00'));
    expect(await onDuty()).toHaveLength(11);
  });
});
