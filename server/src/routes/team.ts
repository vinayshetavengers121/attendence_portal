import { Router } from 'express';
import { Attendance, DailyTaskLog, User } from '../models';
import { requireAuth } from '../middleware/auth';
import { visibleUsersFilter } from '../services/access';
import { approvedLeaves, attendanceDto, deriveStatus, elapsedMinutes, leaveOn, targetFor } from '../services/attendance';
import { getSchedule } from '../services/schedule';
import { asyncHandler, zDate } from '../utils/http';
import { todayStr } from '../utils/dates';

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

export default router;