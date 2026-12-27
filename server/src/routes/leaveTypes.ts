import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { LeaveTypeSetting } from '../models';
import { HttpError, asyncHandler } from '../utils/http';

/** Mounted at /api/admin/leave-types. The parent admin router already enforces login + admin role. */
const router = Router();

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Case-insensitive exact match, so "Sick Leave" and "sick leave" count as the same name. */
const sameName = (n: string) => new RegExp(`^${escapeRegex(n)}$`, 'i');

const name = z.string().trim().min(1, 'Name is required').max(60);
const yearlyQuota = z.number().min(0, 'Quota cannot be negative').max(366).multipleOf(0.5, 'Quota must be in steps of half a day');
const medicalNoteAfterDays = z.number().int().min(1).max(366).nullable();
// null = no cap, all unused days carry forward
const carryForwardCap = z.number().min(0, 'Cap cannot be negative').max(366).multipleOf(0.5, 'Cap must be in steps of half a day').nullable();

const createSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Code must be 2-30 characters')
    .max(30, 'Code must be 2-30 characters')
    .regex(/^[a-z0-9_]+$/, 'Code can only have lowercase letters, numbers and underscores'),
  name,
  yearlyQuota: yearlyQuota.default(0),
  isPaid: z.boolean().default(true),
  allowHalfDay: z.boolean().default(true),
  carryForward: z.boolean().default(false),
  carryForwardCap: carryForwardCap.default(null),
  medicalNoteAfterDays: medicalNoteAfterDays.default(null),
});

// The code is not editable: other parts of the system will refer to it.
const updateSchema = z
  .object({
    name,
    yearlyQuota,
    isPaid: z.boolean(),
    allowHalfDay: z.boolean(),
    carryForward: z.boolean(),
    carryForwardCap,
    medicalNoteAfterDays,
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const dto = (t: {
  _id: unknown;
  code: string;
  name: string;
  yearlyQuota: number;
  isPaid: boolean;
  allowHalfDay: boolean;
  carryForward: boolean;
  carryForwardCap?: number | null;
  medicalNoteAfterDays?: number | null;
  isActive: boolean;
}) => ({
  id: String(t._id),
  code: t.code,
  name: t.name,
  yearlyQuota: t.yearlyQuota,
  isPaid: t.isPaid,
  allowHalfDay: t.allowHalfDay,
  carryForward: t.carryForward,
  carryForwardCap: t.carryForwardCap ?? null,
  medicalNoteAfterDays: t.medicalNoteAfterDays ?? null,
  isActive: t.isActive,
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const types = await LeaveTypeSetting.find().sort({ name: 1 }).lean();
    res.json({ leaveTypes: types.map(dto) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    if (await LeaveTypeSetting.exists({ code: input.code })) throw new HttpError(409, 'A leave type with this code already exists');
    if (await LeaveTypeSetting.exists({ name: sameName(input.name) })) throw new HttpError(409, 'A leave type with this name already exists');
    const leaveType = await LeaveTypeSetting.create(input);
    res.status(201).json({ leaveType: dto(leaveType) });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid id');
    const patch = updateSchema.parse(req.body);
    if (patch.name && (await LeaveTypeSetting.exists({ _id: { $ne: id }, name: sameName(patch.name) }))) {
      throw new HttpError(409, 'A leave type with this name already exists');
    }
    const leaveType = await LeaveTypeSetting.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true });
    if (!leaveType) throw new HttpError(404, 'Leave type not found');
    res.json({ leaveType: dto(leaveType) });
  }),
);

export default router;