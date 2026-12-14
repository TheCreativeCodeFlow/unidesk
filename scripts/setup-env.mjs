#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const examplePath = path.join(rootDir, '.env.example');
const envPath = path.join(rootDir, '.env');
const force = process.argv.includes('--force');

if (fs.existsSync(envPath) && !force) {
  console.log('.env already exists. Pass --force to regenerate it.');
  process.exit(0);
}

const randomHex = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
const randomPass = (bytes = 18) => crypto.randomBytes(bytes).toString('base64url');

const dbPassword = randomPass(18);
const adminPassword = randomPass(16);

let content = fs.readFileSync(examplePath, 'utf8');
content = content
  .replace(/REPLACE_WITH_GENERATED_DB_PASSWORD/g, dbPassword)
  .replace('SESSION_SECRET=REPLACE_WITH_64_HEX_CHARS', `SESSION_SECRET=${randomHex(32)}`)
  .replace('CSRF_SECRET=REPLACE_WITH_64_HEX_CHARS', `CSRF_SECRET=${randomHex(32)}`)
  .replace('LOG_HMAC_SECRET=REPLACE_WITH_64_HEX_CHARS', `LOG_HMAC_SECRET=${randomHex(32)}`)
  .replace('SEED_ADMIN_PASSWORD=REPLACE_WITH_ADMIN_PASSWORD', `SEED_ADMIN_PASSWORD=${adminPassword}`);

fs.writeFileSync(envPath, content, { mode: 0o600 });
console.log('Generated .env with fresh local cryptographic secrets and database/admin passwords.');
console.log('Inspect .env locally when you need the generated SEED_ADMIN_PASSWORD for admin login.');
