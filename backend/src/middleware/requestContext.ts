import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = `req_${crypto.randomUUID()}`;
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}
