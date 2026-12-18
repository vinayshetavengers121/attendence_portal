import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { Attendance, DailyTaskLog, LeaveRequest, User, WorkSchedule } from '../models';
import { generateDigest } from '../services/ai';
import { approvedLeaves, attendanceDto, deriveStatus, elapsedMinutes, leaveOn, targetFor } from '../services/attendance';
import { buildDigestFacts } from '../services/digest';
import { TypeBalance, getBalanceForType, getBalances, legacyBalance } from '../services/leave';
import { getSchedule, getScheduleMap } from '../services/schedule';
import { dateRange, daysBetween, dow, todayStr } from '../utils/dates';
import { HttpError, asyncHandler, zDate } from '../utils/http';
import holidaysRouter from './holidays';
import { countWorkingDays, leaveDto } from './leaves';
import leaveTypesRouter from './leaveTypes';
import organizationRouter from './organization';
import usersRouter from './users';

const router = Router();
router.use(requireAuth, requireAdmin);

/* ------------------------------ User management ----------------------------- */
router.use('/users', usersRouter);

/* --------------------- Companies, departments, job titles -------------------- */
router.use('/org', organizationRouter);

/* --------------------------------- Leave types -------------------------------- */
router.use('/leave-types', leaveTypesRouter);

/* ---------------------------------- Holidays ---------------------------------- */
router.use('/holidays', holidaysRouter);

/* ------------------------------ Live attendance ----------------------------- */

