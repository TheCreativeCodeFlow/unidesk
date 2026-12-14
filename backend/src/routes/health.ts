import { Router } from 'express';
import type { Pool } from 'pg';

export function createHealthRouter(pool: Pool): Router {
  const router = Router();

  router.get('/health', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.status(200).json({
        status: 'ok',
        db: 'up',
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        db: 'down',
        timestamp: new Date().toISOString(),
        requestId: req.requestId,
      });
    }
  });

  return router;
}
