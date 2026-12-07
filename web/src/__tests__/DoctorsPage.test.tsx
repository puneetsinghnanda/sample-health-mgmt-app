import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page } from '../api/types';
import { rupees, todayIn } from '../lib/format';
import { DoctorsPage } from '../pages/DoctorsPage';
import doctorsPageSource from '../pages/DoctorsPage.tsx?raw';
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

describe('DoctorsPage result count (HMS-44)', () => {
  const DEPARTMENTS = [
    { id: 1, name: 'Test Department 001', status: 'ACTIVE' as const },
    { id: 2, name: 'Test Department 002', status: 'ACTIVE' as const },
  ];
  const SPECIALIZATIONS = [{ id: 1, name: 'Test Specialization 001', status: 'ACTIVE' as const }];
  const PAGE_SIZE = 20;

  // 25 invented doctors: number 24 is Inactive, number 25 is the only one in Test Department 002.
  const DOCTORS: DoctorListRow[] = Array.from({ length: 25 }, (_, i) => {
    const n = i + 1;
    const nnn = String(n).padStart(3, '0');
    return {
      ...BASE,
      id: n,
      code: `D-${String(n).padStart(4, '0')}`,
      fullName: `Test Doctor ${nnn}`,
      department: n === 25 ? DEPARTMENTS[1]! : DEPARTMENTS[0]!,
      specialization: SPECIALIZATIONS[0]!,
      status: n === 24 ? ('INACTIVE' as const) : ('ACTIVE' as const),
      today_count: n % 4,
    };
  });

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  /** A fake list API that filters, counts and pages like GET /api/doctors (20 per page). */
  function fakeApi(opts: { failDoctors?: boolean } = {}) {
    return vi.fn(async (url: string) => {
      const u = new URL(url, 'http://localhost');
      if (u.pathname === '/api/doctors') {
        if (opts.failDoctors) return json({ error: { message: 'Test failure 001' } }, 500);
        const q = (u.searchParams.get('q') ?? '').toLowerCase();
        const dep = u.searchParams.get('departmentId');
        const spec = u.searchParams.get('specializationId');
        const status = u.searchParams.get('status');
        const matches = DOCTORS.filter((d) =>
          (!q || d.fullName.toLowerCase().includes(q) || d.code.toLowerCase().includes(q))
          && (!dep || String(d.department.id) === dep)
          && (!spec || String(d.specialization.id) === spec)
          && (!status || d.status === status));
        const page = Number(u.searchParams.get('page') ?? '1');
        const items = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
        return json({ items, page, page_size: PAGE_SIZE, total: matches.length });
      }
      if (u.pathname === '/api/departments') return json({ items: DEPARTMENTS });
      if (u.pathname === '/api/specializations') return json({ items: SPECIALIZATIONS });
      if (u.pathname === '/api/patients') return json({ items: [], page: 1, page_size: PAGE_SIZE, total: 0 });
      return json({ error: { message: 'Not found' } }, 404);
    });
  }

  function LocationProbe() {
    const location = useLocation();
    return <output data-testid="location">{location.search}</output>;
  }

  function renderAt(path: string, opts: { failDoctors?: boolean } = {}) {
    const fetchMock = fakeApi(opts);
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
        <LocationProbe />
      </MemoryRouter>,
    );
    return fetchMock;
  }

  const doctorCalls = (fetchMock: ReturnType<typeof fakeApi>) =>
    fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));
  const bodyRows = () => document.querySelectorAll('tbody tr');

  it('HMS-44 REQ-1, REQ-3 (AC-1): page 1 of 25 matches reads "25 doctors", not the 20 rows shown', async () => {
    renderAt('/doctors');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(bodyRows()).toHaveLength(20);
    expect(screen.queryByText('20 doctors')).toBeNull();
  });

  it('HMS-44 REQ-1 (AC-2): page 2 lists the 21st to the 25th doctor and still reads "25 doctors"', async () => {
    renderAt('/doctors?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(await screen.findByText('Test Doctor 021')).toBeTruthy();
    expect(screen.getByText('Test Doctor 025')).toBeTruthy();
    expect(bodyRows()).toHaveLength(5);
    expect(screen.queryByText('5 doctors')).toBeNull();
  });

  it('HMS-44 REQ-2 (AC-3): a search matching exactly one doctor reads "1 doctor", not "1 doctors"', async () => {
    renderAt('/doctors?q=D-0007');
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('1 doctors')).toBeNull();
    expect(screen.getByText('Test Doctor 007')).toBeTruthy();
  });

  it('HMS-44 REQ-3 edge (AC-4): filters matching no doctor read "0 doctors"', async () => {
    renderAt('/doctors?departmentId=2&status=INACTIVE');
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(bodyRows()).toHaveLength(0);
  });

  it('HMS-44 REQ-4 (AC-5): on page 2, choosing a department with one doctor changes "25 doctors" to "1 doctor"', async () => {
    renderAt('/doctors?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    await screen.findByRole('option', { name: 'Test Department 002' });
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: '2' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    expect(await screen.findByText('Test Doctor 025')).toBeTruthy();
  });

  it('HMS-44 REQ-4 (AC-6): typing a search that matches no doctor changes "25 doctors" to "0 doctors"', async () => {
    renderAt('/doctors');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'No Such Doctor 999' } });
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  it('HMS-44 REQ-5 (AC-7): the count is a muted aria-live polite paragraph between the filters and the table, like the patient list count', async () => {
    renderAt('/doctors');
    const count = await screen.findByText('25 doctors');
    expect(count.tagName).toBe('P');
    expect(count.className).toBe('muted');
    expect(count.getAttribute('aria-live')).toBe('polite');
    const form = screen.getByRole('search');
    expect(form.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(count.nextElementSibling?.tagName).toBe('TABLE');

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
    const patientCount = await screen.findByText('0 patients');
    expect(count.className).toBe(patientCount.className);
    expect(count.getAttribute('aria-live')).toBe(patientCount.getAttribute('aria-live'));
  });

  it('HMS-44 REQ-5 (AC-7, A-01): the count markup is written inline in DoctorsPage, not in a shared component', () => {
    expect(doctorsPageSource).toContain('<p className="muted" aria-live="polite">');
    expect(doctorsPageSource).toContain("'1 doctor'");
    expect(doctorsPageSource).toContain('doctors`');
  });

  it('HMS-44 REQ-6 (AC-8): columns and row cells are unchanged, including the Today link', async () => {
    renderAt('/doctors');
    await screen.findByText('25 doctors');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    const row = screen.getByText('Test Doctor 003').closest('tr')!;
    const cells = within(row).getAllByRole('cell');
    const today = todayIn('Asia/Kolkata');
    expect(cells.map((c) => c.textContent)).toEqual(['D-0003', 'Test Doctor 003', 'Test Specialization 001', 'Test Department 001', rupees(50000), 'Active', '3']);
    expect(within(cells[1]!).getByRole('link').getAttribute('href')).toBe('/doctors/3');
    expect(cells[5]!.querySelector('.badge')).not.toBeNull();
    expect(within(cells[6]!).getByRole('link').getAttribute('href')).toBe(`/appointments?doctorId=3&from=${today}&to=${today}`);
  });

  it('HMS-44 REQ-6 edge (AC-9): a search with no match still shows "No doctors match." below the table', async () => {
    renderAt('/doctors?q=No%20Such%20Doctor%20999');
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    const empty = screen.getByText('No doctors match.');
    expect(empty.previousElementSibling?.tagName).toBe('TABLE');
  });

  it('HMS-44 REQ-7, REQ-8 (AC-10): the page still calls GET /api/doctors with the same query parameters', async () => {
    const fetchMock = renderAt('/doctors?q=Test&departmentId=1&specializationId=1&status=ACTIVE&page=2');
    await screen.findByText('23 doctors');
    expect(doctorCalls(fetchMock)).toEqual([
      '/api/doctors?q=Test&departmentId=1&specializationId=1&status=ACTIVE&page=2&with_today=true',
    ]);
  });

  it('HMS-44 REQ-6 (AC-11): choosing Inactive on page 2 keeps the filter values and drops the page parameter', async () => {
    const fetchMock = renderAt('/doctors?q=Test%20Doctor&departmentId=1&specializationId=1&page=2');
    expect(await screen.findByText('24 doctors')).toBeTruthy();
    await screen.findByRole('option', { name: 'Test Department 001' });
    await screen.findByRole('option', { name: 'Test Specialization 001' });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect((screen.getByLabelText('Search by name or code') as HTMLInputElement).value).toBe('Test Doctor');
    expect((screen.getByLabelText('Department') as HTMLSelectElement).value).toBe('1');
    expect((screen.getByLabelText('Specialization') as HTMLSelectElement).value).toBe('1');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('INACTIVE');
    const search = screen.getByTestId('location').textContent ?? '';
    expect(search).toContain('status=INACTIVE');
    expect(search).not.toContain('page=');
    const lastCall = doctorCalls(fetchMock).at(-1) ?? '';
    expect(lastCall).toContain('status=INACTIVE');
    expect(lastCall).toContain('page=1');
    expect(lastCall).not.toContain('page=2');
    expect(screen.getByText('Test Doctor 024')).toBeTruthy();
  });

  it('HMS-44 REQ-6 (AC-12): 25 matches page as "Page 1 of 2", Previous disabled, and Next shows "Page 2 of 2"', async () => {
    renderAt('/doctors');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    const previous = screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement;
    const next = screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(await screen.findByText('Page 2 of 2')).toBeTruthy();
    expect(await screen.findByText('Test Doctor 021')).toBeTruthy();
    expect(screen.getByText('25 doctors')).toBeTruthy();
  });

  it('HMS-44 REQ-1 error: a failed list request shows the error and no count line', async () => {
    renderAt('/doctors', { failDoctors: true });
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ doctors?$/)).toBeNull();
  });
});
