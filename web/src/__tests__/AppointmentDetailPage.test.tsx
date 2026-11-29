import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AppointmentDetail, AppointmentStatus } from '../api/types';
import { StatusBadge } from '../components/StatusBadge';
import { STATUS_LABEL } from '../lib/format';
import { AppointmentDetailPage } from '../pages/AppointmentDetailPage';

function appointment(status: AppointmentStatus): AppointmentDetail {
  return {
    id: 1, code: 'A-000001',
    doctor: { id: 1, code: 'D-0001', fullName: 'Test Doctor 001' },
    patient: { id: 1, code: 'P-000001', fullName: 'Test Patient 001' },
    startsAt: '2026-11-10T20:30:00Z', endsAt: '2026-11-10T20:45:00Z', status,
    reason: null, cancellationReason: null,
    history: [
      { event: 'BOOKED', fromStartsAt: null, toStartsAt: '2026-11-10T20:30:00Z', note: null, actor: 'staff', at: '2026-11-01T02:30:00Z' },
      ...(status === 'STALE'
        ? [{ event: 'STALE', fromStartsAt: null, toStartsAt: null, note: null, actor: 'system', at: '2026-11-11T20:31:00Z' }]
        : []),
    ],
  };
}

function renderPage(a: AppointmentDetail) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(a), { status: 200 })));
  render(
    <MemoryRouter initialEntries={[`/appointments/${a.id}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/appointments/:id" element={<AppointmentDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Stale appointments in the web app (HMS-34)', () => {
  it('HMS-34 REQ-1 (S-1 AC1): the status badge shows STALE as "Stale"', () => {
    expect(STATUS_LABEL.STALE).toBe('Stale');
    render(<StatusBadge status="STALE" />);
    expect(screen.getByText('Stale')).toBeTruthy();
  });

  it('HMS-34 REQ-7 (S-4 AC1-3, S-5 AC1): a Stale appointment offers Reschedule, Cancel, Mark completed and Mark no-show', async () => {
    renderPage(appointment('STALE'));
    expect(await screen.findByRole('button', { name: 'Reschedule' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel appointment' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark completed' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark no-show' })).toBeTruthy();
    expect(screen.queryByText('This appointment is closed and can no longer be changed.')).toBeNull();
  });

  it('HMS-34 REQ-8 (S-1 AC3): the history shows the Stale marking by system', async () => {
    renderPage(appointment('STALE'));
    expect(await screen.findByText('Marked stale')).toBeTruthy();
    expect(screen.getByText(/by system/)).toBeTruthy();
  });

  it('HMS-34 REQ-7 edge: a Completed appointment is still closed, with no actions', async () => {
    renderPage(appointment('COMPLETED'));
    expect(await screen.findByText('This appointment is closed and can no longer be changed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reschedule' })).toBeNull();
  });
});