router.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const date = req.query.date ? zDate.parse(String(req.query.date)) : todayStr();
    const today = todayStr();
    const now = new Date();
    const employees = await User.find({ role: 'employee', isActive: { $ne: false } }).sort({ name: 1 }).lean();
    const [schedule, records, leaves, logs] = await Promise.all([
      getSchedule(date),
      Attendance.find({ date }).lean(),
      approvedLeaves(date, date),
      DailyTaskLog.find({ date, 'tasks.0': { $exists: true } }, { userId: 1 }).lean(),
    ]);
    const recByUser = new Map(records.map((r) => [String(r.userId), r]));
    const logged = new Set(logs.map((l) => String(l.userId)));

    // Each company has its own holidays, so every person is judged against their own company's calendar.
    const companyKeys = [...new Set(employees.map((e) => (e.companyId ? String(e.companyId) : '')).filter(Boolean))];
    const companySchedules = new Map(await Promise.all(companyKeys.map(async (key) => [key, await getSchedule(date, key)] as const)));

    const rows = employees.map((e) => {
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
        // Live figure for people who are checked in right now; the client keeps ticking from checkInTime.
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
      schedule,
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

/* --------------------------------- Calendar --------------------------------- */

/** Optional ?companyId=... shows that company's calendar (its holidays plus the all-company ones). */
router.get(
  '/calendar',
  asyncHandler(async (req, res) => {
    const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM').parse(req.query.month);
    const companyId = z
      .string()
      .refine((v) => isValidObjectId(v), 'Invalid company id')
      .optional()
      .parse(req.query.companyId || undefined);
    const [y, m] = month.split('-').map(Number);
    const start = `${month}-01`;
    const end = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
    const schedule = await getScheduleMap(start, end, companyId);
    res.json({
      month,
      days: dateRange(start, end).map((date) => ({ ...schedule(date), dow: dow(date) })),
    });
  }),
);

const saturdaySchema = z.object({ date: zDate, isWorkingDay: z.boolean(), label: z.string().trim().max(120).optional() });

router.patch(
  '/calendar/saturday',
  asyncHandler(async (req, res) => {
    const { date, isWorkingDay, label } = saturdaySchema.parse(req.body);
    if (dow(date) !== 6) throw new HttpError(400, 'Only Saturdays can be toggled here.');
    if (isWorkingDay) {
      await WorkSchedule.findOneAndUpdate(
        { date },
        { $set: { isWorkingDay: true, dayCategory: 'working_saturday', label: label ?? '', updatedBy: req.user!._id } },
        { upsert: true, setDefaultsOnInsert: true },
      );
    } else {
      await WorkSchedule.deleteOne({ date }); // back to the default weekend off
    }
    res.json({ day: { ...(await getSchedule(date)), dow: 6 } });
  }),
);

const holidaySchema = z.object({ date: zDate, isHoliday: z.boolean(), label: z.string().trim().max(120).optional() });

router.patch(
  '/calendar/holiday',
  asyncHandler(async (req, res) => {
    const { date, isHoliday, label } = holidaySchema.parse(req.body);
    const w = dow(date);
    if (w === 0 || w === 6) throw new HttpError(400, 'Holidays can be set on Monday–Friday. Use the Saturday toggle for Saturdays.');
    if (isHoliday) {
      await WorkSchedule.findOneAndUpdate(
        { date },
        { $set: { isWorkingDay: false, dayCategory: 'holiday', label: label ?? '', updatedBy: req.user!._id } },
        { upsert: true, setDefaultsOnInsert: true },
      );
    } else {
      await WorkSchedule.deleteOne({ date });
    }
    res.json({ day: { ...(await getSchedule(date)), dow: w } });
  }),
);

/* ---------------------------------- Leaves ---------------------------------- */

router.get(
  '/leaves',
  asyncHandler(async (req, res) => {
    const status = z.enum(['pending', 'approved', 'rejected']).optional().parse(req.query.status || undefined);
    const requests = await LeaveRequest.find(status ? { status } : {})
      .populate<{ userId: { _id: unknown; name: string; email: string; department: string } | null }>('userId', 'name email department')
      .sort({ status: 1, startDate: -1 })
      .lean();

    // Balances come from the leave types. Worked out once per person and year.
    const cache = new Map<string, TypeBalance[]>();
    const balancesFor = async (userId: string, year: number) => {
      const key = `${userId}:${year}`;
      if (!cache.has(key)) cache.set(key, await getBalances(userId, year));
      return cache.get(key)!;
    };

    const rows = [];
    for (const r of requests) {
      let employee = null;
      let leaveLeft: number | null = null;
      if (r.userId) {
        const id = String(r.userId._id);
        const balances = await balancesFor(id, Number(r.startDate.slice(0, 4)));
        employee = { id, name: r.userId.name, email: r.userId.email, department: r.userId.department, balance: legacyBalance(balances) };
        const line = balances.find((b) => b.code === r.leaveType);
        leaveLeft = line && line.isPaid ? line.remaining : null;
      }
      rows.push({ ...leaveDto(r), employee, leaveLeft });
    }
    res.json({ requests: rows });
  }),
);

router.patch(
  '/leaves/:id',
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid leave id');

    // Atomically claim the request so two admins can't both action it.
    const leave = await LeaveRequest.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status, reviewedBy: req.user!._id, reviewedAt: new Date() } },
      { new: true },
    );
    if (!leave) {
      const exists = await LeaveRequest.exists({ _id: id });
      throw new HttpError(exists ? 409 : 404, exists ? 'This request has already been reviewed.' : 'Leave request not found');
    }

    if (status === 'approved') {
      // Paid leave must still fit inside the yearly quota (this request already counts as approved here).
      const bal = await getBalanceForType(leave.userId, leave.leaveType, Number(leave.startDate.slice(0, 4)));
      if (bal && bal.isPaid && bal.remaining < 0) {
        await LeaveRequest.updateOne({ _id: leave._id }, { $set: { status: 'pending' }, $unset: { reviewedBy: 1, reviewedAt: 1 } });
        throw new HttpError(400, `Employee has insufficient ${bal.name} balance.`);
      }

      // Sync with attendance: mark working days in the range as On Leave (half days still expect a shorter shift).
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
    res.json({ request: leaveDto(leave.toObject()) });
  }),
);

/* -------------------------------- AI digest --------------------------------- */

const digestSchema = z
  .object({ startDate: zDate, endDate: zDate })
  .refine((v) => v.endDate >= v.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] })
  .refine((v) => daysBetween(v.startDate, v.endDate) <= 13, { message: 'Digest range is limited to 14 days', path: ['endDate'] });

router.post(
  '/ai-digest',
  asyncHandler(async (req, res) => {
    const { startDate, endDate } = digestSchema.parse(req.body);
    const facts = await buildDigestFacts(startDate, endDate);
    const { digest, source } = await generateDigest(facts);
    res.json({
      period: facts.period,
      source,
      digest,
      stats: {
        headcount: facts.headcount,
        workingDays: facts.workingDays.length,
        presentDays: facts.attendance.presentDays,
        lateCheckIns: facts.attendance.lateCheckIns.length,
        shortHoursDays: facts.attendance.shortHours.length,
        absences: facts.attendance.absences.length,
        pendingLeaves: facts.attendance.pendingLeaves.length,
      },
    });
  }),
);

// Re-exported for tests/scripts that want to reuse the working-day counter.
export { countWorkingDays };
export default router;