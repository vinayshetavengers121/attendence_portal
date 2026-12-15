import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { config } from './config';
import { Attendance, DailyTaskLog, LeaveRequest, User, WorkSchedule } from './models';
import type { ITask } from './models';
import { localStandup } from './services/ai';
import { defaultSchedule } from './services/schedule';
import { addDays, dow, todayStr, weekStart, zonedTime } from './utils/dates';

/** Small deterministic PRNG so every seed run produces the same "history". */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Bank = (ITask & { rare?: boolean })[];

const BANKS: Record<string, Bank> = {
  'alex@company.com': [
    { project: 'Auth Service', description: 'Implemented refresh-token rotation and added unit tests', status: 'completed' },
    { project: 'Payments API', description: 'Fixed idempotency-key handling for retried charges', status: 'completed' },
    { project: 'Data Pipeline', description: 'Optimised nightly ETL query, runtime down ~40%', status: 'completed' },
    { project: 'Code Review', description: 'Reviewed 4 pull requests for the billing module', status: 'completed' },
    { project: 'Payments API', description: 'Webhook retry flow, integration tests in progress', status: 'in_progress' },
    { project: 'Payments API', description: 'Cannot test webhook flow: vendor sandbox credentials not issued yet', status: 'blocked', rare: true },
  ],
  'priya@company.com': [
    { project: 'Onboarding Flow', description: 'Finalised high-fidelity mocks for step 2 and 3', status: 'completed' },
    { project: 'Design System', description: 'Updated button and input tokens, published v1.4', status: 'completed' },
    { project: 'User Research', description: 'Synthesised notes from 5 customer interviews', status: 'completed' },
    { project: 'Dashboard Redesign', description: 'Iterating on empty states and loading skeletons', status: 'in_progress' },
    { project: 'Dashboard Redesign', description: 'Waiting on final copy from the content team before handoff', status: 'blocked', rare: true },
  ],
  'rahul@company.com': [
    { project: 'Regression Suite', description: 'Automated 12 new Playwright checks for the checkout flow', status: 'completed' },
    { project: 'Release 3.2', description: 'Executed smoke tests on staging and logged 3 defects', status: 'completed' },
    { project: 'Mobile QA', description: 'Verified fixes for Android layout bugs on 4 devices', status: 'completed' },
    { project: 'Performance', description: 'Baseline load test for the search API, analysing results', status: 'in_progress' },
    { project: 'Release 3.2', description: 'Staging environment down, cannot complete UAT sign-off', status: 'blocked', rare: true },
  ],
  'sara@company.com': [
    { project: 'Dashboard UI', description: 'Built responsive KPI cards and wired them to the API', status: 'completed' },
    { project: 'Forms', description: 'Added inline validation and error summary to the profile form', status: 'completed' },
    { project: 'Accessibility', description: 'Fixed keyboard focus order and ARIA labels on modals', status: 'completed' },
    { project: 'Dashboard UI', description: 'Chart tooltips and legend interactions, 70% done', status: 'in_progress' },
    { project: 'Dashboard UI', description: 'Blocked on API contract for the new analytics endpoint', status: 'blocked', rare: true },
  ],
};

const NOTES = [
  '',
  '',
  'Pairing session in the afternoon went well.',
  'Spent some time unblocking a teammate on environment setup.',
  'Standup + planning took most of the morning.',
];

