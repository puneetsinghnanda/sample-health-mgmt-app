import type { AppointmentStatus } from '../api/types';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function weekdayName(isoWeekday: number): string {
  return WEEKDAYS[isoWeekday - 1] ?? `Day ${isoWeekday}`;
}

/** Paise to "₹500.00" (PRD: fees in INR, stored as integer paise). */
export function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "500" or "500.50" rupees to integer paise, or null when not a valid amount. */
export function toPaise(value: string): number | null {
  const t = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

export function dateTime(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export function time(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Today's date (YYYY-MM-DD) in the hospital's time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Scheduled',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
};

export const GENDER_LABEL: Record<string, string> = {
  FEMALE: 'Female',
  MALE: 'Male',
  OTHER: 'Other',
  UNDISCLOSED: 'Prefer not to say',
};

/** Doctor or patient initials for avatars: "Dr. Ananya Rao" -> "AR". */
export function initials(name: string): string {
  const parts = name.replace(/^(dr\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]![0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]![0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** "Kavya Nair" -> "K. Nair" for narrow timeline blocks. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? name : `${parts[0]![0]}. ${parts.slice(1).join(' ')}`;
}

/** Minutes after midnight to "09:30". */
export function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const dayParts = (day: string) => new Date(`${day}T00:00:00Z`);

/** "2026-12-15" -> "Tue 15 Dec". */
export function dayShort(day: string): string {
  return dayParts(day).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

/** "2026-12-15" -> "Tuesday, 15 December". */
export function dayLong(day: string): string {
  return dayParts(day).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ',');
}

/** An instant as "Tue 15 Dec" in the hospital zone. */
export function instantDay(iso: string, timeZone: string): string {
  return dayShort(todayIn(timeZone, new Date(iso)));
}

/** An instant as "Tue 15 Dec 2026 · 11:40" in the hospital zone. */
export function stamp(now: Date, timeZone: string): string {
  const d = now.toLocaleDateString('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '');
  return `${d} · ${time(now.toISOString(), timeZone)}`;
}

/** The day `n` days after `day` (YYYY-MM-DD). */
export function addDaysTo(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
}
