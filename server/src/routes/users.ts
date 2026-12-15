import bcrypt from 'bcrypt';
import { Router } from 'express';
import { Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { publicUser } from '../middleware/auth';
import { Company, Department, JobTitle, User } from '../models';
import { ACCESS_LEVELS } from '../models/User';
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
const objectId = z.string().refine((v) => isValidObjectId(v), 'Invalid id');

const createSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password,
  role: z.enum(['employee', 'admin']).default('employee'),
  department: text(100).default(''),
  designation: text(100).default(''),
  companyId: objectId.nullable().optional(),
  departmentId: objectId.nullable().optional(),
  jobTitleId: objectId.nullable().optional(),
  reportsTo: objectId.nullable().optional(),
  accessLevel: z.enum(ACCESS_LEVELS).default('employee'),
  dailyTargetMinutes: z.number().int().min(60).max(960).default(480),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    role: z.enum(['employee', 'admin']),
    department: text(100),
    designation: text(100),
    companyId: objectId.nullable(),
    departmentId: objectId.nullable(),
    jobTitleId: objectId.nullable(),
    reportsTo: objectId.nullable(),
    accessLevel: z.enum(ACCESS_LEVELS),
    dailyTargetMinutes: z.number().int().min(60).max(960),
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const dto = (u: Parameters<typeof publicUser>[0]) => ({ ...publicUser(u), createdAt: (u.get('createdAt') as Date | undefined)?.toISOString() ?? null });

const oid = (v: string | null | undefined) => (v ? new Types.ObjectId(v) : v);

/* ------------------------- Company / department / boss checks ------------------------- */

type OrgKey = 'companyId' | 'departmentId' | 'jobTitleId';
type OrgInput = { companyId?: string | null; departmentId?: string | null; jobTitleId?: string | null; reportsTo?: string | null };
type OrgCurrent = { companyId?: unknown; departmentId?: unknown; jobTitleId?: unknown; reportsTo?: unknown };

/** Leaders who sit above both companies, so anyone in the group may report to them. */
const GROUP_LEVELS = new Set(['group_head', 'executive']);

/** True if making `managerId` the boss of `userId` would create a loop (A reports to B reports to A). */
async function createsLoop(userId: string, managerId: string): Promise<boolean> {
  let current: string | null = managerId;
  const seen = new Set<string>();
  while (current) {
    if (current === userId || seen.has(current)) return true;
    seen.add(current);
    const boss: { reportsTo?: Types.ObjectId | null } | null = await User.findById(current, { reportsTo: 1 }).lean();
    current = boss?.reportsTo ? String(boss.reportsTo) : null;
  }
  return false;
}

/**
 * Checks that the company, department, job title and boss fit together, using the values in `input`
 * where given and the person's current values otherwise. Returns the names to store in the older
 * text fields (department / designation) so the existing screens keep working.
 */
async function resolveOrg(input: OrgInput, current: OrgCurrent | null, selfId: string | null) {
  const pick = (key: OrgKey): string | null => {
    const given = input[key];
    if (given !== undefined) return given;
    const existing = current?.[key];
    return existing ? String(existing) : null;
  };
  const companyId = pick('companyId');
  const departmentId = pick('departmentId');
  const jobTitleId = pick('jobTitleId');

  if (departmentId && !companyId) throw new HttpError(400, 'Choose a company before choosing a department');
  if (jobTitleId && !departmentId) throw new HttpError(400, 'Choose a department before choosing a job title');

  const names: { department?: string; designation?: string } = {};

  if (companyId) {
    const company = await Company.findById(companyId);
    if (!company) throw new HttpError(404, 'Company not found');
    if (input.companyId && !company.isActive) throw new HttpError(400, 'This company is deactivated');
  }

  if (departmentId) {
    const dept = await Department.findById(departmentId);
    if (!dept) throw new HttpError(404, 'Department not found');
    if (String(dept.companyId) !== companyId) throw new HttpError(400, 'This department does not belong to the selected company');
    if (input.departmentId) {
      if (!dept.isActive) throw new HttpError(400, 'This department is deactivated');
      names.department = dept.name;
    }
  }

  if (jobTitleId) {
    const title = await JobTitle.findById(jobTitleId);
    if (!title) throw new HttpError(404, 'Job title not found');
    if (String(title.departmentId) !== departmentId) throw new HttpError(400, 'This job title does not belong to the selected department');
    if (input.jobTitleId) {
      if (!title.isActive) throw new HttpError(400, 'This job title is deactivated');
      names.designation = title.name;
    }
  }

  if (input.reportsTo) {
    if (selfId && input.reportsTo === selfId) throw new HttpError(400, 'A person cannot report to themselves');
    const boss = await User.findById(input.reportsTo);
    if (!boss) throw new HttpError(404, 'Manager not found');
    if (boss.isActive === false) throw new HttpError(400, 'The chosen manager is deactivated');
    if (selfId && (await createsLoop(selfId, input.reportsTo))) throw new HttpError(400, 'This would create a reporting loop');
  }

  // The boss must work in the same company, unless they are a group-level leader (CEO / executive).
  // Also checked when only the company changes, so an existing boss cannot end up in the wrong company.
  const bossId = input.reportsTo !== undefined ? input.reportsTo : current?.reportsTo ? String(current.reportsTo) : null;
  if (companyId && bossId) {
    const boss = await User.findById(bossId, { companyId: 1, accessLevel: 1, name: 1 });
    if (boss && !GROUP_LEVELS.has(boss.accessLevel) && String(boss.companyId ?? '') !== companyId) {
      throw new HttpError(400, `${boss.name} works in a different company. Choose a boss from the same company, or a CEO / executive.`);
    }
  }

  return names;
}

/* ----------------------------------- Routes ----------------------------------- */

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
    const names = await resolveOrg(input, null, null);
    const { password: plain, companyId, departmentId, jobTitleId, reportsTo, ...rest } = input;
    const user = await User.create({
      ...rest,
      ...names,
      companyId: oid(companyId),
      departmentId: oid(departmentId),
      jobTitleId: oid(jobTitleId),
      reportsTo: oid(reportsTo),
      passwordHash: await bcrypt.hash(plain, 10),
    });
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

    const existing = await User.findById(id);
    if (!existing) throw new HttpError(404, 'User not found');

    const touchesOrg =
      patch.companyId !== undefined || patch.departmentId !== undefined || patch.jobTitleId !== undefined || patch.reportsTo !== undefined;
    const names = touchesOrg ? await resolveOrg(patch, existing, id) : {};

    const { companyId, departmentId, jobTitleId, reportsTo, ...others } = patch;
    const set: Record<string, unknown> = { ...others, ...names };
    if (companyId !== undefined) set.companyId = oid(companyId);
    if (departmentId !== undefined) set.departmentId = oid(departmentId);
    if (jobTitleId !== undefined) set.jobTitleId = oid(jobTitleId);
    if (reportsTo !== undefined) set.reportsTo = oid(reportsTo);

    const user = await User.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true });
    if (!user) throw new HttpError(404, 'User not found');
    res.json({ user: dto(user) });
  }),
);

export default router;
