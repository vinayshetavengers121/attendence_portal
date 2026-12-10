import bcrypt from 'bcrypt';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { publicUser } from '../middleware/auth';
import { User } from '../models';
import { HttpError, asyncHandler } from '../utils/http';

/** Mounted at /api/admin/users. The parent admin router already enforces login + admin role. */
const router = Router();

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

const text = (max: number) => z.string().trim().max(max);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password,
  role: z.enum(['employee', 'admin']).default('employee'),
  department: text(100).default(''),
  designation: text(100).default(''),
  dailyTargetMinutes: z.number().int().min(60).max(960).default(480),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    role: z.enum(['employee', 'admin']),
    department: text(100),
    designation: text(100),
    dailyTargetMinutes: z.number().int().min(60).max(960),
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const dto = (u: Parameters<typeof publicUser>[0]) => ({ ...publicUser(u), createdAt: (u.get('createdAt') as Date | undefined)?.toISOString() ?? null });

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const users = await User.find().sort({ name: 1 });
    res.json({ users: users.map(dto) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    if (await User.exists({ email: input.email })) throw new HttpError(409, 'A user with this email already exists');
    const { password: plain, ...rest } = input;
    const user = await User.create({ ...rest, passwordHash: await bcrypt.hash(plain, 10) });
    res.status(201).json({ user: dto(user) });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid user id');
    const patch = updateSchema.parse(req.body);

    // An admin must not be able to lock themselves out or drop their own admin rights.
    // (Because the caller is always an active admin, this also guarantees at least one active admin remains.)
    if (String(req.user!._id) === id) {
      if (patch.isActive === false) throw new HttpError(400, 'You cannot deactivate your own account.');
      if (patch.role && patch.role !== req.user!.role) throw new HttpError(400, 'You cannot change your own role.');
    }

    const user = await User.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true });
    if (!user) throw new HttpError(404, 'User not found');
    res.json({ user: dto(user) });
  }),
);

export default router;