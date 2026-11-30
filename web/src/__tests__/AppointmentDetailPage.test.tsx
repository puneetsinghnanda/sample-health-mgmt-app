import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppointmentDetail } from '../api/types';
import { AppointmentDetailPage } from '../pages/AppointmentDetailPage';

/** Fixed "now": Monday 19 October 2026, 08:00 in Asia/Kolkata. */
const NOW = new Date('2026-10-19T02:30:00Z');
const PAST = { startsAt: '2026-10-16T03:30:00Z', endsAt: '2026-10-16T03:45:00Z' };
const FUTURE = { startsAt: '2026-10-20T04:30:00Z', endsAt: '2026-10-20T04:45:00Z' };

const APPOINTMENT: AppointmentDetail = {
  id: 1, code: 'A-000001', status: 'SCHEDULED', ...FUTURE,
  doctor: {
    id: 1, code: 'D-0001', fullName: 'Test Doctor 001',
    specialization: { id: 1, name: 'Test Specialization 001', status: 'ACTIVE' },
    department: { id: 2, name: 'Test Department 002', status: 'ACTIVE' },
    feePaise: 50000,
  },
  patient: { id: 1, code: 'P-000001', fullName: 'Test Patient 001' },
  reason: 'Test reason 001', cancellationReason: null,
  history: [{ event: 'BOOKED', fromStartsAt: null, toStartsAt: null, note: null, actor: 'staff', at: '2026-10-15T04:30:00Z' }],
};

type Doctor = AppointmentDetail['doctor'];
const withDoctor = (patch: Partial<Doctor>, base: AppointmentDetail = APPOINTMENT): AppointmentDetail =>
  ({ ...base, doctor: { ...base.doctor, ...patch } });

let calls: Array<{ url: string; method: string }> = [];

