import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { RefEntry } from '../api/types';
import { SettingsPage } from '../pages/SettingsPage';

const ITEMS: RefEntry[] = [
  { id: 1, name: 'Test Department 001', status: 'ACTIVE', doctorCount: 12 },
  { id: 2, name: 'Test Department 002', status: 'INACTIVE', doctorCount: 0 },
];

function renderPage() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: ITEMS }), { status: 200 })));
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SettingsPage />
    </MemoryRouter>,
  );
}

describe('SettingsPage table (HMS-48)', () => {
  it('HMS-48 REQ-9, REQ-10 (AC-9, AC-10): the Settings table is a plain shared table with a numeric Doctors column', async () => {
    renderPage();
    const [firstRow] = await screen.findAllByText('Test Department 001');
    const table = firstRow!.closest('table')!;
    expect(table.className).toBe('');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((h) => h.classList.contains('num'))).toEqual([false, true, false, false]);
    const cells = within(firstRow!.closest('tr')!).getAllByRole('cell');
    expect(cells[1]!.textContent).toBe('12');
    expect(cells[1]!.classList.contains('num')).toBe(true);
    expect(cells[0]!.classList.contains('num')).toBe(false);
  });

  it('HMS-48 REQ-10 edge (AC-10): a zero doctor count is still a numeric cell', async () => {
    renderPage();
    const [row] = await screen.findAllByText('Test Department 002');
    const cells = within(row!.closest('tr')!).getAllByRole('cell');
    expect(cells[1]!.textContent).toBe('0');
    expect(cells[1]!.classList.contains('num')).toBe(true);
  });

  it('HMS-48 REQ-13 (AC-14): Active and Inactive badges carry their own classes', async () => {
    renderPage();
    const [active] = await screen.findAllByText('Test Department 001');
    const [inactive] = screen.getAllByText('Test Department 002');
    expect(within(active!.closest('tr')!).getByText('Active').className).toBe('badge badge-active');
    expect(within(inactive!.closest('tr')!).getByText('Inactive').className).toBe('badge badge-inactive');
  });
});
