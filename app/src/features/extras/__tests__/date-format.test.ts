/**
 * Date formatter tests — OWNER: W5g extras.
 * Hand-rolled Moment-subset tokens + inverse parse for daily-note navigation.
 */
import { describe, expect, it } from 'vitest';
import { addDays, formatDate, parseDate } from '../date-format';

const AM = new Date(2026, 6, 12, 9, 5, 3); // Sun 12 Jul 2026, 09:05:03
const PM = new Date(2026, 6, 12, 13, 5, 0); // 13:05
const SAT = new Date(2000, 0, 1); // Sat 1 Jan 2000 (known weekday)

describe('formatDate — tokens', () => {
  it('formats the common daily-note pattern', () => {
    expect(formatDate('YYYY-MM-DD', AM)).toBe('2026-07-12');
  });

  it('handles year/month/day widths', () => {
    expect(formatDate('YYYY', AM)).toBe('2026');
    expect(formatDate('YY', AM)).toBe('26');
    expect(formatDate('M/D', AM)).toBe('7/12');
    expect(formatDate('MM.DD', AM)).toBe('07.12');
  });

  it('formats month names', () => {
    expect(formatDate('MMMM', AM)).toBe('July');
    expect(formatDate('MMM', AM)).toBe('Jul');
  });

  it('formats weekday names from a known date', () => {
    expect(formatDate('dddd', SAT)).toBe('Saturday');
    expect(formatDate('ddd', SAT)).toBe('Sat');
    expect(formatDate('dd', SAT)).toBe('Sa');
  });

  it('formats 24h and 12h clocks', () => {
    expect(formatDate('HH:mm:ss', AM)).toBe('09:05:03');
    expect(formatDate('H:m:s', AM)).toBe('9:5:3');
    expect(formatDate('h:mm A', AM)).toBe('9:05 AM');
    expect(formatDate('h:mm A', PM)).toBe('1:05 PM');
    expect(formatDate('hh a', PM)).toBe('01 pm');
  });

  it('formats ordinal day', () => {
    expect(formatDate('Do', new Date(2026, 6, 1))).toBe('1st');
    expect(formatDate('Do', new Date(2026, 6, 2))).toBe('2nd');
    expect(formatDate('Do', new Date(2026, 6, 3))).toBe('3rd');
    expect(formatDate('Do', new Date(2026, 6, 11))).toBe('11th');
    expect(formatDate('Do', new Date(2026, 6, 23))).toBe('23rd');
  });

  it('honours [bracket] literals and passthrough separators', () => {
    expect(formatDate('[Year] YYYY', AM)).toBe('Year 2026');
    expect(formatDate('YYYY [at] HH:mm', AM)).toBe('2026 at 09:05');
    expect(formatDate('MMMM D, YYYY', AM)).toBe('July 12, 2026');
  });

  it('supports subfolder-nesting formats (slashes pass through)', () => {
    expect(formatDate('YYYY/MM/YYYY-MM-DD', AM)).toBe('2026/07/2026-07-12');
  });

  it('returns empty string for an empty format', () => {
    expect(formatDate('', AM)).toBe('');
  });
});

describe('parseDate — inverse of numeric formats', () => {
  it('recovers a date from YYYY-MM-DD', () => {
    const d = parseDate('YYYY-MM-DD', '2026-07-12');
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2026);
    expect(d!.getMonth()).toBe(6);
    expect(d!.getDate()).toBe(12);
  });

  it('round-trips format -> parse (date part)', () => {
    const src = new Date(2027, 11, 3);
    const parsed = parseDate('YYYY-MM-DD', formatDate('YYYY-MM-DD', src));
    expect(parsed).not.toBeNull();
    expect(parsed!.getFullYear()).toBe(2027);
    expect(parsed!.getMonth()).toBe(11);
    expect(parsed!.getDate()).toBe(3);
  });

  it('parses slash-nested formats', () => {
    const d = parseDate('YYYY/MM/DD', '2026/07/12');
    expect(d).not.toBeNull();
    expect(d!.getDate()).toBe(12);
  });

  it('returns null on a non-matching name', () => {
    expect(parseDate('YYYY-MM-DD', 'hello world')).toBeNull();
    expect(parseDate('YYYY-MM-DD', '2026-07')).toBeNull();
  });

  it('returns null for non-invertible tokens (month/weekday names)', () => {
    expect(parseDate('MMMM D, YYYY', 'July 12, 2026')).toBeNull();
  });
});

describe('addDays', () => {
  it('steps forward and back across a month boundary', () => {
    expect(formatDate('YYYY-MM-DD', addDays(new Date(2026, 6, 12), 1))).toBe('2026-07-13');
    expect(formatDate('YYYY-MM-DD', addDays(new Date(2026, 6, 12), -1))).toBe('2026-07-11');
    expect(formatDate('YYYY-MM-DD', addDays(new Date(2026, 6, 31), 1))).toBe('2026-08-01');
  });
});
