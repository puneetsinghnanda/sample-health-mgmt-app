import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page, PatientListItem, RefEntry } from '../api/types';
import { todayIn } from '../lib/format';
import { DoctorsPage } from '../pages/DoctorsPage';
import { PatientsPage } from '../pages/PatientsPage';

const BASE = {
  specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' as const },
  department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' as const },
  phone: '+91 00000 00000', email: null, feePaise: 50000, slotMinutes: 15, status: 'ACTIVE' as const,
};

const DATA: Page<DoctorListRow> = {
  items: [
    { ...BASE, id: 1, code: 'D-0001', fullName: 'Test Doctor 001', today_count: 3 },
    { ...BASE, id: 2, code: 'D-0002', fullName: 'Test Doctor 002', today_count: 0 },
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
  it('HMS-6 REQ-1, REQ-11: adds a Today column after the existing columns', async () => {
    renderPage();
    await screen.findByText('Test Doctor 001');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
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

describe('DoctorsPage doctor count (HMS-46)', () => {
  const PAGE_SIZE = 20;
  const NO_MATCH = 'Test No Match 999';
  const DEPARTMENTS: RefEntry[] = [
    { id: 1, name: 'Test Department 001', status: 'ACTIVE', doctorCount: 24 },
    { id: 2, name: 'Test Department 002', status: 'ACTIVE', doctorCount: 1 },
  ];
  const SPECIALIZATIONS: RefEntry[] = [{ id: 1, name: 'Test Specialization 001', status: 'ACTIVE', doctorCount: 25 }];
  // 25 invented doctors sorted by name; only Test Doctor 007 is in Test Department 002.
  const ALL: DoctorListRow[] = Array.from({ length: 25 }, (_, i) => {
    const n = String(i + 1).padStart(3, '0');
    return {
      ...BASE,
      id: i + 1,
      code: `D-0${n}`,
      fullName: `Test Doctor ${n}`,
      department: i + 1 === 7 ? { id: 2, name: 'Test Department 002', status: 'ACTIVE' as const } : BASE.department,
      today_count: 0,
    };
  });
  const PATIENTS: Page<PatientListItem> = {
    items: [
      { id: 1, code: 'P-000001', fullName: 'Test Patient 001', dateOfBirth: '1990-01-01', age: 36, gender: 'OTHER', phone: '+91 00000 00000', status: 'ACTIVE', registeredAt: '2026-10-01T04:30:00Z', next_appointment: null },
      { id: 2, code: 'P-000002', fullName: 'Test Patient 002', dateOfBirth: '1990-01-01', age: 36, gender: 'OTHER', phone: '+91 00000 00000', status: 'ACTIVE', registeredAt: '2026-10-01T04:30:00Z', next_appointment: null },
    ],
    page: 1,
    page_size: PAGE_SIZE,
    total: 2,
  };

  /** A fake API: filters and pages the 25 doctors like GET /api/doctors (20 per page, total over all pages). */
  function respond(url: string): unknown {
    const u = new URL(url, 'http://localhost');
    if (u.pathname === '/api/departments') return { items: DEPARTMENTS };
    if (u.pathname === '/api/specializations') return { items: SPECIALIZATIONS };
    if (u.pathname === '/api/patients') return PATIENTS;
    const q = (u.searchParams.get('q') ?? '').toLowerCase();
    const departmentId = u.searchParams.get('departmentId') ?? '';
    const page = Number(u.searchParams.get('page') ?? '1');
    const matches = ALL.filter((d) =>
      (!q || d.code.toLowerCase() === q || d.fullName.toLowerCase().includes(q))
      && (!departmentId || String(d.department.id) === departmentId));
    return { items: matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), page, page_size: PAGE_SIZE, total: matches.length };
  }

  function renderAt(entry = '/doctors', pages: 'doctors' | 'both' = 'doctors') {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(respond(url)), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={[entry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
        {pages === 'both' && <PatientsPage />}
      </MemoryRouter>,
    );
    return fetchMock;
  }

  const doctorCalls = (fetchMock: ReturnType<typeof renderAt>) =>
    fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));

  function bodyRows(): HTMLElement[] {
    return within(screen.getByRole('table')).getAllByRole('row').slice(1);
  }

  it('HMS-46 REQ-1, REQ-3 (AC-1): page 1 of 25 matches reads "25 doctors", not the 20 rows on the page', async () => {
    renderAt();
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(bodyRows()).toHaveLength(20);
    expect(screen.queryByText('20 doctors')).toBeNull();
  });

  it('HMS-46 REQ-1 (AC-2): on page 2 (21st to 25th doctor) the count still reads "25 doctors", not 5', async () => {
    const fetchMock = renderAt();
    await screen.findByText('25 doctors');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Test Doctor 021')).toBeTruthy();
    expect(screen.queryByText('Test Doctor 001')).toBeNull();
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByText('25 doctors')).toBeTruthy();
    expect(screen.queryByText('5 doctors')).toBeNull();
    const calls = doctorCalls(fetchMock);
    expect(calls[calls.length - 1]).toContain('page=2');
  });

  it('HMS-46 REQ-2 (AC-3): one match by doctor code reads exactly "1 doctor", not "1 doctors"', async () => {
    renderAt('/doctors?q=D-0007');
    const count = await screen.findByText('1 doctor');
    expect(count.textContent).toBe('1 doctor');
    expect(screen.queryByText('1 doctors')).toBeNull();
    expect((screen.getByLabelText('Search by name or code') as HTMLInputElement).value).toBe('D-0007');
    expect(bodyRows()).toHaveLength(1);
  });

  it('HMS-46 REQ-3 edge (AC-4): no match reads "0 doctors"', async () => {
    renderAt(`/doctors?q=${encodeURIComponent(NO_MATCH)}`);
    const count = await screen.findByText('0 doctors');
    expect(count.textContent).toBe('0 doctors');
    expect(screen.queryByText('0 doctor')).toBeNull();
  });

  it('HMS-46 REQ-4 (AC-5): choosing a department with one doctor changes "25 doctors" to "1 doctor" in place', async () => {
    renderAt();
    const count = await screen.findByText('25 doctors');
    await screen.findByRole('option', { name: 'Test Department 002' });
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: '2' } });
    await waitFor(() => expect(count.textContent).toBe('1 doctor'));
    // Same element, updated without a page reload.
    expect(count.isConnected).toBe(true);
    expect(screen.queryByText('25 doctors')).toBeNull();
    expect(screen.getByText('Test Doctor 007')).toBeTruthy();
  });

  it('HMS-46 REQ-4 (AC-6): clearing a search with no match changes "0 doctors" back to "25 doctors"', async () => {
    renderAt(`/doctors?q=${encodeURIComponent(NO_MATCH)}`);
    const count = await screen.findByText('0 doctors');
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: '' } });
    await waitFor(() => expect(count.textContent).toBe('25 doctors'));
    expect(count.isConnected).toBe(true);
    expect(screen.queryByText('0 doctors')).toBeNull();
  });

  it('HMS-46 REQ-5 (AC-7): like the patient list, the count is a muted paragraph directly before the table', async () => {
    renderAt('/', 'both');
    const doctors = await screen.findByText('25 doctors');
    const patients = await screen.findByText('2 patients');
    for (const count of [doctors, patients]) {
      expect(count.tagName).toBe('P');
      expect(count.className).toBe('muted');
      expect(count.nextElementSibling?.tagName).toBe('TABLE');
    }
    expect(doctors.className).toBe(patients.className);
  });

  it('HMS-46 REQ-6 (AC-8): the count is a polite live region like the patient list count', async () => {
    renderAt('/', 'both');
    const doctors = await screen.findByText('25 doctors');
    const patients = await screen.findByText('2 patients');
    expect(doctors.getAttribute('aria-live')).toBe('polite');
    expect(doctors.getAttribute('aria-live')).toBe(patients.getAttribute('aria-live'));
  });

  it('HMS-46 REQ-7 (AC-9): with 25 matches, search, filters, columns, 20 rows by name and "Page 1 of 2" are unchanged', async () => {
    renderAt();
    await screen.findByText('25 doctors');
    await screen.findByRole('option', { name: 'Test Department 002' });
    const search = screen.getByLabelText('Search by name or code') as HTMLInputElement;
    expect(search.placeholder).toBe('Search name or D-0001');
    expect(search.value).toBe('');
    const options = (label: string) =>
      Array.from((screen.getByLabelText(label) as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options('Department')).toEqual(['All departments', 'Test Department 001', 'Test Department 002']);
    expect(options('Specialization')).toEqual(['All specializations', 'Test Specialization 001']);
    expect(options('Status')).toEqual(['Any status', 'Active', 'Inactive']);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent))
      .toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    const names = bodyRows().map((r) => within(r).getAllByRole('cell')[1]!.textContent);
    expect(names).toEqual(ALL.slice(0, 20).map((d) => d.fullName));
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('HMS-46 REQ-7 edge (AC-10): no match keeps the empty message and pagination below the table, with "0 doctors" above', async () => {
    renderAt(`/doctors?q=${encodeURIComponent(NO_MATCH)}`);
    const count = await screen.findByText('0 doctors');
    const table = screen.getByRole('table');
    const empty = screen.getByText('No doctors match.');
    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(bodyRows()).toHaveLength(0);
    expect(count.nextElementSibling).toBe(table);
    expect(table.nextElementSibling).toBe(empty);
    expect(empty.nextElementSibling).toBe(pagination);
    expect(within(pagination).getByText('Page 1 of 1')).toBeTruthy();
  });

  it('HMS-46 REQ-8 (AC-11): the count needs no extra request, one GET /api/doctors per load or search change', async () => {
    const fetchMock = renderAt();
    await screen.findByText('25 doctors');
    expect(doctorCalls(fetchMock)).toHaveLength(1);
    expect(doctorCalls(fetchMock)[0]).toContain('with_today=true');
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'D-0007' } });
    await screen.findByText('1 doctor');
    expect(doctorCalls(fetchMock)).toHaveLength(2);
    const paths = new Set(fetchMock.mock.calls.map(([url]) => new URL(url, 'http://localhost').pathname));
    expect([...paths].sort()).toEqual(['/api/departments', '/api/doctors', '/api/specializations']);
  });

  it('HMS-46 REQ-1 error: a failed list request shows the error and no count line', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.startsWith('/api/doctors')
      ? new Response(JSON.stringify({ error: { message: 'Test failure 001' } }), { status: 500 })
      : new Response(JSON.stringify({ items: [] }), { status: 200 }))));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ doctors?$/)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
