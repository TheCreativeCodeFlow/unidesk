import path from 'node:path';
import type { Pool } from 'pg';
import { loadConfig } from '../config.js';
import { hashPassword } from '../services/password.js';
import { createPool } from './pool.js';

export const SEED_IDS = {
  studentA: '10000000-0000-4000-8000-000000000001',
  studentB: '10000000-0000-4000-8000-000000000002',
  facultyF: '10000000-0000-4000-8000-000000000003',
  admin: '10000000-0000-4000-8000-000000000004',
  markA1: '20000000-0000-4000-8000-000000000001',
  markA2: '20000000-0000-4000-8000-000000000002',
  markB1: '20000000-0000-4000-8000-000000000003',
  markB2: '20000000-0000-4000-8000-000000000004',
} as const;

export interface SeedCredentials {
  studentAPassword: string;
  studentBPassword: string;
  facultyFPassword: string;
  adminPassword: string;
}

export function resolveSeedCredentials(): SeedCredentials {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  if (!adminPassword || adminPassword.startsWith('REPLACE_WITH_')) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must be set (not placeholder). Run "npm run setup:env" or set SEED_ADMIN_PASSWORD in your environment.'
    );
  }
  return {
    studentAPassword: process.env.SEED_STUDENT_A_PASSWORD?.trim() || 'StudentA!Local2026',
    studentBPassword: process.env.SEED_STUDENT_B_PASSWORD?.trim() || 'StudentB!Local2026',
    facultyFPassword: process.env.SEED_FACULTY_F_PASSWORD?.trim() || 'FacultyF!Local2026',
    adminPassword,
  };
}

export async function runSeed(pool: Pool, creds = resolveSeedCredentials()): Promise<{ initialSeedApplied: boolean }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const users = [
      {
        id: SEED_IDS.studentA,
        email: 'student.a@unidesk.edu',
        displayName: 'Aarav Nair (Student A)',
        role: 'student',
        rollOrCode: 'STU-A',
        passwordHash: await hashPassword(creds.studentAPassword),
      },
      {
        id: SEED_IDS.studentB,
        email: 'student.b@unidesk.edu',
        displayName: 'Bhavna Iyer (Student B)',
        role: 'student',
        rollOrCode: 'STU-B',
        passwordHash: await hashPassword(creds.studentBPassword),
      },
      {
        id: SEED_IDS.facultyF,
        email: 'faculty.f@unidesk.edu',
        displayName: 'Prof. Farhan Kulkarni (Faculty F)',
        role: 'faculty',
        rollOrCode: 'FAC-F',
        passwordHash: await hashPassword(creds.facultyFPassword),
      },
      {
        id: SEED_IDS.admin,
        email: 'admin@unidesk.edu',
        displayName: 'Dr. Ananya Rao (Admin)',
        role: 'admin',
        rollOrCode: 'ADM-01',
        passwordHash: await hashPassword(creds.adminPassword),
      },
    ];

    for (const u of users) {
      await client.query(
        `INSERT INTO users (id, email, display_name, role, roll_or_code, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.displayName, u.role, u.rollOrCode, u.passwordHash]
      );
    }

    const marks = [
      {
        id: SEED_IDS.markA1,
        studentId: SEED_IDS.studentA,
        courseCode: 'CS401',
        courseTitle: 'Network Security',
        semester: 'Sem VII',
        score: 84.0,
        maxScore: 100.0,
        remarks: 'Strong lab assessment',
      },
      {
        id: SEED_IDS.markA2,
        studentId: SEED_IDS.studentA,
        courseCode: 'CS402',
        courseTitle: 'Distributed Systems',
        semester: 'Sem VII',
        score: 79.5,
        maxScore: 100.0,
        remarks: 'Midterm evaluated',
      },
      {
        id: SEED_IDS.markB1,
        studentId: SEED_IDS.studentB,
        courseCode: 'CS401',
        courseTitle: 'Network Security',
        semester: 'Sem VII',
        score: 91.0,
        maxScore: 100.0,
        remarks: 'Private evaluation record B',
      },
      {
        id: SEED_IDS.markB2,
        studentId: SEED_IDS.studentB,
        courseCode: 'CS402',
        courseTitle: 'Distributed Systems',
        semester: 'Sem VII',
        score: 88.0,
        maxScore: 100.0,
        remarks: 'Confidential seminar grade B',
      },
    ];

    // ON CONFLICT DO NOTHING ensures any marks updated during the demo are preserved on re-seed.
    for (const m of marks) {
      await client.query(
        `INSERT INTO marks (id, student_id, course_code, course_title, semester, score, max_score, remarks, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (student_id, course_code, semester) DO NOTHING`,
        [
          m.id,
          m.studentId,
          m.courseCode,
          m.courseTitle,
          m.semester,
          m.score,
          m.maxScore,
          m.remarks,
          SEED_IDS.facultyF,
        ]
      );
    }

    // Only establish initial Faculty F -> Student A assignment on the very first seed,
    // so revocations or new grants performed during a demo are preserved on re-seed.
    const seedMarker = await client.query<{ seed_key: string }>(
      `INSERT INTO seed_state (seed_key)
       VALUES ('initial_v1')
       ON CONFLICT (seed_key) DO NOTHING
       RETURNING seed_key`
    );

    const initialSeedApplied = seedMarker.rowCount === 1;
    if (initialSeedApplied) {
      await client.query(
        `INSERT INTO faculty_assignments (faculty_id, student_id, granted_by)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [SEED_IDS.facultyF, SEED_IDS.studentA, SEED_IDS.admin]
      );
    }

    await client.query('COMMIT');
    return { initialSeedApplied };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isEntrypoint) {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  runSeed(pool)
    .then(({ initialSeedApplied }) => {
      if (initialSeedApplied) {
        console.log('Seeded fictional users, marks, and initial Faculty F -> Student A assignment.');
      } else {
        console.log('Seed completed idempotently; existing demo marks and assignments preserved.');
      }
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
