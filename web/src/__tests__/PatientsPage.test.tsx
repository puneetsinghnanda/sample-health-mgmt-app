import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Page, PatientListItem } from '../api/types';
import { PatientsPage } from '../pages/PatientsPage';

const BASE = { dateOfBirth: '1990-01-01', age: 36, gender: 'OTHER', phone: '+91 00000 00000', status: 'ACTIVE' as const, registeredAt: '2026-10-01T04:30:00Z' };

const DATA: Page<PatientListItem> = {
  items: [
    { ...BASE, id: 1, code: 'P-000001', fullName: 'Test Patient 001', next_appointment: null },
    { ...BASE, id: 2, code: 'P-000002', fullName: 'Test Patient 002', next_appointment: { id: 7, starts_at: '2026-10-28T04:30:00Z', doctor_name: 'Test Doctor 001' } },
  ],
  page: 1,
  page_size: 20,
  total: 2,
};

async function nextCell(name: string): Promise<HTMLElement> {
  const row = (await screen.findByText(name)).closest('tr')!;
  const cells = within(row).getAllByRole('cell');
  return cells[cells.length - 1]!;
}

describe('PatientsPage next appointment column (HMS-2)', () => {
  it('HMS-2: shows "-" when the patient has no upcoming Scheduled appointment', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(DATA), { status: 200 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
    const cell = await nextCell('Test Patient 001');
    expect(cell.textContent).toBe('-');
    expect(within(cell).queryByRole('link')).toBeNull();
  });

  it('HMS-2: an upcoming appointment still shows its doctor, linked to the appointment', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(DATA), { status: 200 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
    const link = within(await nextCell('Test Patient 002')).getByRole('link');
    expect(link.getAttribute('href')).toBe('/appointments/7');
    expect(link.textContent).toContain('Test Doctor 001');
    expect(link.textContent).not.toBe('-');
  });
});