function renderPage(appointment: AppointmentDetail) {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    return new Response(JSON.stringify(appointment), { status: 200 });
  }));
  render(
    <MemoryRouter initialEntries={[`/appointments/${appointment.id}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/appointments/:id" element={<AppointmentDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The <dd> that follows the <dt> with this exact label. */
async function value(term: string): Promise<HTMLElement> {
  const dt = await screen.findByText(term, { selector: 'dt' });
  return dt.nextElementSibling as HTMLElement;
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AppointmentDetailPage doctor details (HMS-31)', () => {
  it('HMS-31 REQ-1/REQ-2/REQ-3 (S-1 AC1, AC2): Specialization, Department and Consultation fee follow Doctor, in that order', async () => {
    renderPage(APPOINTMENT);
    await value('Doctor');
    const terms = [...document.querySelectorAll('dl.details dt')].map((dt) => dt.textContent);
    expect(terms).toEqual(['When', 'Doctor', 'Specialization', 'Department', 'Consultation fee', 'Patient', 'Reason for visit']);
    expect((await value('Specialization')).textContent).toBe('Test Specialization 001');
    expect((await value('Department')).textContent).toBe('Test Department 002');
  });

  it('HMS-31 REQ-4 (S-1 AC3): a fee of 15000050 paise shows ₹1,50,000.50 with en-IN grouping', async () => {
    renderPage(withDoctor({ feePaise: 15000050 }));
    expect((await value('Consultation fee')).textContent).toBe('₹1,50,000.50');
  });

  it('HMS-31 REQ-4 edge (S-1 AC4): a whole-rupee fee of 50000 paise keeps both decimals, ₹500.00', async () => {
    renderPage(APPOINTMENT);
    expect((await value('Consultation fee')).textContent).toBe('₹500.00');
  });

  it("HMS-31 REQ-7 (S-1 AC5): the doctor's name still links to the doctor page", async () => {
    renderPage(APPOINTMENT);
    const link = (await value('Doctor')).querySelector('a');
    expect(link?.textContent).toBe('Test Doctor 001');
    expect(link?.getAttribute('href')).toBe('/doctors/1');
  });

  it('HMS-31 REQ-5 (S-2 AC1): a Completed appointment shows the fee the API returns now, ₹600.00', async () => {
    renderPage(withDoctor({ feePaise: 60000 }, { ...APPOINTMENT, status: 'COMPLETED', ...PAST }));
    expect((await value('Consultation fee')).textContent).toBe('₹600.00');
    expect((await value('Specialization')).textContent).toBe('Test Specialization 001');
  });

  it('HMS-31 REQ-12 (S-2 AC5): the Doctor row shows only the linked name, with no Inactive marker', async () => {
    renderPage(APPOINTMENT);
    const doctor = await value('Doctor');
    expect(doctor.textContent).toBe('Test Doctor 001');
    expect(doctor.querySelector('.badge')).toBeNull();
  });

  it('HMS-31 REQ-11 (S-3 AC1): an Inactive specialization gets " (Inactive)"; the Active department does not', async () => {
    renderPage(withDoctor({ specialization: { id: 1, name: 'Test Specialization 001', status: 'INACTIVE' } }));
    expect((await value('Specialization')).textContent).toBe('Test Specialization 001 (Inactive)');
    expect((await value('Department')).textContent).toBe('Test Department 002');
  });

  it('HMS-31 REQ-11 (S-3 AC2): an Inactive department gets " (Inactive)"; the Active specialization does not', async () => {
    renderPage(withDoctor({ department: { id: 2, name: 'Test Department 002', status: 'INACTIVE' } }));
    expect((await value('Department')).textContent).toBe('Test Department 002 (Inactive)');
    expect((await value('Specialization')).textContent).toBe('Test Specialization 001');
  });

  it('HMS-31 REQ-10 (S-4 AC3): a Scheduled appointment that has started keeps all four actions enabled, and Mark completed still posts', async () => {
    renderPage({ ...APPOINTMENT, ...PAST });
    await value('Consultation fee');
    for (const name of ['Reschedule', 'Mark completed', 'Mark no-show']) expect(button(name).disabled).toBe(false);
    expect(screen.getAllByRole('button', { name: 'Cancel appointment' })[0]!.hasAttribute('disabled')).toBe(false);
    fireEvent.click(button('Mark completed'));
    await waitFor(() => expect(calls).toContainEqual({ url: '/api/appointments/1/complete', method: 'POST' }));
  });

  it('HMS-31 REQ-10 (S-4 AC4): a Cancelled, once-rescheduled appointment keeps its reason, closed notice and history', async () => {
    renderPage({
      ...APPOINTMENT, ...PAST, status: 'CANCELLED', cancellationReason: 'Test cancellation 001',
      history: [
        { event: 'BOOKED', fromStartsAt: null, toStartsAt: null, note: null, actor: 'staff', at: '2026-10-14T04:30:00Z' },
        { event: 'RESCHEDULED', fromStartsAt: '2026-10-15T03:30:00Z', toStartsAt: PAST.startsAt, note: null, actor: 'staff', at: '2026-10-14T05:30:00Z' },
        { event: 'CANCELLED', fromStartsAt: null, toStartsAt: null, note: 'Test cancellation 001', actor: 'staff', at: '2026-10-15T04:30:00Z' },
      ],
    });
    expect((await value('Cancellation reason')).textContent).toBe('Test cancellation 001');
    expect(screen.getByText('This appointment is closed and can no longer be changed.')).toBeTruthy();
    const events = [...document.querySelectorAll('ol.history li strong')].map((s) => s.textContent);
    expect(events).toEqual(['Booked', 'Rescheduled', 'Cancelled']);
    expect(screen.queryByRole('button', { name: 'Reschedule' })).toBeNull();
  });

  it('HMS-31 REQ-10 edge (S-4 AC5): a future Scheduled appointment keeps Mark completed and Mark no-show disabled, and its other rows', async () => {
    renderPage(APPOINTMENT);
    await value('Consultation fee');
    expect(button('Mark completed').disabled).toBe(true);
    expect(button('Mark no-show').disabled).toBe(true);
    expect((await value('Patient')).textContent).toBe('Test Patient 001');
    expect((await value('Reason for visit')).textContent).toBe('Test reason 001');
    expect((await value('When')).textContent).toContain('20 Oct 2026');
  });
});
