import { describe, expect, it } from 'vitest';
import { dateTime, rupees, todayIn, toPaise, weekdayName, worksOnLabel } from '../lib/format';

describe('formatting (INR, Asia/Kolkata)', () => {
  it('shows paise as rupees and parses rupees back to paise', () => {
    expect(rupees(50050)).toBe('₹500.50');
    expect(toPaise('500')).toBe(50000);
    expect(toPaise('500.5')).toBe(50050);
    expect(toPaise('5.555')).toBeNull();
    expect(toPaise('-1')).toBeNull();
  });

  it('shows times in the hospital time zone', () => {
    expect(dateTime('2026-10-19T03:30:00Z', 'Asia/Kolkata')).toMatch(/19 Oct 2026.*09:00/);
    expect(todayIn('Asia/Kolkata', new Date('2026-10-19T19:00:00Z'))).toBe('2026-10-20');
    expect(weekdayName(7)).toBe('Sunday');
  });
});

describe('worksOnLabel (HMS-28)', () => {
  it('HMS-28 REQ-2, REQ-3: short names in Monday-first order, comma separated, whatever the input order', () => {
    expect(worksOnLabel([6, 1, 3])).toBe('Mon, Wed, Sat');
    expect(worksOnLabel([1, 2, 3, 4, 5, 6, 7])).toBe('Mon, Tue, Wed, Thu, Fri, Sat, Sun');
  });

  it('HMS-28 REQ-2: a repeated day shows once and Sunday (7) comes last', () => {
    expect(worksOnLabel([7, 2, 2])).toBe('Tue, Sun');
    expect(worksOnLabel([5])).toBe('Fri');
  });

  it('HMS-28 REQ-4: no weekdays shows "No availability"', () => {
    expect(worksOnLabel([])).toBe('No availability');
  });

  it('HMS-28 REQ-2: numbers outside 1..7 are ignored rather than printed', () => {
    expect(worksOnLabel([0, 8])).toBe('No availability');
    expect(worksOnLabel([0, 1])).toBe('Mon');
  });
});
