import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseAllowedOrigins(appOrigin: string, nodeEnv: string): Set<string> {
  const allowed = new Set(
    appOrigin
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean)
  );
  if (nodeEnv !== 'production') {
    allowed.add('http://localhost:5173');
    allowed.add('http://127.0.0.1:5173');
  }
  return allowed;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function createOriginGuard(appOrigin: string, nodeEnv: string) {
  const allowedOrigins = parseAllowedOrigins(appOrigin, nodeEnv);

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!MUTATING_METHODS.has(req.method)) {
      next();
      return;
    }

    const originHeader = req.get('origin');
    if (originHeader) {
      const normalized = originHeader.trim().replace(/\/$/, '');
      if (!allowedOrigins.has(normalized)) {
        res.status(403).json({
          error: 'Origin not allowed for state-changing request.',
          code: 'CSRF_ORIGIN_DENIED',
          requestId: req.requestId,
        });
        return;
      }
    } else {
      const refererHeader = req.get('referer');
      if (refererHeader) {
        try {
          const refOrigin = new URL(refererHeader).origin;
          if (!allowedOrigins.has(refOrigin)) {
            res.status(403).json({
              error: 'Referer origin not allowed for state-changing request.',
              code: 'CSRF_ORIGIN_DENIED',
              requestId: req.requestId,
            });
            return;
          }
        } catch {
          res.status(403).json({
            error: 'Invalid Referer header.',
            code: 'CSRF_ORIGIN_DENIED',
            requestId: req.requestId,
          });
          return;
        }
      }
    }

    next();
  };
}

/**
 * Validates the synchronizer CSRF token bound to the server-managed session.
 * When no authenticated session exists on a protected route, this passes through
 * so PermissionService returns and audits 401 UNAUTHENTICATED cleanly.
 */
export function requireSessionCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method) || !req.auth) {
    next();
    return;
  }

  const providedToken = req.get('x-csrf-token');
  if (!providedToken || !timingSafeEqualStr(providedToken, req.auth.csrfToken)) {
    res.status(403).json({
      error: 'Missing or invalid CSRF token.',
      code: 'CSRF_TOKEN_INVALID',
      requestId: req.requestId,
    });
    return;
  }

  next();
}
