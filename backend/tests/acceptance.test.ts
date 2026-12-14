import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { Pool } from 'pg';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { SEED_IDS, resolveSeedCredentials, runSeed } from '../src/db/seed.js';

interface CookieJar {
  cookieHeader: string;
  csrfToken: string;
}

function extractSessionCookie(setCookieHeaders: string[], cookieName: string): string {
  for (const header of setCookieHeaders) {
    const firstPart = header.split(';')[0]?.trim();
    if (firstPart?.startsWith(`${cookieName}=`)) {
      return firstPart;
    }
  }
  throw new Error(`Expected ${cookieName} cookie in Set-Cookie headers`);
}

async function loginAs(
  baseUrl: string,
  cookieName: string,
  email: string,
  password: string
): Promise<CookieJar> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Expected 200 login for ${email}, got ${res.status}`);
  const body = (await res.json()) as { csrfToken: string; user: { email: string } };
  assert.ok(body.csrfToken, 'Expected csrfToken in login response');
  const setCookies = res.headers.getSetCookie();
  const cookieHeader = extractSessionCookie(setCookies, cookieName);
  return { cookieHeader, csrfToken: body.csrfToken };
}

describe('UniDesk Portal Acceptance Tests (Real HTTP + PostgreSQL)', () => {
  const testSchema = `acceptance_test_${Date.now()}`;
  const tempLogDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unidesk-acceptance-'));
  const eventLogFile = path.join(tempLogDir, 'events.ndjson');

  const baseConfig = loadConfig();
  const testConfig = {
    ...baseConfig,
    cookieSecure: false,
    eventLogFile,
  };
  const creds = resolveSeedCredentials();

  let adminPool: Pool;
  let pool: Pool;
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let baseUrl: string;

  async function startHttpServer() {
    const app = createApp({ config: testConfig, pool });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  }

  async function stopHttpServer() {
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  before(async () => {
    adminPool = new Pool({ connectionString: testConfig.databaseUrl });
    await adminPool.query(`CREATE SCHEMA IF NOT EXISTS "${testSchema}"`);

    pool = new Pool({
      connectionString: testConfig.databaseUrl,
      options: `-c search_path=${testSchema},public`,
    });

    await runMigrations(pool);
    await runSeed(pool, creds);
    await startHttpServer();
  });

  after(async () => {
    await stopHttpServer();
    await pool?.end();
    await adminPool?.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
    await adminPool?.end();
    fs.rmSync(tempLogDir, { recursive: true, force: true });
  });

  it('1. Unauthenticated request for private marks is denied (401)', async () => {
    const res = await fetch(`${baseUrl}/api/marks/student/${SEED_IDS.studentA}`);
    assert.equal(res.status, 401);
    const body = (await res.json()) as { error: string; code: string; requestId: string };
    assert.equal(body.code, 'UNAUTHENTICATED');
    assert.match(body.requestId, /^req_/);
  });

  it('2. Student A can read their own marks', async () => {
    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );
    const res = await fetch(`${baseUrl}/api/marks/student/${SEED_IDS.studentA}`, {
      headers: { Cookie: jarA.cookieHeader },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      marks: Array<{ id: string; courseCode: string; score: number }>;
      requestId: string;
    };
    assert.ok(body.marks.length >= 2);
    assert.equal(body.marks[0].courseCode, 'CS401');
    assert.equal(body.marks[0].score, 84);
  });

  it('3. Student A cannot read Student B marks and response leaks none of Student B record', async () => {
    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );
    const res = await fetch(`${baseUrl}/api/marks/student/${SEED_IDS.studentB}`, {
      headers: { Cookie: jarA.cookieHeader },
    });
    assert.equal(res.status, 403);
    const rawText = await res.text();
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    assert.deepEqual(Object.keys(parsed).sort(), ['code', 'error', 'requestId']);
    assert.equal(parsed.code, 'STUDENT_CROSS_ACCESS_DENIED');
    assert.match(String(parsed.requestId), /^req_/);

    assert.equal(rawText.includes('Private evaluation record B'), false);
    assert.equal(rawText.includes('Confidential seminar grade B'), false);
    assert.equal(rawText.includes('Bhavna Iyer'), false);
    assert.equal(rawText.includes('STU-B'), false);
    assert.equal(rawText.includes('Network Security'), false);
    assert.equal(rawText.includes(SEED_IDS.markB1), false);
    assert.equal(rawText.includes(SEED_IDS.markB2), false);
  });

  it('4. Student cannot update marks (and missing CSRF is rejected); DB value remains unchanged', async () => {
    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );

    const beforeRow = await pool.query<{ score: string; remarks: string }>(
      `SELECT score, remarks FROM marks WHERE id = $1`,
      [SEED_IDS.markA1]
    );
    assert.equal(Number(beforeRow.rows[0].score), 84);

    // First verify CSRF protection rejects missing X-CSRF-Token on mutating request
    const noCsrfRes = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markA1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarA.cookieHeader,
      },
      body: JSON.stringify({ score: 99 }),
    });
    assert.equal(noCsrfRes.status, 403);

    // With valid CSRF token, student update is still denied by PermissionService
    const res = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markA1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarA.cookieHeader,
        'X-CSRF-Token': jarA.csrfToken,
      },
      body: JSON.stringify({ score: 99, remarks: 'Tampered' }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'ROLE_CANNOT_EDIT_MARKS');

    const afterRow = await pool.query<{ score: string; remarks: string }>(
      `SELECT score, remarks FROM marks WHERE id = $1`,
      [SEED_IDS.markA1]
    );
    assert.equal(Number(afterRow.rows[0].score), 84);
    assert.equal(afterRow.rows[0].remarks, beforeRow.rows[0].remarks);
  });

  it('5. Faculty F can update Student A mark and Student A sees new value after refresh', async () => {
    const jarF = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'faculty.f@unidesk.edu',
      creds.facultyFPassword
    );
    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );

    const updateRes = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markA1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarF.cookieHeader,
        'X-CSRF-Token': jarF.csrfToken,
      },
      body: JSON.stringify({ score: 93.5, remarks: 'Updated lab evaluation' }),
    });
    assert.equal(updateRes.status, 200);

    const studentRefreshRes = await fetch(`${baseUrl}/api/marks/student/${SEED_IDS.studentA}`, {
      headers: { Cookie: jarA.cookieHeader },
    });
    assert.equal(studentRefreshRes.status, 200);
    const refreshed = (await studentRefreshRes.json()) as {
      marks: Array<{ id: string; score: number; remarks: string }>;
    };
    const updatedMark = refreshed.marks.find((m) => m.id === SEED_IDS.markA1);
    assert.equal(updatedMark?.score, 93.5);
    assert.equal(updatedMark?.remarks, 'Updated lab evaluation');
  });

  it('6. Faculty F cannot update Student B mark while unassigned', async () => {
    const jarF = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'faculty.f@unidesk.edu',
      creds.facultyFPassword
    );

    const res = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markB1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarF.cookieHeader,
        'X-CSRF-Token': jarF.csrfToken,
      },
      body: JSON.stringify({ score: 70 }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'FACULTY_NOT_ASSIGNED');
  });

  it('7. Admin grants assignment -> Faculty update succeeds; Admin revokes -> next update denied using same faculty session', async () => {
    const jarF = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'faculty.f@unidesk.edu',
      creds.facultyFPassword
    );
    const jarAdmin = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'admin@unidesk.edu',
      creds.adminPassword
    );

    // Grant Faculty F -> Student B
    const grantRes = await fetch(`${baseUrl}/api/admin/assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarAdmin.cookieHeader,
        'X-CSRF-Token': jarAdmin.csrfToken,
      },
      body: JSON.stringify({
        facultyId: SEED_IDS.facultyF,
        studentId: SEED_IDS.studentB,
      }),
    });
    assert.equal(grantRes.status, 201);
    const granted = (await grantRes.json()) as { assignmentId: string };
    assert.ok(granted.assignmentId);

    // Same faculty session can now update Student B's mark
    const allowUpdateRes = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markB1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarF.cookieHeader,
        'X-CSRF-Token': jarF.csrfToken,
      },
      body: JSON.stringify({ score: 95, remarks: 'Evaluated after grant' }),
    });
    assert.equal(allowUpdateRes.status, 200);

    // Admin revokes the assignment
    const revokeRes = await fetch(`${baseUrl}/api/admin/assignments/${granted.assignmentId}`, {
      method: 'DELETE',
      headers: {
        Cookie: jarAdmin.cookieHeader,
        'X-CSRF-Token': jarAdmin.csrfToken,
      },
    });
    assert.equal(revokeRes.status, 200);

    // Same faculty session is immediately denied on the next update
    const deniedUpdateRes = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markB1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarF.cookieHeader,
        'X-CSRF-Token': jarF.csrfToken,
      },
      body: JSON.stringify({ score: 50 }),
    });
    assert.equal(deniedUpdateRes.status, 403);
    const deniedBody = (await deniedUpdateRes.json()) as { code: string };
    assert.equal(deniedBody.code, 'FACULTY_NOT_ASSIGNED');
  });

  it('8. Student cannot grant self assignment or spoof role/owner via request fields', async () => {
    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );

    const grantRes = await fetch(`${baseUrl}/api/admin/assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarA.cookieHeader,
        'X-CSRF-Token': jarA.csrfToken,
      },
      body: JSON.stringify({
        role: 'admin',
        actingRole: 'admin',
        userId: SEED_IDS.admin,
        facultyId: SEED_IDS.studentA,
        studentId: SEED_IDS.studentB,
      }),
    });
    assert.equal(grantRes.status, 403);
    const grantBody = (await grantRes.json()) as { code: string };
    assert.equal(grantBody.code, 'ROLE_NOT_ADMIN');

    const spoofMarkRes = await fetch(`${baseUrl}/api/marks/${SEED_IDS.markB1}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: jarA.cookieHeader,
        'X-CSRF-Token': jarA.csrfToken,
      },
      body: JSON.stringify({
        role: 'faculty',
        ownerId: SEED_IDS.studentA,
        facultyId: SEED_IDS.facultyF,
        score: 12,
      }),
    });
    assert.equal(spoofMarkRes.status, 403);
    const spoofBody = (await spoofMarkRes.json()) as { code: string };
    assert.equal(spoofBody.code, 'ROLE_CANNOT_EDIT_MARKS');
  });

  it('9. Saved mark survives an application restart and an ordinary rerun of the seed command', async () => {
    // Restart HTTP server and rerun seed
    await stopHttpServer();
    const rerunResult = await runSeed(pool, creds);
    assert.equal(rerunResult.initialSeedApplied, false);
    await startHttpServer();

    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );
    const res = await fetch(`${baseUrl}/api/marks/student/${SEED_IDS.studentA}`, {
      headers: { Cookie: jarA.cookieHeader },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      marks: Array<{ id: string; score: number; remarks: string }>;
    };
    const markA1 = body.marks.find((m) => m.id === SEED_IDS.markA1);
    assert.equal(markA1?.score, 93.5, 'Updated score must survive restart and re-seed');
    assert.equal(markA1?.remarks, 'Updated lab evaluation');
  });

  it('10. Denied request matches backend event by requestId and logs contain no secrets or marks', async () => {
    const jarA = await loginAs(
      baseUrl,
      testConfig.sessionCookieName,
      'student.a@unidesk.edu',
      creds.studentAPassword
    );

    const deniedRes = await fetch(`${baseUrl}/api/marks/student/${SEED_IDS.studentB}`, {
      headers: { Cookie: jarA.cookieHeader },
    });
    assert.equal(deniedRes.status, 403);
    const deniedBody = (await deniedRes.json()) as { requestId: string; code: string };
    assert.match(deniedBody.requestId, /^req_/);

    const rawLog = fs.readFileSync(eventLogFile, 'utf8');
    const lines = rawLog.trim().split('\n').map((line) => JSON.parse(line));

    const matched = lines.find(
      (ev) => ev.requestId === deniedBody.requestId && ev.eventType === 'permission_decision'
    );
    assert.ok(matched, `Expected permission_decision event for ${deniedBody.requestId}`);
    assert.equal(matched.action, 'marks:read');
    assert.equal(matched.decision, 'DENY');
    assert.equal(matched.reasonCode, 'STUDENT_CROSS_ACCESS_DENIED');
    assert.ok(!Number.isNaN(Date.parse(matched.timestamp)), 'Expected valid ISO timestamp');
    assert.match(matched.actorRef, /^acct_[0-9a-f]{16}$/);
    assert.notEqual(matched.actorRef, SEED_IDS.studentA);

    // Ensure sensitive values (passwords, tokens, cookies, marks/remarks) never appear anywhere in logs
    assert.equal(rawLog.includes(creds.studentAPassword), false);
    assert.equal(rawLog.includes(creds.adminPassword), false);
    assert.equal(rawLog.includes(jarA.csrfToken), false);
    assert.equal(rawLog.includes('unidesk_sid='), false);
    assert.equal(rawLog.includes('Private evaluation record B'), false);
    assert.equal(rawLog.includes('Updated lab evaluation'), false);
    assert.equal(rawLog.includes('93.5'), false);
  });
});
