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

function pageOf(total: number, rows: number, page = 1): Page<DoctorListRow> {
  const items = Array.from({ length: rows }, (_, i) => ({
    ...BASE, id: i + 1, code: `D-${1000 + i}`, fullName: `Test Doctor ${100 + i}`, today_count: 0,
  }));
  return { items, page, page_size: 20, total };
}

function renderWith(answer: (url: string) => Page<DoctorListRow>, entry = '/doctors') {
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.startsWith('/api/doctors') ? answer(url) : { items: [] }), { status: 200 })));
  render(
    <MemoryRouter initialEntries={[entry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <DoctorsPage />
    </MemoryRouter>,
  );
}

describe('DoctorsPage match count (HMS-43)', () => {
  it('HMS-43 REQ-1, REQ-5: page 2 shows the total of all pages above the table, with pagination', async () => {
    renderWith(() => pageOf(25, 5, 2), '/doctors?page=2');
    const count = await screen.findByText('25 doctors');
    expect(count.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('5 doctors')).toBeNull();
    expect(screen.getByRole('navigation')).toBeTruthy();
  });

  it('HMS-43 REQ-2: one match reads "1 doctor"', async () => {
    renderWith(() => pageOf(1, 1));
    expect(await screen.findByText('1 doctor')).toBeTruthy();
  });

  it('HMS-43 REQ-2: no match reads "0 doctors" and keeps the empty message', async () => {
    renderWith(() => pageOf(0, 0));
    expect(await screen.findByText('0 doctors')).toBeTruthy();
    expect(screen.getByText('No doctors match.')).toBeTruthy();
  });

  it('HMS-43 REQ-3: a changed filter shows the new total', async () => {
    renderWith((url) => (url.includes('status=INACTIVE') ? pageOf(1, 1) : pageOf(25, 20)));
    await screen.findByText('25 doctors');
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'INACTIVE' } });
    expect(await screen.findByText('1 doctor')).toBeTruthy();
    expect(screen.queryByText('25 doctors')).toBeNull();
  });

  it('HMS-43 REQ-4: the count is a muted, politely announced paragraph', async () => {
    renderWith(() => pageOf(2, 2));
    const count = await screen.findByText('2 doctors');
    expect(count.tagName).toBe('P');
    expect(count.className).toBe('muted');
    expect(count.getAttribute('aria-live')).toBe('polite');
  });
});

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
