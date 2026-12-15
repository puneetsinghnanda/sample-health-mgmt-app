import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentDetail, AppointmentSummary, DoctorDetail, PatientDetail } from '../api/types';
import { Layout } from '../components/Layout';
import { summarizeAvailability } from '../lib/availability';
import { AppointmentsPage } from '../pages/AppointmentsPage';
import { BookAppointmentPage, overlaps } from '../pages/BookAppointmentPage';
import { PatientDetailPage } from '../pages/PatientDetailPage';

const future = { v7_startTransition: true, v7_relativeSplatPath: true };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const COUNTS = { ALL: 3, SCHEDULED: 1, COMPLETED: 1, CANCELLED: 1, NO_SHOW: 0 };

const summary = (id: number, startsAt: string, endsAt: string, status: AppointmentSummary['status'], doctor = 'Dr. Test Doctor 001'): AppointmentSummary => ({
  id, code: `A-${String(id).padStart(6, '0')}`, startsAt, endsAt, status,
  doctor: { id: 1, code: 'D-0001', fullName: doctor, specialization: 'Test Specialization 001' },
  patient: { id: 5, code: 'P-000005', fullName: 'Test Patient 005' },
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

describe('App shell (UX-9)', () => {
  it('UX-9: sidebar has the main and Admin links, the top bar has search, Register patient and Book appointment', async () => {
    const shellFetch = vi.fn(async (url: string) => (url ? json({ totals: { appointmentsToday: 4 } }) : json({})));
    vi.stubGlobal('fetch', shellFetch);
    render(
      <MemoryRouter future={future}>
        <Routes><Route element={<Layout />}><Route path="/" element={<Where />} /></Route></Routes>
      </MemoryRouter>,
    );
    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const name of ['Dashboard', 'Patients', 'Doctors', 'Departments', 'Specializations']) {
      expect(within(nav).getByRole('link', { name })).toBeTruthy();
    }
    expect(within(nav).getByRole('link', { name: /Appointments/ })).toBeTruthy();
    expect(screen.getByText('Admin')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Search' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Register patient' }).getAttribute('href')).toBe('/patients/new');
    expect(screen.getByRole('link', { name: 'Book appointment' }).getAttribute('href')).toBe('/appointments/new');
    // The Appointments badge is today's appointments (DSH-3) from the dashboard totals, fetched once.
    expect(await screen.findByTitle('Appointments today')).toBeTruthy();
    expect(screen.getByTitle('Appointments today').textContent).toBe('4');
    expect(shellFetch.mock.calls.filter((c) => String(c[0]).startsWith('/api/dashboard'))).toHaveLength(1);
    expect(shellFetch.mock.calls.some((c) => String(c[0]).startsWith('/api/appointments'))).toBe(false);
  });

  it('UX-9: the shell is on every page, so Doctors, Patients and Settings routes render inside it', () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ items: [], page: 1, page_size: 20, total: 0, counts: COUNTS })));
    render(
      <MemoryRouter initialEntries={['/settings/departments']} future={future}>
        <Routes><Route element={<Layout />}><Route path="/settings/departments" element={<p>settings page</p>} /></Route></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('settings page')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });
});

describe('Global search (UX-14)', () => {
  it('UX-14: typing searches patients, doctors and appointments, and choosing a result opens it', async () => {
    const fetchMock = vi.fn(async (url: string) => String(url).startsWith('/api/search')
      ? json({
        q: 'test', doctors: [{ id: 2, code: 'D-0002', fullName: 'Dr. Test Doctor 002', specialization: 'Test Specialization 001', status: 'ACTIVE' }],
        patients: [{ id: 9, code: 'P-000009', fullName: 'Test Patient 009', age: 40, gender: 'FEMALE', status: 'ACTIVE' }], appointments: [],
      })
      : json({ items: [], page: 1, page_size: 20, total: 0, counts: COUNTS }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter future={future}>
        <Routes><Route element={<Layout />}><Route path="*" element={<Where />} /></Route></Routes>
      </MemoryRouter>,
    );
    const box = screen.getByRole('combobox', { name: 'Search' });
    fireEvent.change(box, { target: { value: 'test' } });
    const option = await screen.findByRole('option', { name: /Test Patient 009/ });
    expect(screen.getByRole('option', { name: /Dr\. Test Doctor 002/ })).toBeTruthy();
    expect(option.textContent).toContain('40 yrs · Female');
    expect(fetchMock.mock.calls.some((c) => String(c[0]) === '/api/search?q=test')).toBe(true);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByTestId('where').textContent).toBe('/patients/9');
  });

  it('UX-14: the "/" key focuses the search box', () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ items: [], page: 1, page_size: 20, total: 0, counts: COUNTS })));
    render(<MemoryRouter future={future}><Routes><Route element={<Layout />}><Route path="*" element={<p>x</p>} /></Route></Routes></MemoryRouter>);
    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Search' }));
  });

  it('UX-14: a query with no match says so', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).startsWith('/api/search')
      ? json({ q: 'zzz', patients: [], doctors: [], appointments: [] })
      : json({ items: [], page: 1, page_size: 20, total: 0, counts: COUNTS })));
    render(<MemoryRouter future={future}><Routes><Route element={<Layout />}><Route path="*" element={<p>x</p>} /></Route></Routes></MemoryRouter>);
    fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'zzz' } });
    expect(await screen.findByText(/No matches for/)).toBeTruthy();
  });
});

