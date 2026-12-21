import { HydratedDocument, Types } from 'mongoose';
import { IUser, LeaveRequest, User } from '../models';

const MAX_LEVELS = 12;

interface BossRow {
  _id: Types.ObjectId;
  name: string;
  isActive?: boolean;
  reportsTo?: Types.ObjectId | null;
  accessLevel?: string;
  companyId?: Types.ObjectId | null;
}

/** The chain of bosses starting at the given person: that person first, then their boss, and so on up. */
export async function uplineOf(startId: Types.ObjectId | string | null | undefined): Promise<BossRow[]> {
  const out: BossRow[] = [];
  const seen = new Set<string>();
  let next: string | null = startId ? String(startId) : null;
  while (next && out.length < MAX_LEVELS && !seen.has(next)) {
    seen.add(next);
    const boss: BossRow | null = await User.findById(next, { name: 1, isActive: 1, reportsTo: 1, accessLevel: 1, companyId: 1 }).lean<BossRow>();
    if (!boss) break;
    out.push(boss);
    next = boss.reportsTo ? String(boss.reportsTo) : null;
  }
  return out;
}

/** Is this person away on an approved full-day leave on that date? */
async function isOnLeave(userId: Types.ObjectId, date: string): Promise<boolean> {
  const hit = await LeaveRequest.exists({
    userId,
    status: 'approved',
    isHalfDay: { $ne: true },
    startDate: { $lte: date },
    endDate: { $gte: date },
  });
  return hit !== null;
}

async function firstAvailable(chain: BossRow[], date: string): Promise<Types.ObjectId | null> {
  for (const boss of chain) {
    if (boss.isActive === false) continue;
    if (await isOnLeave(boss._id, date)) continue;
    return boss._id;
  }
  return null;
}

/** Who should decide this person's leave: the nearest boss who is active and not on leave. null = nobody. */
export async function findApprover(requester: { reportsTo?: Types.ObjectId | null }, startDate: string): Promise<Types.ObjectId | null> {
  return firstAvailable(await uplineOf(requester.reportsTo), startDate);
}

/** Used for "escalate": the next available boss above the current approver. */
export async function nextApproverAfter(currentApproverId: Types.ObjectId | string, startDate: string): Promise<Types.ObjectId | null> {
  const chain = await uplineOf(currentApproverId);
  return firstAvailable(chain.slice(1), startDate);
}

/**
 * Can this viewer approve or reject this leave request?
 * Admin and the CEO (group head) always can. The named approver can, anyone above the requester in the chain can,
 * and an executive can for people in their own company. Nobody can decide their own leave.
 */
export async function canReview(viewer: HydratedDocument<IUser>, leave: { userId: Types.ObjectId; approverId?: Types.ObjectId | null }): Promise<boolean> {
  const viewerId = String(viewer._id);
  if (String(leave.userId) === viewerId) return false;
  if (viewer.role === 'admin' || viewer.accessLevel === 'group_head') return true;
  if (leave.approverId && String(leave.approverId) === viewerId) return true;

  const requester = await User.findById(leave.userId, { reportsTo: 1, companyId: 1 }).lean();
  if (!requester) return false;
  const above = await uplineOf(requester.reportsTo);
  if (above.some((b) => String(b._id) === viewerId)) return true;
  return viewer.accessLevel === 'executive' && !!viewer.companyId && String(requester.companyId ?? '') === String(viewer.companyId);
}