describe('PatientsPage match count (LIVE-1)', () => {
  function renderWith(page: Page<PatientListItem>) {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(page), { status: 200 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
  }

  it('REQ-1, REQ-5: shows every match from total, not only the rows on this page', async () => {
    renderWith({ ...DATA, total: 12 });
    expect(await screen.findByText('12 patients')).toBeTruthy();
    expect(screen.queryByText('2 patients')).toBeNull();
  });

  it('REQ-2: the count follows a change of the search text', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => new Response(JSON.stringify({ ...DATA, total: 12 }), { status: 200 }))
      .mockImplementation(async () => new Response(JSON.stringify({ ...DATA, items: [DATA.items[0]!], total: 3 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('12 patients')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search by name, code or phone'), { target: { value: 'Test Patient 001' } });
    expect(await screen.findByText('3 patients')).toBeTruthy();
    expect(screen.queryByText('12 patients')).toBeNull();
  });

  it('REQ-1: a failed list request shows the error and no count line', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Test failure 001' } }), { status: 500 })));
    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Test failure 001')).toBeTruthy();
    expect(screen.queryByText(/^\d+ patients?$/)).toBeNull();
  });

  it('REQ-1: one match reads "1 patient"', async () => {
    renderWith({ ...DATA, items: [DATA.items[0]!], total: 1 });
    expect(await screen.findByText('1 patient')).toBeTruthy();
  });

  it('REQ-3, REQ-4: no match shows "0 patients" and keeps the empty message', async () => {
    renderWith({ ...DATA, items: [], total: 0 });
    expect(await screen.findByText('0 patients')).toBeTruthy();
    expect(screen.getByText('No patients match.')).toBeTruthy();
  });
});

describe('PatientsPage Clear search (HMS-43)', () => {
  const COLUMNS = ['Code', 'Name', 'Age', 'Gender', 'Phone', 'Status', 'Next appointment'];
  const SEARCH_LABEL = 'Search by name, code or phone';

  function patient(n: number): PatientListItem {
    const code = `P-${String(n).padStart(6, '0')}`;
    return { ...BASE, id: n, code, fullName: `Test Patient ${String(n).padStart(3, '0')}`, next_appointment: null };
  }
  function pageOf(items: PatientListItem[], page: number, total: number): Page<PatientListItem> {
    return { items, page, page_size: 20, total };
  }

  // The full list holds 45 patients (3 pages); the search "Test" matches 25 (2 pages), so every
  // page and every count tells a search response from a full-list response.
  const ALL_P1 = pageOf([patient(1), patient(2)], 1, 45);
  const ALL_P2 = pageOf([patient(21)], 2, 45);
  const SEARCH_P1 = pageOf([patient(101)], 1, 25);
  const SEARCH_P2 = pageOf([patient(121)], 2, 25);

  function respond(url: string): Page<PatientListItem> {
    const p = new URLSearchParams(url.split('?')[1] ?? '');
    const second = p.get('page') === '2';
    if (p.get('q')) return second ? SEARCH_P2 : SEARCH_P1;
    return second ? ALL_P2 : ALL_P1;
  }

  function LocationProbe() {
    const location = useLocation();
    return <output data-testid="location">{location.search}</output>;
  }

  function renderAt(entry: string, answer: (url: string) => Page<PatientListItem> = respond) {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(answer(url)), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const view = render(
      <MemoryRouter initialEntries={[entry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
        <LocationProbe />
      </MemoryRouter>,
    );
    return { fetchMock, unmount: view.unmount };
  }

  function lastQuery(fetchMock: ReturnType<typeof renderAt>['fetchMock']): URLSearchParams {
    const calls = fetchMock.mock.calls;
    return new URLSearchParams(String(calls[calls.length - 1]![0]).split('?')[1] ?? '');
  }
  function address(): URLSearchParams {
    return new URLSearchParams(screen.getByTestId('location').textContent ?? '');
  }
  function searchBox(): HTMLInputElement {
    return screen.getByLabelText(SEARCH_LABEL) as HTMLInputElement;
  }
  function clearButton(): Promise<HTMLElement> {
    return screen.findByRole('button', { name: 'Clear search' });
  }

  it('HMS-43 REQ-1 (AC-1): with search text that matches, Clear search shows in the count line right after the count', async () => {
    renderAt('/patients?q=Test');
    expect(await screen.findByText('25 patients')).toBeTruthy();
    const button = await clearButton();
    const line = button.closest('p')!;
    expect(line.textContent).toBe('25 patients Clear search');
    expect(button.getAttribute('type')).toBe('button');
  });

  it('HMS-43 REQ-1 edge (AC-2): search text made only of spaces still shows Clear search', async () => {
    const { fetchMock } = renderAt('/patients?q=%20%20%20');
    expect(await screen.findByText('25 patients')).toBeTruthy();
    expect(await clearButton()).toBeTruthy();
    expect(lastQuery(fetchMock).get('q')).toBe('   ');
  });

  it('HMS-43 REQ-2 (AC-3): with no search text in the box or the address, no Clear search shows', async () => {
    renderAt('/patients');
    expect(await screen.findByText('45 patients')).toBeTruthy();
    expect(searchBox().value).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('HMS-43 REQ-2 (AC-4): deleting every character by hand hides Clear search once the list reloads', async () => {
    renderAt('/patients');
    expect(await screen.findByText('45 patients')).toBeTruthy();
    fireEvent.change(searchBox(), { target: { value: 'Test' } });
    expect(await screen.findByText('25 patients')).toBeTruthy();
    expect(await clearButton()).toBeTruthy();
    fireEvent.change(searchBox(), { target: { value: '' } });
    expect(await screen.findByText('45 patients')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('HMS-43 REQ-3 (AC-5): from page 2 of a search, Clear search empties the box and drops q from the address', async () => {
    renderAt('/patients?q=Test&page=2');
    expect(await screen.findByText('Test Patient 121')).toBeTruthy();
    expect(searchBox().value).toBe('Test');
    fireEvent.click(await clearButton());
    expect(await screen.findByText('Test Patient 001')).toBeTruthy();
    expect(searchBox().value).toBe('');
    expect(address().has('q')).toBe(false);
  });

  it('HMS-43 REQ-4 (AC-6): with no Status set, Clear search from page 2 requests page 1 of all patients', async () => {
    const { fetchMock } = renderAt('/patients?q=Test&page=2');
    expect(await screen.findByText('Test Patient 121')).toBeTruthy();
    fireEvent.click(await clearButton());
    expect(await screen.findByText('Test Patient 001')).toBeTruthy();
    expect(screen.getByText('Test Patient 002')).toBeTruthy();
    expect(screen.queryByText('Test Patient 121')).toBeNull();
    const sent = lastQuery(fetchMock);
    expect(sent.has('q')).toBe(false);
    expect(sent.get('page')).toBe('1');
    expect(sent.has('status')).toBe(false);
    expect(address().has('page')).toBe(false);
  });

  it('HMS-43 REQ-4 (AC-7): with Status Inactive, Clear search keeps the Status and requests page 1 without q', async () => {
    const { fetchMock } = renderAt('/patients?q=Test&status=INACTIVE&page=2');
    expect(await screen.findByText('Test Patient 121')).toBeTruthy();
    fireEvent.click(await clearButton());
    expect(await screen.findByText('Test Patient 001')).toBeTruthy();
    const sent = lastQuery(fetchMock);
    expect(sent.get('status')).toBe('INACTIVE');
    expect(sent.has('q')).toBe(false);
    expect(sent.get('page')).toBe('1');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('INACTIVE');
    expect(address().get('status')).toBe('INACTIVE');
  });

  it('HMS-43 REQ-5 (AC-8): after Clear search the count shows the total of the new response, worded as before', async () => {
    renderAt('/patients?q=Test');
    expect(await screen.findByText('25 patients')).toBeTruthy();
    fireEvent.click(await clearButton());
    expect(await screen.findByText('45 patients')).toBeTruthy();
    expect(screen.queryByText('25 patients')).toBeNull();
  });

  it('HMS-43 REQ-6 (AC-9): a pointer click on Clear search puts keyboard focus on the search box', async () => {
    renderAt('/patients?q=Test');
    const button = await clearButton();
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(document.activeElement).toBe(searchBox());
    expect(await screen.findByText('45 patients')).toBeTruthy();
    expect(document.activeElement).toBe(searchBox());
  });

  it('HMS-43 REQ-6 (AC-10): Enter on the focused Clear search button empties the box and focuses it', async () => {
    renderAt('/patients?q=Test');
    const button = await clearButton();
    // A native <button type="button"> is activated by Enter; jsdom does not synthesise that click, so
    // the test sends the keydown and the click a browser would send.
    expect(button.tagName).toBe('BUTTON');
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.keyDown(button, { key: 'Enter', code: 'Enter' });
    fireEvent.click(button);
    expect(searchBox().value).toBe('');
    expect(document.activeElement).toBe(searchBox());
    expect(await screen.findByText('45 patients')).toBeTruthy();
  });

  it('HMS-43 REQ-7 (AC-11): column headers and their order are the same with and without search text', async () => {
    const first = renderAt('/patients?q=Test');
    expect(await screen.findByText('25 patients')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(COLUMNS);
    first.unmount();
    renderAt('/patients');
    expect(await screen.findByText('45 patients')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(COLUMNS);
  });

  it('HMS-43 REQ-7 (AC-12): without search text, one and several patients keep the count wording and show no Clear search', async () => {
    const first = renderAt('/patients', () => pageOf([patient(1)], 1, 1));
    expect(await screen.findByText('1 patient')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    first.unmount();
    renderAt('/patients', () => pageOf([patient(1), patient(2)], 1, 2));
    expect(await screen.findByText('2 patients')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('HMS-43 REQ-7 edge (AC-13): a search with no match keeps the empty message, shows 0 and shows Clear search', async () => {
    renderAt('/patients?q=Test%20No%20Match', () => pageOf([], 1, 0));
    expect(await screen.findByText('0 patients')).toBeTruthy();
    expect(screen.getByText('No patients match.')).toBeTruthy();
    expect(await clearButton()).toBeTruthy();
  });

  it('HMS-43 REQ-7 (AC-14): after Clear search, Next shows page 2 of all patients with the same count and no q', async () => {
    const { fetchMock } = renderAt('/patients?q=Test');
    expect(await screen.findByText('25 patients')).toBeTruthy();
    fireEvent.click(await clearButton());
    expect(await screen.findByText('Test Patient 001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Test Patient 021')).toBeTruthy();
    expect(screen.getByText('45 patients')).toBeTruthy();
    const sent = lastQuery(fetchMock);
    expect(sent.get('page')).toBe('2');
    expect(sent.has('q')).toBe(false);
    expect(address().has('q')).toBe(false);
    expect(address().get('page')).toBe('2');
  });

  it('HMS-43 REQ-3 error: a failed reload after Clear search shows the error, and the box stays empty', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => new Response(JSON.stringify(SEARCH_P1), { status: 200 }))
      .mockImplementation(async () => new Response(JSON.stringify({ error: { message: 'Test failure 002' } }), { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/patients?q=Test']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PatientsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('25 patients')).toBeTruthy();
    fireEvent.click(await clearButton());
    expect(await screen.findByText('Test failure 002')).toBeTruthy();
    expect(searchBox().value).toBe('');
    expect(screen.queryByText(/^\d+ patients?$/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });
});
