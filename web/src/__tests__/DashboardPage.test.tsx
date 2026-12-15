import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Dashboard } from '../api/types';
import { DashboardPage } from '../pages/DashboardPage';

const DATA: Dashboard = {
  today: '2026-10-19',
  period: { name: 'today', from: '2026-10-19', to: '2026-10-19' },
  totals: { patients: 200, doctors: 12, appointmentsToday: 31, upcoming: 140, completed: 9, cancelled: 2, noShows: 4 },
  next: [],
};

function renderWith(fetchMock: (url: string) => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <DashboardPage />
    </MemoryRouter>,
  );
}

const ok = (body: Dashboard) => async () => new Response(JSON.stringify(body), { status: 200 });

/** The tile labels inside the group headed `heading`, in order. */
async function groupLabels(heading: string): Promise<string[]> {
  const group = (await screen.findByRole('heading', { name: heading })).closest('section')!;
  return within(group).getAllByRole('link').map((a) => a.querySelector('.tile-label')!.textContent!);
}

describe('DashboardPage groups (HMS-49)', () => {
  it('HMS-49 REQ-1, REQ-3 (AC-1): "All time" holds Patients, Doctors and Upcoming, linking as before', async () => {
    renderWith(ok(DATA));
    expect(await groupLabels('All time')).toEqual(['Patients', 'Doctors', 'Upcoming']);
    expect(screen.getByRole('link', { name: /^200\s*Patients$/ }).getAttribute('href')).toBe('/patients?status=ACTIVE');
    expect(screen.getByRole('link', { name: /^12\s*Doctors$/ }).getAttribute('href')).toBe('/doctors?status=ACTIVE');
    expect(screen.getByRole('link', { name: /^140\s*Upcoming$/ }).getAttribute('href')).toBe('/appointments?status=SCHEDULED&from=2026-10-19');
  });

  it('HMS-49 REQ-2, REQ-3 (AC-2): with Period Today the second group is headed "Today" and labels carry no "(Today)"', async () => {
    renderWith(ok(DATA));
    expect(await groupLabels('Today')).toEqual(['Appointments today', 'Completed', 'Cancelled', 'No-shows']);
    expect(screen.queryByText(/\(Today\)/)).toBeNull();
  });

  it('HMS-49 REQ-2, REQ-21 (AC-3): Last 7 days renames the heading and moves period links; Appointments today stays on today', async () => {
    const week: Dashboard = { ...DATA, period: { name: '7d', from: '2026-10-13', to: '2026-10-19' } };
    renderWith(async (url) => new Response(JSON.stringify(String(url).includes('period=7d') ? week : DATA), { status: 200 }));
    await screen.findByRole('heading', { name: 'Today' });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '7d' } });
    expect(await groupLabels('Last 7 days')).toEqual(['Appointments today', 'Completed', 'Cancelled', 'No-shows']);
    expect(screen.queryByRole('heading', { name: 'Today' })).toBeNull();
    expect(screen.getByRole('link', { name: /No-shows/ }).getAttribute('href')).toBe('/appointments?status=NO_SHOW&from=2026-10-13&to=2026-10-19');
    expect(screen.getByRole('link', { name: /Appointments today/ }).getAttribute('href')).toBe('/appointments?from=2026-10-19&to=2026-10-19');
  });

  it('HMS-49 REQ-5 (AC-5): a zero value is muted and a non-zero value is not', async () => {
    renderWith(ok({ ...DATA, totals: { ...DATA.totals, cancelled: 0, completed: 9 } }));
    const cancelled = (await screen.findByRole('link', { name: /Cancelled/ })).querySelector('.tile-value')!;
    const completed = screen.getByRole('link', { name: /Completed/ }).querySelector('.tile-value')!;
    expect(cancelled.textContent).toBe('0');
    expect(cancelled.classList.contains('tile-zero')).toBe(true);
    expect(completed.textContent).toBe('9');
    expect(completed.classList.contains('tile-zero')).toBe(false);
  });

  it('HMS-49 REQ-16 (AC-27): tile values use en-IN grouping, 1,477 and 1,47,700, not the raw numbers', async () => {
    renderWith(ok({ ...DATA, totals: { ...DATA.totals, upcoming: 1477, patients: 147700 } }));
    const upcoming = (await screen.findByRole('link', { name: /Upcoming/ })).querySelector('.tile-value')!;
    const patients = screen.getByRole('link', { name: /Patients/ }).querySelector('.tile-value')!;
    expect(upcoming.textContent).toBe('1,477');
    expect(patients.textContent).toBe('1,47,700');
    expect(patients.textContent).not.toBe('147,700');
  });
});

describe('DashboardPage (PRD §4.4)', () => {
  it('DSH-1..6 tiles show the counts and DSH-8 each links to the list it counts (HMS-49 REQ-3 short labels)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(DATA), { status: 200 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DashboardPage />
      </MemoryRouter>,
    );
    const cancelled = await screen.findByRole('link', { name: /Cancelled/ });
    expect(cancelled.textContent).toContain('2');
    expect(cancelled.getAttribute('href')).toBe('/appointments?status=CANCELLED&from=2026-10-19&to=2026-10-19');
    expect(screen.getByRole('link', { name: /^200\s*Patients$/ }).textContent).toContain('200');
    expect(screen.getByRole('link', { name: /Appointments today/ }).getAttribute('href')).toBe('/appointments?from=2026-10-19&to=2026-10-19');
  });

  it('HMS-3 REQ-1/REQ-6/REQ-7: the No-shows tile shows its count and links to the No-show list for the period', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(DATA), { status: 200 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DashboardPage />
      </MemoryRouter>,
    );
    const tile = await screen.findByRole('link', { name: /No-shows/ });
    expect(tile.textContent).toBe('4No-shows');
    expect(tile.getAttribute('href')).toBe('/appointments?status=NO_SHOW&from=2026-10-19&to=2026-10-19');
  });

  it('HMS-3 REQ-5/REQ-7: changing the period reloads the No-shows count and moves its link to that period', async () => {
    const week: Dashboard = { ...DATA, period: { name: '7d', from: '2026-10-13', to: '2026-10-19' }, totals: { ...DATA.totals, noShows: 11 } };
    const fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify(String(url).includes('period=7d') ? week : DATA), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DashboardPage />
      </MemoryRouter>,
    );
    await screen.findByRole('link', { name: /4\s*No-shows/ });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '7d' } });
    const tile = await screen.findByRole('link', { name: /11\s*No-shows/ });
    expect(tile.getAttribute('href')).toBe('/appointments?status=NO_SHOW&from=2026-10-13&to=2026-10-19');
  });

  it('HMS-3 REQ-2 edge: a period with no No-shows shows 0', async () => {
    const none: Dashboard = { ...DATA, totals: { ...DATA.totals, noShows: 0 } };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(none), { status: 200 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DashboardPage />
      </MemoryRouter>,
    );
    expect((await screen.findByRole('link', { name: /No-shows/ })).textContent).toBe('0No-shows');
  });
});
