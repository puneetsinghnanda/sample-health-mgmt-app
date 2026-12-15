import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Layout } from '../components/Layout';
import { NavBar } from '../components/NavBar';

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <NavBar />
    </MemoryRouter>,
  );
  return within(screen.getByRole('navigation', { name: 'Main' }));
}

describe('NavBar sidebar (HMS-48)', () => {
  it('REQ-5 (AC-5): holds exactly the five links in the same order, names unchanged', () => {
    const nav = renderAt('/');
    expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Dashboard', 'Appointments', 'Patients', 'Doctors', 'Departments & specializations',
    ]);
    expect(nav.getByRole('link', { name: 'Departments & specializations' }).getAttribute('href')).toBe('/settings');
  });

  it('REQ-5 (AC-5): each link starts with an inline svg hidden from assistive technology', () => {
    const nav = renderAt('/');
    for (const link of nav.getAllByRole('link')) {
      const first = link.firstElementChild;
      expect(first?.tagName.toLowerCase()).toBe('svg');
      expect(first?.getAttribute('aria-hidden')).toBe('true');
      expect(first?.getAttribute('focusable')).toBe('false');
    }
  });

  it('REQ-6 (AC-6): on /patients only the Patients link is marked current', () => {
    const nav = renderAt('/patients');
    const active = nav.getAllByRole('link').filter((a) => a.classList.contains('active'));
    expect(active.map((a) => a.textContent)).toEqual(['Patients']);
    expect(nav.getByRole('link', { name: 'Patients' }).getAttribute('aria-current')).toBe('page');
  });

  it('REQ-6 edge (AC-6): Dashboard matches only the exact path /, not /patients', () => {
    const nav = renderAt('/patients');
    expect(nav.getByRole('link', { name: 'Dashboard' }).classList.contains('active')).toBe(false);
  });
});

describe('Layout shell (HMS-48)', () => {
  it('REQ-5, REQ-7 (AC-5, AC-7): the sidebar and main sit side by side in one .shell grid, sidebar first', () => {
    render(
      <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<p>Test Page 001</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const main = screen.getByRole('main');
    const shell = main.parentElement!;
    expect(shell.classList.contains('shell')).toBe(true);
    expect(shell.firstElementChild?.classList.contains('nav')).toBe(true);
    expect(within(main).getByText('Test Page 001')).toBeTruthy();
  });
});
