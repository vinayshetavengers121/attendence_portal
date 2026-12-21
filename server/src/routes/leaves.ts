import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { LeaveRequest, LeaveTypeSetting } from '../models';
import { findApprover } from '../services/approvals';
import { getBalanceForType, getBalances, legacyBalance } from '../services/leave';
import { CompanyScope, getScheduleMap } from '../services/schedule';
import { dateRange, daysBetween, todayStr } from '../utils/dates';
import { HttpError, asyncHandler, zDate } from '../utils/http';

const router = Router();
router.use(requireAuth);

export const leaveDto = (l: {
  _id: unknown;
  leaveType: string;
  isHalfDay?: boolean;
  needsMedicalNote?: boolean;
  approverId?: unknown;
  decisionNote?: string;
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
  isHalfDay: l.isHalfDay === true,
  needsMedicalNote: l.needsMedicalNote === true,
  approverId: l.approverId ? String(l.approverId) : null,
  decisionNote: l.decisionNote ?? '',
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

/** The leave types a person can choose from when applying. */
router.get(
  '/types',
  asyncHandler(async (_req, res) => {
    const types = await LeaveTypeSetting.find({ isActive: true }).sort({ _id: 1 }).lean();
    res.json({
      types: types.map((t) => ({
        code: t.code,
        name: t.name,
        yearlyQuota: t.yearlyQuota,
        isPaid: t.isPaid,
        allowHalfDay: t.allowHalfDay,
        medicalNoteAfterDays: t.medicalNoteAfterDays ?? null,
      })),
    });
  }),
);

router.get(
  '/my',
  asyncHandler(async (req, res) => {
    const year = z.coerce.number().int().min(2000).max(2100).default(Number(todayStr().slice(0, 4))).parse(req.query.year);
    const requests = await LeaveRequest.find({ userId: req.user!._id }).sort({ startDate: -1 }).lean();
    const balances = await getBalances(req.user!._id, year);
    res.json({ year, requests: requests.map(leaveDto), balances, balance: legacyBalance(balances) });
  }),
);

const applySchema = z
  .object({
    leaveType: z.string().trim().toLowerCase().min(1).max(40),
    isHalfDay: z.boolean().optional(),
    startDate: zDate,
    endDate: zDate,
    reason: z.string().trim().min(3, 'Please give a short reason').max(500),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] })
  .refine((v) => daysBetween(v.startDate, v.endDate) <= 60, { message: 'Leave requests are limited to 60 days', path: ['endDate'] });

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = applySchema.parse(req.body);

    // The old screens send "half_day" as a type. It means a half day of casual leave.
    const isHalfDay = input.isHalfDay === true || input.leaveType === 'half_day';
    const code = input.leaveType === 'half_day' ? 'casual' : input.leaveType;

    const type = await LeaveTypeSetting.findOne({ code });
    if (!type || !type.isActive) throw new HttpError(400, 'This leave type is not available.');
    if (isHalfDay && !type.allowHalfDay) throw new HttpError(400, `${type.name} cannot be taken as a half day.`);
    if (isHalfDay && input.startDate !== input.endDate) throw new HttpError(400, 'A half day must be a single date.');

    const workingDays = await countWorkingDays(input.startDate, input.endDate, user.companyId);
    if (workingDays === 0) throw new HttpError(400, 'The selected dates contain no working days.');
    const totalDays = isHalfDay ? 0.5 : workingDays;

    const overlap = await LeaveRequest.exists({
      userId: user._id,
      status: { $in: ['pending', 'approved'] },
      startDate: { $lte: input.endDate },
      endDate: { $gte: input.startDate },
    });
    if (overlap) throw new HttpError(409, 'You already have a pending or approved leave overlapping these dates.');

    // Paid leave is limited by the yearly quota. Unpaid leave has no limit.
    if (type.isPaid) {
      const bal = await getBalanceForType(user._id, code, Number(input.startDate.slice(0, 4)));
      if (bal && bal.remaining < totalDays) {
        throw new HttpError(400, `Not enough ${type.name} left (${bal.remaining} left, ${totalDays} requested).`);
      }
    }

    const needsMedicalNote = type.medicalNoteAfterDays != null && totalDays > type.medicalNoteAfterDays;
    const created = await LeaveRequest.create({
      userId: user._id,
      leaveType: code,
      isHalfDay,
      startDate: input.startDate,
      endDate: input.endDate,
      totalDays,
      reason: input.reason,
      needsMedicalNote,
      approverId: await findApprover(user, input.startDate),
      status: 'pending',
    });
    res.status(201).json({ request: leaveDto(created.toObject()) });
  }),
);

export default router;