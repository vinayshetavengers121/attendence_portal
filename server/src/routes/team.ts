import { Router } from 'express';
import { User } from '../models';
import { requireAuth } from '../middleware/auth';
import { visibleUsersFilter } from '../services/access';
import { asyncHandler } from '../utils/http';

const router = Router();
router.use(requireAuth);

/** The people the signed-in person is allowed to see (themselves included). */
router.get(
  '/members',
  asyncHandler(async (req, res) => {
    const viewer = req.user!;
    const filter = await visibleUsersFilter(viewer);
    const people = await User.find({ $and: [filter, { isActive: { $ne: false } }] }).sort({ name: 1 });
    res.json({
      members: people.map((p) => ({
        id: String(p._id),
        name: p.name,
        email: p.email,
        designation: p.designation,
        department: p.department,
        companyId: p.companyId ? String(p.companyId) : null,
        departmentId: p.departmentId ? String(p.departmentId) : null,
        reportsTo: p.reportsTo ? String(p.reportsTo) : null,
        accessLevel: p.accessLevel ?? 'employee',
      })),
    });
  }),
);

export default router;