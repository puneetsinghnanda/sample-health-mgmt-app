import { addDaysTo } from './format';

/** HMS-47: Monday-to-Sunday weeks on YYYY-MM-DD calendar dates. No time zone is involved: a date in, a date out. */

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Throws unless `date` is a real calendar day in YYYY-MM-DD form (2026-02-30 is rejected, not rolled over). */
function checkDay(date: string): number {
  const t = DAY_PATTERN.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) throw new RangeError(`not a YYYY-MM-DD date: ${date}`);
  return t;
}

/** The Monday on or before `date`: the first day of the Monday-to-Sunday week that contains it. */
export function weekStart(date: string): string {
  const sinceMonday = (new Date(checkDay(date)).getUTCDay() + 6) % 7;
  return addDaysTo(date, -sinceMonday);
}

/** The seven dates of the week that contains `date`, Monday first. */
export function weekDays(date: string): string[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDaysTo(start, i));
}
