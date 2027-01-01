import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Attendance, DailyTaskLog, LeaveRequest, User } from '../models';
import { requireAuth } from '../middleware/auth';
import { visibleUsersFilter } from '../services/access';
import { canReview, nextApproverAfter } from '../services/approvals';
import { approvedLeaves, attendanceDto, deriveStatus, elapsedMinutes, leaveOn, targetFor } from '../services/attendance';
import { TypeBalance, getBalances } from '../services/leave';
import { reviewLeave } from '../services/leaveReview';
import { niceRange, notify } from '../services/notifications';
import { getSchedule } from '../services/schedule';
import { todayStr } from '../utils/dates';
import { HttpError, asyncHandler, zDate } from '../utils/http';
import { leaveDto } from './leaves';

const router = Router();
router.use(requireAuth);

/** The people the signed-in person is allowed to see (themselves included). */
router.get(
  '/members',
  asyncHandler(async (req, res) => {
    const viewer = req.user!;
    const filter = await visibleUsersFilter(viewer);
    const people = await User.find({ $and: [filter, { isActive: { $ne: false } }] }).sort({ name: 1 });
    res.json({
      members: people.map((p) => ({
        id: String(p._id),
        name: p.name,
        email: p.email,
        designation: p.designation,
        department: p.department,
        companyId: p.companyId ? String(p.companyId) : null,
        departmentId: p.departmentId ? String(p.departmentId) : null,
        reportsTo: p.reportsTo ? String(p.reportsTo) : null,
        accessLevel: p.accessLevel ?? 'employee',
      })),
    });
  }),
);

/** Attendance for one day for the people the signed-in person may see. The person themselves is left out. */
router.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const viewer = req.user!;
    const date = req.query.date ? zDate.parse(String(req.query.date)) : todayStr();
    const today = todayStr();
    const now = new Date();

    const scope = await visibleUsersFilter(viewer);
    const people = await User.find({
      $and: [scope, { isActive: { $ne: false } }, { role: 'employee' }, { _id: { $ne: viewer._id } }],
    })
      .sort({ name: 1 })
      .lean();

    const ids = people.map((p) => p._id);
    const [schedule, records, leaves, logs] = await Promise.all([
      getSchedule(date),
      Attendance.find({ date, userId: { $in: ids } }).lean(),
      approvedLeaves(date, date),
      DailyTaskLog.find({ date, userId: { $in: ids }, 'tasks.0': { $exists: true } }, { userId: 1 }).lean(),
    ]);
    const recByUser = new Map(records.map((r) => [String(r.userId), r]));
    const logged = new Set(logs.map((l) => String(l.userId)));

    // Each company has its own holidays, so every person is judged against their own company's calendar.
    const companyKeys = [...new Set(people.map((e) => (e.companyId ? String(e.companyId) : '')).filter(Boolean))];
    const companySchedules = new Map(await Promise.all(companyKeys.map(async (key) => [key, await getSchedule(date, key)] as const)));

    const rows = people.map((e) => {
      const rec = recByUser.get(String(e._id));
      const leave = leaveOn(leaves, e._id, date);
      const mySchedule = e.companyId ? companySchedules.get(String(e.companyId)) ?? schedule : schedule;
      const status = deriveStatus({ date, today, schedule: mySchedule, attendance: rec, leave });
      return {
        userId: String(e._id),
        name: e.name,
        email: e.email,
        department: e.department,
        designation: e.designation,
        ...attendanceDto(date, status, rec),
        elapsedMinutes: status === 'checked_in' && rec?.checkInTime ? elapsedMinutes(rec.checkInTime, now) : rec?.totalMinutes ?? 0,
        targetMinutes: targetFor(e.dailyTargetMinutes, leave),
        leaveType: leave?.leaveType ?? null,
        hasTaskLog: logged.has(String(e._id)),
      };
    });

    const count = (...s: string[]) => rows.filter((r) => s.includes(r.status)).length;
    res.json({
      date,
      serverTime: now.toISOString(),
      kpis: {
        totalStaff: rows.length,
        checkedInNow: count('checked_in'),
        completed: count('present', 'short_hours'),
        onLeave: count('on_leave'),
        notCheckedIn: count('not_checked_in', 'absent', 'missed_checkout'),
      },
      rows,
    });
  }),
);

