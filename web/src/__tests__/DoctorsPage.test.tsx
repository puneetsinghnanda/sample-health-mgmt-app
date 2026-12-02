import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page } from '../api/types';
import { todayIn } from '../lib/format';
import { DoctorsPage } from '../pages/DoctorsPage';

const BASE = {
  specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' as const },
  department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' as const },
  phone: '+91 00000 00000', email: null, feePaise: 50000, slotMinutes: 15, status: 'ACTIVE' as const,
};

const DATA: Page<DoctorListRow> = {
  items: [
    { ...BASE, id: 1, code: 'D-0001', fullName: 'Test Doctor 001', weekdays: [1, 3], today_count: 3 },
    { ...BASE, id: 2, code: 'D-0002', fullName: 'Test Doctor 002', weekdays: [], today_count: 0 },
  ],
  page: 1,
  page_size: 20,
  total: 2,
};

function renderPage() {
  const fetchMock = vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.startsWith('/api/doctors') ? DATA : { items: [] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <DoctorsPage />
    </MemoryRouter>,
  );
  return fetchMock;
}

async function todayCell(name: string): Promise<HTMLElement> {
  const row = (await screen.findByText(name)).closest('tr')!;
  const cells = within(row).getAllByRole('cell');
  return cells[cells.length - 1]!;
}

describe('DoctorsPage Today column (HMS-6)', () => {
  it('HMS-6 REQ-1, REQ-11, HMS-28 REQ-6: adds a Today column after the existing columns, with Works on before it', async () => {
    renderPage();
    await screen.findByText('Test Doctor 001');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Works on', 'Today']);
  });

  it("HMS-6 REQ-2: asks the API for today's counts", async () => {
    const fetchMock = renderPage();
    await screen.findByText('Test Doctor 001');
    const doctorsCall = fetchMock.mock.calls.map(([url]) => url).find((url) => url.startsWith('/api/doctors'));
    expect(doctorsCall).toContain('with_today=true');
  });

  it("HMS-6 REQ-6, REQ-7: the count links to that doctor's appointments today", async () => {
    renderPage();
    const link = within(await todayCell('Test Doctor 001')).getByRole('link');
    const today = todayIn('Asia/Kolkata');
    expect(link.textContent).toBe('3');
    expect(link.getAttribute('href')).toBe(`/appointments?doctorId=1&from=${today}&to=${today}`);
  });

  it('HMS-6 REQ-5: a doctor with no appointments today shows 0, still linked', async () => {
    renderPage();
    const link = within(await todayCell('Test Doctor 002')).getByRole('link');
    expect(link.textContent).toBe('0');
    expect(link.getAttribute('href')).toContain('doctorId=2');
  });
});

const WORKS_ON: Page<DoctorListRow> = {
  items: [
    { ...BASE, id: 3, code: 'D-0003', fullName: 'Test Doctor 003', feePaise: 150000, weekdays: [1, 3, 6], today_count: 2 },
    { ...BASE, id: 4, code: 'D-0004', fullName: 'Test Doctor 004', weekdays: [1, 7], today_count: 0 },
    { ...BASE, id: 5, code: 'D-0005', fullName: 'Test Doctor 005', weekdays: [], today_count: 0 },
    { ...BASE, id: 6, code: 'D-0006', fullName: 'Test Doctor 006', status: 'INACTIVE', weekdays: [2, 4], today_count: 0 },
  ],
  page: 1,
  page_size: 20,
  total: 4,
};
const EMPTY: Page<DoctorListRow> = { items: [], page: 1, page_size: 20, total: 0 };

