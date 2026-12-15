import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { api } from '../api/client';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { todayIn } from '../lib/format';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

/** "Asia/Kolkata" with its short zone name, e.g. "Asia/Kolkata · IST". */
function zoneLabel(timeZone: string): string {
  try {
    const short = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value;
    return short ? `${timeZone} · ${short.replace('GMT+5:30', 'IST')}` : timeZone;
  } catch {
    return timeZone;
  }
}

/** UX-9: the dark sidebar. The Appointments badge is today's appointments (any status except Cancelled, as DSH-3). */
export function NavBar() {
  const { timeZone } = useSettings();
  const today = todayIn(timeZone);
  const { pathname } = useLocation();
  const count = useAsync(() => api.appointments({ from: today, to: today }), `${today}:${pathname}`);
  const todayCount = count.data ? count.data.counts.ALL - count.data.counts.CANCELLED : undefined;
  return (
    <header className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
            <path d="M12 4v16M4 12h16" />
          </svg>
        </span>
        <div className="brand-text">
          <strong>Hospital Management</strong>
          <span>Front desk</span>
        </div>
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
          <span className="nav-grow">Appointments</span>
          {todayCount !== undefined && todayCount > 0 && <span className="nav-badge" title="Appointments today">{todayCount}</span>}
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
        <span className="nav-group">Admin</span>
        <NavLink to="/settings/departments">
          <Icon>
            <path d="M4 21V5l8-2 8 2v16M9 21v-5h6v5" />
          </Icon>
          Departments
        </NavLink>
        <NavLink to="/settings/specializations">
          <Icon>
            <path d="M4 6h16M4 12h10M4 18h7" />
          </Icon>
          Specializations
        </NavLink>
      </nav>
      <div className="sidebar-foot">
        <span className="avatar-sm" aria-hidden="true">FD</span>
        <div>
          <strong>Front desk staff</strong>
          <span>{zoneLabel(timeZone)}</span>
        </div>
      </div>
    </header>
  );
}
