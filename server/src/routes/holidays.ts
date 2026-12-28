import { Router } from 'express';
import { Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Company, Holiday } from '../models';
import { HOLIDAY_TYPES } from '../models/Holiday';
import { HttpError, asyncHandler, zDate } from '../utils/http';

/** Mounted at /api/admin/holidays. The parent admin router already enforces login + admin role. */
const router = Router();

const objectId = z.string().refine((v) => isValidObjectId(v), 'Invalid id');
const name = z.string().trim().min(1, 'Name is required').max(120);
const type = z.enum(HOLIDAY_TYPES);

const createSchema = z.object({
  date: zDate,
  name,
  type: type.default('festival'),
  /** null or missing = applies to every company. */
  companyId: objectId.nullable().optional(),
});

const bulkSchema = z.object({
  holidays: z.array(createSchema).min(1, 'Send at least one holiday').max(100, 'Send at most 100 holidays at a time'),
});

// The date and the company are not editable. To change them, delete the holiday and add a new one.
const updateSchema = z
  .object({ name, type, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const toOid = (id?: string | null) => (id ? new Types.ObjectId(id) : null);

const dto = (h: { _id: unknown; date: string; name: string; type: string; companyId?: unknown; isActive: boolean }) => ({
  id: String(h._id),
  date: h.date,
  name: h.name,
  type: h.type,
  companyId: h.companyId ? String(h.companyId) : null,
  isActive: h.isActive,
});

/** List holidays. Optional ?year=2027 and ?companyId=... (shows those that apply to that company). */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = z
      .object({ year: z.string().regex(/^\d{4}$/, 'Expected a 4-digit year').optional(), companyId: objectId.optional() })
      .parse(req.query);
    const filter: Record<string, unknown> = {};
    if (q.year) filter.date = { $gte: `${q.year}-01-01`, $lte: `${q.year}-12-31` };
    if (q.companyId) filter.companyId = { $in: [null, new Types.ObjectId(q.companyId)] };
    const holidays = await Holiday.find(filter).sort({ date: 1 }).lean();
    res.json({ holidays: holidays.map(dto) });
  }),
);

/** Add one holiday. */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const companyId = toOid(input.companyId);
    if (companyId && !(await Company.exists({ _id: companyId }))) throw new HttpError(404, 'Company not found');
    if (await Holiday.exists({ date: input.date, companyId })) {
      throw new HttpError(409, `There is already a holiday on ${input.date} for this scope`);
    }
    const holiday = await Holiday.create({ date: input.date, name: input.name, type: input.type, companyId, createdBy: req.user!._id });
    res.status(201).json({ holiday: dto(holiday) });
  }),
);

/** Add many holidays at once (for example a whole year). All or nothing: if one is wrong, none are saved. */
router.post(
  '/bulk',
  asyncHandler(async (req, res) => {
    const { holidays } = bulkSchema.parse(req.body);

    const seen = new Set<string>();
    for (const h of holidays) {
      const key = `${h.date}|${h.companyId ?? ''}`;
      if (seen.has(key)) throw new HttpError(400, `The list has ${h.date} more than once for the same scope`);
      seen.add(key);
    }

    const companyIds = [...new Set(holidays.map((h) => h.companyId).filter((c): c is string => !!c))];
    if (companyIds.length > 0 && (await Company.countDocuments({ _id: { $in: companyIds } })) !== companyIds.length) {
      throw new HttpError(404, 'One of the companies was not found');
    }

    for (const h of holidays) {
      if (await Holiday.exists({ date: h.date, companyId: toOid(h.companyId) })) {
        throw new HttpError(409, `There is already a holiday on ${h.date} for this scope. Nothing was saved.`);
      }
    }

    const created = await Holiday.insertMany(
      holidays.map((h) => ({ date: h.date, name: h.name, type: h.type, companyId: toOid(h.companyId), createdBy: req.user!._id })),
    );
    res.status(201).json({ count: created.length, holidays: created.map(dto) });
  }),
);

/** Rename, change the type, or deactivate / reactivate a holiday. */
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid id');
    const patch = updateSchema.parse(req.body);
    const holiday = await Holiday.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true });
    if (!holiday) throw new HttpError(404, 'Holiday not found');
    res.json({ holiday: dto(holiday) });
  }),
);

/** Delete a holiday completely (for example one added by mistake). */
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid id');
    const holiday = await Holiday.findByIdAndDelete(id);
    if (!holiday) throw new HttpError(404, 'Holiday not found');
    res.json({ ok: true });
  }),
);

export default router;