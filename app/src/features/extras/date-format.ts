/**
 * Tiny date formatter — OWNER: W5g extras.
 *
 * Implements the Moment/Obsidian token subset used by Daily notes + Templates
 * BY HAND (mandate: no moment/dayjs dependency). Supports the tokens Fable's
 * daily-note/template settings need — year/month/day/weekday/hour/minute/second
 * plus AM/PM and ordinal day — and honours `[literal]` bracket escaping so a
 * format like `[Week] w` keeps its literal text. Unmatched characters
 * (`-`, `/`, `:`, spaces) pass through untouched, so `YYYY-MM-DD` and the
 * subfolder-nesting form `YYYY/MM/YYYY-MM-DD` both work.
 *
 * This is a display/formatting helper only; it is not a full locale engine.
 */

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_MIN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** English ordinal suffix: 1 -> "1st", 2 -> "2nd", 11 -> "11th", 23 -> "23rd". */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

// Longest tokens first so YYYY beats YY, MMMM beats MMM beats MM beats M, etc.
const TOKEN =
  /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|A|a/g;

/**
 * Format `date` with a Moment-style `fmt` string. Unknown/short input falls back
 * sensibly; an empty format yields ''. Uses the environment's local time zone.
 */
export function formatDate(fmt: string, date: Date = new Date()): string {
  if (!fmt) return '';
  const year = date.getFullYear();
  const month = date.getMonth(); // 0-11
  const day = date.getDate();
  const weekday = date.getDay(); // 0-6, Sun=0
  const hours24 = date.getHours();
  const hours12 = hours24 % 12 || 12;
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();
  const isPm = hours24 >= 12;

  return fmt.replace(TOKEN, (match, literal: string | undefined): string => {
    // Bracket-escaped literal: emit its inner text verbatim.
    if (literal !== undefined) return literal;
    switch (match) {
      case 'YYYY':
        return String(year).padStart(4, '0');
      case 'YY':
        return pad2(year % 100);
      case 'MMMM':
        return MONTHS[month]!;
      case 'MMM':
        return MONTHS_SHORT[month]!;
      case 'MM':
        return pad2(month + 1);
      case 'M':
        return String(month + 1);
      case 'Do':
        return ordinal(day);
      case 'DD':
        return pad2(day);
      case 'D':
        return String(day);
      case 'dddd':
        return DAYS[weekday]!;
      case 'ddd':
        return DAYS_SHORT[weekday]!;
      case 'dd':
        return DAYS_MIN[weekday]!;
      case 'd':
        return String(weekday);
      case 'HH':
        return pad2(hours24);
      case 'H':
        return String(hours24);
      case 'hh':
        return pad2(hours12);
      case 'h':
        return String(hours12);
      case 'mm':
        return pad2(minutes);
      case 'm':
        return String(minutes);
      case 'ss':
        return pad2(seconds);
      case 's':
        return String(seconds);
      case 'A':
        return isPm ? 'PM' : 'AM';
      case 'a':
        return isPm ? 'pm' : 'am';
      default:
        return match;
    }
  });
}

/**
 * Parse a date back out of a `basename` that was produced by `formatDate` with
 * `fmt`. Supports the numeric tokens (YYYY, YY, MM, M, DD, D, HH, H, mm, m, ss,
 * s) — enough to recover the day for Daily notes prev/next navigation. Returns
 * null when the name does not match the format. Non-numeric tokens (month names,
 * weekdays) are not invertible and cause a null result.
 */
export function parseDate(fmt: string, basename: string): Date | null {
  const fields: Record<string, number> = {};
  let regexSrc = '';
  const order: string[] = [];
  let ok = true;

  // Build a capturing regex from the format, escaping literal characters.
  let lastIndex = 0;
  const re = new RegExp(TOKEN.source, 'g');
  let m: RegExpExecArray | null;
  const numericGroup: Record<string, string> = {
    YYYY: '(\\d{4})',
    YY: '(\\d{2})',
    MM: '(\\d{2})',
    M: '(\\d{1,2})',
    DD: '(\\d{2})',
    D: '(\\d{1,2})',
    HH: '(\\d{2})',
    H: '(\\d{1,2})',
    hh: '(\\d{2})',
    h: '(\\d{1,2})',
    mm: '(\\d{2})',
    m: '(\\d{1,2})',
    ss: '(\\d{2})',
    s: '(\\d{1,2})',
  };
  const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  while ((m = re.exec(fmt)) !== null) {
    regexSrc += escapeRe(fmt.slice(lastIndex, m.index));
    lastIndex = m.index + m[0].length;
    const literal = m[1];
    if (literal !== undefined) {
      regexSrc += escapeRe(literal);
      continue;
    }
    const token = m[0];
    const group = numericGroup[token];
    if (group) {
      regexSrc += group;
      order.push(token);
    } else {
      // Non-invertible token (month/weekday name, AM/PM) — bail out.
      ok = false;
      break;
    }
  }
  if (!ok) return null;
  regexSrc += escapeRe(fmt.slice(lastIndex));

  const matched = new RegExp(`^${regexSrc}$`).exec(basename);
  if (!matched) return null;
  order.forEach((token, i) => {
    fields[token] = Number(matched[i + 1]);
  });

  const now = new Date();
  const yyyy = fields['YYYY'] ?? (fields['YY'] !== undefined ? 2000 + fields['YY'] : now.getFullYear());
  const monthField = fields['MM'] ?? fields['M'];
  const dayField = fields['DD'] ?? fields['D'];
  if (monthField === undefined || dayField === undefined) return null;
  const hh = fields['HH'] ?? fields['H'] ?? 0;
  const mm = fields['mm'] ?? fields['m'] ?? 0;
  const ss = fields['ss'] ?? fields['s'] ?? 0;
  const d = new Date(yyyy, monthField - 1, dayField, hh, mm, ss, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Add `n` calendar days to a date (new Date, local time). */
export function addDays(date: Date, n: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
