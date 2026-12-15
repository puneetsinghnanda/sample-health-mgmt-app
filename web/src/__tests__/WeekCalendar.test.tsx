import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Slot, WeekSchedule } from '../api/types';
import { WeekCalendar } from '../components/WeekCalendar';
import { addDays, mondayOf } from '../lib/format';

const slot = (day: string, label: string, state: Slot['state'], patient?: string): Slot => ({
  start: `${day}T${label}:00.000Z`, end: `${day}T${label}:00.000Z`, label, state,
  ...(patient ? { appointment: { id: 7, code: 'A-000007', patient: { fullName: patient } } as Slot['appointment'] } : {}),
});

function weekOf(anchor: string): WeekSchedule {
  const weekStart = mondayOf(anchor);
  return {
    doctorId: 1, weekStart, slotMinutes: 15,
    days: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(weekStart, i);
      if (i === 0) return { date, slots: [slot(date, '09:00', 'PAST'), slot(date, '09:15', 'BOOKED', 'Test Patient One'), slot(date, '09:30', 'FREE')] };
      if (i === 1) return { date, slots: [slot(date, '09:30', 'FREE')] };
      return { date, slots: [] };
    }),
  };
}

const urls: string[] = [];
function renderCalendar(date = '2026-10-21') {
  urls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(weekOf(new URL(url, 'http://x').searchParams.get('date')!)), { status: 200 });
  }));
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <WeekCalendar doctorId={1} date={date} />
    </MemoryRouter>,
  );
}
afterEach(() => vi.unstubAllGlobals());

describe('WeekCalendar (HMS-47)', () => {
  it('REQ-1: shows seven day columns for the week containing the date and a row per slot time', async () => {
    renderCalendar();
    await screen.findByText('Test Patient One');
    expect(urls[0]).toBe('/api/doctors/1/week?date=2026-10-21');
    const headers = screen.getAllByRole('columnheader');
    expect(headers).toHaveLength(8);
    expect(headers[1]!.textContent).toBe('Mon 10-19');
    expect(headers[7]!.textContent).toBe('Sun 10-25');
    expect(screen.getAllByRole('rowheader').map((r) => r.textContent)).toEqual(['09:00', '09:15', '09:30']);
  });

  it('REQ-2/REQ-3: Booked shows the patient, Free and Past are labelled, other cells are unavailable', async () => {
    renderCalendar();
    await screen.findByText('Test Patient One');
    expect(screen.getByText('Past')).toBeTruthy();
    expect(screen.getAllByText('Free')).toHaveLength(2);
    // Tuesday has no 09:00 or 09:15 slot.
    expect(screen.getAllByLabelText('Unavailable').length).toBeGreaterThan(0);
  });

  it('REQ-5: a Free cell links to booking with doctor, date and start; a Booked cell to the appointment', async () => {
    renderCalendar();
    const booked = await screen.findByRole('link', { name: 'Test Patient One' });
    expect(booked.getAttribute('href')).toBe('/appointments/7');
    const free = screen.getAllByRole('link', { name: 'Free' })[0]!;
    expect(free.getAttribute('href')).toBe(`/appointments/new?doctorId=1&date=2026-10-19&start=${encodeURIComponent('2026-10-19T09:30:00.000Z')}`);
  });

  it('REQ-6: a day header links to that day on the doctor page', async () => {
    renderCalendar();
    await screen.findByText('Test Patient One');
    expect(screen.getByRole('link', { name: 'Tue 10-20' }).getAttribute('href')).toBe('/doctors/1?date=2026-10-20');
  });

  it('REQ-4: Previous week, Next week and This week change the week shown', async () => {
    renderCalendar();
    await screen.findByText('Test Patient One');
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    await waitFor(() => expect(urls.at(-1)).toBe('/api/doctors/1/week?date=2026-10-12'));
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(urls.at(-1)).toBe('/api/doctors/1/week?date=2026-10-19'));
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(urls.at(-1)).toBe('/api/doctors/1/week?date=2026-10-26'));
    fireEvent.click(screen.getByRole('button', { name: 'This week' }));
    await waitFor(() => expect(urls.length).toBe(5));
    expect(urls.at(-1)).toMatch(/^\/api\/doctors\/1\/week\?date=\d{4}-\d{2}-\d{2}$/);
  });

  it('shows a message when the doctor has no availability in the week', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      doctorId: 1, weekStart: '2026-10-19', slotMinutes: 15,
      days: Array.from({ length: 7 }, (_, i) => ({ date: addDays('2026-10-19', i), slots: [] })),
    }), { status: 200 })));
    render(<MemoryRouter><WeekCalendar doctorId={1} date="2026-10-21" /></MemoryRouter>);
    expect(await screen.findByText('No availability this week.')).toBeTruthy();
    expect(within(screen.getByRole('table')).queryAllByRole('rowheader')).toHaveLength(0);
  });
});
