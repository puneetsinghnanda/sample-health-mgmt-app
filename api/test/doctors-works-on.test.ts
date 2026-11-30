import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase, pgAvailable, type TestDb } from '../../db/testing/test-db';
import { book, MONDAY, testApp } from './helpers';

type Row = { id: number; fullName: string; today_count?: number; weekdays?: number[] };
type Block = { weekday: number; start: string; end: string };

const MORNING = { start: '09:00', end: '12:00' };
const AFTERNOON = { start: '14:00', end: '17:00' };
const on = (weekday: number, hours = MORNING): Block => ({ weekday, ...hours });

async function created(app: Express, url: string, body: object): Promise<number> {
  const res = await request(app).post(url).send(body);
  if (res.status !== 201) throw new Error(`${url}: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { id: number }).id;
}

let phoneSeq = 0;
function doctor(app: Express, fullName: string, availability: Block[], extra: object = {}): Promise<number> {
  phoneSeq += 1;
  return created(app, '/api/doctors', {
    fullName, specializationId: 1, departmentId: 1, phone: `+91 00000 3${String(phoneSeq).padStart(4, '0')}`,
    feePaise: 50000, slotMinutes: 15, availability, ...extra,
  });
}

async function list(app: Express, query: string): Promise<{ status: number; body: { items: Row[]; total: number; page: number; page_size: number } }> {
  const res = await request(app).get(`/api/doctors?${query}`);
  return { status: res.status, body: res.body };
}

const names = (items: Row[]): string[] => items.map((d) => d.fullName);

/** HMS-28: GET /api/doctors?weekday=1..7 filters by availability weekday; with_today rows carry weekdays. */
describe.skipIf(!pgAvailable())('doctors list Works on (HMS-28)', () => {
  let db: TestDb;
  let app: Express;
  const ids: Record<string, number> = {};
  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool);
    await created(app, '/api/departments', { name: 'Test Department X' });
    await created(app, '/api/departments', { name: 'Test Department Y' });
    await created(app, '/api/specializations', { name: 'Test Specialization P' });
    await created(app, '/api/specializations', { name: 'Test Specialization Q' });
    const Y = { departmentId: 2, specializationId: 2 };
    // Entered Saturday, Monday, Wednesday: the answer must not follow entry order.
    ids.asha = await doctor(app, 'Test Doctor Asha', [on(6), on(1), on(3)]);
    // Two Tuesday blocks and a Sunday block: Tuesday once, Sunday (7) last.
    ids.bina = await doctor(app, 'Test Doctor Bina', [on(7), on(2), on(2, AFTERNOON)], Y);
    ids.chetan = await doctor(app, 'Test Doctor Chetan', []);
    ids.dev = await doctor(app, 'Test Doctor Dev', [on(5)], { ...Y, status: 'INACTIVE' });
    // Two Saturday blocks: still one row and one count.
    ids.farah = await doctor(app, 'Test Doctor Farah', [on(6), on(6, AFTERNOON)]);
    // Friday and Sunday, the days either side of Saturday.
    ids.gopal = await doctor(app, 'Test Doctor Gopal', [on(5), on(7)]);
    // Monday 00:30 local is Sunday 19:00 UTC: still a Monday block.
    ids.hari = await doctor(app, 'Test Doctor Hari', [on(1, { start: '00:30', end: '02:00' })], Y);
    ids.lata = await doctor(app, 'Test Doctor Lata', [on(6)], { departmentId: 2, specializationId: 1 });
    ids.meera = await doctor(app, 'Test Doctor Meera', [on(6)], { ...Y, status: 'INACTIVE' });
  });
  afterAll(async () => {
    await db.drop();
  });

  it('HMS-28 REQ-1, REQ-2, REQ-4: with_today rows carry distinct ascending weekdays, [] when none', async () => {
    const { status, body } = await list(app, 'with_today=true');
    expect(status).toBe(200);
    const byName = Object.fromEntries(body.items.map((d) => [d.fullName, d.weekdays]));
    expect(byName['Test Doctor Asha']).toEqual([1, 3, 6]);
    expect(byName['Test Doctor Bina']).toEqual([2, 7]);
    expect(byName['Test Doctor Chetan']).toEqual([]);
    expect(byName['Test Doctor Farah']).toEqual([6]);
    expect(byName['Test Doctor Hari']).toEqual([1]);
  });

  it('HMS-28 REQ-19: an Inactive doctor carries its weekdays too', async () => {
    const { body } = await list(app, 'with_today=true&status=INACTIVE');
    expect(body.items.map((d) => [d.fullName, d.weekdays])).toEqual([
      ['Test Doctor Dev', [5]],
      ['Test Doctor Meera', [6]],
    ]);
  });

  it('HMS-28 REQ-8: weekday=6 lists only doctors with a Saturday block, each once, sorted by name', async () => {
    const { status, body } = await list(app, 'with_today=true&weekday=6');
    expect(status).toBe(200);
    expect(names(body.items)).toEqual(['Test Doctor Asha', 'Test Doctor Farah', 'Test Doctor Lata', 'Test Doctor Meera']);
    expect(body.total).toBe(4);
  });

  it('HMS-28 REQ-9: the stored local weekday is used, so a Monday 00:30 block is Monday, not Sunday', async () => {
    expect(names((await list(app, 'weekday=1')).body.items)).toEqual(['Test Doctor Asha', 'Test Doctor Hari']);
    expect(names((await list(app, 'weekday=7')).body.items)).toEqual(['Test Doctor Bina', 'Test Doctor Gopal']);
  });

  it('HMS-28 REQ-6: an empty weekday means Any day and lists every doctor', async () => {
    const all = await list(app, '');
    const empty = await list(app, 'weekday=');
    expect(empty.status).toBe(200);
    expect(empty.body.total).toBe(9);
    expect(names(empty.body.items)).toEqual(names(all.body.items));
  });

  it('HMS-28 REQ-10: the weekday filter combines with search', async () => {
    // "ar" matches Farah (Saturday) and Hari (Monday only).
    expect(names((await list(app, 'q=ar')).body.items)).toEqual(['Test Doctor Farah', 'Test Doctor Hari']);
    expect(names((await list(app, 'q=ar&weekday=6')).body.items)).toEqual(['Test Doctor Farah']);
  });

  it('HMS-28 REQ-11: the weekday filter combines with department and specialization', async () => {
    const { body } = await list(app, 'departmentId=1&specializationId=1&weekday=6');
    expect(names(body.items)).toEqual(['Test Doctor Asha', 'Test Doctor Farah']);
    expect(body.total).toBe(2);
  });

  it('HMS-28 REQ-20: the status filter works as before alongside the weekday', async () => {
    expect(names((await list(app, 'weekday=6&status=ACTIVE')).body.items)).toEqual([
      'Test Doctor Asha', 'Test Doctor Farah', 'Test Doctor Lata',
    ]);
    expect(names((await list(app, 'weekday=6&status=INACTIVE')).body.items)).toEqual(['Test Doctor Meera']);
  });

  it('HMS-28 REQ-18: an invalid weekday is a 400 naming the allowed values', async () => {
    for (const bad of ['0', '8', 'Sat', '1.5', '6,7']) {
      const res = await request(app).get(`/api/doctors?with_today=true&weekday=${encodeURIComponent(bad)}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION');
      expect(res.body.error.fields).toEqual({ weekday: 'must be one of 1, 2, 3, 4, 5, 6, 7' });
    }
  });

  it('HMS-28 REQ-21: without with_today rows gain no weekdays, and the detail is unchanged', async () => {
    const plain = (await list(app, 'weekday=6')).body.items;
    expect(plain).toHaveLength(4);
    expect(plain.every((d) => !('weekdays' in d) && !('today_count' in d))).toBe(true);
    const detail = (await request(app).get(`/api/doctors/${ids.asha}`)).body as Record<string, unknown>;
    expect('weekdays' in detail).toBe(false);
  });

  it('HMS-28 REQ-21: at Any day, search by code and by name still finds a doctor with no availability', async () => {
    const code = `D-${String(ids.chetan).padStart(4, '0')}`;
    expect(names((await list(app, `q=${code}`)).body.items)).toEqual(['Test Doctor Chetan']);
    expect(names((await list(app, 'q=chet')).body.items)).toEqual(['Test Doctor Chetan']);
  });

  it('HMS-28 REQ-21: at Any day, department, specialization and status filters list the same doctors as before', async () => {
    expect(names((await list(app, 'departmentId=1')).body.items)).toEqual([
      'Test Doctor Asha', 'Test Doctor Chetan', 'Test Doctor Farah', 'Test Doctor Gopal',
    ]);
    expect(names((await list(app, 'specializationId=1')).body.items)).toEqual([
      'Test Doctor Asha', 'Test Doctor Chetan', 'Test Doctor Farah', 'Test Doctor Gopal', 'Test Doctor Lata',
    ]);
    expect(names((await list(app, 'status=INACTIVE')).body.items)).toEqual(['Test Doctor Dev', 'Test Doctor Meera']);
    expect((await list(app, 'status=ACTIVE')).body.total).toBe(7);
  });

  it("HMS-28 REQ-21: under weekday=6 a Saturday doctor's Today count still shows today's appointment", async () => {
    // The fixed clock is Monday 08:00 in Kolkata; Asha works Monday and Saturday, Farah only Saturday.
    const patientId = await created(app, '/api/patients', {
      fullName: 'Test Patient One', dateOfBirth: '1990-05-01', gender: 'FEMALE', phone: '+91 00000 20001',
    });
    expect((await book(app, ids.asha!, patientId, MONDAY, '09:00')).status).toBe(201);
    const { body } = await list(app, 'with_today=true&weekday=6');
    const counts = Object.fromEntries(body.items.map((d) => [d.fullName, d.today_count]));
    expect(counts).toEqual({ 'Test Doctor Asha': 1, 'Test Doctor Farah': 0, 'Test Doctor Lata': 0, 'Test Doctor Meera': 0 });
    expect(body.items.every((d) => Array.isArray(d.weekdays))).toBe(true);
  });
});

