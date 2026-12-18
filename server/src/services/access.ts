import { HydratedDocument, Types } from 'mongoose';
import { IUser, User } from '../models';

type Viewer = HydratedDocument<IUser>;

/** Everyone who reports to this person, directly or through other people (the whole chain below them). */
async function downline(rootId: string): Promise<string[]> {
  const found = new Set<string>();
  let frontier: string[] = [rootId];
  while (frontier.length > 0) {
    const rows = await User.find({ reportsTo: { $in: frontier.map((id) => new Types.ObjectId(id)) } }, { _id: 1 });
    const next: string[] = [];
    for (const row of rows) {
      const id = String(row._id);
      if (id !== rootId && !found.has(id)) {
        found.add(id);
        next.push(id);
      }
    }
    frontier = next;
  }
  return [...found];
}

/** True when this person can see everyone (admin, HR, CEO / group head). */
export function seesEveryone(viewer: Viewer): boolean {
  return viewer.role === 'admin' || viewer.accessLevel === 'hr' || viewer.accessLevel === 'group_head';
}

/**
 * The people this viewer is allowed to see, as a MongoDB filter.
 * Always includes the viewer. Deactivated people are not filtered out here; callers decide that.
 */
export async function visibleUsersFilter(viewer: Viewer): Promise<Record<string, unknown>> {
  if (seesEveryone(viewer)) return {};

  const selfId = String(viewer._id);
  const chain = await downline(selfId);
  const ids = [new Types.ObjectId(selfId), ...chain.map((id) => new Types.ObjectId(id))];
  const parts: Record<string, unknown>[] = [{ _id: { $in: ids } }];

  if (viewer.accessLevel === 'executive' && viewer.companyId) {
    parts.push({ companyId: viewer.companyId });
  }
  if (viewer.accessLevel === 'manager' && viewer.companyId && viewer.departmentId) {
    parts.push({ companyId: viewer.companyId, departmentId: viewer.departmentId });
  }
  return parts.length === 1 ? parts[0] : { $or: parts };
}

/** Can this viewer see that one person? */
export async function canSeeUser(viewer: Viewer, targetId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(targetId)) return false;
  const filter = await visibleUsersFilter(viewer);
  const hit = await User.exists({ $and: [filter, { _id: targetId }] });
  return hit !== null;
}