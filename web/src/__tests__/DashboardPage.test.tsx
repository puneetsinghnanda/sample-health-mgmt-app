import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Dashboard, DashboardSchedule } from '../api/types';
import { DashboardPage } from '../pages/DashboardPage';

const DATA: Dashboard = {
  today: '2026-10-19',
  period: { name: 'today', from: '2026-10-19', to: '2026-10-19' },
  totals: { patients: 200, doctors: 12, appointmentsToday: 31, upcoming: 140, completed: 9, cancelled: 2, noShows: 4 },
  insights: {
    newPatients7d: 36, doctorsAvailableToday: 9, departments: 4,
    todayBreakdown: { completed: 9, noShows: 4, scheduled: 18 },
    upcomingByDay: ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'].map((date, i) => ({ date, count: [20, 30, 25, 10, 5, 0, 0][i]! })),
    busiestDay: '2026-10-20',
  },
  attention: [
    { kind: 'NEEDS_OUTCOME', count: 2 },
    { kind: 'INACTIVE_DOCTOR', doctorId: 7, doctorName: 'Dr. Test Doctor 007', count: 3, todayCount: 2 },
    { kind: 'OUTSIDE_AVAILABILITY', doctorId: 3, doctorName: 'Dr. Test Doctor 003', count: 3, changedAt: '2026-10-12T05:00:00.000Z' },
  ],
  next: [{
    id: 5, code: 'A-000005', startsAt: '2026-10-19T06:30:00.000Z', endsAt: '2026-10-19T06:45:00.000Z', status: 'SCHEDULED',
    doctor: { id: 1, code: 'D-0001', fullName: 'Dr. Test Doctor 001', specialization: 'Test Specialization 001' },
    patient: { id: 2, code: 'P-000002', fullName: 'Test Patient 002' },
  }],
};

const SCHEDULE: DashboardSchedule = {
  date: '2026-10-19', startMinute: 540, endMinute: 1020, nowMinute: 600, totalDoctors: 2,
  doctors: [
    {
      id: 1, code: 'D-0001', fullName: 'Dr. Test Doctor 001', specialization: 'Test Specialization 001', status: 'ACTIVE',
      blocks: [{ startMinute: 540, endMinute: 780 }], booked: 2,
      appointments: [
        { id: 4, code: 'A-000004', patientName: 'Test Patient 001', startMinute: 540, endMinute: 570, status: 'COMPLETED' },
        { id: 5, code: 'A-000005', patientName: 'Test Patient 002', startMinute: 600, endMinute: 630, status: 'SCHEDULED' },
      ],
      toReschedule: 0,
    },
    {
      id: 7, code: 'D-0007', fullName: 'Dr. Test Doctor 007', specialization: 'Test Specialization 002', status: 'INACTIVE',
      blocks: [], booked: 1, toReschedule: 1,
      appointments: [{ id: 9, code: 'A-000009', patientName: 'Test Patient 003', startMinute: 660, endMinute: 690, status: 'SCHEDULED' }],
    },
  ],
};

