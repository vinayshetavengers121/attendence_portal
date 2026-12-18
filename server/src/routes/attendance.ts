import { Router } from 'express';
import { config } from '../config';
import { Attendance, DailyTaskLog } from '../models';
import { requireAuth } from '../middleware/auth';
import { approvedLeaves, attendanceDto, deriveStatus, elapsedMinutes, leaveOn, targetFor } from '../services/attendance';
import { getSchedule, getScheduleMap } from '../services/schedule';
import { addDays, dateRange, todayStr, weekStart } from '../utils/dates';
import { HttpError, asyncHandler, zDate } from '../utils/http';

const router = Router();
router.use(requireAuth);

const hasTasks = async (userId: unknown, date: string) =>
  !!(await DailyTaskLog.exists({ userId, date, 'tasks.0': { $exists: true } }));

/** Today's schedule rule + the caller's attendance record. `serverTime` lets the client correct for clock skew. */
router.get(
  '/today',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const date = todayStr();
    const [schedule, rec, leaves, tasksDone] = await Promise.all([
      getSchedule(date, user.companyId),
      Attendance.findOne({ userId: user._id, date }).lean(),
      approvedLeaves(date, date, [user._id]),
      hasTasks(user._id, date),
    ]);
    const leave = leaveOn(leaves, user._id, date);
    const status = deriveStatus({ date, today: date, schedule, attendance: rec, leave });
    res.json({
      date,
      serverTime: new Date().toISOString(),
      timezone: config.companyTz,
      status,
      schedule,
      attendance: rec ? attendanceDto(date, status, rec) : null,
            leave: leave ? { leaveType: leave.leaveType, isHalfDay: leave.isHalfDay === true, startDate: leave.startDate, endDate: leave.endDate } : null,
      targetMinutes: targetFor(user.dailyTargetMinutes, leave),
      hasTaskLog: tasksDone,
    });
  }),
);

router.post(
  '/check-in',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const date = todayStr();
    const schedule = await getSchedule(date, user.companyId);
    if (!schedule.isWorkingDay) {
      const what = schedule.dayCategory === 'holiday' ? `a holiday${schedule.label ? ` (${schedule.label})` : ''}` : 'a weekly off';
      throw new HttpError(400, `Today is ${what}. Check-in is only available on working days.`);
    }
    const leave = leaveOn(await approvedLeaves(date, date, [user._id]), user._id, date);
        if (leave && !leave.isHalfDay) throw new HttpError(409, 'You are on approved leave today.');

    const existing = await Attendance.findOne({ userId: user._id, date });
    if (existing?.checkInTime) throw new HttpError(409, 'You have already checked in today.');
    if (existing?.status === 'on_leave') throw new HttpError(409, 'You are on approved leave today.');

    // Server clock is the only clock that counts.
    const now = new Date();
    let rec = existing;
    if (rec) {
      // A placeholder record (e.g. "absent") with no session started: allow the check-in.
      rec.set({ checkInTime: now, status: 'checked_in', totalMinutes: 0 });
      await rec.save();
    } else {
      try {
        rec = await Attendance.create({ userId: user._id, date, checkInTime: now, status: 'checked_in', totalMinutes: 0 });
      } catch (err) {
        if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'You have already checked in today.');
        throw err;
      }
    }
    res.status(201).json({ serverTime: now.toISOString(), attendance: attendanceDto(date, 'checked_in', rec) });
  }),
);

router.post(
  '/check-out',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const date = todayStr();
    const rec = await Attendance.findOne({ userId: user._id, date });
    if (!rec?.checkInTime) throw new HttpError(400, 'You have not checked in today.');
    if (rec.checkOutTime) throw new HttpError(409, 'You have already checked out today.');

    const leave = leaveOn(await approvedLeaves(date, date, [user._id]), user._id, date);
    const target = targetFor(user.dailyTargetMinutes, leave);
    const out = new Date();
    const total = elapsedMinutes(rec.checkInTime, out);
    const status = total >= target ? 'present' : 'short_hours';
    rec.set({ checkOutTime: out, totalMinutes: total, status });
    await rec.save();

    res.json({
      serverTime: out.toISOString(),
      attendance: attendanceDto(date, status, rec),
      targetMinutes: target,
      needsTaskLog: !(await hasTasks(user._id, date)),
    });
  }),
);

/** Mon–Sat cards for the week containing `startDate` (defaults to the current week). */
router.get(
  '/my-week',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const today = todayStr();
    const start = weekStart(req.query.startDate ? zDate.parse(String(req.query.startDate)) : today);
    const end = addDays(start, 5);
    const dates = dateRange(start, end);
    const [schedule, records, leaves] = await Promise.all([
      getScheduleMap(start, end, user.companyId),
      Attendance.find({ userId: user._id, date: { $gte: start, $lte: end } }).lean(),
      approvedLeaves(start, end, [user._id]),
    ]);
    const byDate = new Map(records.map((r) => [r.date, r]));
    res.json({
      weekStart: start,
      weekEnd: end,
      today,
      days: dates.map((date) => {
        const s = schedule(date);
        const rec = byDate.get(date);
        const status = deriveStatus({ date, today, schedule: s, attendance: rec, leave: leaveOn(leaves, user._id, date) });
        return {
          ...attendanceDto(date, status, rec),
          dayCategory: s.dayCategory,
          isWorkingDay: s.isWorkingDay,
          label: s.label,
          isToday: date === today,
        };
      }),
    });
  }),
);

export default router;