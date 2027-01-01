import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config';
import { errorHandler, notFound } from './middleware/error';
import adminRoutes from './routes/admin';
import announcementRoutes from './routes/announcements';
import attendanceRoutes from './routes/attendance';
import authRoutes from './routes/auth';
import leaveRoutes from './routes/leaves';
import notificationRoutes from './routes/notifications';
import taskRoutes from './routes/tasks';
import teamRoutes from './routes/team';
import { aiEnabled } from './services/ai';

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin.split(',').map((s) => s.trim()), credentials: true }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ ok: true, ai: aiEnabled ? config.ai.model : 'fallback' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/leaves', leaveRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/announcements', announcementRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/team', teamRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}