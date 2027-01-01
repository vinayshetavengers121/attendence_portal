import { Types } from 'mongoose';
import { Notification } from '../models';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01-14" becomes "14 Jan 2027". */
export function niceDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** One date, or a range such as "14 Jan 2027 – 16 Jan 2027". */
export function niceRange(start: string, end: string): string {
  return start === end ? niceDate(start) : `${niceDate(start)} – ${niceDate(end)}`;
}

/**
 * Puts a message in someone's notification bell.
 * Never throws: a problem with notifications must not break the leave request that caused it.
 */
export async function notify(userId: unknown, n: { type: string; title: string; body?: string; link?: string }): Promise<void> {
  if (!userId) return;
  try {
    await Notification.create({
      userId: new Types.ObjectId(String(userId)),
      type: n.type,
      title: n.title,
      body: n.body ?? '',
      link: n.link ?? '',
    });
  } catch (err) {
    console.error('[notify] could not save a notification', err);
  }
}