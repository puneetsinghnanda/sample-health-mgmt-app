import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentDetail } from '../api/types';
import { AppointmentDetailPage } from '../pages/AppointmentDetailPage';

/** Started long ago, so Mark completed and Mark no-show are enabled. */
const PAST = { startsAt: '2026-10-19T03:30:00Z', endsAt: '2026-10-19T03:45:00Z' };
/** Far in the future, so the appointment has not started. */
const FUTURE = { startsAt: '2099-01-05T03:30:00Z', endsAt: '2099-01-05T03:45:00Z' };

const APPOINTMENT: AppointmentDetail = {
  id: 1, code: 'A-000001', status: 'SCHEDULED', ...PAST,
  doctor: {
    id: 1, code: 'D-0001', fullName: 'Test Doctor 001',
    specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' },
    department: { id: 1, name: 'Test Department 001', status: 'ACTIVE' },
    feePaise: 150000,
  },
  patient: { id: 1, code: 'P-000001', fullName: 'Test Patient 001' },
  reason: 'Test reason for visit',
  cancellationReason: null,
  history: [{ event: 'BOOKED', fromStartsAt: null, toStartsAt: PAST.startsAt, note: null, actor: 'staff', at: '2026-10-18T05:00:00Z' }],
};

function renderPage(appointment: AppointmentDetail) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(appointment), { status: 200 })));
  render(
    <MemoryRouter initialEntries={[`/appointments/${appointment.id}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/appointments/:id" element={<AppointmentDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function terms(): Promise<string[]> {
  await screen.findByText('Specialization', { selector: 'dt' });
  return Array.from(document.querySelectorAll('dl.details dt')).map((t) => t.textContent ?? '');
}

async function cell(term: string): Promise<string> {
  const dt = await screen.findByText(term, { selector: 'dt' });
  return dt.nextElementSibling?.textContent ?? '';
}

describe('AppointmentDetailPage doctor details (HMS-31)', () => {
  it('HMS-31 REQ-1/REQ-2/REQ-3 (S-1 AC1, AC2): Specialization, Department and Consultation fee come right below Doctor', async () => {
    renderPage(APPOINTMENT);
    expect(await terms()).toEqual(['When', 'Doctor', 'Specialization', 'Department', 'Consultation fee', 'Patient', 'Reason for visit']);
    expect(await cell('Specialization')).toBe('Test Specialization 001');
    expect(await cell('Department')).toBe('Test Department 001');
  });

  it('HMS-31 REQ-4 (S-1 AC3): the fee shows as on the doctors list, ₹1,500.00, not paise and not ungrouped', async () => {
    renderPage(APPOINTMENT);
    const fee = await cell('Consultation fee');
    expect(fee).toBe('₹1,500.00');
    expect(fee).not.toBe('₹1500.00');
    expect(fee).not.toContain('150000');
  });

  it('HMS-31 REQ-8 (S-1 AC4): the doctor name still links to the doctor page', async () => {
    renderPage(APPOINTMENT);
    const dt = await screen.findByText('Doctor', { selector: 'dt' });
    const link = within(dt.nextElementSibling as HTMLElement).getByRole('link');
    expect(link.textContent).toBe('Test Doctor 001');
    expect(link.getAttribute('href')).toBe('/doctors/1');
  });

  it('HMS-31 REQ-7 (S-3 AC1): an Inactive specialization is marked, the Active department is not', async () => {
    renderPage({ ...APPOINTMENT, doctor: { ...APPOINTMENT.doctor, specialization: { id: 1, name: 'Test Specialization 001', status: 'INACTIVE' } } });
    expect(await cell('Specialization')).toBe('Test Specialization 001 (Inactive)');
    expect(await cell('Department')).toBe('Test Department 001');
  });

  it('HMS-31 REQ-7 (S-3 AC2): an Inactive department is marked, the Active specialization is not', async () => {
    renderPage({ ...APPOINTMENT, doctor: { ...APPOINTMENT.doctor, department: { id: 1, name: 'Test Department 001', status: 'INACTIVE' } } });
    expect(await cell('Department')).toBe('Test Department 001 (Inactive)');
    expect(await cell('Specialization')).toBe('Test Specialization 001');
  });

  for (const status of ['COMPLETED', 'CANCELLED', 'NO_SHOW'] as const) {
    it(`HMS-31 REQ-5 (S-2 AC2, AC3, AC4): a ${status} appointment shows the doctor's details it is given`, async () => {
      renderPage({
        ...APPOINTMENT, status,
        cancellationReason: status === 'CANCELLED' ? 'Test cancellation' : null,
        doctor: {
          ...APPOINTMENT.doctor,
          specialization: { id: 2, name: 'Test Specialization 002', status: 'ACTIVE' },
          department: { id: 2, name: 'Test Department 002', status: 'ACTIVE' },
          feePaise: 80000,
        },
      });
      expect(await cell('Specialization')).toBe('Test Specialization 002');
      expect(await cell('Department')).toBe('Test Department 002');
      expect(await cell('Consultation fee')).toBe('₹800.00');
    });
  }

  it('HMS-31 REQ-9/REQ-10 (S-4 AC1, AC2): no doctor contact details or medical history appear', async () => {
    renderPage(APPOINTMENT);
    await terms();
    expect(screen.queryByText(/Phone|Email|Allergies|Blood group|Medications/i)).toBeNull();
  });

  it('HMS-31 REQ-11 (S-4 AC3): a started Scheduled appointment keeps all four actions enabled', async () => {
    renderPage(APPOINTMENT);
    await terms();
    for (const name of ['Reschedule', 'Cancel appointment', 'Mark completed', 'Mark no-show']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(false);
    }
  });

  it('HMS-31 REQ-11 edge (S-4 AC5): before the start, Mark completed and Mark no-show stay disabled with the hint', async () => {
    renderPage({ ...APPOINTMENT, ...FUTURE });
    await terms();
    expect((screen.getByRole('button', { name: 'Reschedule' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Cancel appointment' }) as HTMLButtonElement).disabled).toBe(false);
    for (const name of ['Mark completed', 'Mark no-show']) {
      const button = screen.getByRole('button', { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.title).toBe('Available once the start time has passed');
    }
  });

  it('HMS-31 REQ-12/REQ-13 (S-4 AC4): a Cancelled appointment keeps its reason, closed message and history, with no actions', async () => {
    renderPage({
      ...APPOINTMENT, status: 'CANCELLED', cancellationReason: 'Test cancellation',
      history: [
        ...APPOINTMENT.history,
        { event: 'CANCELLED', fromStartsAt: null, toStartsAt: null, note: 'Test cancellation', actor: 'staff', at: '2026-10-18T06:00:00Z' },
      ],
    });
    expect(await terms()).toEqual(['When', 'Doctor', 'Specialization', 'Department', 'Consultation fee', 'Patient', 'Reason for visit', 'Cancellation reason']);
    expect(await cell('Reason for visit')).toBe('Test reason for visit');
    expect(await cell('Cancellation reason')).toBe('Test cancellation');
    expect(screen.getByText('This appointment is closed and can no longer be changed.')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    const history = screen.getByRole('heading', { name: 'History' }).nextElementSibling as HTMLElement;
    expect(within(history).getAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent)).toEqual(['Booked', 'Cancelled']);
  });
});
