import { env } from '../config';

const TZ = env.tz;

/** Calendar date (YYYY-MM-DD) in the company timezone. */
export function dateStr(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export const isDateStr = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));

/** Day of week for a YYYY-MM-DD string: 0 = Sunday ... 6 = Saturday */
export const dow = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();

export function addDays(date: string, n: number): string {
  const t = new Date(date + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const d = dow(date);
  return addDays(date, d === 0 ? -6 : 1 - d);
}

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  let d = start;
  while (d <= end && out.length < 400) {
    out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

function tzOffsetMs(d: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(d);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Build a UTC Date from a company-local date + "HH:MM". */
export function zonedTime(date: string, hhmm: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  return new Date(guess - tzOffsetMs(new Date(guess)));
}

/** Minutes since local midnight (company timezone). */
export function localMinutes(d: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hourCycle: 'h23',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(d);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return g('hour') * 60 + g('minute');
}

export const hhmmToMinutes = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};
