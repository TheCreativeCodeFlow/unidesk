import type { NextFunction, Request, Response } from 'express';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Never dump request bodies, headers, cookies, or credentials into error logs.
  const message = err instanceof Error ? err.message : 'Unknown internal error';
  process.stderr.write(
    `${JSON.stringify({
      eventType: 'server_error',
      requestId: req.requestId,
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.path,
      error: message,
    })}\n`
  );

  if (res.headersSent) {
    return;
  }

  res.status(500).json({
    error: 'Internal server error.',
    code: 'INTERNAL_ERROR',
    requestId: req.requestId,
  });
}
