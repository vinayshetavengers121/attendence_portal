import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { requireAuth } from '../middleware/auth';
import { Notification } from '../models';
import { HttpError, asyncHandler } from '../utils/http';

/** Mounted at /api/notifications. Everyone sees only their own notifications. */
const router = Router();
router.use(requireAuth);

const dto = (n: { _id: unknown; type: string; title: string; body: string; link: string; readAt: Date | null; createdAt?: Date }) => ({
  id: String(n._id),
  type: n.type,
  title: n.title,
  body: n.body,
  link: n.link,
  read: n.readAt != null,
  createdAt: n.createdAt ? n.createdAt.toISOString() : null,
});

/** The latest 30 notifications and how many are unread. */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.user!._id;
    const [items, unread] = await Promise.all([
      Notification.find({ userId }).sort({ createdAt: -1 }).limit(30).lean(),
      Notification.countDocuments({ userId, readAt: null }),
    ]);
    res.json({ unread, notifications: items.map(dto) });
  }),
);

/** Mark everything as read. */
router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await Notification.updateMany({ userId: req.user!._id, readAt: null }, { $set: { readAt: new Date() } });
    res.json({ ok: true });
  }),
);

/** Mark one notification as read. */
router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid id');
    const done = await Notification.updateOne({ _id: id, userId: req.user!._id, readAt: null }, { $set: { readAt: new Date() } });
    if (done.matchedCount === 0 && !(await Notification.exists({ _id: id, userId: req.user!._id }))) throw new HttpError(404, 'Notification not found');
    res.json({ ok: true });
  }),
);

export default router;