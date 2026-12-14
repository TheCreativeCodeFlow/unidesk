#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import path from 'node:path';

if (!process.argv.includes('--confirm-destructive')) {
  console.error('Refusing to wipe database without --confirm-destructive flag.');
  console.error('Usage: npm run db:reset:destructive -- --confirm-destructive');
  process.exit(1);
}

const rootDir = path.resolve(import.meta.dirname, '..');
const backendDir = path.join(rootDir, 'backend');

console.log('Dropping and recreating public schema (destructive)...');
execFileSync(
  'npx',
  ['tsx', 'src/db/resetDestructive.ts', '--confirm-destructive'],
  { cwd: backendDir, stdio: 'inherit', env: process.env }
);