function renderPage(data: Dashboard = DATA, week?: Dashboard, schedule: DashboardSchedule = SCHEDULE) {
  const fetchMock = vi.fn(async (url: string) => {
    if (String(url).includes('/api/dashboard/schedule')) return new Response(JSON.stringify(schedule), { status: 200 });
    return new Response(JSON.stringify(week && String(url).includes('period=7d') ? week : data), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <DashboardPage />
    </MemoryRouter>,
  );
  return fetchMock;
}

describe('DashboardPage (PRD §4.4)', () => {
  it('DSH-1..6 tiles show the counts and DSH-8 each links to the list it counts', async () => {
    renderPage();
    const cancelled = await screen.findByRole('link', { name: /Cancelled/ });
    expect(cancelled.textContent).toContain('2');
    expect(cancelled.getAttribute('href')).toBe('/appointments?status=CANCELLED&from=2026-10-19&to=2026-10-19');
    const patients = screen.getByRole('link', { name: /Active patients/ });
    expect(patients.textContent).toContain('200');
    expect(patients.getAttribute('href')).toBe('/patients?status=ACTIVE');
    expect(screen.getByRole('link', { name: /Active doctors/ }).getAttribute('href')).toBe('/doctors?status=ACTIVE');
    expect(screen.getByRole('link', { name: /Appointments today/ }).getAttribute('href')).toBe('/appointments?from=2026-10-19&to=2026-10-19');
    expect(screen.getByRole('link', { name: /Upcoming appointments/ }).getAttribute('href')).toBe('/appointments?status=SCHEDULED&from=2026-10-19');
  });

  it('HMS-3 REQ-1/REQ-6/REQ-7: the No-shows tile shows its count and links to the No-show list for the period', async () => {
    renderPage();
    const tile = await screen.findByRole('link', { name: /No-shows/ });
    expect(tile.textContent).toContain('No-shows4');
    expect(tile.getAttribute('href')).toBe('/appointments?status=NO_SHOW&from=2026-10-19&to=2026-10-19');
  });

  it('HMS-3 REQ-5/REQ-7: changing the period reloads the No-shows count and moves its link to that period', async () => {
    const week: Dashboard = { ...DATA, period: { name: '7d', from: '2026-10-13', to: '2026-10-19' }, totals: { ...DATA.totals, noShows: 11 } };
    renderPage(DATA, week);
    await screen.findByRole('link', { name: /No-shows\s*4/ });
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    const tile = await screen.findByRole('link', { name: /No-shows\s*11/ });
    expect(tile.getAttribute('href')).toBe('/appointments?status=NO_SHOW&from=2026-10-13&to=2026-10-19');
  });

  it('HMS-3 REQ-2 edge: a period with no No-shows shows 0', async () => {
    renderPage({ ...DATA, totals: { ...DATA.totals, noShows: 0 } });
    expect((await screen.findByRole('link', { name: /No-shows/ })).textContent).toContain('No-shows0');
  });

  it('DSH-7: the period toggle defaults to Today', async () => {
    renderPage();
    await screen.findByRole('link', { name: /No-shows/ });
    expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '30 days' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('UX-10: the four cards carry the new figures from the data, not invented ones', async () => {
    renderPage();
    const today = await screen.findByRole('link', { name: /Appointments today/ });
    expect(today.textContent).toContain('9 done · 4 no-show · 18 to go');
    expect(screen.getByRole('link', { name: /Upcoming appointments/ }).textContent).toContain('busiest Tue 20 Oct');
    expect(screen.getByRole('link', { name: /Active patients/ }).textContent).toContain('+36 registered in the last 7 days');
    expect(screen.getByRole('link', { name: /Active doctors/ }).textContent).toContain('9 available today · 4 departments');
  });

  it('UX-10: Outcomes shows each outcome with its share of closed appointments, and links to its list', async () => {
    renderPage();
    const card = (await screen.findByRole('heading', { name: 'Outcomes' })).closest('section')!;
    const completed = within(card).getByRole('link', { name: /Completed/ });
    expect(completed.textContent).toContain('60% of closed'); // 9 of 15
    expect(completed.getAttribute('href')).toBe('/appointments?status=COMPLETED&from=2026-10-19&to=2026-10-19');
    expect(within(card).getByRole('link', { name: /Cancelled/ }).textContent).toContain('13% of closed');
  });

  it('UX-10: the schedule timeline shows each doctor with their appointments, an Inactive doctor to reschedule, and the now-line', async () => {
    renderPage();
    const heading = await screen.findByRole('heading', { name: "Today's schedule" });
    const card = heading.closest('section')!;
    await within(card).findByText('Dr. Test Doctor 001');
    expect(within(card).getByText('Test Specialization 001 · 2 booked')).toBeTruthy();
    expect(within(card).getByText('Inactive · 1 to reschedule')).toBeTruthy();
    expect(within(card).getByRole('link', { name: '10:00 Test Patient 002, Scheduled' }).className).toContain('b-now');
    expect(within(card).getByRole('link', { name: '09:00 Test Patient 001, Completed' }).className).toContain('c');
    expect(card.querySelector('.tl-now')?.textContent).toBe('10:00');
    expect(within(card).getByRole('link', { name: /Open day view/ }).getAttribute('href')).toBe('/appointments?from=2026-10-19&to=2026-10-19');
  });

  it('UX-10: Up next lists time, patient with code, doctor with specialization and status', async () => {
    renderPage();
    const heading = await screen.findByRole('heading', { name: 'Up next' });
    const row = within(heading.closest('section')!).getByText('Test Patient 002').closest('tr')!;
    expect(row.textContent).toContain('P-000002');
    expect(row.textContent).toContain('Test Specialization 001');
    expect(row.textContent).toContain('Scheduled');
  });

  it('UX-10: Needs attention words each item from live counts and links to what to fix', async () => {
    renderPage();
    const heading = await screen.findByRole('heading', { name: 'Needs attention' });
    const card = heading.closest('section')!;
    expect(within(card).getByRole('link', { name: /2 past appointments still Scheduled/ }).getAttribute('href')).toBe('/appointments?needsOutcome=true');
    expect(within(card).getByRole('link', { name: /Dr\. Test Doctor 007 is Inactive/ }).textContent).toContain('2 appointments today need a new doctor or time');
    expect(within(card).getByRole('link', { name: /3 bookings outside new availability/ }).textContent).toContain('Dr. Test Doctor 003 changed hours on 12 Oct');
    expect(within(card).getByLabelText('3 items')).toBeTruthy();
  });

  it('UX-10: with nothing to attend to, says so', async () => {
    renderPage({ ...DATA, attention: [] });
    expect(await screen.findByText('Nothing needs attention right now.')).toBeTruthy();
  });

  it('DSH-9: the dashboard shows no contact details or medical history', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Up next' });
    expect(document.body.textContent).not.toMatch(/\+91|@example\.com|allerg/i);
  });
});
