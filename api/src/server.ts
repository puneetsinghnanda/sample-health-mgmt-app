import { createApp } from './app';
import { loadConfig } from './config';
import { createPool } from './db';
import { MINUTE } from './lib/time';
import { AppointmentService } from './services/appointmentService';

const config = loadConfig();
const pool = createPool(config.db);
const app = createApp(pool, config);

const server = app.listen(config.port, config.host, () => {
  console.log(`[api] Hospital Management API listening on http://${config.host}:${config.port} (${config.timeZone})`);
});

/** HMS-34: mark Stale appointments once an hour, in this process. */
const appointments = new AppointmentService(pool, config, () => new Date());
const staleTimer = setInterval(() => {
  appointments.markStale().catch((err: unknown) => {
    console.error(`[api] stale job failed: ${err instanceof Error ? err.message : String(err)}`);
  });
}, 60 * MINUTE);

function shutdown(): void {
  clearInterval(staleTimer);
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
