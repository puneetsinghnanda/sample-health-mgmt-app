import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { at, book, loadFixture, MONDAY, NOW, testApp, TUESDAY } from './helpers';

/**
 * HMS-31: GET /api/appointments/:id carries the doctor's current specialization, department and fee.
 * Fixture: doctor 1 General Medicine / Outpatient / 50000 paise; doctor 2 Cardiology / Surgery / 80000 paise.
 */
describe.skipIf(!pgAvailable())('appointment detail doctor details (HMS-31)', () => {
  let db: TestDb;
  let app: Express;
  let clock = NOW;
  const ids = { completed: 0, noShow: 0, cancelled: 0, scheduled: 0 };
  const detail = async (id: number) => (await request(app).get(`/api/appointments/${id}`)).body;
  const patchDoctor = (id: number, body: object) => request(app).patch(`/api/doctors/${id}`).send(body);

  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool, () => clock);
    await loadFixture(app);
    ids.completed = (await book(app, 1, 1, MONDAY, '09:00')).body.id;
    ids.noShow = (await book(app, 1, 2, MONDAY, '09:15')).body.id;
    ids.cancelled = (await book(app, 2, 1, MONDAY, '09:30')).body.id;
    ids.scheduled = (await book(app, 1, 1, TUESDAY, '10:00')).body.id;
    clock = new Date(at(MONDAY, '09:40'));
    await request(app).post(`/api/appointments/${ids.completed}/complete`);
    await request(app).post(`/api/appointments/${ids.noShow}/no-show`);
    await request(app).post(`/api/appointments/${ids.cancelled}/cancel`).send({ reason: 'Test cancellation 001' });
  });
  afterAll(async () => {
    await db.drop();
  });

  it("HMS-31 REQ-1/REQ-2/REQ-3 (S-1 AC1, AC2): returns each doctor's own specialization, department and fee", async () => {
    const one = (await detail(ids.scheduled)).doctor;
    expect(one).toEqual({
      id: 1, code: 'D-0001', fullName: 'Dr. Test Doctor One',
      specialization: { id: 1, name: 'General Medicine', status: 'ACTIVE' },
      department: { id: 1, name: 'Outpatient', status: 'ACTIVE' },
      feePaise: 50000,
    });
    const two = (await detail(ids.cancelled)).doctor;
    expect(two.specialization.name).toBe('Cardiology');
    expect(two.department.name).toBe('Surgery');
    expect(two.feePaise).toBe(80000);
  });

  it('HMS-31 REQ-5 (S-2 AC1): a Completed appointment shows the fee as changed after it closed', async () => {
    expect((await patchDoctor(1, { feePaise: 60000 })).status).toBe(200);
    try {
      const a = await detail(ids.completed);
      expect(a.status).toBe('COMPLETED');
      expect(a.doctor.feePaise).toBe(60000);
    } finally {
      await patchDoctor(1, { feePaise: 50000 });
    }
  });

  it("HMS-31 REQ-5 (S-2 AC2): a Cancelled appointment shows the doctor's current department", async () => {
    expect((await patchDoctor(2, { departmentId: 1 })).status).toBe(200);
    try {
      const a = await detail(ids.cancelled);
      expect(a.status).toBe('CANCELLED');
      expect(a.doctor.department).toEqual({ id: 1, name: 'Outpatient', status: 'ACTIVE' });
    } finally {
      await patchDoctor(2, { departmentId: 2 });
    }
  });

  it("HMS-31 REQ-5 (S-2 AC3): a No-show appointment shows the doctor's current specialization", async () => {
    expect((await patchDoctor(1, { specializationId: 2 })).status).toBe(200);
    try {
      const a = await detail(ids.noShow);
      expect(a.status).toBe('NO_SHOW');
      expect(a.doctor.specialization).toEqual({ id: 2, name: 'Cardiology', status: 'ACTIVE' });
    } finally {
      await patchDoctor(1, { specializationId: 1 });
    }
  });

  it('HMS-31 REQ-6 (S-2 AC4, S-2 AC5): an Inactive doctor still has all three values, and no status is added to doctor', async () => {
    expect((await patchDoctor(1, { status: 'INACTIVE' })).status).toBe(200);
    try {
      const d = (await detail(ids.scheduled)).doctor;
      expect(d.specialization.name).toBe('General Medicine');
      expect(d.department.name).toBe('Outpatient');
      expect(d.feePaise).toBe(50000);
      expect(d).not.toHaveProperty('status');
    } finally {
      await patchDoctor(1, { status: 'ACTIVE' });
    }
  });

  it('HMS-31 REQ-11 (S-3 AC1, S-3 AC2): an Inactive specialization or department is returned with status INACTIVE', async () => {
    await request(app).patch('/api/specializations/1').send({ status: 'INACTIVE' });
    try {
      const d = (await detail(ids.scheduled)).doctor;
      expect(d.specialization.status).toBe('INACTIVE');
      expect(d.department.status).toBe('ACTIVE');
    } finally {
      await request(app).patch('/api/specializations/1').send({ status: 'ACTIVE' });
    }
    await request(app).patch('/api/departments/1').send({ status: 'INACTIVE' });
    try {
      const d = (await detail(ids.scheduled)).doctor;
      expect(d.department.status).toBe('INACTIVE');
      expect(d.specialization.status).toBe('ACTIVE');
    } finally {
      await request(app).patch('/api/departments/1').send({ status: 'ACTIVE' });
    }
  });

  it("HMS-31 REQ-8/REQ-9 (S-4 AC1, S-4 AC2): carries no doctor contact details and no patient medical history", async () => {
    const a = await detail(ids.scheduled);
    expect(Object.keys(a.doctor).sort()).toEqual(['code', 'department', 'feePaise', 'fullName', 'id', 'specialization']);
    const text = JSON.stringify(a);
    for (const leaked of ['+91 00000 10001', 'doctor01@example.com', '+91 00000 20001', 'Penicillin', 'Invented note']) {
      expect(text).not.toContain(leaked);
    }
    expect(text).not.toMatch(/medicalHistory|allerg|"phone"|"email"/i);
  });

  it('HMS-31 REQ-10 (S-4 AC4): reason, cancellation reason and history are unchanged', async () => {
    const a = await detail(ids.cancelled);
    expect(a.reason).toBe('Check-up');
    expect(a.cancellationReason).toBe('Test cancellation 001');
    expect(a.history.map((e: { event: string }) => e.event)).toEqual(['BOOKED', 'CANCELLED']);
  });

  it('HMS-31 REQ-10: appointment list rows keep the short doctor object', async () => {
    const list = await request(app).get(`/api/appointments?doctorId=1`);
    expect(list.status).toBe(200);
    for (const item of list.body.items) expect(Object.keys(item.doctor).sort()).toEqual(['code', 'fullName', 'id']);
  });

  it('HMS-31 REQ-10 error: an unknown appointment is still 404', async () => {
    expect((await request(app).get('/api/appointments/9999')).status).toBe(404);
  });
});
