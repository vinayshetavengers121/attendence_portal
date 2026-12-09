import { config } from '../config';

/** All calendar dates are "YYYY-MM-DD" strings in the company timezone. */

export const ymd = (d: Date, tz = config.companyTz): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export const todayStr = (): string => ymd(new Date());

const toUtc = (s: string): Date => new Date(`${s}T00:00:00Z`);

export const isDateStr = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toUtc(s).getTime()) && toUtc(s).toISOString().slice(0, 10) === s;

/** 0 = Sunday … 6 = Saturday */
export const dow = (s: string): number => toUtc(s).getUTCDay();

export const addDays = (s: string, n: number): string => {
  const d = toUtc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Monday of the week containing `s`. */
export const weekStart = (s: string): string => {
  const w = dow(s);
  return addDays(s, w === 0 ? -6 : 1 - w);
};

/** Inclusive list of dates. Callers must validate start <= end and cap the span. */
export const dateRange = (start: string, end: string): string[] => {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
};

export const daysBetween = (start: string, end: string): number =>
  Math.round((toUtc(end).getTime() - toUtc(start).getTime()) / 86_400_000);

/** Minutes since local midnight (company tz) of an instant. */
export const minutesOfDay = (d: Date, tz = config.companyTz): number => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(d)
    .split(':')
    .map(Number);
  return h * 60 + m;
};

export const parseHHMM = (s: string): number => {
  const [h, m] = s.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const fmtHHMM = (d: Date, tz = config.companyTz): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

function tzOffsetMs(at: Date, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - (at.getTime() - at.getMilliseconds());
}

/** The instant at which the company-timezone wall clock reads `date` + `minutes` after midnight. */
export function zonedTime(date: string, minutes: number, tz = config.companyTz): Date {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  return new Date(guess - tzOffsetMs(new Date(guess), tz));
}
