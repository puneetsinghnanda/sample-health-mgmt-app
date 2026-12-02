import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { loadFixture, testApp } from './helpers';

type Item = { id: number; code: string; fullName: string; status: string; weekdays: number[]; today_count?: number };

const block = (weekday: number, start = '09:00', end = '10:00') => ({ weekday, start, end });

async function addDoctor(
  app: Express,
  n: number,
  fullName: string,
  availability: Array<{ weekday: number; start: string; end: string }>,
  extra: { departmentId?: number; specializationId?: number; status?: string } = {},
): Promise<number> {
  const res = await request(app).post('/api/doctors').send({
    fullName, specializationId: extra.specializationId ?? 1, departmentId: extra.departmentId ?? 1,
    phone: `+91 00000 3${String(n).padStart(4, '0')}`, feePaise: 50000, slotMinutes: 15, availability,
    ...(extra.status ? { status: extra.status } : {}),
  });
  if (res.status !== 201) throw new Error(`${fullName}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id as number;
}

async function list(app: Express, query = ''): Promise<{ items: Item[]; total: number; page: number; page_size: number }> {
  const res = await request(app).get(`/api/doctors${query}`);
  expect(res.status).toBe(200);
  return res.body;
}

const names = (items: Item[]) => items.map((d) => d.fullName);

/**
 * HMS-28: GET /api/doctors returns each doctor's weekdays and filters by weekday=1..7 (1 = Monday).
 * Fixture doctors: One works Mon–Fri, Two works Mon. Added here, created in this order:
 *  Three (Outpatient, General Medicine): Sat, Mon, Wed, and a second Mon block
 *  Four (Surgery, Cardiology): Sun and Mon
 *  Five: no availability
 *  Six (Inactive): Tue, Thu and Sat
 *  Seven (Surgery, Cardiology): two Saturday blocks, morning and afternoon
 */
describe.skipIf(!pgAvailable())('doctors list Works on (HMS-28)', () => {
  let db: TestDb;
  let app: Express;
  const id: Record<string, number> = {};
  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool);
    await loadFixture(app);
    id.three = await addDoctor(app, 3, 'Dr. Test Doctor Three', [block(6), block(1), block(3), block(1, '14:00', '15:00')]);
    id.four = await addDoctor(app, 4, 'Dr. Test Doctor Four', [block(7), block(1)], { departmentId: 2, specializationId: 2 });
    id.five = await addDoctor(app, 5, 'Dr. Test Doctor Five', []);
    id.six = await addDoctor(app, 6, 'Dr. Test Doctor Six', [block(2), block(4), block(6)], { status: 'INACTIVE' });
    id.seven = await addDoctor(app, 7, 'Dr. Test Doctor Seven', [block(6), block(6, '14:00', '15:00')], {
      departmentId: 2, specializationId: 2,
    });
  });
  afterAll(async () => {
    await db.drop();
  });

  const weekdaysOf = async (query = '') =>
    Object.fromEntries((await list(app, query)).items.map((d) => [d.fullName, d.weekdays]));

  it('HMS-28 REQ-1, REQ-3: each list item carries its distinct weekdays, ascending, whatever the entry order', async () => {
    const w = await weekdaysOf();
    expect(w['Dr. Test Doctor Three']).toEqual([1, 3, 6]);
    expect(w['Dr. Test Doctor One']).toEqual([1, 2, 3, 4, 5]);
    expect(w['Dr. Test Doctor Two']).toEqual([1]);
  });

  it('HMS-28 REQ-3 edge: Sunday is weekday 7 and sorts after Monday', async () => {
    expect((await weekdaysOf())['Dr. Test Doctor Four']).toEqual([1, 7]);
  });

  it('HMS-28 REQ-5: a doctor with no availability blocks has an empty weekdays list', async () => {
    expect((await weekdaysOf())['Dr. Test Doctor Five']).toEqual([]);
  });

  it('HMS-28 REQ-22: an Inactive doctor carries its weekdays too', async () => {
    expect((await weekdaysOf('?status=INACTIVE'))['Dr. Test Doctor Six']).toEqual([2, 4, 6]);
  });

  it('HMS-28 REQ-10, REQ-15: weekday=6 lists only the doctors with a Saturday block, by name', async () => {
    const page = await list(app, '?weekday=6');
    expect(names(page.items)).toEqual(['Dr. Test Doctor Seven', 'Dr. Test Doctor Six', 'Dr. Test Doctor Three']);
    expect(page.total).toBe(3);
  });

  it('HMS-28 REQ-10 edge: two blocks on the chosen weekday list and count the doctor once', async () => {
    const page = await list(app, '?weekday=6&departmentId=2');
    expect(page.items.map((d) => d.id)).toEqual([id.seven]);
    expect(page.total).toBe(1);
  });

  it('HMS-28 REQ-10 edge: weekday=7 lists only the Sunday doctor', async () => {
    expect(names((await list(app, '?weekday=7')).items)).toEqual(['Dr. Test Doctor Four']);
  });

  it('HMS-28 REQ-11: the weekday combines with the search', async () => {
    expect(names((await list(app, '?weekday=6&q=seven')).items)).toEqual(['Dr. Test Doctor Seven']);
    expect(names((await list(app, '?weekday=1&q=seven')).items)).toEqual([]);
  });

  it('HMS-28 REQ-12: the weekday combines with the department filter', async () => {
    expect(names((await list(app, '?weekday=6&departmentId=1')).items)).toEqual(['Dr. Test Doctor Six', 'Dr. Test Doctor Three']);
  });

  it('HMS-28 REQ-13: the weekday combines with the specialization filter', async () => {
    expect(names((await list(app, '?weekday=1&specializationId=2')).items)).toEqual(['Dr. Test Doctor Four', 'Dr. Test Doctor Two']);
  });

  it('HMS-28 REQ-14: the weekday combines with the status filter', async () => {
    expect(names((await list(app, '?weekday=6&status=INACTIVE')).items)).toEqual(['Dr. Test Doctor Six']);
    expect(names((await list(app, '?weekday=6&status=ACTIVE')).items)).toEqual(['Dr. Test Doctor Seven', 'Dr. Test Doctor Three']);
  });

  it('HMS-28 REQ-23: without a weekday the status filter works as before', async () => {
    const active = names((await list(app, '?status=ACTIVE')).items);
    expect(active).toContain('Dr. Test Doctor Five');
    expect(active).not.toContain('Dr. Test Doctor Six');
    expect(active).toHaveLength(6);
  });

  it('HMS-28 REQ-24: search by code is unchanged without a weekday', async () => {
    const code = `D-${String(id.three).padStart(4, '0')}`;
    expect(names((await list(app, `?q=${code}`)).items)).toEqual(['Dr. Test Doctor Three']);
  });

  it('HMS-28 REQ-24: with_today rows carry both weekdays and today_count', async () => {
    const page = await list(app, '?with_today=true&weekday=7');
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ fullName: 'Dr. Test Doctor Four', weekdays: [1, 7], today_count: 0 });
  });

  it('HMS-28 REQ-24: the doctor detail does not gain weekdays', async () => {
    const res = await request(app).get(`/api/doctors/${id.three}`);
    expect(res.status).toBe(200);
    expect('weekdays' in res.body).toBe(false);
  });

  it('HMS-28 REQ-25 error: a weekday that is not 1..7 is rejected with a field error', async () => {
    for (const value of ['Funday', '0', '8', 'SATURDAY']) {
      const res = await request(app).get(`/api/doctors?weekday=${value}`);
      expect(res.status).toBe(400);
      expect(Object.keys(res.body.error.fields)).toEqual(['weekday']);
      expect(res.body.items).toBeUndefined();
    }
  });

  it('HMS-28 REQ-7 edge: an empty weekday means Any day', async () => {
    expect((await list(app, '?weekday=')).total).toBe(7);
  });
});

/** HMS-28 REQ-15..17: 25 Saturday doctors with two Saturday blocks each, and 20 Monday-only doctors. */
describe.skipIf(!pgAvailable())('doctors list Works on paging (HMS-28)', () => {
  let db: TestDb;
  let app: Express;
  const sat = (i: number) => `Sat Test Doctor ${String(i).padStart(3, '0')}`;
  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool);
    await loadFixture(app);
    // Created in reverse name order, so id order differs from name order.
    for (let i = 25; i >= 1; i -= 1) await addDoctor(app, 100 + i, sat(i), [block(6), block(6, '14:00', '15:00')]);
    for (let i = 1; i <= 20; i += 1) await addDoctor(app, 200 + i, `Mon Test Doctor ${String(i).padStart(3, '0')}`, [block(1)]);
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-28 REQ-15, REQ-16: the first page lists the 1st to the 20th Saturday doctor by name, each once', async () => {
    const page = await list(app, '?weekday=6');
    expect(page).toMatchObject({ page: 1, page_size: 20, total: 25 });
    expect(names(page.items)).toEqual(Array.from({ length: 20 }, (_, i) => sat(i + 1)));
  });

  it('HMS-28 REQ-16, REQ-17: page 2 lists the 21st to the 25th, and the total counts doctors, not blocks', async () => {
    const page = await list(app, '?weekday=6&page=2');
    expect(names(page.items)).toEqual([21, 22, 23, 24, 25].map(sat));
    expect(page.total).toBe(25);
  });

  it('HMS-28 REQ-17 edge: without the weekday the total is every doctor', async () => {
    expect((await list(app)).total).toBe(47);
  });
});
