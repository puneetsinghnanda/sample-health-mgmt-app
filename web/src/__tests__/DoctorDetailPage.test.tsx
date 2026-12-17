import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentSummary, DoctorDetail, Slot } from '../api/types';
import { weekDays, weekStart } from '../lib/week';
import { DoctorDetailPage, noShowsQuery, validDay } from '../pages/DoctorDetailPage';

const WINDOW = { from: '2026-09-20', to: '2026-10-19' };

const DOCTOR: DoctorDetail = {
  id: 1, code: 'D-0001', fullName: 'Test Doctor 001',
  specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' },
  department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' },
  phone: '+91 00000 00000', email: null, feePaise: 50000, slotMinutes: 15, status: 'ACTIVE', availabilityChangedAt: null,
  availability: [], upcoming: [], outsideAvailability: [], appointmentCount: 4,
  noShowsLast30Days: 3, noShowsWindow: WINDOW, nextSevenDays: null,
};

function renderPage(doctor: DoctorDetail, path = `/doctors/${doctor.id}`) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(
    JSON.stringify(url.includes('/slots') ?{ doctorId: doctor.id, date: WINDOW.to, slotMinutes: 15, slots: [], appointments: [] } : doctor),
    { status: 200 },
  )));
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/doctors/:id" element={<DoctorDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function noShowsCell(): Promise<HTMLElement> {
  const term = await screen.findByText('No-shows (last 30 days)');
  return term.nextElementSibling as HTMLElement;
}

