import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { DailyTaskLog } from '../models';
import { summarizeStandup } from '../services/ai';
import { todayStr } from '../utils/dates';
import { HttpError, asyncHandler } from '../utils/http';

const router = Router();
router.use(requireAuth);

const taskSchema = z.object({
  project: z.string().trim().min(1, 'Project is required').max(100),
  description: z.string().trim().min(1, 'Task description is required').max(1000),
  status: z.enum(['completed', 'in_progress', 'blocked']),
});
const logSchema = z.object({
  tasks: z.array(taskSchema).max(30),
  rawNotes: z.string().max(5000).default(''),
});
type LogInput = z.infer<typeof logSchema>;

const dto = (date: string, l?: { tasks?: { project: string; description: string; status: string }[]; rawNotes?: string; aiSummary?: string; extractedBlockers?: string[]; submittedAt?: Date } | null) => ({
  date,
  tasks: (l?.tasks ?? []).map((t) => ({ project: t.project, description: t.description, status: t.status })),
  rawNotes: l?.rawNotes ?? '',
  aiSummary: l?.aiSummary ?? '',
  extractedBlockers: l?.extractedBlockers ?? [],
  submittedAt: l?.submittedAt ? l.submittedAt.toISOString() : null,
});

/** Upserts today's log. A stale AI summary is cleared when the underlying tasks/notes change. */
async function saveLog(userId: Types.ObjectId, date: string, input: LogInput) {
  const existing = await DailyTaskLog.findOne({ userId, date }).lean();
  const same =
    existing &&
    existing.rawNotes === input.rawNotes &&
    JSON.stringify(existing.tasks.map((t) => [t.project, t.description, t.status])) ===
      JSON.stringify(input.tasks.map((t) => [t.project, t.description, t.status]));
  return DailyTaskLog.findOneAndUpdate(
    { userId, date },
    {
      $set: {
        tasks: input.tasks,
        rawNotes: input.rawNotes,
        submittedAt: new Date(),
        ...(same ? {} : { aiSummary: '', extractedBlockers: [] }),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

router.get(
  '/today',
  asyncHandler(async (req, res) => {
    const date = todayStr();
    res.json({ log: dto(date, await DailyTaskLog.findOne({ userId: req.user!._id, date }).lean()) });
  }),
);

router.post(
  '/today',
  asyncHandler(async (req, res) => {
    const date = todayStr();
    const saved = await saveLog(req.user!._id, date, logSchema.parse(req.body));
    res.json({ log: dto(date, saved) });
  }),
);

/** Optionally accepts the current (possibly unsaved) tasks/notes, saves them, then summarises. */
router.post(
  '/ai-summarize',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const date = todayStr();
    const body = logSchema.partial().parse(req.body ?? {});
    let log =
      body.tasks !== undefined || body.rawNotes !== undefined
        ? await saveLog(user._id, date, { tasks: body.tasks ?? [], rawNotes: body.rawNotes ?? '' })
        : await DailyTaskLog.findOne({ userId: user._id, date });

    if (!log || (log.tasks.length === 0 && !log.rawNotes.trim())) {
      throw new HttpError(400, 'Add at least one task or a note before summarising.');
    }
    const result = await summarizeStandup({ name: user.name, tasks: log.tasks, rawNotes: log.rawNotes });
    log = await DailyTaskLog.findOneAndUpdate(
      { userId: user._id, date },
      { $set: { aiSummary: result.summary, extractedBlockers: result.blockers } },
      { new: true },
    );
    res.json({ log: dto(date, log), source: result.source });
  }),
);

export default router;
