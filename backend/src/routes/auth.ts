import { Router } from 'express';
import type { Pool } from 'pg';
import type { AppConfig } from '../config.js';
import { requireSessionCsrf } from '../middleware/csrf.js';
import type { AuditLogger } from '../services/auditLogger.js';
import { verifyPassword } from '../services/password.js';
import type { SessionService } from '../services/sessionService.js';
import type { UserRole } from '../types.js';

export function createAuthRouter(
  pool: Pool,
  sessionService: SessionService,
  auditLogger: AuditLogger,
  config: AppConfig
): Router {
  const router = Router();

  router.post('/login', async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({
          error: 'Email and password are required.',
          code: 'INVALID_CREDENTIALS_INPUT',
          requestId: req.requestId,
        });
        return;
      }

      const userRes = await pool.query<{
        id: string;
        email: string;
        display_name: string;
        role: UserRole;
        roll_or_code: string;
        password_hash: string;
        is_active: boolean;
      }>(
        `SELECT id, email, display_name, role, roll_or_code, password_hash, is_active
         FROM users
         WHERE LOWER(email) = $1
         LIMIT 1`,
        [email]
      );

      const userRow = userRes.rows[0];
      const passwordValid = userRow
        ? await verifyPassword(password, userRow.password_hash)
        : false;

      if (!userRow || !userRow.is_active || !passwordValid) {
        auditLogger.emit({
          eventType: 'auth_login',
          requestId: req.requestId,
          timestamp: new Date().toISOString(),
          outcome: 'FAILURE',
          reasonCode: 'INVALID_CREDENTIALS',
          actorRef: auditLogger.pseudonymizeActor(userRow?.id),
        });
        res.status(401).json({
          error: 'Invalid email or password.',
          code: 'INVALID_CREDENTIALS',
          requestId: req.requestId,
        });
        return;
      }

      if (req.auth) {
        await sessionService.revokeSessionByHash(req.auth.sessionIdHash);
      }

      const session = await sessionService.createSession(userRow.id);

      res.cookie(config.sessionCookieName, session.rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        path: '/',
        expires: session.expiresAt,
      });

      auditLogger.emit({
        eventType: 'auth_login',
        requestId: req.requestId,
        timestamp: new Date().toISOString(),
        outcome: 'SUCCESS',
        reasonCode: 'LOGIN_VERIFIED',
        actorRef: auditLogger.pseudonymizeActor(userRow.id),
      });

      res.status(200).json({
        user: {
          id: userRow.id,
          email: userRow.email,
          displayName: userRow.display_name,
          role: userRow.role,
          rollOrCode: userRow.roll_or_code,
        },
        csrfToken: session.csrfToken,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireSessionCsrf, async (req, res, next) => {
    try {
      if (req.auth) {
        await sessionService.revokeSessionByHash(req.auth.sessionIdHash);
        auditLogger.emit({
          eventType: 'auth_logout',
          requestId: req.requestId,
          timestamp: new Date().toISOString(),
          outcome: 'SUCCESS',
          reasonCode: 'SESSION_REVOKED',
          actorRef: auditLogger.pseudonymizeActor(req.auth.user.id),
        });
      }

      res.clearCookie(config.sessionCookieName, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        path: '/',
      });

      res.status(200).json({
        ok: true,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', (req, res) => {
    if (!req.auth) {
      res.status(401).json({
        error: 'Not authenticated.',
        code: 'UNAUTHENTICATED',
        requestId: req.requestId,
      });
      return;
    }

    res.status(200).json({
      user: req.auth.user,
      csrfToken: req.auth.csrfToken,
      requestId: req.requestId,
    });
  });

  return router;
}
