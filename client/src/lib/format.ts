export const TZ = process.env.NEXT_PUBLIC_COMPANY_TIMEZONE ?? 'Asia/Kolkata';

const pad = (n: number) => String(n).padStart(2, '0');

export const fmtClock = (totalSeconds: number): string => {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

export const fmtHM = (minutes: number): string => {
  const m = Math.max(0, Math.round(minutes));
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
};

export const fmtTime = (iso: string | null | undefined): string =>
  iso ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) : '–';

/** "YYYY-MM-DD" for "now" in the company timezone. */
export const companyToday = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

const asUtc = (s: string) => new Date(`${s}T00:00:00Z`);

export const fmtDate = (s: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(asUtc(s));

export const fmtDateLong = (s: string) => fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const fmtRange = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtDate(a, { day: 'numeric', month: 'short' })} – ${fmtDate(b)}`);

export const addDays = (s: string, n: number): string => {
  const d = asUtc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const weekStartOf = (s: string): string => {
  const w = asUtc(s).getUTCDay();
  return addDays(s, w === 0 ? -6 : 1 - w);
};

export const monthOf = (s: string) => s.slice(0, 7);

export const addMonths = (month: string, n: number): string => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

export const fmtMonth = (month: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(asUtc(`${month}-01`));

export const LEAVE_LABEL: Record<string, string> = {
  casual: 'Casual Leave',
  sick: 'Sick Leave',
  earned: 'Earned Leave',
  half_day: 'Half Day',
};

/** The name of a leave type. Falls back to the code with spaces if the name is not known. */
export const leaveLabel = (code: string, names?: Record<string, string>): string =>
  names?.[code] ?? LEAVE_LABEL[code] ?? code.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());