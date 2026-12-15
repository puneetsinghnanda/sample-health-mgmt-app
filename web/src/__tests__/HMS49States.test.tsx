import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentSummary, Page, PatientListItem } from '../api/types';
import { AppointmentsPage } from '../pages/AppointmentsPage';
import { DoctorDetailPage } from '../pages/DoctorDetailPage';
import { DoctorsPage } from '../pages/DoctorsPage';
import { PatientFormPage } from '../pages/PatientFormPage';
import { PatientsPage } from '../pages/PatientsPage';

const never = () => new Promise<Response>(() => undefined);

function renderAt(path: string, route: string, element: ReactElement, fetchMock: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path={route} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The skeleton shows rows, and "Loading…" is only in a screen-reader-only polite live region. */
function expectSkeleton(container: HTMLElement) {
  expect(container.querySelectorAll('.skeleton-row').length).toBeGreaterThan(0);
  const text = screen.getByText('Loading…');
  expect(text.classList.contains('sr-only')).toBe(true);
  expect(text.getAttribute('role')).toBe('status');
  expect(text.closest('[aria-busy="true"]')).toBeNull();
  expect(container.querySelector('p.muted')?.textContent ?? '').not.toContain('Loading…');
}

describe('Loading states (HMS-49)', () => {
  it.each([
    ['/appointments', <AppointmentsPage key="a" />],
    ['/doctors', <DoctorsPage key="d" />],
    ['/patients', <PatientsPage key="p" />],
  ] as const)('HMS-49 REQ-13 (AC-16): %s shows skeleton rows while its list loads', (path, element) => {
    const { container } = renderAt(path, path, element, never);
    expectSkeleton(container);
  });

  it('HMS-49 REQ-14 (AC-17): the doctor page shows a skeleton block while it loads', () => {
    const { container } = renderAt('/doctors/1', '/doctors/:id', <DoctorDetailPage />, never);
    expectSkeleton(container);
  });

  it('HMS-49 REQ-14 (AC-17): the patient edit form shows a skeleton block while it loads', () => {
    const { container } = renderAt('/patients/2/edit', '/patients/:id/edit', <PatientFormPage />, never);
    expectSkeleton(container);
  });
});

describe('Empty lists and counts (HMS-49)', () => {
  it('HMS-49 REQ-15 (AC-18): a search with no patients shows one line and no skeleton row remains', async () => {
    const empty: Page<PatientListItem> = { items: [], page: 1, page_size: 20, total: 0 };
    const { container } = renderAt('/patients?q=zzz', '/patients', <PatientsPage />, async () => new Response(JSON.stringify(empty), { status: 200 }));
    expect(await screen.findByText('No patients match.')).toBeTruthy();
    expect(screen.getByText('0 patients')).toBeTruthy();
    expect(container.querySelectorAll('.skeleton-row')).toHaveLength(0);
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('HMS-49 REQ-16, REQ-17 (AC-19): the appointments list writes "1,477 appointments"', async () => {
    const page: Page<AppointmentSummary> = { items: [], page: 1, page_size: 20, total: 1477 };
    renderAt('/appointments', '/appointments', <AppointmentsPage />, async () => new Response(JSON.stringify(page), { status: 200 }));
    expect(await screen.findByText('1,477 appointments')).toBeTruthy();
    expect(screen.queryByText(/appointment\(s\)/)).toBeNull();
  });

  it('HMS-49 REQ-17 (AC-19): one appointment reads "1 appointment"', async () => {
    const page: Page<AppointmentSummary> = { items: [], page: 1, page_size: 20, total: 1 };
    renderAt('/appointments', '/appointments', <AppointmentsPage />, async () => new Response(JSON.stringify(page), { status: 200 }));
    expect(await screen.findByText('1 appointment')).toBeTruthy();
  });

  it('HMS-49 REQ-16 (AC-20): the patients list writes "1,47,700 patients", not "147,700 patients"', async () => {
    const page: Page<PatientListItem> = { items: [], page: 1, page_size: 20, total: 147700 };
    renderAt('/patients', '/patients', <PatientsPage />, async () => new Response(JSON.stringify(page), { status: 200 }));
    expect(await screen.findByText('1,47,700 patients')).toBeTruthy();
    expect(screen.queryByText('147,700 patients')).toBeNull();
  });
});
