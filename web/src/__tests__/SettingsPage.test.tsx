import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DoctorListRow, Page, RefEntry } from '../api/types';
import { DoctorsPage } from '../pages/DoctorsPage';
import { SettingsPage } from '../pages/SettingsPage';

const DEPARTMENTS: RefEntry[] = [
  { id: 7, name: 'Test Department 001', status: 'ACTIVE', doctorCount: 3 },
  { id: 8, name: 'Test Department 002', status: 'INACTIVE', doctorCount: 3 },
  { id: 9, name: 'Test Department 003', status: 'ACTIVE', doctorCount: 0 },
  { id: 10, name: 'Test Department 004', status: 'INACTIVE', doctorCount: 0 },
  { id: 11, name: 'Test Department 005', status: 'ACTIVE', doctorCount: 1 },
  { id: 13, name: 'Test Department 006', status: 'ACTIVE', doctorCount: 25 },
];

const SPECIALIZATIONS: RefEntry[] = [
  { id: 4, name: 'Test Specialization 001', status: 'ACTIVE', doctorCount: 3 },
  { id: 5, name: 'Test Specialization 002', status: 'ACTIVE', doctorCount: 1 },
  { id: 6, name: 'Test Specialization 003', status: 'INACTIVE', doctorCount: 3 },
  { id: 12, name: 'Test Specialization 004', status: 'ACTIVE', doctorCount: 0 },
];

const BASE = {
  specialization: { id: 4, name: 'Test Specialization 001', status: 'ACTIVE' as const },
  department: { id: 7, name: 'Test Department 001', status: 'ACTIVE' as const },
  phone: '+91 00000 00000', email: null, feePaise: 50000, slotMinutes: 15, today_count: 0,
};

function doctor(n: number, status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'): DoctorListRow {
  const id = String(n).padStart(3, '0');
  return { ...BASE, id: n, code: `D-0${id}`, fullName: `Test Doctor ${id}`, status };
}

/** Three doctors, one Inactive, as the API answers a filtered list. */
function threeDoctors(): Page<DoctorListRow> {
  return { items: [doctor(1), doctor(2), doctor(3, 'INACTIVE')], page: 1, page_size: 20, total: 3 };
}

/** 25 doctors over two pages of 20. */
function twentyFiveDoctors(params: URLSearchParams): Page<DoctorListRow> {
  const page = Number(params.get('page') ?? '1');
  const first = (page - 1) * 20 + 1;
  const last = Math.min(page * 20, 25);
  const items = Array.from({ length: last - first + 1 }, (_, i) => doctor(first + i));
  return { items, page, page_size: 20, total: 25 };
}

interface Options {
  path?: string;
  doctors?: (params: URLSearchParams) => Page<DoctorListRow>;
  failDepartments?: boolean;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function renderApp({ path = '/settings', doctors = threeDoctors, failDepartments = false }: Options = {}) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith('/api/departments')) {
      return failDepartments
        ? json({ error: { code: 'INTERNAL', message: 'Test failure' } }, 500)
        : json({ items: DEPARTMENTS });
    }
    if (url.startsWith('/api/specializations')) return json({ items: SPECIALIZATIONS });
    if (url.startsWith('/api/doctors')) return json(doctors(new URLSearchParams(url.split('?')[1] ?? '')));
    return json({ items: [] });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/doctors" element={<DoctorsPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return fetchMock;
}

function list(title: 'Departments' | 'Specializations'): HTMLElement {
  return screen.getByRole('heading', { name: title, level: 2 }).parentElement!;
}

async function row(title: 'Departments' | 'Specializations', name: string): Promise<HTMLElement[]> {
  await screen.findByText(name);
  const tr = within(list(title)).getByText(name).closest('tr')!;
  return within(tr).getAllByRole('cell');
}

function doctorParams(fetchMock: ReturnType<typeof renderApp>): URLSearchParams {
  const calls = fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/doctors'));
  return new URLSearchParams(calls[calls.length - 1]!.split('?')[1] ?? '');
}

function select(name: string): HTMLSelectElement {
  return screen.getByRole('combobox', { name }) as HTMLSelectElement;
}