describe('Booking (UX-7, UX-11)', () => {
  const doctor: DoctorDetail = {
    id: 1, code: 'D-0001', fullName: 'Dr. Test Doctor 001',
    specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' }, department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' },
    phone: '+91 00000 00000', email: null, feePaise: 80000, slotMinutes: 30, status: 'ACTIVE', availabilityChangedAt: null,
    availability: [1, 2, 3, 4, 5].flatMap((weekday) => [{ weekday, start: '09:00', end: '13:00' }, { weekday, start: '14:00', end: '17:00' }]),
    upcoming: [], outsideAvailability: [], appointmentCount: 0, noShowsLast30Days: 0, noShowsWindow: { from: '', to: '' }, nextSevenDays: null,
  };
  const day = '2099-01-05'; // a Monday far in the future, so no slot is in the past
  const patient = (appointments: AppointmentSummary[]): PatientDetail => ({
    id: 5, code: 'P-000005', fullName: 'Test Patient 005', dateOfBirth: '1990-01-01', age: 36, gender: 'FEMALE', phone: '+91 00000 20005',
    status: 'ACTIVE', registeredAt: '2026-01-01T00:00:00.000Z', email: null, address: null, emergencyContact: { name: null, phone: null },
    medicalHistory: { bloodGroup: null, allergies: [], chronicConditions: [], currentMedications: [], notes: null }, appointments,
  });
  const slots = ['09:00', '09:30', '10:00'].map((label) => ({
    label, state: 'FREE' as const, start: `${day}T${label}:00+05:30`, end: `${day}T${label}:30+05:30`,
  }));

  function renderBook(appointments: AppointmentSummary[], postResult?: Response) {
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      const u = String(url);
      if (u.startsWith('/api/doctors/1/availability-days')) {
        return json({ days: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ date: `2099-01-${String(5 + i).padStart(2, '0')}`, available: i < 5, booked: i < 5 ? 2 : null, free: i < 5 ? 6 : null })) });
      }
      if (u.startsWith('/api/doctors/1/slots')) return json({ doctorId: 1, date: day, slotMinutes: 30, slots, appointments: [] });
      if (u.startsWith('/api/doctors/1')) return json(doctor);
      if (u.startsWith('/api/doctors')) return json({ items: [doctor], page: 1, page_size: 20, total: 1 });
      if (u.startsWith('/api/patients/5')) return json(patient(appointments));
      if (u === '/api/appointments' && init?.method === 'POST') return postResult ?? json({ id: 77 }, 201);
      return json({});
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={[`/appointments/new?patientId=5&doctorId=1&date=${day}`]} future={future}>
        <Routes>
          <Route path="/appointments/new" element={<BookAppointmentPage />} />
          <Route path="/appointments/:id" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    return fetchMock;
  }

  it('UX-11: overlaps() finds only Scheduled appointments that overlap the chosen slot', () => {
    const a = summary(1, '2099-01-05T04:00:00.000Z', '2099-01-05T04:30:00.000Z', 'SCHEDULED');
    const done = summary(2, '2099-01-05T04:00:00.000Z', '2099-01-05T04:30:00.000Z', 'CANCELLED');
    const s = Date.parse('2099-01-05T04:15:00.000Z');
    expect(overlaps([a, done], s, s + 30 * 60_000)).toEqual([a]);
    expect(overlaps([a], Date.parse('2099-01-05T04:30:00.000Z'), Date.parse('2099-01-05T05:00:00.000Z'))).toEqual([]);
  });

  it('UX-7: shows the doctor’s availability, the date strip with free counts and Not available days, and slots by part of the day', async () => {
    renderBook([]);
    expect(await screen.findByText('Mon–Fri 09:00–13:00, 14:00–17:00')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Mon 5 Jan, 6 free' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /not available/ })).toHaveLength(2);
    for (const b of screen.getAllByRole('button', { name: /not available/ })) expect(b).toHaveProperty('disabled', true);
    expect(await screen.findByText('Morning')).toBeTruthy();
    expect(screen.getByRole('button', { name: '09:30, free' })).toBeTruthy();
  });

  it('UX-11: choosing a free slot turns the rule checks green and enables Confirm booking, which books it', async () => {
    const fetchMock = renderBook([]);
    fireEvent.click(await screen.findByRole('button', { name: '09:30, free' }));
    expect(screen.getByText("No overlap with Test's other bookings")).toBeTruthy();
    expect(screen.getByText('Doctor and patient are Active')).toBeTruthy();
    expect(screen.getByText('30 minutes')).toBeTruthy();
    expect(screen.getByText('₹800.00')).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Confirm booking' });
    expect(confirm).toHaveProperty('disabled', false);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/appointments/77'));
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')!;
    expect(JSON.parse(String((post[1] as { body: string }).body))).toMatchObject({ doctorId: 1, patientId: 5, startsAt: `${day}T09:30:00+05:30` });
  });

  it('UX-11: a slot that overlaps the patient’s own booking is shown as a failed check and cannot be confirmed', async () => {
    // 09:00 IST = 03:30 UTC; the patient is already booked 09:15-09:45 IST.
    renderBook([summary(3, `${day}T03:45:00.000Z`, `${day}T04:15:00.000Z`, 'SCHEDULED', 'Dr. Other Doctor')]);
    fireEvent.click(await screen.findByRole('button', { name: '09:30, free' }));
    expect(screen.getByText(/Overlaps Test's booking/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toHaveProperty('disabled', true);
    expect(screen.getByText(/Already booked:/).textContent).toContain('with Dr Other Doctor');
  });

  it('UX-11: a 409 on Confirm shows the banner, clears the slot, loads the slots again and disables Confirm', async () => {
    const fetchMock = renderBook([], json({ error: { code: 'CONFLICT', message: 'That slot was just taken' } }, 409));
    fireEvent.click(await screen.findByRole('button', { name: '09:30, free' }));
    const slotCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).startsWith('/api/doctors/1/slots')).length;
    const before = slotCalls();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect((await screen.findByRole('alert')).textContent).toContain('That slot was just taken');
    await waitFor(() => expect(slotCalls()).toBeGreaterThan(before));
    expect(screen.getByRole('button', { name: '09:30, free' }).getAttribute('aria-pressed')).not.toBe('true');
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toHaveProperty('disabled', true);
  });

  it('UX-11: a field error for the reason is shown under the reason box', async () => {
    renderBook([], json({ error: { code: 'VALIDATION', message: 'Invalid', fields: { reason: 'Reason is too long' } } }, 400));
    fireEvent.click(await screen.findByRole('button', { name: '09:30, free' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByText('Reason is too long')).toBeTruthy();
  });

  it('UX-7: summarizeAvailability joins days with the same hours', () => {
    expect(summarizeAvailability([])).toBe('No weekly availability');
    expect(summarizeAvailability([
      { weekday: 1, start: '09:00', end: '12:00' }, { weekday: 2, start: '09:00', end: '12:00' }, { weekday: 3, start: '10:00', end: '12:00' },
      { weekday: 6, start: '09:00', end: '12:00' },
    ])).toBe('Mon–Tue 09:00–12:00; Wed 10:00–12:00; Sat 09:00–12:00');
  });
});

describe('Appointments (UX-5, UX-12)', () => {
  const detail: AppointmentDetail = {
    ...summary(2, '2020-01-01T05:00:00.000Z', '2020-01-01T05:30:00.000Z', 'SCHEDULED'),
    feePaise: 50000, reason: 'Persistent cough', cancellationReason: null,
    history: [
      { event: 'BOOKED', fromStartsAt: null, toStartsAt: '2019-12-30T10:30:00.000Z', note: null, actor: 'staff', at: '2019-12-20T08:00:00.000Z' },
      { event: 'RESCHEDULED', fromStartsAt: '2019-12-30T10:30:00.000Z', toStartsAt: '2020-01-01T05:00:00.000Z', note: null, actor: 'staff', at: '2019-12-21T08:00:00.000Z' },
    ],
  };
  function renderList(path = '/appointments') {
    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.startsWith('/api/appointments/2')) return json(detail);
      if (u.startsWith('/api/appointments')) {
        return json({
          items: [summary(1, '2020-01-01T04:00:00.000Z', '2020-01-01T04:30:00.000Z', 'COMPLETED'), summary(2, '2020-01-01T05:00:00.000Z', '2020-01-01T05:30:00.000Z', 'SCHEDULED')],
          page: 1, page_size: 20, total: 3, counts: COUNTS,
        });
      }
      if (u.startsWith('/api/doctors')) return json({ items: [], page: 1, page_size: 20, total: 0 });
      return json({});
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter initialEntries={[path]} future={future}><AppointmentsPage /></MemoryRouter>);
    return fetchMock;
  }

  it('UX-5: status chips show the counts from the API, and choosing one filters the list', async () => {
    const fetchMock = renderList();
    const completed = await screen.findByRole('button', { name: /Completed/ });
    expect(completed.textContent).toBe('Completed1');
    expect(screen.getByRole('button', { name: /^All/ }).textContent).toBe('All3');
    expect(screen.getByRole('button', { name: /^All/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(completed);
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('status=COMPLETED'))).toBe(true));
  });

  it('UX-5: while Needs outcome is on, the status chips are disabled', async () => {
    renderList('/appointments?needsOutcome=true');
    const all = await screen.findByRole('button', { name: /^All/ });
    expect(all).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: /Completed/ })).toHaveProperty('disabled', true);
  });

  it('UX-5: with no filter the list shows today; "Any date" removes the date range', async () => {
    const fetchMock = renderList();
    await screen.findByRole('button', { name: /Completed/ });
    const first = fetchMock.mock.calls.find((c) => String(c[0]).startsWith('/api/appointments?'))!;
    expect(String(first[0])).toMatch(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
    fireEvent.click(screen.getByRole('combobox', { name: 'Date range' }));
    fireEvent.click(screen.getByRole('option', { name: 'Any date' }));
    await waitFor(() => expect(String(fetchMock.mock.calls.filter((c) => /^\/api\/appointments(\?|$)/.test(String(c[0]))).at(-1)![0])).not.toContain('from='));
  });

  it('UX-5: a Scheduled appointment whose start has passed is marked Needs outcome', async () => {
    renderList();
    expect(await screen.findByText('Needs outcome')).toBeTruthy();
  });

  it('UX-12: choosing a row opens the side panel with actions, details and history, newest first', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Open A-000002' }));
    const panel = await screen.findByRole('complementary', { name: /Test Patient 005 with Dr Test Doctor 001/ });
    expect(within(panel).getByRole('button', { name: 'Mark completed' })).toHaveProperty('disabled', false);
    expect(within(panel).getByRole('button', { name: 'Mark no-show' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Reschedule' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Cancel…' })).toBeTruthy();
    expect(within(panel).getByText('Persistent cough')).toBeTruthy();
    expect(within(panel).getByText('₹500.00')).toBeTruthy();
    expect(within(panel).getByText(/still Scheduled/)).toBeTruthy();
    const history = within(panel).getAllByRole('listitem').map((li) => li.textContent);
    expect(history[0]).toContain('Rescheduled from');
    expect(history[1]).toContain('Booked for');
  });

  it('UX-12: Cancel… asks for a reason before it can be confirmed (APT-6)', async () => {
    renderList('/appointments?selected=2');
    const panel = await screen.findByRole('complementary', { name: /Test Patient 005 with/ });
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel…' }));
    const confirm = within(panel).getByRole('button', { name: 'Cancel appointment' });
    expect(confirm).toHaveProperty('disabled', true);
    fireEvent.change(within(panel).getByLabelText(/Reason/), { target: { value: 'Patient asked' } });
    expect(confirm).toHaveProperty('disabled', false);
  });
});