describe('DoctorDetailPage No-shows (HMS-7)', () => {
  it('HMS-7 REQ-1: shows "No-shows (last 30 days)" in the details list', async () => {
    renderPage(DOCTOR);
    const term = await screen.findByText('No-shows (last 30 days)');
    expect(term.tagName).toBe('DT');
    expect(term.closest('dl')?.classList.contains('details')).toBe(true);
  });

  it("HMS-7 REQ-6: the count links to the doctor's No-shows for the same window", async () => {
    renderPage(DOCTOR);
    const link = within(await noShowsCell()).getByRole('link');
    expect(link.textContent).toBe('3');
    expect(link.getAttribute('href')).toBe('/appointments?doctorId=1&status=NO_SHOW&from=2026-09-20&to=2026-10-19');
  });

  it('HMS-7 REQ-5/REQ-7: a doctor with none shows 0, still linked', async () => {
    renderPage({ ...DOCTOR, id: 2, code: 'D-0002', noShowsLast30Days: 0 });
    const link = within(await noShowsCell()).getByRole('link');
    expect(link.textContent).toBe('0');
    expect(link.getAttribute('href')).toBe('/appointments?doctorId=2&status=NO_SHOW&from=2026-09-20&to=2026-10-19');
  });

  it('HMS-7 REQ-8: the other sections are still shown', async () => {
    renderPage(DOCTOR);
    await screen.findByText('No-shows (last 30 days)');
    for (const name of ['Weekly availability', 'Upcoming appointments', 'Day schedule']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
  });

  it('HMS-7 REQ-6 edge: noShowsQuery uses the exact parameter names the list reads', () => {
    expect(noShowsQuery(7, WINDOW)).toBe('doctorId=7&status=NO_SHOW&from=2026-09-20&to=2026-10-19');
  });
});

const WEEK: DoctorDetail['nextSevenDays'] = [
  { date: '2026-10-19', available: true, booked: 1, free: 2 },
  { date: '2026-10-20', available: true, booked: 0, free: 0 },
  { date: '2026-10-21', available: false, booked: null, free: null },
  { date: '2026-10-22', available: true, booked: 3, free: 4 },
  { date: '2026-10-23', available: true, booked: 0, free: 12 },
  { date: '2026-10-24', available: false, booked: null, free: null },
  { date: '2026-10-25', available: false, booked: null, free: null },
];

async function nextRows(): Promise<HTMLElement[]> {
  const heading = await screen.findByRole('heading', { name: 'Next 7 days' });
  const table = heading.nextElementSibling as HTMLElement;
  return within(table).getAllByRole('row').slice(1);
}

describe('DoctorDetailPage Next 7 days (HMS-9)', () => {
  it('HMS-9 REQ-1/REQ-3: shows one row per day with the date, booked and free', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK });
    const rows = await nextRows();
    expect(rows).toHaveLength(7);
    expect(within(rows[0]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2026-10-19', '1', '2']);
  });

  it('HMS-9 REQ-6: a day with no free slots left shows 0, not "Not available"', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK });
    const rows = await nextRows();
    expect(within(rows[1]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2026-10-20', '0', '0']);
  });

  it('HMS-9 REQ-5: a day without slots shows "Not available" instead of counts', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK });
    const rows = await nextRows();
    expect(within(rows[2]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2026-10-21', 'Not available']);
  });

  it('HMS-9 REQ-7: each date links to the doctor page with ?date= for that day', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK });
    const rows = await nextRows();
    expect(within(rows[3]!).getByRole('link').getAttribute('href')).toBe('/doctors/1?date=2026-10-22');
  });

  it('HMS-9 REQ-9: no section when nextSevenDays is null (Inactive doctor)', async () => {
    renderPage({ ...DOCTOR, status: 'INACTIVE', nextSevenDays: null });
    await screen.findByText('No-shows (last 30 days)');
    expect(screen.queryByRole('heading', { name: 'Next 7 days' })).toBeNull();
  });

  it('HMS-9 REQ-10: the other sections are still shown with the new section', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK });
    await nextRows();
    for (const name of ['Weekly availability', 'Upcoming appointments', 'Day schedule']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
  });

  it('HMS-9 REQ-8: ?date= opens the day schedule on that date', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK }, '/doctors/1?date=2026-10-22');
    const input = (await screen.findByLabelText(/Date/)) as HTMLInputElement;
    expect(input.value).toBe('2026-10-22');
  });

  it('HMS-9 REQ-8 edge (S-3 AC3): without ?date= the day schedule starts at local today, across UTC midnight', async () => {
    // 2026-11-11T19:00Z is 00:30 on 12 Nov in Asia/Kolkata (UTC+05:30), the settings default zone.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-11T19:00:00Z'));
    try {
      renderPage({ ...DOCTOR, nextSevenDays: WEEK });
      const input = (await screen.findByLabelText(/Date/)) as HTMLInputElement;
      expect(input.value).toBe('2026-11-12');
    } finally {
      vi.useRealTimers();
    }
  });

  it('HMS-9 REQ-5 (S-4 AC3): a doctor with no availability shows "Not available" on every row', async () => {
    const none = WEEK!.map((n) => ({ date: n.date, available: false, booked: null, free: null }));
    renderPage({ ...DOCTOR, availability: [], nextSevenDays: none });
    const rows = await nextRows();
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(within(row).getAllByRole('cell')[1]!.textContent).toBe('Not available');
    expect(screen.getByText('No availability set.')).toBeTruthy();
  });

  it('HMS-9 REQ-8 error: an invalid ?date= is ignored', async () => {
    renderPage({ ...DOCTOR, nextSevenDays: WEEK }, '/doctors/1?date=2026-02-30');
    const input = (await screen.findByLabelText(/Date/)) as HTMLInputElement;
    expect(input.value).not.toBe('2026-02-30');
    expect(input.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('HMS-9 REQ-8 edge: validDay accepts only real YYYY-MM-DD days', () => {
    expect(validDay('2026-10-22')).toBe('2026-10-22');
    expect(validDay('2028-02-29')).toBe('2028-02-29');
    expect(validDay('2026-02-30')).toBeNull();
    expect(validDay('2026-1-5')).toBeNull();
    expect(validDay('<b>x</b>')).toBeNull();
    expect(validDay('')).toBeNull();
    expect(validDay(null)).toBeNull();
  });
});

// HMS-47 Week calendar. The server marks each slot FREE, BOOKED or PAST; these tests stub the slots endpoint per day.
function slot(day: string, label: string, state: Slot['state'], patient?: string, id = 9, status: AppointmentSummary['status'] = 'SCHEDULED'): Slot {
  const start = new Date(`${day}T${label}:00+05:30`).toISOString();
  const base: Slot = { start, end: start, label, state };
  if (!patient) return base;
  return {
    ...base,
    appointment: {
      id, code: `A-${String(id).padStart(6, '0')}`, startsAt: start, endsAt: start, status,
      doctor: { id: 1, code: 'D-0001', fullName: 'Test Doctor 001', specialization: 'Test Specialization 001' },
      patient: { id: 3, code: 'P-000003', fullName: patient },
    },
  };
}

function renderWeek(doctor: DoctorDetail, byDay: Record<string, Slot[]>, path = `/doctors/${doctor.id}`) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const day = /\/slots\?date=(\d{4}-\d{2}-\d{2})/.exec(url)?.[1];
    const body = day ? { doctorId: doctor.id, date: day, slotMinutes: 30, slots: byDay[day] ?? [], appointments: [] } : doctor;
    return new Response(JSON.stringify(body), { status: 200 });
  }));
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/doctors/:id" element={<DoctorDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Runs `body` with the clock at `iso`; 2026-12-15T05:00:00Z is Tuesday 10:30 in Asia/Kolkata. */
async function at(iso: string, body: () => Promise<void>) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
  try {
    await body();
  } finally {
    vi.useRealTimers();
  }
}

