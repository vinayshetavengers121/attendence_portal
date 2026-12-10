import bcrypt from 'bcrypt';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { COOKIE_NAME, cookieOptions, publicUser, requireAuth, signToken } from '../middleware/auth';
import { User } from '../models';
import { HttpError, asyncHandler } from '../utils/http';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in a few minutes.' },
});

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await User.findOne({ email: email.toLowerCase() });
    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password');
    if (user.isActive === false) throw new HttpError(403, 'Your account has been deactivated. Please contact an administrator.');
    const token = signToken(user);
    res.cookie(COOKIE_NAME, token, cookieOptions).json({ token, user: publicUser(user) });
  }),
);

router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined }).json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user!) });
});

export default router;