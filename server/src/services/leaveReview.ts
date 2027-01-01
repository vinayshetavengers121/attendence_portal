import { HydratedDocument, isValidObjectId } from 'mongoose';
import { Attendance, IUser, LeaveRequest, User } from '../models';
import { dateRange } from '../utils/dates';
import { HttpError } from '../utils/http';
import { canReview } from './approvals';
import { getBalanceForType } from './leave';
import { niceRange, notify } from './notifications';
import { getScheduleMap } from './schedule';

/**
 * Approve or reject a leave request. Used by the admin screens and by managers.
 * Checks the reviewer is allowed, claims the request so two people cannot both decide it,
 * checks the yearly quota for paid leave, and marks the days as On Leave when approved.
 * When the decision is saved, the employee gets a notification.
 */
export async function reviewLeave(id: string, status: 'approved' | 'rejected', reviewer: HydratedDocument<IUser>, note = '') {
  if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid leave id');
  const existing = await LeaveRequest.findById(id);
  if (!existing) throw new HttpError(404, 'Leave request not found');
  if (!(await canReview(reviewer, existing))) throw new HttpError(403, 'You cannot decide this leave request.');

  const leave = await LeaveRequest.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status, reviewedBy: reviewer._id, reviewedAt: new Date(), decisionNote: note.trim().slice(0, 500) } },
    { new: true },
  );
  if (!leave) throw new HttpError(409, 'This request has already been reviewed.');

  if (status === 'approved') {
    // Paid leave must still fit inside the yearly quota (this request already counts as approved here).
    const bal = await getBalanceForType(leave.userId, leave.leaveType, Number(leave.startDate.slice(0, 4)));
    if (bal && bal.isPaid && bal.remaining < 0) {
      await LeaveRequest.updateOne({ _id: leave._id }, { $set: { status: 'pending', decisionNote: '' }, $unset: { reviewedBy: 1, reviewedAt: 1 } });
      throw new HttpError(400, `Employee has insufficient ${bal.name} balance.`);
    }

    // Mark the working days in the range as On Leave (half days still expect a shorter shift).
    // "Working days" follow the calendar of the employee's own company.
    if (!leave.isHalfDay) {
      const owner = await User.findById(leave.userId, { companyId: 1 }).lean();
      const schedule = await getScheduleMap(leave.startDate, leave.endDate, owner?.companyId);
      const days = dateRange(leave.startDate, leave.endDate).filter((d) => schedule(d).isWorkingDay);
      if (days.length) {
        await Attendance.bulkWrite(
          days.map((date) => ({
            updateOne: {
              filter: { userId: leave.userId, date },
              update: { $setOnInsert: { userId: leave.userId, date, status: 'on_leave', totalMinutes: 0 } },
              upsert: true,
            },
          })),
        );
      }
    }
  }

  // Tell the employee.
  const noteText = leave.decisionNote ? ` · Note: ${leave.decisionNote}` : '';
  await notify(leave.userId, {
    type: status === 'approved' ? 'leave_approved' : 'leave_rejected',
    title: status === 'approved' ? 'Your leave was approved' : 'Your leave was rejected',
    body: `${niceRange(leave.startDate, leave.endDate)} · by ${reviewer.name}${noteText}`,
    link: '/leaves',
  });
  return leave;
}