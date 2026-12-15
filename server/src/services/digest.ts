import { Attendance, DailyTaskLog, LeaveRequest, User } from '../models';
import { dateRange, fmtHHMM, minutesOfDay, parseHHMM, todayStr } from '../utils/dates';
import { config } from '../config';
import { approvedLeaves, deriveStatus, leaveOn } from './attendance';
import { getScheduleMap } from './schedule';

export interface DigestFacts {
  period: { startDate: string; endDate: string };
  workingDays: string[];
  headcount: number;
  attendance: {
    presentDays: number;
    shortHours: { name: string; date: string; hours: number }[];
    lateCheckIns: { name: string; date: string; time: string }[];
    absences: { name: string; date: string }[];
    onLeave: { name: string; date: string }[];
    missedCheckouts: { name: string; date: string }[];
    pendingLeaves: { name: string; leaveType: string; startDate: string; endDate: string; totalDays: number }[];
  };
  people: {
    name: string;
    department: string;
    tasks: { date: string; project: string; description: string; status: string }[];
    notes: string[];
    blockers: string[];
  }[];
}

const CAP = 60;

/** Deterministically gathers everything the digest needs. The AI only phrases it; it never computes it. */
export async function buildDigestFacts(startDate: string, endDate: string): Promise<DigestFacts> {
  const today = todayStr();
  const employees = await User.find({ role: 'employee', isActive: { $ne: false } }).sort({ name: 1 }).lean();
  const ids = employees.map((e) => e._id);
  const [schedule, records, logs, leaves, pending] = await Promise.all([
    getScheduleMap(startDate, endDate),
    Attendance.find({ date: { $gte: startDate, $lte: endDate }, userId: { $in: ids } }).lean(),
    DailyTaskLog.find({ date: { $gte: startDate, $lte: endDate }, userId: { $in: ids } }).sort({ date: 1 }).lean(),
    approvedLeaves(startDate, endDate, ids),
    LeaveRequest.find({ status: 'pending', startDate: { $lte: endDate }, endDate: { $gte: startDate } }).lean(),
  ]);

  // Each company has its own holidays, so every person is judged against their own company's calendar.
  const companyKeys = [...new Set(employees.map((e) => (e.companyId ? String(e.companyId) : '')).filter(Boolean))];
  const companySchedules = new Map(
    await Promise.all(companyKeys.map(async (key) => [key, await getScheduleMap(startDate, endDate, key)] as const)),
  );
  const scheduleFor = (companyId?: unknown) => (companyId ? companySchedules.get(String(companyId)) ?? schedule : schedule);

  const dates = dateRange(startDate, endDate);
  const workingDays = dates.filter((d) => schedule(d).isWorkingDay);
  const recordKey = new Map(records.map((r) => [`${r.userId}|${r.date}`, r]));
  const lateAfter = parseHHMM(config.lateAfter);

  const facts: DigestFacts = {
    period: { startDate, endDate },
    workingDays,
    headcount: employees.length,
    attendance: { presentDays: 0, shortHours: [], lateCheckIns: [], absences: [], onLeave: [], missedCheckouts: [], pendingLeaves: [] },
    people: [],
  };
  const a = facts.attendance;

  for (const e of employees) {
    const mySchedule = scheduleFor(e.companyId);
    for (const date of workingDays) {
      const rec = recordKey.get(`${e._id}|${date}`);
      const status = deriveStatus({ date, today, schedule: mySchedule(date), attendance: rec, leave: leaveOn(leaves, e._id, date) });
      if (status === 'present' || status === 'short_hours') a.presentDays++;
      if (status === 'short_hours') a.shortHours.push({ name: e.name, date, hours: Math.round(((rec?.totalMinutes ?? 0) / 60) * 10) / 10 });
      if (status === 'absent') a.absences.push({ name: e.name, date });
      if (status === 'on_leave') a.onLeave.push({ name: e.name, date });
      if (status === 'missed_checkout') a.missedCheckouts.push({ name: e.name, date });
      if (rec?.checkInTime && minutesOfDay(rec.checkInTime) > lateAfter) {
        a.lateCheckIns.push({ name: e.name, date, time: fmtHHMM(rec.checkInTime) });
      }
    }
    const myLogs = logs.filter((l) => String(l.userId) === String(e._id));
    facts.people.push({
      name: e.name,
      department: e.department,
      tasks: myLogs.flatMap((l) => l.tasks.map((t) => ({ date: l.date, project: t.project, description: t.description, status: t.status }))).slice(0, CAP),
      notes: myLogs.map((l) => l.rawNotes.trim()).filter(Boolean).map((n) => n.slice(0, 400)),
      blockers: myLogs.flatMap((l) => l.extractedBlockers),
    });
  }

  const nameById = new Map(employees.map((e) => [String(e._id), e.name]));
  for (const p of pending) {
    const name = nameById.get(String(p.userId));
    if (name) a.pendingLeaves.push({ name, leaveType: p.leaveType, startDate: p.startDate, endDate: p.endDate, totalDays: p.totalDays });
  }

  a.shortHours = a.shortHours.slice(0, CAP);
  a.lateCheckIns = a.lateCheckIns.slice(0, CAP);
  a.absences = a.absences.slice(0, CAP);
  a.onLeave = a.onLeave.slice(0, CAP);
  return facts;
}