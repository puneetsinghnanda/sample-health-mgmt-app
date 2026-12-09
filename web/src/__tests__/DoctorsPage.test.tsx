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

describe('DoctorsPage match count (HMS-902)', () => {
  type Reply = Page<DoctorListRow> | { status: number; body: unknown };

  function renderWith(replies: Reply[], initialEntry = '/doctors') {
    let call = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!url.startsWith('/api/doctors')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      const reply = replies[Math.min(call, replies.length - 1)]!;
      call += 1;
      if ('status' in reply) return new Response(JSON.stringify(reply.body), { status: reply.status });
      return new Response(JSON.stringify(reply), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={[initialEntry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DoctorsPage />
      </MemoryRouter>,
    );
    return fetchMock;
  }

  const doctorCalls = (fetchMock: ReturnType<typeof renderWith>) =>
    fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));

  it('HMS-902 REQ-1, REQ-3: on page 2 shows the total of every match, not the rows on this page', async () => {
    renderWith([{ ...DATA, page: 2, total: 25 }], '/doctors?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(screen.queryByText('2 doctors')).toBeNull();
  });

  it('HMS-902 REQ-2: one match reads "1 doctor"', async () => {
    renderWith([{ ...DATA, items: [DATA.items[0]!], total: 1 }], '/doctors?q=D-0001');
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('1 doctors')).toBeNull();
  });

  it('HMS-902 REQ-3, REQ-7: no match shows "0 doctors" and keeps the empty message and pagination', async () => {
    renderWith([{ ...DATA, items: [], total: 0 }]);
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeTruthy();
  });

  it('HMS-902 REQ-4: the count follows a filter change and the page parameter is cleared', async () => {
    const fetchMock = renderWith([{ ...DATA, page: 2, total: 25 }, { ...DATA, items: [DATA.items[0]!], total: 1 }], '/doctors?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'INACTIVE' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    const calls = doctorCalls(fetchMock);
    const last = calls[calls.length - 1]!;
    expect(last).toContain('status=INACTIVE');
    expect(last).toContain('page=1');
  });

  it('HMS-902 REQ-5, REQ-6: the count is a muted polite live region between the filters and the table', async () => {
    renderWith([DATA]);
    const count = await screen.findByText('2 doctors');
    expect(count.tagName).toBe('P');
    expect(count.className).toBe('muted');
    expect(count.getAttribute('aria-live')).toBe('polite');
    const form = screen.getByRole('search');
    const table = screen.getByRole('table');
    expect(form.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(count.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('HMS-902 REQ-7, REQ-8: columns, Today links and pagination are unchanged and the page still asks for today counts', async () => {
    const fetchMock = renderWith([{ ...DATA, total: 45 }]);
    expect(await screen.findByText('45 doctors')).toBeTruthy();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    expect(within(await todayCell('Test Doctor 001')).getByRole('link').getAttribute('href')).toContain('doctorId=1');
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    expect(doctorCalls(fetchMock)[0]).toContain('with_today=true');
  });

  it('HMS-902 REQ-7: a failed list request shows the error and no count line', async () => {
    renderWith([{ status: 500, body: { error: { message: 'Test failure 001' } } }]);
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ doctors?$/)).toBeNull();
  });

  const rows = (from: number, to: number): DoctorListRow[] =>
    Array.from({ length: to - from + 1 }, (_, i) => {
      const n = String(from + i).padStart(3, '0');
      return { ...BASE, id: from + i, code: `D-0${n}`, fullName: `Test Doctor ${n}`, today_count: 0 };
    });

  it('HMS-902 REQ-1, REQ-3 edge: page 2 holding the 21st to the 25th doctor reads "25 doctors", not the 5 rows shown', async () => {
    const fetchMock = renderWith([{ items: rows(21, 25), page: 2, page_size: 20, total: 25 }], '/doctors?page=2');
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(6);
    expect(screen.getByText('Test Doctor 021')).toBeTruthy();
    expect(screen.getByText('Test Doctor 025')).toBeTruthy();
    expect(screen.queryByText('5 doctors')).toBeNull();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(doctorCalls(fetchMock)[0]).toContain('page=2');
  });

  it('HMS-902 REQ-3 edge: a search with no match reads "0 doctors", not "0 doctor"', async () => {
    const fetchMock = renderWith([{ items: [], page: 1, page_size: 20, total: 0 }], '/doctors?q=Test%20No%20Match');
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.queryByText('0 doctor')).toBeNull();
    expect(doctorCalls(fetchMock)[0]).toContain('q=Test+No+Match');
  });

  it('HMS-902 REQ-4, REQ-2: the count follows a search change from "25 doctors" to "1 doctor" and the page parameter is cleared', async () => {
    const fetchMock = renderWith(
      [{ items: rows(21, 25), page: 2, page_size: 20, total: 25 }, { ...DATA, items: [DATA.items[0]!], total: 1 }],
      '/doctors?page=2',
    );
    expect(await screen.findByText('25 doctors')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: 'D-0001' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
    const calls = doctorCalls(fetchMock);
    const last = calls[calls.length - 1]!;
    expect(last).toContain('q=D-0001');
    expect(last).toContain('page=1');
    expect(last).not.toContain('page=2');
  });
});