/* ---------------------------------- Leaves ---------------------------------- */

/**
 * scope=mine (default): pending requests waiting for the signed-in person.
 * scope=team: requests from everyone the person may see (optionally ?status=pending|approved|rejected).
 */
router.get(
  '/leaves',
  asyncHandler(async (req, res) => {
    const viewer = req.user!;
    const scope = z.enum(['mine', 'team']).default('mine').parse(req.query.scope || undefined);
    const status = z.enum(['pending', 'approved', 'rejected']).optional().parse(req.query.status || undefined);

    let requests;
    if (scope === 'mine') {
      requests = await LeaveRequest.find({ approverId: viewer._id, status: 'pending' }).sort({ startDate: 1 }).limit(500).lean();
    } else {
      const people = await User.find({ $and: [await visibleUsersFilter(viewer), { _id: { $ne: viewer._id } }] }, { _id: 1 }).lean();
      requests = await LeaveRequest.find({ userId: { $in: people.map((p) => p._id) }, ...(status ? { status } : {}) })
        .sort({ startDate: -1 })
        .limit(500)
        .lean();
    }

    const nameIds = new Set<string>();
    for (const r of requests) {
      nameIds.add(String(r.userId));
      if (r.approverId) nameIds.add(String(r.approverId));
    }
    const users = await User.find({ _id: { $in: [...nameIds] } }, { name: 1, designation: 1 }).lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));

    const cache = new Map<string, TypeBalance[]>();
    const balancesFor = async (userId: string, year: number) => {
      const key = `${userId}:${year}`;
      if (!cache.has(key)) cache.set(key, await getBalances(userId, year));
      return cache.get(key)!;
    };

    const rows = [];
    for (const r of requests) {
      const emp = byId.get(String(r.userId));
      const approver = r.approverId ? byId.get(String(r.approverId)) : undefined;
      const balances = await balancesFor(String(r.userId), Number(r.startDate.slice(0, 4)));
      const line = balances.find((b) => b.code === r.leaveType);
      const pending = r.status === 'pending';
      rows.push({
        ...leaveDto(r),
        employee: { id: String(r.userId), name: emp?.name ?? 'Unknown', designation: emp?.designation ?? '' },
        approverName: approver?.name ?? null,
        canReview: pending && (await canReview(viewer, r)),
        canEscalate: pending && !!r.approverId && String(r.approverId) === String(viewer._id),
        leaveLeft: line && line.isPaid ? line.remaining : null,
      });
    }
    res.json({ requests: rows });
  }),
);

/** Approve or reject a request (with an optional note). Allowed for the approver, bosses above, executives of the same company, the CEO and admin. */
router.patch(
  '/leaves/:id',
  asyncHandler(async (req, res) => {
    const body = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(500).optional() }).parse(req.body);
    const leave = await reviewLeave(req.params.id, body.status, req.user!, body.note ?? '');
    res.json({ request: leaveDto(leave.toObject()) });
  }),
);

/** The person a request is waiting for can pass it to the next boss up. The next boss is notified. */
router.post(
  '/leaves/:id/escalate',
  asyncHandler(async (req, res) => {
    const viewer = req.user!;
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid leave id');
    const leave = await LeaveRequest.findById(id);
    if (!leave) throw new HttpError(404, 'Leave request not found');
    if (leave.status !== 'pending') throw new HttpError(409, 'This request has already been reviewed.');
    if (!leave.approverId || String(leave.approverId) !== String(viewer._id)) {
      throw new HttpError(403, 'Only the person this request is waiting for can pass it on.');
    }
    const next = await nextApproverAfter(leave.approverId, leave.startDate);
    if (!next) throw new HttpError(400, 'There is nobody above you to pass this request to.');
    leave.approverId = next;
    await leave.save();

    const employee = await User.findById(leave.userId, { name: 1 }).lean();
    await notify(next, {
      type: 'leave_passed_on',
      title: `${employee?.name ?? 'An employee'}'s leave needs your decision`,
      body: `${niceRange(leave.startDate, leave.endDate)} · passed on by ${viewer.name}`,
      link: '/team/leaves',
    });

    res.json({ request: leaveDto(leave.toObject()) });
  }),
);

export default router;