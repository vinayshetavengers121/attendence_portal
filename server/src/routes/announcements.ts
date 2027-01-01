import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { Notification, User } from '../models';

const router = Router();

const schema = z.object({
  title: z.string().trim().min(3).max(100),
  body: z.string().trim().max(500).default(''),
});

// POST /api/announcements : the admin sends a message to all active employees
router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { title, body } = schema.parse(req.body);
    const people = await User.find({ isActive: { $ne: false }, role: { $ne: 'admin' } }).select('_id').lean();
    await Notification.insertMany(
      people.map((p) => ({ userId: p._id, type: 'announcement', title, body, link: '' })),
    );
    res.status(201).json({ sent: people.length });
  } catch (err) {
    next(err);
  }
});

export default router;