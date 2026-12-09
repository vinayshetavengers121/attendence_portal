import { Types } from 'mongoose';
import { AttendanceStatus, LeaveRequest, LeaveType } from '../models';
import { DaySchedule } from './schedule';

export type DayStatus =
  | AttendanceStatus
  | 'not_checked_in'
  | 'weekend_off'
  | 'holiday'
  | 'upcoming'
  | 'missed_checkout';

export interface LeaveSpan {
  userId: Types.ObjectId;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
}

export async function approvedLeaves(start: string, end: string, userIds?: Types.ObjectId[]): Promise<LeaveSpan[]> {
  return LeaveRequest.find({
    status: 'approved',
    startDate: { $lte: end },
    endDate: { $gte: start },
    ...(userIds ? { userId: { $in: userIds } } : {}),
  }).lean();
}

export const leaveOn = (leaves: LeaveSpan[], userId: Types.ObjectId | string, date: string): LeaveSpan | undefined =>
  leaves.find((l) => String(l.userId) === String(userId) && l.startDate <= date && l.endDate >= date);

interface AttendanceLike {
  status: AttendanceStatus;
}

/**
 * Single source of truth for "what should this person's day look like?".
 * Used by the employee week strip, the admin roster and the AI digest so they never disagree.
 */
export function deriveStatus(args: {
  date: string;
  today: string;
  schedule: DaySchedule;
  attendance?: AttendanceLike | null;
  leave?: LeaveSpan;
}): DayStatus {
  const { date, today, schedule, attendance, leave } = args;
  if (attendance) {
    if (attendance.status === 'checked_in' && date < today) return 'missed_checkout';
    return attendance.status;
  }
  if (!schedule.isWorkingDay) return schedule.dayCategory === 'holiday' ? 'holiday' : 'weekend_off';
  if (leave && leave.leaveType !== 'half_day') return 'on_leave';
  if (date > today) return 'upcoming';
  if (date === today) return 'not_checked_in';
  return 'absent';
}

/** Half-day leave halves the expected hours for that day. */
export const targetFor = (dailyTargetMinutes: number, leave?: LeaveSpan): number =>
  leave?.leaveType === 'half_day' ? Math.round(dailyTargetMinutes / 2) : dailyTargetMinutes;

export const elapsedMinutes = (checkIn: Date, now = new Date()): number =>
  Math.max(0, Math.floor((now.getTime() - checkIn.getTime()) / 60_000));

export const attendanceDto = (
  date: string,
  status: DayStatus,
  a?: { checkInTime?: Date | null; checkOutTime?: Date | null; totalMinutes?: number } | null,
) => ({
  date,
  status,
  checkInTime: a?.checkInTime ? a.checkInTime.toISOString() : null,
  checkOutTime: a?.checkOutTime ? a.checkOutTime.toISOString() : null,
  totalMinutes: a?.totalMinutes ?? 0,
});
