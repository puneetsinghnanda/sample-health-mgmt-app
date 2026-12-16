import { Outlet } from 'react-router-dom';
import { NavBar } from './NavBar';
import { TopBar } from './TopBar';

/** UX-9: the shell every page sits in: dark sidebar, top bar with search and Book appointment, then the page. */
export function Layout() {
  return (
    <div className="shell">
      <NavBar />
      <div className="shell-col">
        <TopBar />
        <main className="shell-main">
          <div className="shell-content">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