/** HMS-28 REQ-13, REQ-14: paging counts doctors that match the weekday, not every doctor and not every block. */
describe.skipIf(!pgAvailable())('doctors list Works on paging (HMS-28)', () => {
  let db: TestDb;
  let app: Express;
  beforeAll(async () => {
    db = await freshDatabase();
    app = testApp(db.pool);
    await created(app, '/api/departments', { name: 'Test Department X' });
    await created(app, '/api/specializations', { name: 'Test Specialization P' });
    // Doctors 001..042: odd numbers work Saturday (21 of them), even numbers Monday only (21 more),
    // so the unfiltered list runs to a third page. Doctor 001 has two Saturday blocks.
    // Created from 042 down to 001, so id order is the reverse of name order (REQ-12).
    for (let n = 42; n >= 1; n--) {
      const name = `Test Doctor ${String(n).padStart(3, '0')}`;
      const blocks = n === 1 ? [on(6), on(6, AFTERNOON)] : n % 2 === 1 ? [on(6)] : [on(1)];
      await doctor(app, name, blocks);
    }
  });
  afterAll(async () => {
    await db.drop();
  });

  const odd = (from: number, to: number): string[] =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((n) => n % 2 === 1).map((n) => `Test Doctor ${String(n).padStart(3, '0')}`);

  it('HMS-28 REQ-12, REQ-13, REQ-14: sorted by name, the 21st Saturday doctor is alone on page 2 and there is no page 3', async () => {
    const all = await list(app, 'with_today=true');
    expect(all.body.total).toBe(42);

    const first = await list(app, 'with_today=true&weekday=6');
    expect(first.body).toMatchObject({ page: 1, page_size: 20, total: 21 });
    expect(names(first.body.items)).toEqual(odd(1, 39));

    const second = await list(app, 'with_today=true&weekday=6&page=2');
    expect(names(second.body.items)).toEqual(['Test Doctor 041']);
    expect(second.body.total).toBe(21);

    const third = await list(app, 'with_today=true&weekday=6&page=3');
    expect(third.body.items).toEqual([]);
  });
});
