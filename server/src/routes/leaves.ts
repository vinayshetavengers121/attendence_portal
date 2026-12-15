import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { LeaveRequest, LeaveType } from '../models';
import { CompanyScope, getScheduleMap } from '../services/schedule';
import { dateRange, daysBetween } from '../utils/dates';
import { HttpError, asyncHandler, zDate } from '../utils/http';

const router = Router();
router.use(requireAuth);

export const balanceKey = (t: LeaveType): 'casual' | 'sick' | 'earned' => (t === 'half_day' ? 'casual' : t);

export const leaveDto = (l: {
  _id: unknown;
  leaveType: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: string;
  reviewedAt?: Date;
  createdAt?: Date;
}) => ({
  id: String(l._id),
  leaveType: l.leaveType,
  startDate: l.startDate,
  endDate: l.endDate,
  totalDays: l.totalDays,
  reason: l.reason,
  status: l.status,
  reviewedAt: l.reviewedAt ? l.reviewedAt.toISOString() : null,
  createdAt: l.createdAt ? l.createdAt.toISOString() : null,
});

/** Working days (per the company calendar, incl. Working Saturdays and holidays) inside a range. */
export async function countWorkingDays(start: string, end: string, companyId?: CompanyScope): Promise<number> {
  const schedule = await getScheduleMap(start, end, companyId);
  return dateRange(start, end).filter((d) => schedule(d).isWorkingDay).length;
}

router.get(
  '/my',
  asyncHandler(async (req, res) => {
    const requests = await LeaveRequest.find({ userId: req.user!._id }).sort({ startDate: -1 }).lean();
    const b = req.user!.leaveBalance;
    res.json({ requests: requests.map(leaveDto), balance: { casual: b.casual, sick: b.sick, earned: b.earned } });
  }),
);

const applySchema = z
  .object({
    leaveType: z.enum(['casual', 'sick', 'earned', 'half_day']),
    startDate: zDate,
    endDate: zDate,
    reason: z.string().trim().min(3, 'Please give a short reason').max(500),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] })
  .refine((v) => v.leaveType !== 'half_day' || v.startDate === v.endDate, {
    message: 'A half day must be a single date',
    path: ['endDate'],
  })
  .refine((v) => daysBetween(v.startDate, v.endDate) <= 60, { message: 'Leave requests are limited to 60 days', path: ['endDate'] });

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = applySchema.parse(req.body);

    const workingDays = await countWorkingDays(input.startDate, input.endDate, user.companyId);
    if (workingDays === 0) throw new HttpError(400, 'The selected dates contain no working days.');
    const totalDays = input.leaveType === 'half_day' ? 0.5 : workingDays;

    const overlap = await LeaveRequest.exists({
      userId: user._id,
      status: { $in: ['pending', 'approved'] },
      startDate: { $lte: input.endDate },
      endDate: { $gte: input.startDate },
    });
    if (overlap) throw new HttpError(409, 'You already have a pending or approved leave overlapping these dates.');

    const key = balanceKey(input.leaveType);
    if (user.leaveBalance[key] < totalDays) {
      throw new HttpError(400, `Insufficient ${key} leave balance (${user.leaveBalance[key]} left, ${totalDays} requested).`);
    }

    const created = await LeaveRequest.create({ ...input, userId: user._id, totalDays, status: 'pending' });
    res.status(201).json({ request: leaveDto(created.toObject()) });
  }),
);

export default router;