async function main() {
  await mongoose.connect(config.mongoUri);
  console.log(`[seed] connected to ${mongoose.connection.name}; clearing existing data…`);
  await Promise.all([
    User.deleteMany({}),
    WorkSchedule.deleteMany({}),
    Attendance.deleteMany({}),
    DailyTaskLog.deleteMany({}),
    LeaveRequest.deleteMany({}),
  ]);

  const hash = (p: string) => bcrypt.hash(p, 10);
  const [adminHash, userHash] = await Promise.all([hash('Admin@123'), hash('User@123')]);

  const admin = await User.create({
    name: 'Meera Kapoor',
    email: 'admin@company.com',
    passwordHash: adminHash,
    role: 'admin',
    department: 'Operations',
    designation: 'Head of People Operations',
  });
  const people = [
    { name: 'Alex Morgan', email: 'alex@company.com', department: 'Engineering', designation: 'Backend Engineer' },
    { name: 'Priya Nair', email: 'priya@company.com', department: 'Design', designation: 'Product Designer' },
    { name: 'Rahul Verma', email: 'rahul@company.com', department: 'Quality', designation: 'QA Engineer' },
    { name: 'Sara Khan', email: 'sara@company.com', department: 'Engineering', designation: 'Frontend Engineer' },
  ];
  const users = await User.insertMany(people.map((p) => ({ ...p, passwordHash: userHash, role: 'employee' as const })));
  const byEmail = new Map(users.map((u) => [u.email, u]));

  /* ----- calendar: past 14 days + one enabled Working Saturday ----- */
  const today = todayStr();
  const first = addDays(today, -14);
  const past: string[] = [];
  for (let d = first; d < today; d = addDays(d, 1)) past.push(d);

  const lastSaturday = [...past].reverse().find((d) => dow(d) === 6);
  if (lastSaturday) {
    await WorkSchedule.create({ date: lastSaturday, isWorkingDay: true, dayCategory: 'working_saturday', label: 'Sprint Release', updatedBy: admin._id });
  }
  const isWorking = (d: string) => (d === lastSaturday ? true : defaultSchedule(d).isWorkingDay);
  const workingPast = past.filter(isWorking);

  /* ----- leaves: Rahul approved (past, 2 working days), Sara pending (next week) ----- */
  const rahul = byEmail.get('rahul@company.com')!;
  const sara = byEmail.get('sara@company.com')!;
  const leaveDates = workingPast.length >= 5 ? [workingPast[workingPast.length - 5], workingPast[workingPast.length - 4]] : [];
  if (leaveDates.length === 2) {
    await LeaveRequest.create({
      userId: rahul._id,
      leaveType: 'casual',
      startDate: leaveDates[0],
      endDate: leaveDates[1],
      totalDays: 2,
      reason: 'Family function out of town',
      status: 'approved',
      reviewedBy: admin._id,
      reviewedAt: new Date(),
    });
    await User.updateOne({ _id: rahul._id }, { $inc: { 'leaveBalance.casual': -2 } });
  }
  const nextMonday = addDays(weekStart(today), 7);
  await LeaveRequest.create({
    userId: sara._id,
    leaveType: 'earned',
    startDate: nextMonday,
    endDate: addDays(nextMonday, 1),
    totalDays: 2,
    reason: 'Short trip, planned well in advance',
    status: 'pending',
  });

  /* ----- attendance + task logs ----- */
  const rand = rng(42);
  const attendance: Record<string, unknown>[] = [];
  const logs: Record<string, unknown>[] = [];

  for (const u of users) {
    const bank = BANKS[u.email];
    for (const date of workingPast) {
      if (u.email === rahul.email && leaveDates.includes(date)) {
        attendance.push({ userId: u._id, date, status: 'on_leave', totalMinutes: 0 });
        continue;
      }
      // Check-in 08:50–10:25 local (a few land after 10:00 and show up as "late" in the digest)
      const inMin = 8 * 60 + 50 + Math.floor(rand() * 95);
      const short = rand() < 0.18;
      const worked = short ? 400 + Math.floor(rand() * 60) : 480 + Math.floor(rand() * 45);
      const checkIn = zonedTime(date, inMin);
      attendance.push({
        userId: u._id,
        date,
        checkInTime: checkIn,
        checkOutTime: new Date(checkIn.getTime() + worked * 60_000),
        totalMinutes: worked,
        status: worked >= 480 ? 'present' : 'short_hours',
      });

      const pool = bank.filter((t) => !t.rare || rand() < 0.25);
      const start = Math.floor(rand() * pool.length);
      const count = 2 + Math.floor(rand() * 2);
      const tasks: ITask[] = Array.from({ length: Math.min(count, pool.length) }, (_, i) => {
        const { project, description, status } = pool[(start + i) % pool.length];
        return { project, description, status };
      });
      const rawNotes = NOTES[Math.floor(rand() * NOTES.length)];
      const ai = localStandup(tasks, rawNotes);
      logs.push({
        userId: u._id,
        date,
        tasks,
        rawNotes,
        aiSummary: ai.summary,
        extractedBlockers: ai.blockers,
        submittedAt: new Date(checkIn.getTime() + worked * 60_000),
      });
    }
  }

  // Today: Alex and Priya are already checked in (so the admin roster has live timers).
  // Sara (the employee demo login) and Rahul have not checked in yet, so check-in can be tried.
  if (isWorking(today)) {
    const now = Date.now();
    for (const [email, mins] of [['alex@company.com', 205], ['priya@company.com', 130]] as const) {
      const startedAt = new Date(now - mins * 60_000);
      if (startedAt >= zonedTime(today, 0)) {
        attendance.push({ userId: byEmail.get(email)!._id, date: today, checkInTime: startedAt, totalMinutes: 0, status: 'checked_in' });
      }
    }
  }

  await Attendance.insertMany(attendance);
  await DailyTaskLog.insertMany(logs);

  console.log(
    `[seed] done: ${users.length + 1} users, ${attendance.length} attendance records, ${logs.length} task logs, 2 leave requests` +
      (lastSaturday ? `, Working Saturday on ${lastSaturday}` : ''),
  );
  console.log('[seed] admin@company.com / Admin@123   |   alex|priya|rahul|sara@company.com / User@123');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[seed] failed:', err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
