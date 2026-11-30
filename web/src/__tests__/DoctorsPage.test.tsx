import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page } from '../api/types';
import { rupees, todayIn } from '../lib/format';
import { DoctorsPage } from '../pages/DoctorsPage';

const BASE = {
  specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' as const },
  department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' as const },
  phone: '+91 00000 00000', email: null, feePaise: 50000, slotMinutes: 15, status: 'ACTIVE' as const,
};

const DATA: Page<DoctorListRow> = {
  items: [
    { ...BASE, id: 1, code: 'D-0001', fullName: 'Test Doctor 001', today_count: 3, weekdays: [1, 3] },
    { ...BASE, id: 2, code: 'D-0002', fullName: 'Test Doctor 002', today_count: 0, weekdays: [] },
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
  it('HMS-6 REQ-1, REQ-11, HMS-28 REQ-5: Today stays last, with Works on between Status and Today', async () => {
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

/** Shows the router's current query string and offers a browser-style Back. */
function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{location.search}</output>
      <button type="button" onClick={() => navigate(-1)}>Back</button>
      <button type="button" onClick={() => navigate(1)}>Forward</button>
    </>
  );
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderAt(path: string, doctors: (url: string) => Response = () => json(DATA)) {
  const fetchMock = vi.fn(async (url: string) => (url.startsWith('/api/doctors') ? doctors(url) : json({ items: [] })));
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <DoctorsPage />
      <LocationProbe />
    </MemoryRouter>,
  );
  return fetchMock;
}

const doctorCalls = (fetchMock: ReturnType<typeof renderAt>): string[] =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));
const lastDoctorCall = (fetchMock: ReturnType<typeof renderAt>): string => {
  const calls = doctorCalls(fetchMock);
  return calls[calls.length - 1] ?? '';
};
const worksOnSelect = () => screen.getByRole('combobox', { name: 'Works on' }) as HTMLSelectElement;
const locationText = () => screen.getByTestId('location').textContent ?? '';

async function worksOnCell(name: string): Promise<string> {
  const row = (await screen.findByText(name)).closest('tr')!;
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  return within(row).getAllByRole('cell')[headers.indexOf('Works on')]!.textContent ?? '';
}

describe('DoctorsPage Works on (HMS-28)', () => {
  it('HMS-28 REQ-1, REQ-3: the Works on cell lists the weekdays as short names', async () => {
    renderAt('/doctors');
    expect(await worksOnCell('Test Doctor 001')).toBe('Mon, Wed');
  });

  it('HMS-28 REQ-4: a doctor with no availability shows "No availability"', async () => {
    renderAt('/doctors');
    expect(await worksOnCell('Test Doctor 002')).toBe('No availability');
  });

  it('HMS-28 REQ-6, REQ-7: the Works on filter defaults to Any day and offers Monday to Sunday', async () => {
    const fetchMock = renderAt('/doctors');
    await screen.findByText('Test Doctor 001');
    const select = worksOnSelect();
    expect(select.value).toBe('');
    expect(Array.from(select.options).map((o) => [o.value, o.textContent])).toEqual([
      ['', 'Any day'], ['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'],
      ['5', 'Friday'], ['6', 'Saturday'], ['7', 'Sunday'],
    ]);
    expect(doctorCalls(fetchMock)[0]).not.toContain('weekday=');
  });

  it('HMS-28 REQ-8, REQ-15: choosing Saturday asks the API for weekday=6 and keeps it in the address', async () => {
    const fetchMock = renderAt('/doctors');
    await screen.findByText('Test Doctor 001');
    fireEvent.change(worksOnSelect(), { target: { value: '6' } });
    await waitFor(() => expect(lastDoctorCall(fetchMock)).toContain('weekday=6'));
    expect(locationText()).toContain('weekday=6');
  });

  it('HMS-28 REQ-15: choosing Any day again removes the weekday from the address and the request', async () => {
    const fetchMock = renderAt('/doctors?weekday=6');
    await screen.findByText('Test Doctor 001');
    fireEvent.change(worksOnSelect(), { target: { value: '' } });
    await waitFor(() => expect(locationText()).not.toContain('weekday'));
    await waitFor(() => expect(lastDoctorCall(fetchMock)).not.toContain('weekday='));
  });

  it('HMS-28 REQ-15: changing the weekday returns to the first page', async () => {
    renderAt('/doctors?page=2');
    await screen.findByText('Test Doctor 001');
    fireEvent.change(worksOnSelect(), { target: { value: '6' } });
    await waitFor(() => expect(locationText()).toContain('weekday=6'));
    expect(locationText()).not.toContain('page=');
  });

  it('HMS-28 REQ-16: Back returns to the list before the weekday was chosen, Forward brings it back', async () => {
    renderAt('/doctors?departmentId=1');
    await screen.findByText('Test Doctor 001');
    fireEvent.change(worksOnSelect(), { target: { value: '6' } });
    await waitFor(() => expect(locationText()).toBe('?departmentId=1&weekday=6'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(locationText()).toBe('?departmentId=1'));
    expect(worksOnSelect().value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }));
    await waitFor(() => expect(locationText()).toBe('?departmentId=1&weekday=6'));
    expect(worksOnSelect().value).toBe('6');
  });

  it('HMS-28 REQ-17: opening a copied link restores the weekday and status filters', async () => {
    const fetchMock = renderAt('/doctors?weekday=6&status=ACTIVE');
    await screen.findByText('Test Doctor 001');
    expect(worksOnSelect().value).toBe('6');
    expect((screen.getByRole('combobox', { name: 'Status' }) as HTMLSelectElement).value).toBe('ACTIVE');
    const call = doctorCalls(fetchMock)[0]!;
    expect(call).toContain('weekday=6');
    expect(call).toContain('status=ACTIVE');
  });

  it('HMS-28 REQ-18: an invalid weekday in the address shows a banner naming the allowed values', async () => {
    renderAt('/doctors?weekday=9', () =>
      json({ error: { code: 'VALIDATION', message: 'Some fields are not valid', fields: { weekday: 'must be one of 1, 2, 3, 4, 5, 6, 7' } } }, 400));
    expect((await screen.findByRole('alert')).textContent).toBe('Some fields are not valid: weekday must be one of 1, 2, 3, 4, 5, 6, 7');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('HMS-28 REQ-21: the Code to Status cells keep their values and the name still links to the doctor page', async () => {
    renderAt('/doctors');
    const row = (await screen.findByText('Test Doctor 001')).closest('tr')!;
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toEqual([
      'D-0001', 'Test Doctor 001', 'Test Specialization 001', 'Test Department 001', rupees(50000), 'Active', 'Mon, Wed', '3',
    ]);
    expect(within(row).getByRole('link', { name: 'Test Doctor 001' }).getAttribute('href')).toBe('/doctors/1');
  });

  it('HMS-28 REQ-21: an error without field messages keeps its message unchanged', async () => {
    renderAt('/doctors', () => json({ error: { code: 'INTERNAL', message: 'Test failure message' } }, 500));
    expect((await screen.findByRole('alert')).textContent).toBe('Test failure message');
  });
});
