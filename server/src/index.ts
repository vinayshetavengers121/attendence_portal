import mongoose from 'mongoose';
import { createApp } from './app';
import { config } from './config';
import { aiEnabled } from './services/ai';
import { migrateLegacyLeaves } from './services/leaveMigration';
import { ensureLeaveTypeDefaults } from './services/leaveTypeDefaults';
import { ensureOrgDefaults } from './services/orgDefaults';

async function main() {
  await mongoose.connect(config.mongoUri);
  console.log(`[db] connected: ${mongoose.connection.name}`);
  // Make sure unique indexes exist before serving traffic (they prevent duplicate check-ins).
  await mongoose.syncIndexes();

  // First run only: create Avenger's + Marga with starter departments and job titles.
  if (await ensureOrgDefaults()) console.log('[org] created default companies, departments and job titles');

  // First run only: create the starting leave types (casual, sick, earned).
  if (await ensureLeaveTypeDefaults()) console.log('[leave] created default leave types');

  // Old half-day requests become "half day of casual leave".
  const moved = await migrateLegacyLeaves();
  if (moved > 0) console.log(`[leave] converted ${moved} old half-day request(s)`);

  createApp().listen(config.port, () => {
    console.log(`[api] http://localhost:${config.port}  tz=${config.companyTz}  ai=${aiEnabled ? config.ai.model : 'offline fallback'}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});