import { Types } from 'mongoose';
import { LeaveRequest } from '../models/LeaveRequest';
import { ILeaveTypeSetting, LeaveTypeSetting } from '../models/LeaveTypeSetting';

export interface TypeBalance {
  code: string;
  name: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  medicalNoteAfterDays: number | null;
  total: number;
  used: number;
  pending: number;
  remaining: number;
}

type TypeInfo = Pick<ILeaveTypeSetting, 'code' | 'name' | 'yearlyQuota' | 'isPaid' | 'allowHalfDay' | 'medicalNoteAfterDays'>;

/** Approved and pending requests that START in the given year. */
async function requestsInYear(userId: Types.ObjectId | string, year: number) {
  return LeaveRequest.find({
    userId,
    status: { $in: ['approved', 'pending'] },
    startDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  }).lean();
}

function summarise(type: TypeInfo, leaves: { leaveType: string; status: string; totalDays: number }[]): TypeBalance {
  const mine = leaves.filter((l) => l.leaveType === type.code);
  const used = mine.filter((l) => l.status === 'approved').reduce((s, l) => s + l.totalDays, 0);
  const pending = mine.filter((l) => l.status === 'pending').reduce((s, l) => s + l.totalDays, 0);
  const total = type.yearlyQuota;
  return {
    code: type.code,
    name: type.name,
    isPaid: type.isPaid,
    allowHalfDay: type.allowHalfDay,
    medicalNoteAfterDays: type.medicalNoteAfterDays ?? null,
    total,
    used,
    pending,
    remaining: total - used - pending,
  };
}

/** One balance line for every active leave type, for the given year. */
export async function getBalances(userId: Types.ObjectId | string, year: number): Promise<TypeBalance[]> {
  const [types, leaves] = await Promise.all([LeaveTypeSetting.find({ isActive: true }).sort({ _id: 1 }).lean(), requestsInYear(userId, year)]);
  return types.map((t) => summarise(t, leaves));
}

/** The balance line for one leave type (also works for a type that was deactivated later). null = no such type. */
export async function getBalanceForType(userId: Types.ObjectId | string, code: string, year: number): Promise<TypeBalance | null> {
  const type = await LeaveTypeSetting.findOne({ code }).lean();
  if (!type) return null;
  return summarise(type, await requestsInYear(userId, year));
}

/** The old three-number shape (casual, sick, earned) that the current screens still read. */
export function legacyBalance(balances: TypeBalance[]) {
  const left = (code: string) => balances.find((b) => b.code === code)?.remaining ?? 0;
  return { casual: left('casual'), sick: left('sick'), earned: left('earned') };
}