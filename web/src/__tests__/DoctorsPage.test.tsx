import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page } from '../api/types';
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

function renderPage(data: Page<DoctorListRow> = DATA) {
  const fetchMock = vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.startsWith('/api/doctors') ? data : { items: [] }), { status: 200 }));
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

describe('DoctorsPage count (HMS-901)', () => {
  it('HMS-901 REQ-1, REQ-4: shows the total of all pages above the table, muted and announced politely', async () => {
    renderPage({ ...DATA, total: 25 });
    const count = await screen.findByText('25 doctors');
    expect(count.tagName).toBe('P');
    expect(count.className).toBe('muted');
    expect(count.getAttribute('aria-live')).toBe('polite');
    const table = screen.getByRole('table');
    expect(count.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('HMS-901 REQ-2: says 1 doctor for a total of 1', async () => {
    renderPage({ ...DATA, items: [DATA.items[0]!], total: 1 });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
  });

  it('HMS-901 REQ-2, REQ-5: says 0 doctors and keeps the empty message when nothing matches', async () => {
    renderPage({ ...DATA, items: [], total: 0 });
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
  });
});

describe('DoctorsPage count across pages, search and filters (HMS-901)', () => {
  const PAGE_SIZE = 20;
  const ROUTER_FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
  const TEST_DEPARTMENT = { id: 7, name: 'Test Department 007', status: 'ACTIVE' as const, doctorCount: 1 };

  /** Invented doctors numbered from `first`: Test Doctor 001, D-0001, ... */
  function doctorRows(count: number, first = 1): DoctorListRow[] {
    return Array.from({ length: count }, (_, i) => {
      const n = first + i;
      return { ...BASE, id: n, code: `D-${String(n).padStart(4, '0')}`, fullName: `Test Doctor ${String(n).padStart(3, '0')}`, today_count: 0 };
    });
  }

  function pageOf(items: DoctorListRow[], page: number, total: number): Page<DoctorListRow> {
    return { items, page, page_size: PAGE_SIZE, total };
  }

  function pathOf(url: string): URL {
    return new URL(url, 'http://localhost');
  }

  /** Renders the page at `entry`; the doctor list answer depends on the query the page sends. */
  function renderAt(entry: string, doctorsFor: (params: URLSearchParams) => Page<DoctorListRow>) {
    const fetchMock = vi.fn(async (url: string) => {
      const parsed = pathOf(url);
      let body: unknown = { items: [] };
      if (parsed.pathname === '/api/doctors') body = doctorsFor(parsed.searchParams);
      else if (parsed.pathname === '/api/departments') body = { items: [TEST_DEPARTMENT] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={[entry]} future={ROUTER_FUTURE}>
        <DoctorsPage />
      </MemoryRouter>,
    );
    return fetchMock;
  }

  function doctorQueries(fetchMock: ReturnType<typeof renderAt>): URLSearchParams[] {
    return fetchMock.mock.calls
      .map(([url]) => pathOf(url))
      .filter((u) => u.pathname === '/api/doctors')
      .map((u) => u.searchParams);
  }

  function lastDoctorQuery(fetchMock: ReturnType<typeof renderAt>): URLSearchParams {
    const queries = doctorQueries(fetchMock);
    return queries[queries.length - 1]!;
  }

  function bodyRows(): HTMLElement[] {
    const groups = within(screen.getByRole('table')).getAllByRole('rowgroup');
    return within(groups[groups.length - 1]!).queryAllByRole('row');
  }

  function isBefore(a: Node, b: Node): boolean {
    return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  it('HMS-901 REQ-1, REQ-2 (AC-1): page 1 of 25 shows 25 doctors above a table of the 1st to 20th doctor', async () => {
    const fetchMock = renderAt('/doctors', (p) => pageOf(doctorRows(20, 1), Number(p.get('page')), 25));
    const count = await screen.findByText('25 doctors');
    expect(screen.queryByText('20 doctors')).toBeNull();
    const rows = bodyRows();
    expect(rows).toHaveLength(20);
    expect(within(rows[0]!).getByText('Test Doctor 001')).toBeTruthy();
    expect(within(rows[19]!).getByText('Test Doctor 020')).toBeTruthy();
    expect(screen.queryByText('Test Doctor 021')).toBeNull();
    expect(isBefore(count, screen.getByRole('table'))).toBe(true);
    expect(doctorQueries(fetchMock)[0]!.get('page')).toBe('1');
  });

  it('HMS-901 REQ-1 (AC-2): page 2 still reads 25 doctors while the table shows only the 21st to 25th doctor', async () => {
    const fetchMock = renderAt('/doctors?page=2', (p) =>
      p.get('page') === '2' ? pageOf(doctorRows(5, 21), 2, 25) : pageOf(doctorRows(20, 1), 1, 25));
    await screen.findByText('Test Doctor 021');
    expect(screen.getByText('25 doctors')).toBeTruthy();
    expect(screen.queryByText('5 doctors')).toBeNull();
    const rows = bodyRows();
    expect(rows).toHaveLength(5);
    expect(within(rows[4]!).getByText('Test Doctor 025')).toBeTruthy();
    expect(screen.queryByText('Test Doctor 001')).toBeNull();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(doctorQueries(fetchMock).every((q) => q.get('page') === '2')).toBe(true);
  });

  it('HMS-901 REQ-2 (AC-3): a search with exactly 1 match reads 1 doctor, not 1 doctors', async () => {
    const fetchMock = renderAt('/doctors?q=Test+Doctor+001', () => pageOf(doctorRows(1, 1), 1, 1));
    const count = await screen.findByText('1 doctor');
    expect(count.textContent?.trim()).toBe('1 doctor');
    expect(screen.queryByText('1 doctors')).toBeNull();
    expect(lastDoctorQuery(fetchMock).get('q')).toBe('Test Doctor 001');
  });

  it('HMS-901 REQ-2, REQ-5 (AC-4): no match reads 0 doctors above the table and keeps No doctors match. below it', async () => {
    renderAt('/doctors?q=Test+Nobody+999', () => pageOf([], 1, 0));
    const count = await screen.findByText('0 doctors');
    const table = screen.getByRole('table');
    const empty = screen.getByText('No doctors match.');
    expect(bodyRows()).toHaveLength(0);
    expect(isBefore(count, table)).toBe(true);
    expect(isBefore(table, empty)).toBe(true);
  });

  it('HMS-901 REQ-3 (AC-5): choosing a department with 1 doctor changes 25 doctors to 1 doctor', async () => {
    const fetchMock = renderAt('/doctors', (p) =>
      p.get('departmentId') === '7' ? pageOf(doctorRows(1, 1), 1, 1) : pageOf(doctorRows(20, 1), 1, 25));
    await screen.findByText('25 doctors');
    await screen.findByRole('option', { name: 'Test Department 007' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Department' }), { target: { value: '7' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    expect(lastDoctorQuery(fetchMock).get('departmentId')).toBe('7');
  });

  it('HMS-901 REQ-3, REQ-1 (AC-6): on page 2, a search with no match returns to page 1 and reads 0 doctors', async () => {
    const fetchMock = renderAt('/doctors?page=2', (p) =>
      p.get('q') ? pageOf([], Number(p.get('page')), 0) : pageOf(doctorRows(5, 21), 2, 25));
    await screen.findByText('25 doctors');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search by name or code' }), { target: { value: 'Test Nobody 999' } });
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    const last = lastDoctorQuery(fetchMock);
    expect(last.get('q')).toBe('Test Nobody 999');
    expect(last.get('page')).toBe('1');
    expect(screen.getByText('Page 1 of 1')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
  });

  it('HMS-901 REQ-4 (AC-7): the count line has the same element, class, aria-live and place as the patient list count', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = pathOf(url).pathname;
      let body: unknown = { items: [] };
      if (path === '/api/patients') body = { items: [], page: 1, page_size: PAGE_SIZE, total: 12 };
      else if (path === '/api/doctors') body = pageOf(doctorRows(2, 1), 1, 25);
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    render(
      <MemoryRouter future={ROUTER_FUTURE}>
        <PatientsPage />
        <DoctorsPage />
      </MemoryRouter>,
    );
    const patientCount = await screen.findByText('12 patients');
    const doctorCount = await screen.findByText('25 doctors');
    expect(doctorCount.tagName).toBe(patientCount.tagName);
    expect(doctorCount.className).toBe(patientCount.className);
    expect(doctorCount.getAttribute('aria-live')).toBe(patientCount.getAttribute('aria-live'));
    expect(doctorCount.getAttribute('aria-live')).toBe('polite');
    expect(doctorCount.nextElementSibling?.tagName).toBe('TABLE');
    expect(patientCount.nextElementSibling?.tagName).toBe('TABLE');
  });

  it('HMS-901 REQ-5 (AC-8): filters, columns, row links and pagination work as before next to the count', async () => {
    const fetchMock = renderAt('/doctors', (p) =>
      p.get('page') === '2' ? pageOf(doctorRows(5, 21), 2, 25) : pageOf(doctorRows(20, 1), 1, 25));
    await screen.findByText('25 doctors');
    expect(screen.getByRole('textbox', { name: 'Search by name or code' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Department' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Specialization' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeTruthy();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    const link = within(bodyRows()[0]!).getByRole('link', { name: 'Test Doctor 001' });
    expect(link.getAttribute('href')).toBe('/doctors/1');
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Test Doctor 021')).toBeTruthy();
    expect(screen.getByText('25 doctors')).toBeTruthy();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(lastDoctorQuery(fetchMock).get('page')).toBe('2');
  });

  it('HMS-901 REQ-6 (AC-9): the count needs no new request; the page still calls only the doctors, departments and specializations endpoints', async () => {
    const fetchMock = renderAt('/doctors', () => pageOf(doctorRows(20, 1), 1, 25));
    await screen.findByText('25 doctors');
    const paths = new Set(fetchMock.mock.calls.map(([url]) => pathOf(url).pathname));
    expect([...paths].sort()).toEqual(['/api/departments', '/api/doctors', '/api/specializations']);
  });

  it('HMS-901 REQ-1 error: a failed list request shows the error and no count line', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      pathOf(url).pathname === '/api/doctors'
        ? new Response(JSON.stringify({ error: { message: 'Test failure 001' } }), { status: 500 })
        : new Response(JSON.stringify({ items: [] }), { status: 200 })));
    render(
      <MemoryRouter future={ROUTER_FUTURE}>
        <DoctorsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ doctors?$/)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
