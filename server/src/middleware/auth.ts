import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { HydratedDocument } from 'mongoose';
import { config } from '../config';
import { IUser, User } from '../models';
import { HttpError } from '../utils/http';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: HydratedDocument<IUser>;
    }
  }
}

export const COOKIE_NAME = 'token';

export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.isProd,
  maxAge: config.tokenTtlDays * 24 * 60 * 60 * 1000,
  path: '/',
};

export const signToken = (user: HydratedDocument<IUser>): string =>
  jwt.sign({ role: user.role }, config.jwtSecret, { subject: String(user._id), expiresIn: `${config.tokenTtlDays}d` });

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return req.cookies?.[COOKIE_NAME];
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractToken(req);
    if (!token) throw new HttpError(401, 'Authentication required');
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    } catch {
      throw new HttpError(401, 'Session expired. Please sign in again.');
    }
    const user = await User.findById(payload.sub);
    if (!user) throw new HttpError(401, 'Account no longer exists');
    if (user.isActive === false) throw new HttpError(401, 'Your account has been deactivated.');
    req.user = user; // role is read from the DB, not the token, so demotions take effect immediately
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') return next(new HttpError(403, 'Admin access required'));
  next();
}

export const publicUser = (u: HydratedDocument<IUser>) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
  department: u.department,
  designation: u.designation,
  companyId: u.companyId ? String(u.companyId) : null,
  departmentId: u.departmentId ? String(u.departmentId) : null,
  jobTitleId: u.jobTitleId ? String(u.jobTitleId) : null,
  reportsTo: u.reportsTo ? String(u.reportsTo) : null,
  accessLevel: u.accessLevel ?? 'employee',
  dailyTargetMinutes: u.dailyTargetMinutes,
  isActive: u.isActive !== false,
  leaveBalance: {
    casual: u.leaveBalance.casual,
    sick: u.leaveBalance.sick,
    earned: u.leaveBalance.earned,
  },
});