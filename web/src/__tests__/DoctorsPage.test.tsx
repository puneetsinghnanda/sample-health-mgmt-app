import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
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
  const COUNT = /^\d+ doctors?$/;
  const DEPARTMENTS = [
    { id: 1, name: 'Test Department 001', status: 'ACTIVE' as const },
    { id: 2, name: 'Test Department 002', status: 'ACTIVE' as const },
  ];
  // No doctor has the second specialization.
  const SPECIALIZATIONS = [
    { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' as const },
    { id: 2, name: 'Test Specialization 002', status: 'ACTIVE' as const },
  ];
  // 25 doctors: the 1st to the 12th are "Alpha", the 12th to the 25th are in department 2, the 25th is Inactive.
  const DOCTORS: DoctorListRow[] = Array.from({ length: 25 }, (_, i) => {
    const n = i + 1;
    const nnn = String(n).padStart(3, '0');
    return {
      ...BASE,
      id: n,
      code: `D-0${nnn}`,
      fullName: `Test ${n <= 12 ? 'Alpha' : 'Beta'} Doctor ${nnn}`,
      department: DEPARTMENTS[n >= 12 ? 1 : 0]!,
      specialization: SPECIALIZATIONS[0]!,
      status: n === 25 ? ('INACTIVE' as const) : ('ACTIVE' as const),
      today_count: 0,
    };
  });

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const failure = () => json({ error: { message: 'Test failure 001' } }, 500);

  /** Answers like the API: filters, then cuts one page and reports the total of all matches. */
  function doctorsPage(url: URL): Page<DoctorListRow> {
    const p = url.searchParams;
    const matches = DOCTORS.filter((d) =>
      d.fullName.includes(p.get('q') ?? '') &&
      (!p.get('departmentId') || d.department.id === Number(p.get('departmentId'))) &&
      (!p.get('specializationId') || d.specialization.id === Number(p.get('specializationId'))) &&
      (!p.get('status') || d.status === p.get('status')));
    const page = Number(p.get('page') ?? '1');
    return { items: matches.slice((page - 1) * 20, page * 20), page, page_size: 20, total: matches.length };
  }

  /** `override` may answer a doctor list request itself (a failure or a response that is still pending). */
  function stubApi(override?: (url: URL) => Promise<Response> | undefined) {
    const fetchMock = vi.fn(async (raw: string) => {
      const url = new URL(raw, 'http://localhost');
      if (url.pathname === '/api/departments') return json({ items: DEPARTMENTS });
      if (url.pathname === '/api/specializations') return json({ items: SPECIALIZATIONS });
      if (url.pathname === '/api/patients') return json({ items: [], page: 1, page_size: 20, total: 25 });
      return (await override?.(url)) ?? json(doctorsPage(url));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  function show(page: ReactElement, at = '/doctors') {
    return render(
      <MemoryRouter initialEntries={[at]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        {page}
      </MemoryRouter>,
    );
  }

  const search = (text: string) =>
    fireEvent.change(screen.getByLabelText('Search by name or code'), { target: { value: text } });

  async function choose(label: string, option: string) {
    const select = screen.getByLabelText(label);
    const entry = await within(select).findByRole<HTMLOptionElement>('option', { name: option });
    fireEvent.change(select, { target: { value: entry.value } });
  }

  async function expectCount(text: string) {
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getAllByText(COUNT).map((e) => e.textContent)).toEqual([text]);
  }

  it('REQ-1, REQ-3: the first page of 25 doctors shows "25 doctors" directly above the table', async () => {
    stubApi();
    show(<DoctorsPage />);
    const count = await screen.findByText('25 doctors');
    expect(count.nextElementSibling).toBe(screen.getByRole('table'));
    expect(screen.getAllByRole('row')).toHaveLength(21); // the header and the 20 doctors of this page
  });

  it('REQ-1: the second page still shows the total of all pages', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?page=2');
    await expectCount('25 doctors');
    expect(screen.getAllByRole('row')).toHaveLength(6); // the header and the 21st to the 25th doctor
  });

  it('REQ-2: one match reads "1 doctor"', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?q=Doctor+007');
    await expectCount('1 doctor');
  });

  it('REQ-3: no match reads "0 doctors"', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?q=Nobody');
    await expectCount('0 doctors');
  });

  it('REQ-1: an Inactive doctor is counted when the status filter is not set', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?page=2');
    await expectCount('25 doctors');
    expect(screen.getByText('Test Beta Doctor 025')).toBeTruthy(); // the Inactive one
  });

  it('REQ-4: a search typed on the second page changes the count', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?page=2');
    await expectCount('25 doctors');
    search('Doctor 007');
    await expectCount('1 doctor');
  });

  it('REQ-1, REQ-4: a department chosen on top of a search counts only the doctors that meet both', async () => {
    stubApi();
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    search('Alpha');
    await expectCount('12 doctors');
    await choose('Department', 'Test Department 002');
    await expectCount('1 doctor');
  });

  it('REQ-4: a specialization that no doctor has changes the count to "0 doctors"', async () => {
    stubApi();
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    await choose('Specialization', 'Test Specialization 002');
    await expectCount('0 doctors');
  });

  it('REQ-4: the status filter counts the Active doctors, then the Inactive one', async () => {
    stubApi();
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    await choose('Status', 'Active');
    await expectCount('24 doctors');
    await choose('Status', 'Inactive');
    await expectCount('1 doctor');
  });

  it('REQ-4: clearing the search brings the full count back', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?q=Doctor+007');
    await expectCount('1 doctor');
    search('');
    await expectCount('25 doctors');
  });

  it.each([
    ['search', 'q', () => search('Doctor 007')],
    ['filter', 'status', () => choose('Status', 'Inactive')],
  ])('REQ-11: the previous count stays while a %s change loads, then the new total replaces it', async (_kind, param, change) => {
    let answer: () => void = () => undefined;
    const fetchMock = stubApi((url) =>
      url.searchParams.get(param)
        ? new Promise<Response>((resolve) => { answer = () => resolve(json(doctorsPage(url))); })
        : undefined);
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    await change();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes(`${param}=`))).toBe(true));
    await expectCount('25 doctors');
    answer();
    await expectCount('1 doctor');
  });

  it('REQ-10: a failed first request shows the error and no count', async () => {
    stubApi(async () => failure());
    show(<DoctorsPage />);
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(COUNT)).toBeNull();
  });

  it('REQ-10: a failed request after a filter change shows the error and removes the count', async () => {
    stubApi((url) => (url.searchParams.get('status') ? Promise.resolve(failure()) : undefined));
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    await choose('Status', 'Inactive');
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(COUNT)).toBeNull();
  });

  it('REQ-1, REQ-7: the first load shows the loading message and no count', async () => {
    stubApi(() => new Promise<Response>(() => undefined));
    show(<DoctorsPage />);
    expect(await screen.findByText('Loading…')).toBeTruthy();
    expect(screen.queryByText(COUNT)).toBeNull();
  });

  it('REQ-5, REQ-6: the count has the style and announcement setting of the patient list count', async () => {
    stubApi();
    const patients = show(<PatientsPage />, '/patients');
    const reference = await screen.findByText('25 patients');
    const style = [reference.tagName, reference.className, reference.getAttribute('style')];
    const announcement = ['aria-live', 'role', 'aria-atomic'].map((a) => reference.getAttribute(a));
    expect(announcement[0]).toBe('polite');
    patients.unmount();
    show(<DoctorsPage />);
    const count = await screen.findByText('25 doctors');
    expect([count.tagName, count.className, count.getAttribute('style')]).toEqual(style);
    expect(['aria-live', 'role', 'aria-atomic'].map((a) => count.getAttribute(a))).toEqual(announcement);
  });

  it('REQ-6: a new total changes the text inside the same live region, so it is announced', async () => {
    stubApi();
    show(<DoctorsPage />);
    const region = await screen.findByText('25 doctors');
    search('Doctor 007');
    expect(await screen.findByText('1 doctor')).toBe(region);
  });

  it('REQ-7: search, filters, columns, rows and page controls are unchanged when doctors match', async () => {
    stubApi();
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    for (const label of ['Search by name or code', 'Department', 'Specialization', 'Status']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent))
      .toEqual(['Code', 'Name', 'Specialization', 'Department', 'Fee', 'Status', 'Today']);
    const names = screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1]!.textContent);
    expect(names).toEqual(DOCTORS.slice(0, 20).map((d) => d.fullName));
    expect(screen.queryByText('No doctors match.')).toBeNull();
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 of 2')).toBeTruthy();
  });

  it('REQ-7: the empty-list message and page controls are unchanged when no doctor matches', async () => {
    stubApi();
    show(<DoctorsPage />, '/doctors?q=Nobody');
    await expectCount('0 doctors');
    expect(screen.getByText('No doctors match.')).toBeTruthy();
    expect(screen.getByText('Page 1 of 1')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Previous' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true);
  });

  it('REQ-8: the page sends one unchanged doctor list request and no other request for the count', async () => {
    const fetchMock = stubApi();
    show(<DoctorsPage />);
    await expectCount('25 doctors');
    const urls = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/doctors'));
    expect(urls).toEqual(['/api/doctors?page=1&with_today=true']);
  });
});