describe('Patient record (UX-13)', () => {
  const p: PatientDetail = {
    id: 5, code: 'P-000005', fullName: 'Test Patient 005', dateOfBirth: '1990-03-12', age: 36, gender: 'FEMALE', phone: '+91 00000 20005',
    status: 'ACTIVE', registeredAt: '2025-06-04T00:00:00.000Z', email: 'patient005@example.com', address: '1 Test Street',
    emergencyContact: { name: 'Test Contact', phone: '+91 00000 30005' },
    medicalHistory: { bloodGroup: 'B+', allergies: ['Penicillin'], chronicConditions: ['Hypertension'], currentMedications: ['Amlodipine 5 mg'], notes: 'Invented note' },
    appointments: [
      summary(10, '2099-01-07T04:30:00.000Z', '2099-01-07T05:00:00.000Z', 'SCHEDULED'),
      summary(13, '2099-02-07T04:30:00.000Z', '2099-02-07T05:00:00.000Z', 'CANCELLED'),
      summary(11, '2020-01-01T04:30:00.000Z', '2020-01-01T05:00:00.000Z', 'COMPLETED'),
      summary(12, '2019-01-01T04:30:00.000Z', '2019-01-01T05:00:00.000Z', 'NO_SHOW'),
    ],
  };
  function renderPatient() {
    vi.stubGlobal('fetch', vi.fn(async () => json(p)));
    render(
      <MemoryRouter initialEntries={['/patients/5']} future={future}>
        <Routes><Route path="/patients/:id" element={<PatientDetailPage />} /></Routes>
      </MemoryRouter>,
    );
  }

  it('UX-13: the header shows the record, and Edit details and Book appointment', async () => {
    renderPatient();
    expect(await screen.findByRole('heading', { name: 'Test Patient 005', level: 1 })).toBeTruthy();
    expect(screen.getByText('36 yrs · Female')).toBeTruthy();
    expect(screen.getByText('B+')).toBeTruthy();
    expect(screen.getByText(/Registered 4 Jun 2025/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit details' }).getAttribute('href')).toBe('/patients/5/edit');
    expect(screen.getByRole('link', { name: 'Book appointment' }).getAttribute('href')).toBe('/appointments/new?patientId=5');
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain('Patients');
  });

  it('UX-13 / PAT-8: medical history is on this page, marked as shown on this page only; contact is separate', async () => {
    renderPatient();
    const med = (await screen.findByRole('heading', { name: 'Medical history' })).closest('section')!;
    expect(within(med).getByText('Penicillin')).toBeTruthy();
    expect(within(med).getByText('Hypertension')).toBeTruthy();
    expect(within(med).getByText('Amlodipine 5 mg')).toBeTruthy();
    expect(within(med).getByText('Invented note')).toBeTruthy();
    expect(within(med).getByText('Shown on this page only')).toBeTruthy();
    const contact = screen.getByRole('heading', { name: 'Contact' }).closest('section')!;
    expect(contact.textContent).toContain('patient005@example.com');
    expect(contact.textContent).toContain('Test Contact · +91 00000 30005');
  });

  it('UX-13: upcoming appointments are separate from past ones, with a visits and no-shows summary', async () => {
    renderPatient();
    const up = (await screen.findByRole('heading', { name: 'Upcoming' })).closest('section')!;
    expect(up.textContent).toContain('A-000010');
    expect(within(up).getByRole('link', { name: 'Reschedule' }).getAttribute('href')).toBe('/appointments/10');
    const past = screen.getByRole('heading', { name: 'Past appointments' }).closest('section')!;
    expect(past.textContent).toContain('1 visit · 1 no-show');
    expect(past.textContent).toContain('A-000011');
    expect(past.textContent).toContain('A-000012');
    expect(past.textContent).not.toContain('A-000010');
  });

  it('UX-13 / PAT-3: a future Cancelled appointment is listed under Upcoming with its badge, not under Past', async () => {
    renderPatient();
    const up = (await screen.findByRole('heading', { name: 'Upcoming' })).closest('section')!;
    expect(up.textContent).toContain('A-000013');
    expect(up.textContent).toContain('Cancelled');
    const past = screen.getByRole('heading', { name: 'Past appointments' }).closest('section')!;
    expect(past.textContent).not.toContain('A-000013');
  });
});
