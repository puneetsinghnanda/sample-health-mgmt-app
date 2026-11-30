import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { at, book, loadFixture, MONDAY, NOW, testApp, TUESDAY } from './helpers';

/**
 * HMS-31: the appointment detail's doctor carries the doctor's current specialization, department and fee.
 * Its own database, because it moves doctor 1 to another specialization, department and fee.
 */
describe.skipIf(!pgAvailable())('appointment doctor details (HMS-31)', () => {
  let db: TestDb;
  let app: Express;
  let clock = NOW;
  const ids = { scheduled: 0, completed: 0, cancelled: 0, noShow: 0 };
  const get = async (id: number) => (await request(app).get(`/api/appointments/${id}`)).body;

  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    // Doctor 1 (General Medicine, Outpatient, ₹500.00) on Monday and Tuesday.
    ids.noShow = (await book(app, 1, 1, MONDAY, '09:00')).body.id;
    ids.completed = (await book(app, 1, 2, MONDAY, '09:15')).body.id;
    ids.cancelled = (await book(app, 1, 1, MONDAY, '09:30')).body.id;
    ids.scheduled = (await book(app, 1, 2, TUESDAY, '10:00')).body.id;
    await request(app).post(`/api/appointments/${ids.cancelled}/cancel`).send({ reason: 'Test reason' });
    clock = new Date(at(MONDAY, '09:50'));
    await request(app).post(`/api/appointments/${ids.noShow}/no-show`);
    await request(app).post(`/api/appointments/${ids.completed}/complete`);
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-31 REQ-1/REQ-2/REQ-3 (S-1 AC1, AC2, AC3): the detail carries the doctor’s specialization, department and fee', async () => {
    const a = await get(ids.scheduled);
    expect(a.doctor.specialization).toEqual({ id: 1, name: 'General Medicine', status: 'ACTIVE' });
    expect(a.doctor.department).toEqual({ id: 1, name: 'Outpatient', status: 'ACTIVE' });
    expect(a.doctor.feePaise).toBe(50000);
  });

  it('HMS-31 REQ-9 (S-4 AC1): the doctor carries no phone or email', async () => {
    const a = await get(ids.scheduled);
    expect(Object.keys(a.doctor).sort()).toEqual(['code', 'department', 'feePaise', 'fullName', 'id', 'specialization']);
    expect(JSON.stringify(a)).not.toMatch(/doctor01@example\.com|00000 10001/);
  });

  it('HMS-31 REQ-10 (S-4 AC2): the detail carries no medical history of the patient', async () => {
    const a = await get(ids.noShow);
    expect(JSON.stringify(a)).not.toMatch(/Penicillin|Invented note|allerg|medical/i);
  });

  it('HMS-31 REQ-13: the rest of the detail is unchanged', async () => {
    const a = await get(ids.cancelled);
    expect(a.doctor).toMatchObject({ id: 1, code: 'D-0001', fullName: 'Dr. Test Doctor One' });
    expect(a.status).toBe('CANCELLED');
    expect(a.cancellationReason).toBe('Test reason');
    expect(a.reason).toBe('Check-up');
    expect(a.history.map((e: { event: string }) => e.event)).toEqual(['BOOKED', 'CANCELLED']);
  });

  it('HMS-31 REQ-5 (S-2 AC1–AC4): after the doctor moves, every status shows the current specialization, department and fee', async () => {
    const moved = await request(app).patch('/api/doctors/1').send({ specializationId: 2, departmentId: 2, feePaise: 150000 });
    expect(moved.status).toBe(200);
    for (const id of [ids.scheduled, ids.completed, ids.cancelled, ids.noShow]) {
      const a = await get(id);
      expect(a.doctor.specialization).toEqual({ id: 2, name: 'Cardiology', status: 'ACTIVE' });
      expect(a.doctor.department).toEqual({ id: 2, name: 'Surgery', status: 'ACTIVE' });
      expect(a.doctor.feePaise).toBe(150000);
    }
  });

  it('HMS-31 REQ-7 (S-3 AC2): an Inactive department comes back with status INACTIVE, the specialization stays ACTIVE', async () => {
    await request(app).patch('/api/departments/2').send({ status: 'INACTIVE' });
    try {
      const a = await get(ids.scheduled);
      expect(a.doctor.department.status).toBe('INACTIVE');
      expect(a.doctor.specialization.status).toBe('ACTIVE');
    } finally {
      await request(app).patch('/api/departments/2').send({ status: 'ACTIVE' });
    }
  });

  it('HMS-31 (EP-4): a write that returns the detail carries the same doctor fields', async () => {
    const b = (await book(app, 2, 1, '2026-10-26', '09:00')).body;
    expect(b.doctor.specialization).toEqual({ id: 2, name: 'Cardiology', status: 'ACTIVE' });
    expect(b.doctor.feePaise).toBe(80000);
    const cancelled = await request(app).post(`/api/appointments/${b.id}/cancel`).send({ reason: 'Test reason' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.doctor.department).toEqual({ id: 2, name: 'Surgery', status: 'ACTIVE' });
    expect(cancelled.body.doctor).not.toHaveProperty('phone');
  });

  it('HMS-31 REQ-6 (S-2 AC5): an Inactive doctor still has their details on the appointment', async () => {
    const inactive = await request(app).patch('/api/doctors/1').send({ status: 'INACTIVE' });
    expect(inactive.status).toBe(200);
    const a = await get(ids.scheduled);
    expect(a.doctor.specialization.name).toBe('Cardiology');
    expect(a.doctor.department.name).toBe('Surgery');
    expect(a.doctor.feePaise).toBe(150000);
  });

  it('HMS-31 error: an unknown appointment is still 404', async () => {
    expect((await request(app).get('/api/appointments/9999')).status).toBe(404);
  });
});
