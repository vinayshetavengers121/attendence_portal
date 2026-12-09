import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

function secret(): string {
  const v = process.env.JWT_SECRET;
  if (v) return v;
  if (isProd) throw new Error('JWT_SECRET must be set in production');
  return 'dev-only-secret-change-me';
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/attendance_portal',
  jwtSecret: secret(),
  tokenTtlDays: 7,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  companyTz: process.env.COMPANY_TIMEZONE || 'Asia/Kolkata',
  lateAfter: process.env.LATE_CHECKIN_AFTER || '10:00',
  ai: {
    apiKey: process.env.AI_API_KEY || '',
    baseURL: process.env.AI_BASE_URL || undefined,
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  },
};
