import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';

async function main() {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);

  if (process.env.AUTO_MIGRATE_ON_BOOT === 'true') {
    await runMigrations(pool);
  }

  const app = createApp({ config, pool });

  const server = app.listen(config.port, () => {
    process.stdout.write(
      `${JSON.stringify({
        eventType: 'server_started',
        timestamp: new Date().toISOString(),
        port: config.port,
        appOrigin: config.appOrigin,
      })}\n`
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start UniDesk backend:', err);
  process.exit(1);
});
