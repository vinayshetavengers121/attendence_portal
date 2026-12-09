import { DayCategory, WorkSchedule } from '../models';
import { dow } from '../utils/dates';

export interface DaySchedule {
  date: string;
  isWorkingDay: boolean;
  dayCategory: DayCategory;
  label: string;
  isOverride: boolean;
}

/** Mon–Fri working, Sat/Sun off, unless an admin override exists. */
export function defaultSchedule(date: string): DaySchedule {
  const w = dow(date);
  return w === 0 || w === 6
    ? { date, isWorkingDay: false, dayCategory: 'weekend_off', label: '', isOverride: false }
    : { date, isWorkingDay: true, dayCategory: 'weekday', label: '', isOverride: false };
}

/** Loads overrides for a range once and returns a sync lookup. */
export async function getScheduleMap(start: string, end: string): Promise<(date: string) => DaySchedule> {
  const docs = await WorkSchedule.find({ date: { $gte: start, $lte: end } }).lean();
  const byDate = new Map(docs.map((d) => [d.date, d]));
  return (date) => {
    const o = byDate.get(date);
    return o
      ? { date, isWorkingDay: o.isWorkingDay, dayCategory: o.dayCategory, label: o.label ?? '', isOverride: true }
      : defaultSchedule(date);
  };
}

export async function getSchedule(date: string): Promise<DaySchedule> {
  return (await getScheduleMap(date, date))(date);
}
