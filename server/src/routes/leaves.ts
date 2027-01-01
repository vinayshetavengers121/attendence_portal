import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { LeaveRequest, LeaveTypeSetting, User } from '../models';
import { findApprover } from '../services/approvals';
import { getBalanceForType, getBalances, legacyBalance } from '../services/leave';
import { niceRange, notify } from '../services/notifications';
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
  reviewedByName?: string;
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
  reviewedByName: l.reviewedByName ?? '',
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

    // Look up the names of the people who decided these requests.
    const reviewerIds = [...new Set(requests.filter((r) => r.reviewedBy).map((r) => String(r.reviewedBy)))];
    const people = reviewerIds.length > 0 ? await User.find({ _id: { $in: reviewerIds } }).select('name').lean() : [];
    const nameOf = new Map(people.map((p) => [String(p._id), p.name as string]));

    const balances = await getBalances(req.user!._id, year);
    res.json({
      year,
      requests: requests.map((r) => leaveDto({ ...r, reviewedByName: r.reviewedBy ? nameOf.get(String(r.reviewedBy)) : undefined })),
      balances,
      balance: legacyBalance(balances),
    });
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

type ApplyInput = z.infer<typeof applySchema>;

/**
 * Checks a leave request and works out the saved fields.
 * Used both when applying and when editing.
 * When editing, `editing` is the old request: it is ignored in the overlap check,
 * and its own pending days are not counted twice against the balance.
 */
async function prepareLeave(
  user: NonNullable<Express.Request['user']>,
  input: ApplyInput,
  editing?: { _id: unknown; leaveType: string; startDate: string; totalDays: number },
) {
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
    ...(editing ? { _id: { $ne: editing._id } } : {}),
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: input.endDate },
    endDate: { $gte: input.startDate },
  });
  if (overlap) throw new HttpError(409, 'You already have a pending or approved leave overlapping these dates.');

  // Paid leave is limited by the yearly quota. Unpaid leave has no limit.
  if (type.isPaid) {
    const year = Number(input.startDate.slice(0, 4));
    const bal = await getBalanceForType(user._id, code, year);
    if (bal) {
      // The old version of this request is still counted as pending, so give its days back first.
      const giveBack = editing && editing.leaveType === code && Number(editing.startDate.slice(0, 4)) === year ? editing.totalDays : 0;
      const remaining = bal.remaining + giveBack;
      if (remaining < totalDays) {
        throw new HttpError(400, `Not enough ${type.name} left (${remaining} left, ${totalDays} requested).`);
      }
    }
  }

  const needsMedicalNote = type.medicalNoteAfterDays != null && totalDays > type.medicalNoteAfterDays;
  return {
    leaveType: code,
    isHalfDay,
    startDate: input.startDate,
    endDate: input.endDate,
    totalDays,
    reason: input.reason,
    needsMedicalNote,
    approverId: await findApprover(user, input.startDate),
  };
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const input = applySchema.parse(req.body);
    const fields = await prepareLeave(user, input);
    const created = await LeaveRequest.create({ userId: user._id, ...fields, status: 'pending' });

    // Tell the boss who has to decide.
    await notify(created.approverId, {
      type: 'leave_applied',
      title: `${user.name} applied for leave`,
      body: `${niceRange(created.startDate, created.endDate)} · ${created.totalDays} day(s) · “${created.reason}”`,
      link: '/team/leaves',
    });

    res.status(201).json({ request: leaveDto(created.toObject()) });
  }),
);

/** Finds one of MY requests that is still pending (only those can be changed). */
async function myPendingRequest(userId: unknown, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid request id.');
  const found = await LeaveRequest.findOne({ _id: id, userId });
  if (!found) throw new HttpError(404, 'Leave request not found.');
  if (found.status !== 'pending') throw new HttpError(409, 'Only a request that is still pending can be changed.');
  return found;
}

/** Edit my own pending request (fix a typo, change dates or type). */
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const found = await myPendingRequest(user._id, String(req.params.id));
    const oldApprover = found.approverId ? String(found.approverId) : '';
    const input = applySchema.parse(req.body);
    const fields = await prepareLeave(user, input, found);
    found.set(fields);
    await found.save();

    // If the request now goes to a different boss, that boss is told.
    if (found.approverId && String(found.approverId) !== oldApprover) {
      await notify(found.approverId, {
        type: 'leave_applied',
        title: `${user.name} applied for leave`,
        body: `${niceRange(found.startDate, found.endDate)} · ${found.totalDays} day(s) · “${found.reason}”`,
        link: '/team/leaves',
      });
    }

    res.json({ request: leaveDto(found.toObject()) });
  }),
);

/** Cancel my own pending request (it is removed). */
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const found = await myPendingRequest(req.user!._id, String(req.params.id));
    await found.deleteOne();
    res.json({ ok: true });
  }),
);

export default router;