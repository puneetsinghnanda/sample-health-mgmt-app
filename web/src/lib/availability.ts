import type { AvailabilityBlock } from '../api/types';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "Mon–Fri 09:00–13:00, 14:00–17:00; Sat 09:00–12:00": consecutive weekdays with the same hours are joined. */
export function summarizeAvailability(blocks: AvailabilityBlock[]): string {
  if (blocks.length === 0) return 'No weekly availability';
  const byDay = new Map<number, string>();
  for (let wd = 1; wd <= 7; wd++) {
    const mine = blocks.filter((b) => b.weekday === wd).sort((a, b) => a.start.localeCompare(b.start));
    if (mine.length) byDay.set(wd, mine.map((b) => `${b.start}–${b.end}`).join(', '));
  }
  const parts: string[] = [];
  let wd = 1;
  while (wd <= 7) {
    const hours = byDay.get(wd);
    if (!hours) {
      wd += 1;
      continue;
    }
    let last = wd;
    while (byDay.get(last + 1) === hours) last += 1;
    parts.push(`${last === wd ? DAYS[wd - 1] : `${DAYS[wd - 1]}–${DAYS[last - 1]}`} ${hours}`);
    wd = last + 1;
  }
  return parts.join('; ');
}
