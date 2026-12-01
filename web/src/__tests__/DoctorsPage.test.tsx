import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page, PatientListItem } from '../api/types';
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

describe('DoctorsPage match count (HMS-41)', () => {
  const DEPARTMENTS = { items: [{ id: 7, name: 'Test Department 007', status: 'ACTIVE', doctorCount: 1 }] };
  const SPECIALIZATIONS = { items: [{ id: 9, name: 'Test Specialization 009', status: 'ACTIVE', doctorCount: 2 }] };

  /** `count` invented doctor rows starting at id `from`. */
  function rows(count: number, from = 1, status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'): DoctorListRow[] {
    return Array.from({ length: count }, (_, i) => {
      const id = from + i;
      const n = String(id).padStart(3, '0');
      return { ...BASE, status, id, code: `D-0${n}`, fullName: `Test Doctor ${n}`, today_count: 0 };
    });
  }

  function page(items: DoctorListRow[], total: number, pageNo = 1): Page<DoctorListRow> {
    return { items, page: pageNo, page_size: 20, total };
  }

  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status });
  }

  /** Answers /api/doctors with `doctors(params)` and the reference lists with one entry each. */
  function stubFetch(doctors: (params: URLSearchParams) => Page<DoctorListRow> | Promise<Response>) {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/doctors')) {
        const result = doctors(new URL(url, 'http://test.invalid').searchParams);
        return result instanceof Promise ? result : json(result);
      }
      if (url.startsWith('/api/departments')) return json(DEPARTMENTS);
      if (url.startsWith('/api/specializations')) return json(SPECIALIZATIONS);
      return json({ items: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  function renderAt(entry = '/') {
    render(
      <MemoryRouter initialEntries={[entry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
      </MemoryRouter>,
    );
  }

  const COUNT = /^\d+ doctors?$/;

  it('HMS-41 REQ-1: on the second page the count is the total over all pages, not the rows on that page', async () => {
    stubFetch(() => page(rows(5, 21), 25, 2));
    renderAt('/?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(screen.queryByText('5 doctors')).toBeNull();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
  });

  it('HMS-41 REQ-2: one match reads "1 doctor"', async () => {
    stubFetch(() => page(rows(1), 1));
    renderAt();
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('1 doctors')).toBeNull();
  });

  it('HMS-41 REQ-3, REQ-7: no match reads "0 doctors" and keeps the empty message', async () => {
    stubFetch(() => page([], 0));
    renderAt();
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
  });

  it('HMS-41 REQ-10: no count while the first response is pending', async () => {
    stubFetch(() => new Promise<Response>(() => {}));
    renderAt();
    expect(await screen.findByText('Loading…')).toBeTruthy();
    expect(screen.queryByText(COUNT)).toBeNull();
  });

  it('HMS-41 REQ-10 error: a failed list request shows the error and no count', async () => {
    stubFetch(async () => json({ error: { code: 'INTERNAL', message: 'Test failure 001' } }, 500));
    renderAt();
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(COUNT)).toBeNull();
  });

  it('HMS-41 REQ-4: picking a department shows that filter\'s total', async () => {
    stubFetch((p) => (p.get('departmentId') === '7' ? page(rows(1), 1) : page(rows(20), 25)));
    renderAt();
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    await screen.findByRole('option', { name: 'Test Department 007' });
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: '7' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  it('HMS-41 REQ-4: a name search with no match changes the count to "0 doctors"', async () => {
    stubFetch((p) => (p.get('q') ? page([], 0) : page(rows(20), 25)));
    renderAt();
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'Test Nobody 000' } });
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  it('HMS-41 REQ-4, REQ-7: the Inactive status filter counts Inactive doctors only, rows keep their badge', async () => {
    stubFetch((p) => (p.get('status') === 'INACTIVE' ? page(rows(3, 30, 'INACTIVE'), 3) : page(rows(20), 25)));
    renderAt();
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    expect(await screen.findByText('3 doctors')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    const row = screen.getByText('Test Doctor 030').closest('tr')!;
    expect(within(row).getByText('Inactive').className).toBe('badge badge-inactive');
  });

  it('HMS-41 REQ-4: department plus specialization counts doctors matching both filters', async () => {
    stubFetch((p) => {
      if (p.get('departmentId') === '7' && p.get('specializationId') === '9') return page(rows(2), 2);
      if (p.get('departmentId') === '7') return page(rows(4), 4);
      return page(rows(20), 25);
    });
    renderAt('/?departmentId=7');
    expect(await screen.findByText('4 doctors')).toBeTruthy();
    await screen.findByRole('option', { name: 'Test Specialization 009' });
    fireEvent.change(screen.getByLabelText('Specialization'), { target: { value: '9' } });
    expect(await screen.findByText('2 doctors')).toBeTruthy();
    expect(screen.queryByText('4 doctors')).toBeNull();
  });

  it('HMS-41 REQ-4 edge: changing the search on the second page returns to the first page with the new total', async () => {
    const fetchMock = stubFetch((p) => {
      if (p.get('q')) return page(rows(2), 2);
      return p.get('page') === '2' ? page(rows(5, 21), 25, 2) : page(rows(20), 25);
    });
    renderAt('/?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'Test Doctor 00' } });
    expect(await screen.findByText('2 doctors')).toBeTruthy();
    const doctorCalls = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));
    const last = new URL(doctorCalls[doctorCalls.length - 1]!, 'http://test.invalid').searchParams;
    expect(last.get('q')).toBe('Test Doctor 00');
    expect(last.get('page')).toBe('1');
  });

  it('HMS-41 REQ-5, REQ-6: the count has the same class and live region as the patient count, above the table', async () => {
    const patients: Page<PatientListItem> = { items: [], page: 1, page_size: 20, total: 12 };
    const fetchMock = stubFetch(() => page(rows(20), 25));
    const doctorsFetch = fetchMock.getMockImplementation()!;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.startsWith('/api/patients') ? json(patients) : doctorsFetch(url))));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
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
    const doctorTable = screen.getByText('Test Doctor 001').closest('table')!;
    expect(doctorCount.compareDocumentPosition(doctorTable) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('HMS-41 REQ-6 edge: the updated count is announced from the same live region, without moving focus', async () => {
    stubFetch((p) => (p.get('departmentId') === '7' ? page(rows(1), 1) : page(rows(20), 25)));
    renderAt();
    const before = await screen.findByText('25 doctors');
    await screen.findByRole('option', { name: 'Test Department 007' });
    const select = screen.getByLabelText('Department');
    select.focus();
    fireEvent.change(select, { target: { value: '7' } });
    const after = await screen.findByText('1 doctor');
    expect(after.getAttribute('aria-live')).toBe('polite');
    expect(after).toBe(before);
    expect(document.activeElement).toBe(select);
  });

  it('HMS-41 REQ-7: the columns, Today link and pagination stay as before with the count present', async () => {
    stubFetch(() => page([{ ...rows(1)[0]!, today_count: 3 }], 1));
    renderAt();
    await screen.findByText('1 doctor');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    expect(within(await todayCell('Test Doctor 001')).getByRole('link').textContent).toBe('3');
    expect(screen.getByText('Page 1 of 1')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeTruthy());
  });
});
