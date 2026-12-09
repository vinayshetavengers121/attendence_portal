import mongoose from 'mongoose';
import { createApp } from './app';
import { config } from './config';
import { aiEnabled } from './services/ai';

async function main() {
  await mongoose.connect(config.mongoUri);
  console.log(`[db] connected: ${mongoose.connection.name}`);
  // Make sure unique indexes exist before serving traffic (they prevent duplicate check-ins).
  await mongoose.syncIndexes();

  createApp().listen(config.port, () => {
    console.log(`[api] http://localhost:${config.port}  tz=${config.companyTz}  ai=${aiEnabled ? config.ai.model : 'offline fallback'}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