describe('SettingsPage Doctors count links (HMS-29)', () => {
  it('HMS-29 REQ-1: a department count above 0 links to the doctor list filtered by departmentId', async () => {
    renderApp();
    const link = within((await row('Departments', 'Test Department 001'))[1]!).getByRole('link');
    expect(link.textContent).toBe('3');
    expect(link.getAttribute('href')).toBe('/doctors?departmentId=7');
  });

  it('HMS-29 REQ-2: a specialization count above 0 links to the doctor list filtered by specializationId', async () => {
    renderApp();
    const link = within((await row('Specializations', 'Test Specialization 001'))[1]!).getByRole('link');
    expect(link.textContent).toBe('3');
    expect(link.getAttribute('href')).toBe('/doctors?specializationId=4');
  });

  it('HMS-29 REQ-3 edge: a count link sets only its own filter, never status or the other kind', async () => {
    renderApp();
    await row('Departments', 'Test Department 001');
    await row('Specializations', 'Test Specialization 001');
    const links = [...within(list('Departments')).getAllByRole('link'), ...within(list('Specializations')).getAllByRole('link')];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const params = new URLSearchParams(link.getAttribute('href')!.split('?')[1]);
      expect([...params.keys()]).toHaveLength(1);
      expect(params.has('status')).toBe(false);
    }
    for (const link of within(list('Departments')).getAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^\/doctors\?departmentId=\d+$/);
    }
    for (const link of within(list('Specializations')).getAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^\/doctors\?specializationId=\d+$/);
    }
  });

  it('HMS-29 REQ-6: an Inactive entry links the same way as an Active one', async () => {
    renderApp();
    const dept = within((await row('Departments', 'Test Department 002'))[1]!).getByRole('link');
    expect(dept.textContent).toBe('3');
    expect(dept.getAttribute('href')).toBe('/doctors?departmentId=8');
    const spec = within((await row('Specializations', 'Test Specialization 003'))[1]!).getByRole('link');
    expect(spec.textContent).toBe('3');
    expect(spec.getAttribute('href')).toBe('/doctors?specializationId=6');
  });

  it('HMS-29 REQ-5 edge: a count of 0 shows 0 as plain text, not a link, for Active and Inactive entries', async () => {
    renderApp();
    for (const [title, name] of [
      ['Departments', 'Test Department 003'],
      ['Departments', 'Test Department 004'],
      ['Specializations', 'Test Specialization 004'],
    ] as const) {
      const doctors = (await row(title, name))[1]!;
      expect(doctors.textContent).toBe('0');
      expect(within(doctors).queryByRole('link')).toBeNull();
    }
  });

  it('HMS-29 REQ-7: the link is named "<count> doctors in <name>" for departments and specializations', async () => {
    renderApp();
    const dept = await screen.findByRole('link', { name: '3 doctors in Test Department 001' });
    expect(dept.getAttribute('href')).toBe('/doctors?departmentId=7');
    const spec = await screen.findByRole('link', { name: '3 doctors in Test Specialization 001' });
    expect(spec.getAttribute('href')).toBe('/doctors?specializationId=4');
  });

  it('HMS-29 REQ-7 edge: a count of 1 uses "doctor" singular', async () => {
    renderApp();
    const spec = await screen.findByRole('link', { name: '1 doctor in Test Specialization 002' });
    expect(spec.textContent).toBe('1');
    expect((await screen.findByRole('link', { name: '1 doctor in Test Department 005' })).textContent).toBe('1');
    expect(screen.queryByRole('link', { name: /^1 doctors in/ })).toBeNull();
  });

  it('HMS-29 REQ-8: name, status and actions stay as before; only the Doctors number is a link', async () => {
    renderApp();
    await screen.findByText('Test Department 001');
    for (const title of ['Departments', 'Specializations'] as const) {
      const headers = within(list(title)).getAllByRole('columnheader').map((h) => h.textContent);
      expect(headers).toEqual(['Name', 'Doctors', 'Status', 'Actions']);
    }
    const cases = [
      ['Departments', 'Test Department 001', 'Active', ['Rename', 'Deactivate']],
      ['Departments', 'Test Department 003', 'Active', ['Rename', 'Deactivate', 'Delete']],
      ['Departments', 'Test Department 004', 'Inactive', ['Rename', 'Activate', 'Delete']],
      ['Specializations', 'Test Specialization 001', 'Active', ['Rename', 'Deactivate']],
      ['Specializations', 'Test Specialization 004', 'Active', ['Rename', 'Deactivate', 'Delete']],
    ] as const;
    for (const [title, name, status, actions] of cases) {
      const cells = await row(title, name);
      expect(cells[0]!.textContent).toBe(name);
      expect(within(cells[0]!).queryByRole('link')).toBeNull();
      expect(cells[2]!.textContent).toBe(status);
      expect(within(cells[2]!).queryByRole('link')).toBeNull();
      expect(within(cells[3]!).getAllByRole('button').map((b) => b.textContent)).toEqual([...actions]);
      expect(within(cells[3]!).queryByRole('link')).toBeNull();
    }
  });

  it('HMS-29 REQ-5 error: a failed list request renders no count link for that list', async () => {
    renderApp({ failDepartments: true });
    await screen.findByRole('link', { name: '3 doctors in Test Specialization 001' });
    expect(within(list('Departments')).queryAllByRole('link')).toHaveLength(0);
    expect(within(list('Departments')).queryAllByRole('row')).toHaveLength(1);
  });
});

