import { loadConfig } from '../config.js';
import { runMigrations } from './migrate.js';
import { createPool } from './pool.js';
import { runSeed } from './seed.js';

if (!process.argv.includes('--confirm-destructive')) {
  console.error('Refusing destructive reset without --confirm-destructive.');
  process.exit(1);
}

async function resetDestructive() {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(pool);
    await runSeed(pool);
    console.log('Destructive reset complete: schema recreated, migrations applied, seed applied.');
  } finally {
    await pool.end();
  }
}

resetDestructive().catch((err) => {
  console.error('Destructive reset failed:', err);
  process.exit(1);
});
