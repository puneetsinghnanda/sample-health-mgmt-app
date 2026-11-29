import { createApp } from './app';
import { loadConfig } from './config';
import { createPool } from './db';
import { MINUTE } from './lib/time';
import type { AppContext } from './services';

/** HMS-34: the Stale sweep runs once at start and then every hour (fixed, no setting). */
const STALE_SWEEP_MS = 60 * MINUTE;

const config = loadConfig();
const pool = createPool(config.db);
const app = createApp(pool, config);
const ctx = app.locals.ctx as AppContext;

const server = app.listen(config.port, config.host, () => {
  console.log(`[api] Hospital Management API listening on http://${config.host}:${config.port} (${config.timeZone})`);
});

function sweepStale(): void {
  ctx.services.appointments.sweepStale().then(
    (n) => {
      if (n > 0) console.log(`[api] stale sweep: ${n} appointment(s) marked Stale`);
    },
    (err: unknown) => console.error(`[api] stale sweep failed: ${err instanceof Error ? err.message : String(err)}`),
  );
}

sweepStale();
const staleTimer = setInterval(sweepStale, STALE_SWEEP_MS);

function shutdown(): void {
  clearInterval(staleTimer);
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
