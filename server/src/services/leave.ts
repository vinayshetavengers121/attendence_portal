import { Types } from 'mongoose';
import { LeaveRequest } from '../models/LeaveRequest';

export type Bucket = 'casual' | 'sick' | 'earned';
export const bucketOf = (t: 'casual' | 'sick' | 'earned' | 'half_day'): Bucket => (t === 'half_day' ? 'casual' : t);

export async function computeBalances(user: {
  _id: Types.ObjectId | string;
  leaveBalance?: { casual?: number | null; sick?: number | null; earned?: number | null } | null;
}) {
  const leaves = await LeaveRequest.find({
    userId: user._id,
    status: { $in: ['approved', 'pending'] },
  }).lean();
  const out = {} as Record<Bucket, { total: number; used: number; pending: number; remaining: number }>;
  for (const b of ['casual', 'sick', 'earned'] as Bucket[]) {
    const total = user.leaveBalance?.[b] ?? 0;
    const used = leaves
      .filter((l) => bucketOf(l.leaveType) === b && l.status === 'approved')
      .reduce((s, l) => s + l.totalDays, 0);
    const pending = leaves
      .filter((l) => bucketOf(l.leaveType) === b && l.status === 'pending')
      .reduce((s, l) => s + l.totalDays, 0);
    out[b] = { total, used, pending, remaining: total - used - pending };
  }
  return out;
}