/** Answers /api/doctors with `doctors(url)` (status 200 unless it returns a Response) and references with no items. */
function renderAt(entries: string[], doctors: (url: string) => unknown = () => WORKS_ON, index = entries.length - 1) {
  const fetchMock = vi.fn(async (url: string) => {
    if (!url.startsWith('/api/doctors')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
    const body = doctors(url);
    return body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  function Back() {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Back</button>;
  }
  render(
    <MemoryRouter initialEntries={entries} initialIndex={index} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/doctors" element={<DoctorsPage />} />
        <Route path="/doctors/:id" element={<Back />} />
      </Routes>
    </MemoryRouter>,
  );
  return fetchMock;
}

const doctorUrls = (fetchMock: { mock: { calls: unknown[][] } }) =>
  fetchMock.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith('/api/doctors'));

async function worksOnCell(name: string): Promise<string | null> {
  const row = (await screen.findByText(name)).closest('tr')!;
  return within(row).getAllByRole('cell')[6]!.textContent;
}

describe('DoctorsPage Works on (HMS-28)', () => {
  it('HMS-28 REQ-1..REQ-4: shows the weekdays as short names, Monday first, comma separated', async () => {
    renderAt(['/doctors']);
    expect(await worksOnCell('Test Doctor 003')).toBe('Mon, Wed, Sat');
  });

  it('HMS-28 REQ-3 edge: Sunday (7) is shown last, after Monday', async () => {
    renderAt(['/doctors']);
    expect(await worksOnCell('Test Doctor 004')).toBe('Mon, Sun');
  });

  it('HMS-28 REQ-5: a doctor with no availability shows "No availability"', async () => {
    renderAt(['/doctors']);
    expect(await worksOnCell('Test Doctor 005')).toBe('No availability');
  });

  it('HMS-28 REQ-22: an Inactive doctor shows its weekdays', async () => {
    renderAt(['/doctors']);
    expect(await worksOnCell('Test Doctor 006')).toBe('Tue, Thu');
  });

  it('HMS-28 REQ-7, REQ-8, REQ-9: the Works on filter defaults to Any day and offers Monday to Sunday by full name', async () => {
    const fetchMock = renderAt(['/doctors']);
    await screen.findByText('Test Doctor 003');
    const select = screen.getByRole('combobox', { name: 'Works on' }) as HTMLSelectElement;
    expect(select.value).toBe('');
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(
      ['Any day', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    );
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['', '1', '2', '3', '4', '5', '6', '7']);
    expect(doctorUrls(fetchMock)[0]).not.toContain('weekday=');
  });

  it('HMS-28 REQ-10, REQ-19: choosing Saturday asks the API for weekday=6 and returns to page 1', async () => {
    const fetchMock = renderAt(['/doctors?page=2']);
    await screen.findByText('Test Doctor 003');
    expect(doctorUrls(fetchMock)[0]).toContain('page=2');
    fireEvent.change(screen.getByRole('combobox', { name: 'Works on' }), { target: { value: '6' } });
    await waitFor(() => expect(doctorUrls(fetchMock)).toHaveLength(2));
    const url = doctorUrls(fetchMock)[1]!;
    expect(url).toContain('weekday=6');
    expect(url).toContain('page=1');
    expect((screen.getByRole('combobox', { name: 'Works on' }) as HTMLSelectElement).value).toBe('6');
  });

  it('HMS-28 REQ-21: a copied address with weekday and department opens the same filtered list', async () => {
    const fetchMock = renderAt(['/doctors?departmentId=1&weekday=6']);
    await screen.findByText('Test Doctor 003');
    expect((screen.getByRole('combobox', { name: 'Works on' }) as HTMLSelectElement).value).toBe('6');
    const url = doctorUrls(fetchMock)[0]!;
    expect(url).toContain('weekday=6');
    expect(url).toContain('departmentId=1');
  });

  it("HMS-28 REQ-20: going back from a doctor's page restores the weekday filter", async () => {
    const fetchMock = renderAt(['/doctors?weekday=6', '/doctors/3']);
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await screen.findByText('Test Doctor 003');
    expect((screen.getByRole('combobox', { name: 'Works on' }) as HTMLSelectElement).value).toBe('6');
    expect(doctorUrls(fetchMock)[0]).toContain('weekday=6');
  });

  it('HMS-28 REQ-26 error: a weekday that is not a weekday shows the error and no rows', async () => {
    renderAt(['/doctors?weekday=Funday'], () =>
      new Response(JSON.stringify({ error: { code: 'VALIDATION', message: 'Invalid input', fields: { weekday: 'must be one of 1, 2, 3, 4, 5, 6, 7' } } }), { status: 400 }));
    expect((await screen.findByRole('alert')).textContent).toBe('Invalid input');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('HMS-28 REQ-24: the other cells are unchanged, and Today still links with a weekday chosen', async () => {
    renderAt(['/doctors?weekday=6']);
    const row = (await screen.findByText('Test Doctor 003')).closest('tr')!;
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
    expect(cells.slice(0, 6)).toEqual(['D-0003', 'Test Doctor 003', 'Test Specialization 001', 'Test Department 001', '₹1,500.00', 'Active']);
    const link = within(await todayCell('Test Doctor 003')).getByRole('link');
    expect(link.textContent).toBe('2');
    expect(link.getAttribute('href')).toContain('doctorId=3');
  });

  it('HMS-28 REQ-24 edge: a weekday nobody works shows "No doctors match."', async () => {
    renderAt(['/doctors?weekday=7'], () => EMPTY);
    expect(await screen.findByText('No doctors match.')).toBeTruthy();
    expect(screen.queryAllByRole('row')).toHaveLength(1);
  });
});
