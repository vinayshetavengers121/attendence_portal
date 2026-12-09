import { NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import { isDateStr } from './dates';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const zDate = z.string().refine(isDateStr, 'Expected a valid date in YYYY-MM-DD format');
