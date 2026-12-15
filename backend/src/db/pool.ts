import { Pool } from 'pg';

export function createPool(databaseUrl: string): Pool {
  const sslMode = process.env.DATABASE_SSL?.trim().toLowerCase();
  const ssl =
    sslMode === 'no-verify'
      ? { rejectUnauthorized: false }
      : sslMode === 'true' || sslMode === 'require'
        ? true
        : undefined;

  return new Pool({
    connectionString: databaseUrl,
    ...(ssl !== undefined ? { ssl } : {}),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}
