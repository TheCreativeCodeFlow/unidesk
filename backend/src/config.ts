import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env'),
  path.resolve(import.meta.dirname, '../../.env'),
];

for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
    break;
  }
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value || value.startsWith('REPLACE_WITH_')) {
    throw new Error(
      `Missing or placeholder environment variable "${name}". Run "npm run setup:env" or set it in .env.`
    );
  }
  return value;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true';
}

export interface AppConfig {
  nodeEnv: string;
  port: number;
  appOrigin: string;
  cookieSecure: boolean;
  trustProxy: boolean;
  databaseUrl: string;
  sessionSecret: string;
  csrfSecret: string;
  logHmacSecret: string;
  sessionTtlHours: number;
  eventLogFile: string | null;
  sessionCookieName: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'local';
  const port = Number.parseInt(process.env.PORT || '3010', 10);
  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT: ${process.env.PORT}`);
  }

  const sessionTtlHours = Number.parseInt(process.env.SESSION_TTL_HOURS || '12', 10);
  const rawLogFile = process.env.EVENT_LOG_FILE?.trim();
  const eventLogFile = rawLogFile
    ? path.isAbsolute(rawLogFile)
      ? rawLogFile
      : path.resolve(import.meta.dirname, '../..', rawLogFile)
    : null;

  return {
    nodeEnv,
    port,
    appOrigin: (process.env.APP_ORIGIN || `http://localhost:${port}`).replace(/\/$/, ''),
    cookieSecure: parseBool(process.env.COOKIE_SECURE, nodeEnv === 'production'),
    trustProxy: parseBool(process.env.TRUST_PROXY, nodeEnv === 'production'),
    databaseUrl: requireEnv('DATABASE_URL'),
    sessionSecret: requireEnv('SESSION_SECRET'),
    csrfSecret: requireEnv('CSRF_SECRET'),
    logHmacSecret: requireEnv('LOG_HMAC_SECRET'),
    sessionTtlHours: Number.isNaN(sessionTtlHours) || sessionTtlHours <= 0 ? 12 : sessionTtlHours,
    eventLogFile,
    sessionCookieName: 'unidesk_sid',
  };
}
