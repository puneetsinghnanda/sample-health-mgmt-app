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

describe('DoctorsPage match count (HMS-41)', () => {
  function respond(page: Page<DoctorListRow>) {
    return async (url: string) =>
      new Response(JSON.stringify(url.startsWith('/api/doctors') ? page : { items: [] }), { status: 200 });
  }

  function renderWith(impl: (url: string) => Promise<Response>) {
    vi.stubGlobal('fetch', vi.fn(impl));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
      </MemoryRouter>,
    );
  }

  it('HMS-41 REQ-1, REQ-3, REQ-5: shows every match from total, not only the rows on this page', async () => {
    renderWith(respond({ ...DATA, total: 25 }));
    const count = await screen.findByText('25 doctors');
    expect(count.tagName).toBe('P');
    expect(count.className).toBe('muted');
    expect(count.getAttribute('aria-live')).toBe('polite');
    expect(screen.queryByText('2 doctors')).toBeNull();
  });

  it('HMS-41 REQ-2: one match reads "1 doctor"', async () => {
    renderWith(respond({ ...DATA, items: [DATA.items[0]!], total: 1 }));
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('1 doctors')).toBeNull();
  });

  it('HMS-41 REQ-3, REQ-6: no match shows "0 doctors" and keeps the empty message', async () => {
    renderWith(respond({ ...DATA, items: [], total: 0 }));
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
  });

  it('HMS-41 REQ-4: the count follows a change of the search text', async () => {
    let total = 25;
    renderWith((url) => respond({ ...DATA, total })(url));
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    total = 1;
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'Test Doctor 001' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  const FULL_PAGE: Page<DoctorListRow> = {
    items: Array.from({ length: 20 }, (_, i) => ({
      ...BASE,
      id: i + 1,
      code: `D-${String(i + 1).padStart(4, '0')}`,
      fullName: `Test Doctor ${String(i + 1).padStart(3, '0')}`,
      today_count: 0,
    })),
    page: 1,
    page_size: 20,
    total: 25,
  };

  it('HMS-41 REQ-1, REQ-3: a full page of 20 rows with total 25 reads "25 doctors", never "20 doctors"', async () => {
    renderWith(respond(FULL_PAGE));
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(21);
    expect(screen.queryByText('20 doctors')).toBeNull();
  });

  it('HMS-41 REQ-5: the count paragraph is placed before the table', async () => {
    renderWith(respond(FULL_PAGE));
    const count = await screen.findByText('25 doctors');
    const table = screen.getByRole('table');
    expect(count.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(count.className).toBe('muted');
    expect(count.getAttribute('aria-live')).toBe('polite');
  });

  it('HMS-41 REQ-4: the count follows the Status filter set to Inactive', async () => {
    renderWith(async (url) =>
      respond(url.includes('status=INACTIVE') ? { ...FULL_PAGE, items: [], total: 0 } : FULL_PAGE)(url));
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  it('HMS-41 REQ-6: columns, row links and pagination are unchanged with the count shown', async () => {
    renderWith(respond(FULL_PAGE));
    await screen.findByText('25 doctors');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    for (const d of FULL_PAGE.items) {
      expect(screen.getByRole('link', { name: d.fullName }).getAttribute('href')).toBe(`/doctors/${d.id}`);
    }
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByText('Page 1 of 2')).toBeTruthy();
  });

  it('HMS-41 REQ-9: a failed list request shows the error and no count line', async () => {
    renderWith(async (url) =>
      url.startsWith('/api/doctors')
        ? new Response(JSON.stringify({ error: { message: 'Test failure 001' } }), { status: 500 })
        : new Response(JSON.stringify({ items: [] }), { status: 200 }));
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ doctors?$/)).toBeNull();
  });
});
