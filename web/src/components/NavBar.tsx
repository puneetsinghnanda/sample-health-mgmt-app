import { NavLink } from 'react-router-dom';

/** HMS-48: a small inline SVG icon, hidden from assistive technology so each link keeps its name. */
function Icon({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

export function NavBar() {
  return (
    <header className="nav">
      <strong>Hospital Management</strong>
      <nav aria-label="Main">
        <NavLink to="/" end><Icon d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />Dashboard</NavLink>
        <NavLink to="/appointments"><Icon d="M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" />Appointments</NavLink>
        <NavLink to="/patients"><Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />Patients</NavLink>
        <NavLink to="/doctors"><Icon d="M3 3h18v18H3zM12 8v8M8 12h8" />Doctors</NavLink>
        <NavLink to="/settings"><Icon d="M4 21V7l8-4 8 4v14M9 21v-6h6v6" />Departments &amp; specializations</NavLink>
      </nav>
    </header>
  );
}
