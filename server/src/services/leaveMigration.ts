import { LeaveRequest } from '../models';

/** Old half-day requests used the type "half_day". They become a half day of casual leave. Safe to run every start. */
export async function migrateLegacyLeaves(): Promise<number> {
  const result = await LeaveRequest.updateMany({ leaveType: 'half_day' }, { $set: { leaveType: 'casual', isHalfDay: true } });
  return result.modifiedCount;
}