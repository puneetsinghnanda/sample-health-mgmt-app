import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { AppointmentDetail } from '../api/types';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { dateTime, dayShort, instantDay, rupees, time } from '../lib/format';
import { Cancel, Reschedule } from './AppointmentActions';
import { ErrorBanner } from './ErrorBanner';
import { StatusBadge } from './StatusBadge';

function historyText(e: AppointmentDetail['history'][number], timeZone: string): { title: string; rest: string } {
  const when = (iso: string) => `${instantDay(iso, timeZone)}, ${time(iso, timeZone)}`;
  switch (e.event) {
    case 'RESCHEDULED': return { title: 'Rescheduled', rest: e.fromStartsAt ? ` from ${when(e.fromStartsAt)}` : '' };
    case 'BOOKED': return { title: 'Booked', rest: e.toStartsAt ? ` for ${when(e.toStartsAt)}` : '' };
    case 'CANCELLED': return { title: 'Cancelled', rest: e.note ? `: ${e.note}` : '' };
    case 'COMPLETED': return { title: 'Marked completed', rest: '' };
    case 'NO_SHOW': return { title: 'Marked no-show', rest: '' };
    default: return { title: e.event, rest: '' };
  }
}

const DOT: Record<string, string> = { BOOKED: '#98A2B3', RESCHEDULED: '#3D6FE0', CANCELLED: '#98A2B3', COMPLETED: '#2E9E5B', NO_SHOW: '#E08A1E' };

/** UX-12: the appointments list's side panel: actions (APT-5..7) and history (APT-11). */
export function AppointmentPanel({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { timeZone } = useSettings();
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<'none' | 'reschedule' | 'cancel'>('none');
  const [error, setError] = useState<string>();
  const loaded = useAsync(() => api.appointment(id), `${id}:${version}`);
  const a = loaded.data;

  async function act(work: () => Promise<unknown>) {
    setError(undefined);
    try {
      await work();
      setMode('none');
      setVersion((v) => v + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (!a) {
    return (
      <aside className="card panel-side" aria-label="Appointment details">
        {loaded.error ? <ErrorBanner message={loaded.error} /> : <p className="empty-note" role="status">Loading…</p>}
      </aside>
    );
  }
  const scheduled = a.status === 'SCHEDULED';
  const startedMs = Date.now() - Date.parse(a.startsAt);
  const started = startedMs >= 0;
  const minutes = Math.floor(startedMs / 60_000);
  const ago = minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : minutes < 1440 ? `${Math.floor(minutes / 60)} hour${Math.floor(minutes / 60) === 1 ? '' : 's'}` : `${Math.floor(minutes / 1440)} day${Math.floor(minutes / 1440) === 1 ? '' : 's'}`;
  const dateLine = `${dayShort(new Date(a.startsAt).toLocaleDateString('en-CA', { timeZone }))} ${new Date(a.startsAt).toLocaleDateString('en-GB', { timeZone, year: 'numeric' })} · ${time(a.startsAt, timeZone)}–${time(a.endsAt, timeZone)} · ${a.doctor.specialization}`;
  const docName = a.doctor.fullName.replace(/^Dr\.?\s+/i, 'Dr ');
  return (
    <aside className="card panel-side" aria-labelledby="det">
      <div className="ps-head">
        <div className="ps-top">
          <span className="mono ink">{a.code}</span>
          <StatusBadge status={a.status} />
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <h2 id="det">{a.patient.fullName} with {docName}</h2>
        <p>{dateLine}</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {scheduled && started && (
        <div className="ps-notice">This visit started {ago} ago and is still Scheduled. Record what happened.</div>
      )}
      {scheduled ? (
        <div className="ps-actions">
          <button type="button" disabled={!started} title={started ? undefined : 'Available once the start time has passed'}
            onClick={() => void act(() => api.complete(a.id))}>Mark completed</button>
          <button type="button" className="secondary" disabled={!started} title={started ? undefined : 'Available once the start time has passed'}
            onClick={() => void act(() => api.noShow(a.id))}>Mark no-show</button>
          <button type="button" className="secondary" onClick={() => setMode(mode === 'reschedule' ? 'none' : 'reschedule')}>Reschedule</button>
          <button type="button" className="secondary danger-outline" onClick={() => setMode(mode === 'cancel' ? 'none' : 'cancel')}>Cancel…</button>
        </div>
      ) : (
        <p className="ps-closed">This appointment is closed and can no longer be changed.</p>
      )}
      {mode === 'reschedule' && <div className="ps-pad"><Reschedule appointment={a} onDone={(start) => void act(() => api.reschedule(a.id, start))} /></div>}
      {mode === 'cancel' && <div className="ps-pad"><Cancel onDone={(reason) => void act(() => api.cancel(a.id, reason))} /></div>}
      <dl className="ps-details">
        <dt>Patient</dt>
        <dd><Link to={`/patients/${a.patient.id}`} className="strong">{a.patient.fullName}</Link> <span className="mono">{a.patient.code}</span></dd>
        <dt>Reason</dt>
        <dd>{a.reason ?? '—'}</dd>
        {a.cancellationReason && (<><dt>Cancelled because</dt><dd>{a.cancellationReason}</dd></>)}
        <dt>Fee</dt>
        <dd>{rupees(a.feePaise)}</dd>
      </dl>
      <div className="ps-history">
        <h3>History</h3>
        <ol>
          {[...a.history].reverse().map((e, i) => {
            const t = historyText(e, timeZone);
            return (
              <li key={i}>
                <span className="dot-sm" style={{ background: DOT[e.event] ?? '#98A2B3' }} />
                <span className="hist-text">
                  <span><strong>{t.title}</strong>{t.rest}</span>
                  <span className="sub">{dateTime(e.at, timeZone)} · {e.actor}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="ps-foot"><Link to={`/appointments/${a.id}`}>Open full page →</Link></p>
    </aside>
  );
}
