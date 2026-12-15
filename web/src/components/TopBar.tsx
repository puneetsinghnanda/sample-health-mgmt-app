import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../hooks/useSettings';
import { stamp } from '../lib/format';
import { GlobalSearch } from './GlobalSearch';
import { PlusIcon } from './PlusIcon';

/** UX-9: global search, the hospital's date and time, Register patient and the primary Book appointment button. */
export function TopBar() {
  const { timeZone } = useSettings();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="topbar">
      <GlobalSearch />
      <span className="topbar-clock">{stamp(now, timeZone)}</span>
      <Link className="button secondary" to="/patients/new">Register patient</Link>
      <Link className="button" to="/appointments/new"><PlusIcon />Book appointment</Link>
    </div>
  );
}
