import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export function NavBar() {
  return (
    <header className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </span>
        <strong>Hospital Management</strong>
      </div>
      <nav aria-label="Main">
        <NavLink to="/" end>
          <Icon>
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </Icon>
          Dashboard
        </NavLink>
        <NavLink to="/appointments">
          <Icon>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </Icon>
          Appointments
        </NavLink>
        <NavLink to="/patients">
          <Icon>
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.9.7 3.1 2.4 3.5 5.2" />
          </Icon>
          Patients
        </NavLink>
        <NavLink to="/doctors">
          <Icon>
            <path d="M6 3v6a4 4 0 0 0 8 0V3M10 13v2a5 5 0 0 0 10 0v-2" />
            <circle cx="20" cy="11" r="2" />
          </Icon>
          Doctors
        </NavLink>
        <NavLink to="/settings">
          <Icon>
            <path d="M4 21V5l8-2 8 2v16M9 21v-5h6v5M9 9h.01M15 9h.01M9 13h.01M15 13h.01" />
          </Icon>
          Departments &amp; specializations
        </NavLink>
      </nav>
    </header>
  );
}
