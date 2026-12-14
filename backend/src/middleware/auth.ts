import type { NextFunction, Request, Response } from 'express';
import type { SessionService } from '../services/sessionService.js';

export function createSessionAuthMiddleware(
  sessionService: SessionService,
  cookieName: string
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = req.cookies?.[cookieName];
      const validated = await sessionService.validateSession(rawToken);
      if (validated) {
        req.auth = {
          user: validated.user,
          sessionIdHash: validated.sessionIdHash,
          csrfToken: validated.csrfToken,
        };
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
