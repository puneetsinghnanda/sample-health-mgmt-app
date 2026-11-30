import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { PatientDetail } from '../api/types';
import { SettingsProvider } from '../hooks/useSettings';
import { PatientDetailPage } from '../pages/PatientDetailPage';

const PATIENT: PatientDetail = {
  id: 1, code: 'P-000001', fullName: 'Test Patient 001', dateOfBirth: '1990-01-01', age: 36,
  gender: 'OTHER', phone: '+91 00000 00000', status: 'ACTIVE', registeredAt: '2026-10-01T04:30:00Z',
  email: 'user@example.com', address: 'Test Address 001',
  emergencyContact: { name: 'Test Contact 001', phone: '+91 00000 00001' },
  medicalHistory: { bloodGroup: 'O+', allergies: ['Test Allergy 001'], chronicConditions: [], currentMedications: [], notes: null },
  appointments: [],
};

const APPOINTMENT: PatientDetail['appointments'][number] = {
  id: 7, code: 'A-000007',
  doctor: { id: 1, code: 'D-0001', fullName: 'Test Doctor 001' },
  patient: { id: 1, code: 'P-000001', fullName: 'Test Patient 001' },
  startsAt: '2026-10-28T04:30:00Z', endsAt: '2026-10-28T04:45:00Z', status: 'SCHEDULED',
};

function renderPage(patient: PatientDetail, wrap: (node: ReactNode) => ReactNode = (node) => node) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(patient), { status: 200 })));
  render(
    <MemoryRouter initialEntries={[`/patients/${patient.id}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      {wrap(
        <Routes>
          <Route path="/patients/:id" element={<PatientDetailPage />} />
          <Route path="/patients" element={<p>Test Patient List 001</p>} />
        </Routes>,
      )}
    </MemoryRouter>,
  );
}

async function registeredOn(): Promise<HTMLElement> {
  const term = await screen.findByText('Registered on');
  expect(term.tagName).toBe('DT');
  return term.nextElementSibling as HTMLElement;
}

async function detailTerms(): Promise<string[]> {
  const dl = (await screen.findByText('Date of birth')).closest('dl')!;
  return Array.from(dl.querySelectorAll('dt')).map((dt) => dt.textContent ?? '');
}

describe('PatientDetailPage Registered on (HMS-41)', () => {
  it('HMS-41 REQ-1/REQ-2/REQ-6 (S-1 AC1): shows "Registered on" right after Date of birth in the app format', async () => {
    renderPage(PATIENT);
    expect((await registeredOn()).textContent).toBe('01 Oct 2026, 10:00');
    const terms = await detailTerms();
    expect(terms.indexOf('Registered on')).toBe(terms.indexOf('Date of birth') + 1);
  });

  it('HMS-41 REQ-5/REQ-7 (S-1 AC2): just after hospital midnight shows the hospital day, not the UTC day', async () => {
    // 2026-10-01T20:00Z is 01:30 on 2 Oct in Asia/Kolkata (UTC+05:30), the settings default zone.
    renderPage({ ...PATIENT, registeredAt: '2026-10-01T20:00:00Z' });
    const text = (await registeredOn()).textContent;
    expect(text).toBe('02 Oct 2026, 01:30');
    expect(text).not.toBe('01 Oct 2026, 20:00');
  });

  it('HMS-41 REQ-7 (S-1 AC3): just before hospital midnight stays on the same hospital day', async () => {
    // 2026-10-01T18:00Z is 23:30 on 1 Oct in Asia/Kolkata (UTC+05:30).
    renderPage({ ...PATIENT, registeredAt: '2026-10-01T18:00:00Z' });
    expect((await registeredOn()).textContent).toBe('01 Oct 2026, 23:30');
  });

  it('HMS-41 REQ-3 (S-1 AC4): an Inactive patient also shows the row', async () => {
    renderPage({ ...PATIENT, status: 'INACTIVE' });
    expect((await registeredOn()).textContent).toBe('01 Oct 2026, 10:00');
    const terms = await detailTerms();
    expect(terms.indexOf('Registered on')).toBe(terms.indexOf('Date of birth') + 1);
  });

  it('HMS-41 REQ-5 edge: the value follows the hospital time zone from settings, not a fixed zone', async () => {
    renderPage(PATIENT, (node) => (
      <SettingsProvider value={{ timeZone: 'UTC', currency: 'INR', pageSize: 20 }}>{node}</SettingsProvider>
    ));
    expect((await registeredOn()).textContent).toBe('01 Oct 2026, 04:30');
  });

  it('HMS-41 REQ-11 (S-2 AC4): with appointments, the other rows and sections are unchanged and Delete is hidden', async () => {
    renderPage({ ...PATIENT, appointments: [APPOINTMENT] });
    expect(await detailTerms()).toEqual(['Date of birth', 'Registered on', 'Gender', 'Phone', 'Email', 'Address', 'Emergency contact']);
    expect(screen.getByRole('heading', { name: 'Medical history' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Appointments' })).toBeTruthy();
    expect(screen.getByText('A-000007')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('HMS-41 REQ-11 (S-2 AC5): without appointments, Book appointment, Edit and Delete are still shown', async () => {
    renderPage(PATIENT);
    await registeredOn();
    expect(screen.getByRole('link', { name: 'Book appointment' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('HMS-41 REQ-11 (S-2 AC5): Delete still removes the patient and returns to the patient list', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: { method?: string }) =>
      init?.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify(PATIENT), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('confirm', vi.fn(() => true));
    render(
      <MemoryRouter initialEntries={['/patients/1']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/patients/:id" element={<PatientDetailPage />} />
          <Route path="/patients" element={<p>Test Patient List 001</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await registeredOn();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Test Patient List 001')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/patients/1', expect.objectContaining({ method: 'DELETE' }));
  });

  it('HMS-41 REQ-11 error: a failed patient request shows the error and no "Registered on" row', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Test failure 001' } }), { status: 404 })));
    render(
      <MemoryRouter initialEntries={['/patients/999']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/patients/:id" element={<PatientDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText('Registered on')).toBeNull();
    expect(screen.queryByText('Date of birth')).toBeNull();
  });
});