describe('SettingsPage Doctors count opens the doctor list (HMS-29)', () => {
  it('HMS-29 REQ-1, REQ-3: a department count opens the list filtered to it, with Any status and the Inactive doctor listed', async () => {
    const fetchMock = renderApp();
    fireEvent.click(await screen.findByRole('link', { name: '3 doctors in Test Department 001' }));
    await screen.findByRole('heading', { name: 'Doctors', level: 1 });
    await waitFor(() => expect(select('Department').value).toBe('7'));
    expect(select('Specialization').value).toBe('');
    expect(select('Status').value).toBe('');
    expect(select('Status').selectedOptions[0]!.textContent).toBe('Any status');
    await screen.findByText('Test Doctor 003');
    const params = doctorParams(fetchMock);
    expect(params.get('departmentId')).toBe('7');
    expect(params.has('specializationId')).toBe(false);
    expect(params.has('status')).toBe(false);
    expect(screen.getAllByRole('link', { name: /^Test Doctor/ })).toHaveLength(3);
    const inactive = screen.getByText('Test Doctor 003').closest('tr')!;
    expect(within(inactive).getByText('Inactive')).toBeTruthy();
  });

  it('HMS-29 REQ-2, REQ-3: a specialization count opens the list filtered to it, with Any status', async () => {
    const fetchMock = renderApp();
    fireEvent.click(await screen.findByRole('link', { name: '3 doctors in Test Specialization 001' }));
    await screen.findByRole('heading', { name: 'Doctors', level: 1 });
    await waitFor(() => expect(select('Specialization').value).toBe('4'));
    expect(select('Department').value).toBe('');
    expect(select('Status').selectedOptions[0]!.textContent).toBe('Any status');
    await screen.findByText('Test Doctor 003');
    const params = doctorParams(fetchMock);
    expect(params.get('specializationId')).toBe('4');
    expect(params.has('departmentId')).toBe(false);
    expect(params.has('status')).toBe(false);
  });

  it('HMS-29 REQ-6: an Inactive department count opens the list filtered to it the same way', async () => {
    const fetchMock = renderApp();
    fireEvent.click(await screen.findByRole('link', { name: '3 doctors in Test Department 002' }));
    await waitFor(() => expect(select('Department').value).toBe('8'));
    expect(select('Status').selectedOptions[0]!.textContent).toBe('Any status');
    await screen.findByText('Test Doctor 003');
    expect(doctorParams(fetchMock).get('departmentId')).toBe('8');
    expect(doctorParams(fetchMock).has('status')).toBe(false);
  });

  it('HMS-29 REQ-4 edge: a count over one page reaches page 2 through the existing paging, keeping the filter', async () => {
    const fetchMock = renderApp({ doctors: twentyFiveDoctors });
    fireEvent.click(await screen.findByRole('link', { name: '25 doctors in Test Department 006' }));
    await screen.findByText('Test Doctor 001');
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /^Test Doctor/ })).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Test Doctor 021');
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /^Test Doctor/ })).toHaveLength(5);
    const params = doctorParams(fetchMock);
    expect(params.get('page')).toBe('2');
    expect(params.get('departmentId')).toBe('13');
    expect(params.has('status')).toBe(false);
  });

  it('HMS-29 REQ-9: after a department count, changing the department filter updates the list as before', async () => {
    const fetchMock = renderApp();
    fireEvent.click(await screen.findByRole('link', { name: '3 doctors in Test Department 001' }));
    await waitFor(() => expect(select('Department').value).toBe('7'));
    fireEvent.change(select('Department'), { target: { value: '9' } });
    await waitFor(() => expect(doctorParams(fetchMock).get('departmentId')).toBe('9'));
    expect(select('Department').value).toBe('9');
    expect(doctorParams(fetchMock).has('specializationId')).toBe(false);
  });

  it('HMS-29 REQ-9: after a specialization count, changing or adding filters updates the list as before', async () => {
    const fetchMock = renderApp();
    fireEvent.click(await screen.findByRole('link', { name: '3 doctors in Test Specialization 001' }));
    await waitFor(() => expect(select('Specialization').value).toBe('4'));
    fireEvent.change(select('Specialization'), { target: { value: '5' } });
    await waitFor(() => expect(doctorParams(fetchMock).get('specializationId')).toBe('5'));
    fireEvent.change(select('Department'), { target: { value: '7' } });
    await waitFor(() => expect(doctorParams(fetchMock).get('departmentId')).toBe('7'));
    expect(doctorParams(fetchMock).get('specializationId')).toBe('5');
  });

  it('HMS-29 REQ-9 edge: the doctor list opened directly has no filter set', async () => {
    const fetchMock = renderApp({ path: '/doctors' });
    await screen.findByText('Test Doctor 001');
    expect(select('Department').value).toBe('');
    expect(select('Specialization').value).toBe('');
    expect(select('Status').selectedOptions[0]!.textContent).toBe('Any status');
    const params = doctorParams(fetchMock);
    expect(params.has('departmentId')).toBe(false);
    expect(params.has('specializationId')).toBe(false);
    expect(params.has('status')).toBe(false);
  });
});
