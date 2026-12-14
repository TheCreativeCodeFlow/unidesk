import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import helmet from 'helmet';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import { createSessionAuthMiddleware } from './middleware/auth.js';
import { createOriginGuard } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestContextMiddleware } from './middleware/requestContext.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createFacultyRouter } from './routes/faculty.js';
import { createHealthRouter } from './routes/health.js';
import { createMarksRouter } from './routes/marks.js';
import { AuditLogger } from './services/auditLogger.js';
import { PermissionService } from './services/permissionService.js';
import { PortalService } from './services/portalService.js';
import { SessionService } from './services/sessionService.js';

export interface AppDependencies {
  config: AppConfig;
  pool: Pool;
  frontendDistDir?: string;
}

export function createApp({ config, pool, frontendDistDir }: AppDependencies): Express {
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      hsts: config.cookieSecure ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.cookieSecure ? [] : null,
        },
      },
    })
  );

  app.use(requestContextMiddleware);
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use(createOriginGuard(config.appOrigin, config.nodeEnv));

  const auditLogger = new AuditLogger(config.logHmacSecret, config.eventLogFile);
  const sessionService = new SessionService(pool, config.sessionSecret, config.sessionTtlHours);
  const permissionService = new PermissionService(pool, auditLogger);
  const portalService = new PortalService(pool);

  app.use(createSessionAuthMiddleware(sessionService, config.sessionCookieName));

  app.use('/api', createHealthRouter(pool));
  app.use('/api/auth', createAuthRouter(pool, sessionService, auditLogger, config));
  app.use('/api/marks', createMarksRouter(permissionService, portalService));
  app.use('/api/faculty', createFacultyRouter(permissionService, portalService));
  app.use('/api/admin', createAdminRouter(permissionService, portalService));

  app.use('/api', (req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      code: 'NOT_FOUND',
      requestId: req.requestId,
    });
  });

  const resolvedDistDir =
    frontendDistDir ?? path.resolve(import.meta.dirname, '../..', 'frontend/dist');

  if (fs.existsSync(path.join(resolvedDistDir, 'index.html'))) {
    app.use(express.static(resolvedDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(resolvedDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
