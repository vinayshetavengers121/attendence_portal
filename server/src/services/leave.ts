import { Types } from 'mongoose';
import { User } from '../models';
import { LeaveRequest } from '../models/LeaveRequest';
import { ILeaveTypeSetting, LeaveTypeSetting } from '../models/LeaveTypeSetting';

export interface TypeBalance {
  code: string;
  name: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  medicalNoteAfterDays: number | null;
  /** Yearly quota plus the days carried in from last year. */
  total: number;
  /** Days carried in from last year (already included in total). */
  carriedIn: number;
  used: number;
  pending: number;
  remaining: number;
}

type TypeInfo = Pick<ILeaveTypeSetting, 'code' | 'name' | 'yearlyQuota' | 'isPaid' | 'allowHalfDay' | 'medicalNoteAfterDays'> & {
  carryForward?: boolean;
  carryForwardCap?: number | null;
};

type Leave = { leaveType: string; status: string; totalDays: number; startDate: string };

const yearOf = (l: Leave) => Number(l.startDate.slice(0, 4));

/** Never look back further than this many years when working out carry-forward. */
const MAX_LOOKBACK = 10;

/** Approved and pending requests that START in the years from `fromYear` to `year`. */
async function requestsBetween(userId: Types.ObjectId | string, fromYear: number, year: number): Promise<Leave[]> {
  return LeaveRequest.find({
    userId,
    status: { $in: ['approved', 'pending'] },
    startDate: { $gte: `${fromYear}-01-01`, $lte: `${year}-12-31` },
  }).lean();
}

/** The year the person joined (their account was created). Carry-forward only counts from then on. */
async function joinYearOf(userId: Types.ObjectId | string, fallback: number): Promise<number> {
  const u = (await User.findById(userId).select('createdAt').lean()) as { createdAt?: Date } | null;
  return u?.createdAt ? u.createdAt.getUTCFullYear() : fallback;
}

/** Days carried into `year` from earlier years for one leave type. */
function carriedInto(type: TypeInfo, leaves: Leave[], joinYear: number, year: number): number {
  if (!type.carryForward) return 0;
  let carried = 0;
  for (let y = Math.max(joinYear, year - MAX_LOOKBACK); y < year; y++) {
    const taken = leaves.filter((l) => l.leaveType === type.code && yearOf(l) === y).reduce((s, l) => s + l.totalDays, 0);
    const unused = Math.max(0, type.yearlyQuota + carried - taken);
    const cap = type.carryForwardCap;
    carried = cap == null ? unused : Math.min(cap, unused);
  }
  return carried;
}

function summarise(type: TypeInfo, leaves: Leave[], year: number, carriedIn: number): TypeBalance {
  const mine = leaves.filter((l) => l.leaveType === type.code && yearOf(l) === year);
  const used = mine.filter((l) => l.status === 'approved').reduce((s, l) => s + l.totalDays, 0);
  const pending = mine.filter((l) => l.status === 'pending').reduce((s, l) => s + l.totalDays, 0);
  const total = type.yearlyQuota + carriedIn;
  return {
    code: type.code,
    name: type.name,
    isPaid: type.isPaid,
    allowHalfDay: type.allowHalfDay,
    medicalNoteAfterDays: type.medicalNoteAfterDays ?? null,
    total,
    carriedIn,
    used,
    pending,
    remaining: total - used - pending,
  };
}

async function loadFor(userId: Types.ObjectId | string, year: number) {
  const joinYear = await joinYearOf(userId, year);
  const leaves = await requestsBetween(userId, Math.max(joinYear, year - MAX_LOOKBACK), year);
  return { joinYear, leaves };
}

/** One balance line for every active leave type, for the given year. */
export async function getBalances(userId: Types.ObjectId | string, year: number): Promise<TypeBalance[]> {
  const [types, { joinYear, leaves }] = await Promise.all([LeaveTypeSetting.find({ isActive: true }).sort({ _id: 1 }).lean(), loadFor(userId, year)]);
  return types.map((t) => summarise(t, leaves, year, carriedInto(t, leaves, joinYear, year)));
}

/** The balance line for one leave type (also works for a type that was deactivated later). null = no such type. */
export async function getBalanceForType(userId: Types.ObjectId | string, code: string, year: number): Promise<TypeBalance | null> {
  const type = await LeaveTypeSetting.findOne({ code }).lean();
  if (!type) return null;
  const { joinYear, leaves } = await loadFor(userId, year);
  return summarise(type, leaves, year, carriedInto(type, leaves, joinYear, year));
}

/** The old three-number shape (casual, sick, earned) that the current screens still read. */
export function legacyBalance(balances: TypeBalance[]) {
  const left = (code: string) => balances.find((b) => b.code === code)?.remaining ?? 0;
  return { casual: left('casual'), sick: left('sick'), earned: left('earned') };
}