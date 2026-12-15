import { Types } from 'mongoose';
import { DayCategory, Holiday, WorkSchedule } from '../models';
import { dow } from '../utils/dates';

export interface DaySchedule {
  date: string;
  isWorkingDay: boolean;
  dayCategory: DayCategory;
  label: string;
  isOverride: boolean;
}

/**
 * Whose calendar to use. A company id gives that company's calendar (its own holidays plus the
 * all-company ones). null / undefined gives the shared calendar (all-company holidays only).
 */
export type CompanyScope = string | Types.ObjectId | null | undefined;

/** Mon–Fri working, Sat/Sun off, unless an admin override exists. */
export function defaultSchedule(date: string): DaySchedule {
  const w = dow(date);
  return w === 0 || w === 6
    ? { date, isWorkingDay: false, dayCategory: 'weekend_off', label: '', isOverride: false }
    : { date, isWorkingDay: true, dayCategory: 'weekday', label: '', isOverride: false };
}

/** Loads overrides and holidays for a range once and returns a sync lookup. */
export async function getScheduleMap(start: string, end: string, companyId?: CompanyScope): Promise<(date: string) => DaySchedule> {
  const companyOid = companyId ? new Types.ObjectId(String(companyId)) : null;

  const [docs, holidays] = await Promise.all([
    WorkSchedule.find({ date: { $gte: start, $lte: end } }).lean(),
    Holiday.find({
      date: { $gte: start, $lte: end },
      isActive: true,
      companyId: companyOid ? { $in: [null, companyOid] } : null,
    }).lean(),
  ]);

  const byDate = new Map(docs.map((d) => [d.date, d]));

  // All-company holidays first, then company-specific ones, so a company's own name wins on the same date.
  const holidayName = new Map<string, string>();
  for (const h of holidays) if (!h.companyId) holidayName.set(h.date, h.name);
  for (const h of holidays) if (h.companyId) holidayName.set(h.date, h.name);

  return (date) => {
    const holiday = holidayName.get(date);
    if (holiday !== undefined) {
      return { date, isWorkingDay: false, dayCategory: 'holiday', label: holiday, isOverride: true };
    }
    const o = byDate.get(date);
    return o
      ? { date, isWorkingDay: o.isWorkingDay, dayCategory: o.dayCategory, label: o.label ?? '', isOverride: true }
      : defaultSchedule(date);
  };
}

export async function getSchedule(date: string, companyId?: CompanyScope): Promise<DaySchedule> {
  return (await getScheduleMap(date, date, companyId))(date);
}