import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentDetail } from '../api/types';
import { AppointmentDetailPage } from '../pages/AppointmentDetailPage';

/** HMS-34: a Stale appointment in the past (01:00–02:00 local on 10 March), marked Stale by the system. */
const STALE: AppointmentDetail = {
  id: 7, code: 'A-000007',
  doctor: { id: 1, code: 'D-0001', fullName: 'Test Doctor 001' },
  patient: { id: 1, code: 'P-000001', fullName: 'Test Patient 001' },
  startsAt: '2026-03-09T19:30:00.000Z', endsAt: '2026-03-09T20:30:00.000Z', status: 'STALE',
  reason: null, cancellationReason: null,
  history: [
    { event: 'BOOKED', fromStartsAt: null, toStartsAt: '2026-03-09T19:30:00.000Z', note: null, actor: 'staff', at: '2026-03-01T04:30:00.000Z' },
    { event: 'STALE', fromStartsAt: null, toStartsAt: null, note: null, actor: 'system', at: '2026-03-10T20:00:00.000Z' },
  ],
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

describe('AppointmentDetailPage Stale (HMS-34)', () => {
  it('HMS-34 REQ-1: the status badge reads Stale', async () => {
    renderPage(STALE);
    await screen.findByRole('heading', { name: /Appointment A-000007/ });
    const badge = document.querySelector('.badge-stale');
    expect(badge?.textContent).toBe('Stale');
  });

  it('HMS-34 REQ-6 (S-3 AC1, S-3 AC2, S-3 AC3, S-3 AC4): a Stale appointment keeps every action, enabled', async () => {
    renderPage(STALE);
    await screen.findByRole('heading', { name: /Appointment A-000007/ });
    for (const name of ['Reschedule', 'Cancel appointment', 'Mark completed', 'Mark no-show']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(false);
    }
    expect(screen.queryByText('This appointment is closed and can no longer be changed.')).toBeNull();
  });

  it('HMS-34 REQ-7/REQ-8 (S-4 AC1): the history shows "Marked stale" by system as the latest event', async () => {
    renderPage(STALE);
    const label = await screen.findByText('Marked stale');
    const items = Array.from(document.querySelectorAll('ol.history li'));
    expect(items.at(-1)).toBe(label.closest('li'));
    expect(label.closest('li')?.textContent).toMatch(/by system$/);
  });

  it('HMS-34 REQ-6 edge: a Completed appointment is still closed, with no actions', async () => {
    renderPage({ ...STALE, status: 'COMPLETED' });
    await screen.findByText('This appointment is closed and can no longer be changed.');
    expect(screen.queryByRole('button', { name: 'Reschedule' })).toBeNull();
  });
});