const TUESDAY = '2026-12-15T05:00:00Z';

async function weekSection(): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { name: 'Week calendar' });
  const section = heading.closest('.card-section') as HTMLElement;
  await within(section).findByRole('link', { name: /^Monday / });
  return section;
}

function headers(section: HTMLElement): string[] {
  return within(section).getAllByRole('columnheader').slice(1).map((c) => c.textContent ?? '');
}

describe('DoctorDetailPage Week calendar (HMS-47)', () => {
  it('HMS-47 REQ-1/REQ-18/REQ-5: seven Monday-to-Sunday columns, one row per distinct slot time, empty unavailable cells', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {
        '2026-12-14': [slot('2026-12-14', '09:00', 'FREE'), slot('2026-12-14', '09:30', 'FREE')],
        '2026-12-18': [slot('2026-12-18', '09:00', 'FREE'), slot('2026-12-18', '10:00', 'FREE')],
      });
      const section = await weekSection();
      expect(headers(section)).toEqual([
        'Monday 2026-12-14', 'Tuesday 2026-12-15', 'Wednesday 2026-12-16', 'Thursday 2026-12-17',
        'Friday 2026-12-18', 'Saturday 2026-12-19', 'Sunday 2026-12-20',
      ]);
      const rows = within(section).getAllByRole('row').slice(1);
      expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['09:00', '09:30', '10:00']);
      const friday = within(rows[1]!).getAllByRole('cell')[4]!;
      expect(friday.textContent).toBe('');
      expect(friday.className).toContain('slot-unavailable');
      for (const row of rows) expect(within(row).getAllByRole('cell')[1]!.className).toContain('slot-unavailable');
    });
  });

  it('HMS-47 REQ-2: opens on the current week', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {});
      expect(headers(await weekSection())[0]).toBe('Monday 2026-12-14');
    });
  });

  it('HMS-47 REQ-2 edge (S-3 AC3): 00:30 local on Monday is still Sunday in UTC, and the week is the one starting that Monday', async () => {
    await at('2026-12-20T19:00:00Z', async () => {
      renderWeek(DOCTOR, {});
      expect(headers(await weekSection())[0]).toBe('Monday 2026-12-21');
    });
  });

  it('HMS-47 REQ-2: ?date= selects the week that contains it, across a year end', async () => {
    renderWeek(DOCTOR, {}, '/doctors/1?date=2026-12-30');
    const section = await weekSection();
    expect(headers(section)[0]).toBe('Monday 2026-12-28');
    expect(headers(section)[6]).toBe('Sunday 2027-01-03');
  });

  it('HMS-47 REQ-3/REQ-4/REQ-9/REQ-10: Booked, Free and Past cells and their links', async () => {
    await at(TUESDAY, async () => {
      const free = slot('2026-12-16', '10:30', 'FREE');
      renderWeek(DOCTOR, {
        // The clock is Tuesday 2026-12-15 10:30 local, so Monday 09:30 has passed and Wednesday's slots are in the future.
        '2026-12-14': [slot('2026-12-14', '09:30', 'PAST')],
        '2026-12-16': [slot('2026-12-16', '10:00', 'BOOKED', 'Test Patient 001'), free],
      });
      const section = await weekSection();
      expect(within(section).getByRole('link', { name: 'Booked: Test Patient 001' }).getAttribute('href')).toBe('/appointments/9');
      expect(within(section).getByRole('link', { name: 'Free' }).getAttribute('href'))
        .toBe(`/appointments/new?doctorId=1&date=2026-12-16&start=${encodeURIComponent(free.start)}`);
      expect(within(section).getByText('Past')).toBeTruthy();
    });
  });

  it('HMS-47 REQ-6/REQ-7/REQ-19: Next week, Previous week and This week move the week and the selected date', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {});
      const section = await weekSection();
      const date = screen.getByLabelText(/Date/) as HTMLButtonElement;
      fireEvent.click(within(section).getByRole('button', { name: 'Next week' }));
      await waitFor(() => expect(headers(section)[0]).toBe('Monday 2026-12-21'));
      expect(date.value).toBe('2026-12-22');
      fireEvent.click(within(section).getByRole('button', { name: 'Previous week' }));
      fireEvent.click(within(section).getByRole('button', { name: 'Previous week' }));
      await waitFor(() => expect(headers(section)[0]).toBe('Monday 2026-12-07'));
      expect(date.value).toBe('2026-12-08');
      fireEvent.click(within(section).getByRole('button', { name: 'This week' }));
      await waitFor(() => expect(headers(section)[0]).toBe('Monday 2026-12-14'));
      expect(date.value).toBe('2026-12-15');
    });
  });

  it('HMS-47 REQ-11: a day header links to the day schedule for that date', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {});
      const section = await weekSection();
      const link = within(section).getByRole('link', { name: 'Thursday 2026-12-17' });
      expect(link.getAttribute('href')).toBe('/doctors/1?date=2026-12-17');
      fireEvent.click(link);
      await waitFor(() => expect((screen.getByLabelText(/Date/) as HTMLButtonElement).value).toBe('2026-12-17'));
      expect(headers(section)[0]).toBe('Monday 2026-12-14');
    });
  });

  it('HMS-47 REQ-12: an Inactive doctor shows no Week calendar', async () => {
    renderWeek({ ...DOCTOR, status: 'INACTIVE' }, {});
    await screen.findByText('No-shows (last 30 days)');
    expect(screen.queryByRole('heading', { name: 'Week calendar' })).toBeNull();
  });

  it('HMS-47 REQ-13/REQ-15: the other sections are still shown and the calendar sits before Upcoming appointments', async () => {
    renderWeek({ ...DOCTOR, nextSevenDays: [] }, {});
    await weekSection();
    for (const name of ['Weekly availability', 'Next 7 days', 'Upcoming appointments', 'Day schedule']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    const order = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(order.indexOf('Next 7 days')).toBeLessThan(order.indexOf('Week calendar'));
    expect(order.indexOf('Week calendar')).toBeLessThan(order.indexOf('Upcoming appointments'));
  });

  it('HMS-47 REQ-8 (S-4 AC4): a past week shows no Free cell, only Past cells', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {
        '2026-12-08': [slot('2026-12-08', '09:00', 'PAST'), slot('2026-12-08', '09:30', 'PAST')],
        '2026-12-10': [slot('2026-12-10', '09:00', 'PAST')],
      }, '/doctors/1?date=2026-12-08');
      const section = await weekSection();
      expect(headers(section)[0]).toBe('Monday 2026-12-07');
      expect(within(section).getAllByText('Past')).toHaveLength(3);
      expect(within(section).queryByRole('link', { name: 'Free' })).toBeNull();
    });
  });

  it('HMS-47 REQ-10 (S-5 AC2): each Booked cell opens its own appointment, not another one in the same row', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {
        '2026-12-16': [slot('2026-12-16', '10:00', 'BOOKED', 'Test Patient 001', 11)],
        '2026-12-17': [slot('2026-12-17', '10:00', 'BOOKED', 'Test Patient 002', 12)],
      });
      const section = await weekSection();
      expect(within(section).getByRole('link', { name: 'Booked: Test Patient 001' }).getAttribute('href')).toBe('/appointments/11');
      expect(within(section).getByRole('link', { name: 'Booked: Test Patient 002' }).getAttribute('href')).toBe('/appointments/12');
    });
  });

  it('HMS-47 REQ-4 (S-8 AC1): a passed slot that holds a Completed appointment still shows Booked with the name, not Past', async () => {
    await at(TUESDAY, async () => {
      renderWeek(DOCTOR, {
        '2026-12-14': [slot('2026-12-14', '09:00', 'BOOKED', 'Test Patient 003', 13, 'COMPLETED')],
      });
      const section = await weekSection();
      expect(within(section).getByRole('link', { name: 'Booked: Test Patient 003' }).getAttribute('href')).toBe('/appointments/13');
      expect(within(section).queryByText('Past')).toBeNull();
    });
  });

  const UPCOMING: AppointmentSummary = {
    id: 5, code: 'A-000005', startsAt: '2026-12-16T05:00:00.000Z', endsAt: '2026-12-16T05:30:00.000Z', status: 'SCHEDULED',
    doctor: { id: 1, code: 'D-0001', fullName: 'Test Doctor 001', specialization: 'Test Specialization 001' },
    patient: { id: 3, code: 'P-000003', fullName: 'Test Patient 001' },
  };

  it('HMS-47 REQ-13 (S-6 AC2): an Active doctor with an upcoming appointment keeps every other section', async () => {
    renderWeek({ ...DOCTOR, upcoming: [UPCOMING], nextSevenDays: [] }, {});
    await weekSection();
    for (const name of ['Weekly availability', 'Next 7 days', 'Upcoming appointments', 'Day schedule']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: 'A-000005' }).getAttribute('href')).toBe('/appointments/5');
  });

  it('HMS-47 REQ-13 (S-6 AC4): an Inactive doctor keeps the other sections and the Inactive warning', async () => {
    renderWeek({ ...DOCTOR, status: 'INACTIVE', upcoming: [UPCOMING] }, {});
    await screen.findByText('No-shows (last 30 days)');
    for (const name of ['Weekly availability', 'Upcoming appointments', 'Day schedule']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    expect(screen.getByText('This doctor is Inactive. Reschedule or cancel these appointments.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'A-000005' })).toBeTruthy();
  });

  it('HMS-47 REQ-1 error: a failed slots request shows an error in the Week calendar instead of a grid', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('/slots')
      ? new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'Test slots failure' } }), { status: 500 })
      : new Response(JSON.stringify(DOCTOR), { status: 200 }))));
    render(
      <MemoryRouter initialEntries={['/doctors/1']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/doctors/:id" element={<DoctorDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const heading = await screen.findByRole('heading', { name: 'Week calendar' });
    const section = heading.closest('.card-section') as HTMLElement;
    expect(await within(section).findByText('Test slots failure')).toBeTruthy();
    expect(within(section).queryByRole('link', { name: /^Monday / })).toBeNull();
  });

  it('HMS-47 REQ-1 helpers: weeks run Monday to Sunday on calendar dates and a non-date is rejected', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
    expect(weekDays('2026-12-30')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
    expect(() => weekStart('2026-02-30')).toThrow(RangeError);
    expect(() => weekDays('not-a-date')).toThrow(RangeError);
  });
});
