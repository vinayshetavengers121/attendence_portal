import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/http';

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const where = first?.path.length ? `${first.path.join('.')}: ` : '';
    return res.status(400).json({ error: `${where}${first?.message ?? 'Invalid input'}`, details: err.issues });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if ((err as { code?: number })?.code === 11000) return res.status(409).json({ error: 'That record already exists' });
  console.error('[error]', err);
  res.status(500).json({ error: 'Something went wrong on the server' });
}
