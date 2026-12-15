import { describe, expect, it } from 'vitest';
import { countOf, dateTime, formatCount, rupees, todayIn, toPaise, weekdayName } from '../lib/format';

describe('HMS-49 counts (en-IN grouping, plurals)', () => {
  it('HMS-49 REQ-16, REQ-17 (AC-19): 1477, 1 and 0 appointments', () => {
    expect(countOf(1477, 'appointment')).toBe('1,477 appointments');
    expect(countOf(1, 'appointment')).toBe('1 appointment');
    expect(countOf(0, 'appointment')).toBe('0 appointments');
  });

  it('HMS-49 REQ-16 (AC-20): 147700 is grouped in lakhs, not internationally', () => {
    expect(formatCount(147700)).toBe('1,47,700');
    expect(formatCount(147700)).not.toBe('147,700');
    expect(countOf(147700, 'patient')).toBe('1,47,700 patients');
  });

  it('HMS-49 REQ-16 edge: numbers under 1,000 get no separator', () => {
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1000)).toBe('1,000');
  });

  it('HMS-49 REQ-17 edge: an irregular plural can be given', () => {
    expect(countOf(2, 'no-show', 'no-shows')).toBe('2 no-shows');
    expect(countOf(1, 'no-show', 'no-shows')).toBe('1 no-show');
  });
});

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
