import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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

describe('DoctorsPage match count (HMS-45)', () => {
  const PAGE_SIZE = 20;
  /** Department 007 holds only Test Doctor 001; every other doctor is in department 001. */
  const ONE_DOCTOR_DEPARTMENT = { id: 7, name: 'Test Department 007', status: 'ACTIVE' as const, doctorCount: 1 };

  function doctors(from: number, to: number): DoctorListRow[] {
    return Array.from({ length: to - from + 1 }, (_, i) => {
      const n = from + i;
      return { ...BASE, id: n, code: `D-${String(n).padStart(4, '0')}`, fullName: `Test Doctor ${String(n).padStart(3, '0')}`, today_count: 0 };
    });
  }

  const ALL = doctors(1, 25);

  /** A fake list API: filters by q and departmentId, pages 20 at a time, and reports the total over all pages. */
  function listApi(url: URL): Page<DoctorListRow> {
    const q = url.searchParams.get('q') ?? '';
    const departmentId = url.searchParams.get('departmentId');
    const page = Number(url.searchParams.get('page') ?? '1');
    let matches = ALL;
    if (q) matches = matches.filter((d) => d.fullName.includes(q) || d.code === q);
    if (departmentId === String(ONE_DOCTOR_DEPARTMENT.id)) matches = matches.filter((d) => d.id === 1);
    return { items: matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), page, page_size: PAGE_SIZE, total: matches.length };
  }

  function renderWith(respond: (url: URL) => Page<DoctorListRow> | Response, initialEntry = '/doctors') {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/doctors')) {
        const body = respond(new URL(url, 'http://test.invalid'));
        return body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200 });
      }
      if (url.startsWith('/api/departments')) return new Response(JSON.stringify({ items: [ONE_DOCTOR_DEPARTMENT] }), { status: 200 });
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={[initialEntry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
      </MemoryRouter>,
    );
    return fetchMock;
  }

  it('HMS-45 REQ-1, REQ-2, REQ-4: 25 matches with 20 on page 1 read "25 doctors" above the table (AC-1)', async () => {
    renderWith(listApi);
    const count = await screen.findByText('25 doctors');
    expect(screen.getAllByRole('row')).toHaveLength(PAGE_SIZE + 1); // header + the first 20 doctors
    expect(screen.queryByText('20 doctors')).toBeNull();
    const table = screen.getByRole('table');
    expect(count.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('HMS-45 REQ-2: page 2, holding only the 21st to the 25th doctor, still reads "25 doctors" (AC-2)', async () => {
    renderWith(listApi);
    await screen.findByText('25 doctors');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Test Doctor 021')).toBeTruthy();
    expect(screen.queryByText('Test Doctor 001')).toBeNull();
    expect(screen.getAllByRole('row')).toHaveLength(5 + 1); // header + the 21st to the 25th doctor
    expect(screen.getByText('25 doctors')).toBeTruthy();
    expect(screen.queryByText('5 doctors')).toBeNull();
  });

  it('HMS-45 REQ-3: exactly one match reads "1 doctor", not "1 doctors" (AC-3)', async () => {
    renderWith((url) => listApi(new URL(`${url.pathname}?q=Test Doctor 025`, url)));
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('1 doctors')).toBeNull();
  });

  it('HMS-45 REQ-4, REQ-8: no match reads "0 doctors" and keeps the empty-list message (AC-4)', async () => {
    renderWith(() => ({ items: [], page: 1, page_size: PAGE_SIZE, total: 0 }));
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
  });

  it('HMS-45 REQ-5: a department filter with one doctor changes "25 doctors" to "1 doctor" (AC-5)', async () => {
    const fetchMock = renderWith(listApi);
    await screen.findByText('25 doctors');
    await screen.findByRole('option', { name: ONE_DOCTOR_DEPARTMENT.name });
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: String(ONE_DOCTOR_DEPARTMENT.id) } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    const doctorCalls = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));
    expect(doctorCalls[doctorCalls.length - 1]).toContain(`departmentId=${ONE_DOCTOR_DEPARTMENT.id}`);
  });

  it('HMS-45 REQ-5: on page 2, a search that matches no doctor changes "25 doctors" to "0 doctors" (AC-6)', async () => {
    renderWith(listApi, '/doctors?page=2');
    expect(await screen.findByText('Test Doctor 021')).toBeTruthy();
    expect(screen.getByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'Test Nobody 999' } });
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  it('HMS-45 REQ-6: the count is a muted paragraph, like the patient list count (AC-7)', async () => {
    renderWith(listApi);
    const count = await screen.findByText('25 doctors');
    expect(count.tagName).toBe('P');
    expect(count.classList.contains('muted')).toBe(true);
  });

  it('HMS-45 REQ-7: the count is a polite live region, like the patient list count (AC-8)', async () => {
    renderWith(listApi);
    const count = await screen.findByText('25 doctors');
    expect(count.getAttribute('aria-live')).toBe('polite');
  });

  it('HMS-45 REQ-8: with 25 matches the columns, filters and pagination are unchanged (AC-9)', async () => {
    renderWith(listApi);
    await screen.findByText('25 doctors');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    for (const label of ['Search by name or code', 'Department', 'Specialization', 'Status']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('No doctors match.')).toBeNull();
  });

  it('HMS-45 REQ-1: a failed list request shows the error and no count line', async () => {
    renderWith(() => new Response(JSON.stringify({ error: { message: 'Test failure 001' } }), { status: 500 }));
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ doctors?$/)).toBeNull();
  });
});
