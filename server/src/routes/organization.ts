import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Company, Department, JobTitle } from '../models';
import { HttpError, asyncHandler } from '../utils/http';

/** Mounted at /api/admin/org. The parent admin router already enforces login + admin role. */
const router = Router();

const name = z.string().trim().min(1, 'Name is required').max(100);
const objectId = z.string().refine((v) => isValidObjectId(v), 'Invalid id');

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Case-insensitive exact match, so "marga" and "Marga" count as the same name. */
const sameName = (n: string) => new RegExp(`^${escapeRegex(n)}$`, 'i');

const checkId = (id: string) => {
  if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid id');
};

const companyDto = (c: { _id: unknown; name: string; code: string; parentId?: unknown; isActive: boolean }) => ({
  id: String(c._id),
  name: c.name,
  code: c.code,
  parentId: c.parentId ? String(c.parentId) : null,
  isActive: c.isActive,
});
const departmentDto = (d: { _id: unknown; companyId: unknown; name: string; isActive: boolean }) => ({
  id: String(d._id),
  companyId: String(d.companyId),
  name: d.name,
  isActive: d.isActive,
});
const jobTitleDto = (t: { _id: unknown; departmentId: unknown; name: string; isActive: boolean }) => ({
  id: String(t._id),
  departmentId: String(t.departmentId),
  name: t.name,
  isActive: t.isActive,
});

const updateSchema = z
  .object({ name, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

/* ---------------------------------- Everything ---------------------------------- */

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [companies, departments, jobTitles] = await Promise.all([
      Company.find().sort({ name: 1 }).lean(),
      Department.find().sort({ name: 1 }).lean(),
      JobTitle.find().sort({ name: 1 }).lean(),
    ]);
    res.json({
      companies: companies.map(companyDto),
      departments: departments.map(departmentDto),
      jobTitles: jobTitles.map(jobTitleDto),
    });
  }),
);

/* ---------------------------------- Companies ---------------------------------- */

const companyCreate = z.object({
  name,
  code: z
    .string()
    .trim()
    .min(2, 'Code must be 2-12 characters')
    .max(12, 'Code must be 2-12 characters')
    .regex(/^[A-Za-z0-9]+$/, 'Code can only have letters and numbers'),
  parentId: objectId.nullable().optional(),
});

router.post(
  '/companies',
  asyncHandler(async (req, res) => {
    const input = companyCreate.parse(req.body);
    const code = input.code.toUpperCase();
    if (await Company.exists({ name: sameName(input.name) })) throw new HttpError(409, 'A company with this name already exists');
    if (await Company.exists({ code })) throw new HttpError(409, 'A company with this code already exists');
    if (input.parentId && !(await Company.exists({ _id: input.parentId }))) throw new HttpError(404, 'Parent company not found');
    const company = await Company.create({ name: input.name, code, parentId: input.parentId ?? null });
    res.status(201).json({ company: companyDto(company) });
  }),
);

router.patch(
  '/companies/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    checkId(id);
    const patch = updateSchema.parse(req.body);
    if (patch.name && (await Company.exists({ _id: { $ne: id }, name: sameName(patch.name) }))) {
      throw new HttpError(409, 'A company with this name already exists');
    }
    const company = await Company.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true });
    if (!company) throw new HttpError(404, 'Company not found');
    res.json({ company: companyDto(company) });
  }),
);

/* --------------------------------- Departments --------------------------------- */

router.post(
  '/departments',
  asyncHandler(async (req, res) => {
    const input = z.object({ companyId: objectId, name }).parse(req.body);
    if (!(await Company.exists({ _id: input.companyId }))) throw new HttpError(404, 'Company not found');
    if (await Department.exists({ companyId: input.companyId, name: sameName(input.name) })) {
      throw new HttpError(409, 'This company already has a department with this name');
    }
    const department = await Department.create(input);
    res.status(201).json({ department: departmentDto(department) });
  }),
);

router.patch(
  '/departments/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    checkId(id);
    const patch = updateSchema.parse(req.body);
    const current = await Department.findById(id);
    if (!current) throw new HttpError(404, 'Department not found');
    if (patch.name && (await Department.exists({ _id: { $ne: id }, companyId: current.companyId, name: sameName(patch.name) }))) {
      throw new HttpError(409, 'This company already has a department with this name');
    }
    const department = await Department.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true });
    res.json({ department: departmentDto(department!) });
  }),
);

/* --------------------------------- Job titles --------------------------------- */

router.post(
  '/job-titles',
  asyncHandler(async (req, res) => {
    const input = z.object({ departmentId: objectId, name }).parse(req.body);
    if (!(await Department.exists({ _id: input.departmentId }))) throw new HttpError(404, 'Department not found');
    if (await JobTitle.exists({ departmentId: input.departmentId, name: sameName(input.name) })) {
      throw new HttpError(409, 'This department already has a job title with this name');
    }
    const jobTitle = await JobTitle.create(input);
    res.status(201).json({ jobTitle: jobTitleDto(jobTitle) });
  }),
);

router.patch(
  '/job-titles/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    checkId(id);
    const patch = updateSchema.parse(req.body);
    const current = await JobTitle.findById(id);
    if (!current) throw new HttpError(404, 'Job title not found');
    if (patch.name && (await JobTitle.exists({ _id: { $ne: id }, departmentId: current.departmentId, name: sameName(patch.name) }))) {
      throw new HttpError(409, 'This department already has a job title with this name');
    }
    const jobTitle = await JobTitle.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true });
    res.json({ jobTitle: jobTitleDto(jobTitle!) });
  }),
);

export default router;