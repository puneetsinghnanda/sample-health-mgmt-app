import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { RefEntry } from '../api/types';
import { SettingsPage } from '../pages/SettingsPage';

const DEPARTMENTS: RefEntry[] = [
  { id: 7, name: 'Cardiology', status: 'ACTIVE', doctorCount: 3 },
  { id: 8, name: 'Test Department 002', status: 'INACTIVE', doctorCount: 3 },
  { id: 9, name: 'Test Department 003', status: 'ACTIVE', doctorCount: 1 },
  { id: 10, name: 'Test Department 004', status: 'ACTIVE', doctorCount: 0 },
  { id: 11, name: 'Test Department 005', status: 'INACTIVE', doctorCount: 0 },
];

const SPECIALIZATIONS: RefEntry[] = [
  { id: 4, name: 'Test Specialization 001', status: 'ACTIVE', doctorCount: 3 },
  { id: 5, name: 'Test Specialization 002', status: 'INACTIVE', doctorCount: 3 },
  { id: 6, name: 'Test Specialization 003', status: 'ACTIVE', doctorCount: 0 },
];

/** Shows where a count link led, standing in for the doctor list. */
function DoctorListProbe() {
  const location = useLocation();
  return <p data-testid="doctor-list">{location.pathname + location.search}</p>;
}

function renderPage() {
  const fetchMock = vi.fn(async (url: string) => {
    const items = url.startsWith('/api/departments') ? DEPARTMENTS : url.startsWith('/api/specializations') ? SPECIALIZATIONS : [];
    return new Response(JSON.stringify({ items }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter initialEntries={['/settings']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/doctors" element={<DoctorListProbe />} />
      </Routes>
    </MemoryRouter>,
  );
  return fetchMock;
}

async function row(name: string): Promise<HTMLElement> {
  return (await screen.findByText(name)).closest('tr')!;
}

async function doctorsCell(name: string): Promise<HTMLElement> {
  return within(await row(name)).getAllByRole('cell')[1]!;
}

describe('SettingsPage Doctors count link (HMS-29)', () => {
  it('HMS-29 REQ-1, REQ-3: a department count links to the doctor list filtered to that department, with no status filter', async () => {
    renderPage();
    const link = within(await doctorsCell('Cardiology')).getByRole('link');
    expect(link.textContent).toBe('3');
    expect(link.getAttribute('href')).toBe('/doctors?departmentId=7');
    expect(link.getAttribute('href')).not.toContain('status');
  });

  it('HMS-29 REQ-2, REQ-3: a specialization count links to the doctor list filtered to that specialization, not a department', async () => {
    renderPage();
    const link = within(await doctorsCell('Test Specialization 001')).getByRole('link');
    expect(link.textContent).toBe('3');
    expect(link.getAttribute('href')).toBe('/doctors?specializationId=4');
    expect(link.getAttribute('href')).not.toContain('departmentId');
    expect(link.getAttribute('href')).not.toContain('status');
  });

  it('HMS-29 REQ-6: Inactive entries link the same way as Active ones', async () => {
    renderPage();
    const dept = within(await doctorsCell('Test Department 002')).getByRole('link');
    expect(dept.getAttribute('href')).toBe('/doctors?departmentId=8');
    const spec = within(await doctorsCell('Test Specialization 002')).getByRole('link');
    expect(spec.getAttribute('href')).toBe('/doctors?specializationId=5');
  });

  it('HMS-29 REQ-5: a count of 0 is plain text, not a link, for departments, specializations and Inactive entries', async () => {
    renderPage();
    for (const name of ['Test Department 004', 'Test Department 005', 'Test Specialization 003']) {
      const cell = await doctorsCell(name);
      expect(cell.textContent).toBe('0');
      expect(within(cell).queryByRole('link')).toBeNull();
    }
  });

  it('HMS-29 REQ-5: a count of 1, the first count above 0, is a link', async () => {
    renderPage();
    const link = within(await doctorsCell('Test Department 003')).getByRole('link');
    expect(link.textContent).toBe('1');
    expect(link.getAttribute('href')).toBe('/doctors?departmentId=9');
  });

  it('HMS-29 REQ-7: the link accessible name says what it opens', async () => {
    renderPage();
    await screen.findByText('Cardiology');
    expect(screen.getByRole('link', { name: '3 doctors in Cardiology' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '3 doctors in Test Specialization 001' })).toBeTruthy();
  });

  it('HMS-29 REQ-8: a count of 1 uses the singular in the accessible name', async () => {
    renderPage();
    const link = within(await doctorsCell('Test Department 003')).getByRole('link');
    expect(link.getAttribute('aria-label')).toBe('1 doctor in Test Department 003');
  });

  it('HMS-29 REQ-11: selecting the count opens the doctor list in the same tab', async () => {
    renderPage();
    const link = within(await doctorsCell('Cardiology')).getByRole('link');
    expect(link.getAttribute('target')).toBeNull();
    fireEvent.click(link);
    expect((await screen.findByTestId('doctor-list')).textContent).toBe('/doctors?departmentId=7');
  });

  it('HMS-29 REQ-9: the other cells and actions of a row are unchanged', async () => {
    renderPage();
    const used = within(await row('Cardiology'));
    expect(used.getAllByRole('cell')[0]!.textContent).toBe('Cardiology');
    expect(used.getByRole('button', { name: 'Rename' })).toBeTruthy();
    expect(used.getByRole('button', { name: 'Deactivate' })).toBeTruthy();
    expect(used.queryByRole('button', { name: 'Delete' })).toBeNull();

    const unused = within(await row('Test Specialization 003'));
    expect(unused.getByRole('button', { name: 'Rename' })).toBeTruthy();
    expect(unused.getByRole('button', { name: 'Deactivate' })).toBeTruthy();
    expect(unused.getByRole('button', { name: 'Delete' })).toBeTruthy();

    const inactive = within(await row('Test Department 002'));
    expect(inactive.getByRole('button', { name: 'Activate' })).toBeTruthy();
  });

  it('HMS-29 REQ-9: the column headers and Add forms are unchanged', async () => {
    renderPage();
    await screen.findByText('Cardiology');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Name', 'Doctors', 'Status', 'Actions', 'Name', 'Doctors', 'Status', 'Actions']);
    expect(screen.getByRole('textbox', { name: 'New department name' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'New specialization name' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Add' })).toHaveLength(2);
  });
});
