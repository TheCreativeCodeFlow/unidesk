import { Router } from 'express';
import { requireSessionCsrf } from '../middleware/csrf.js';
import type { PermissionService } from '../services/permissionService.js';
import type { PortalService } from '../services/portalService.js';

export function createMarksRouter(
  permissionService: PermissionService,
  portalService: PortalService
): Router {
  const router = Router();

  router.get('/student/:studentId', async (req, res, next) => {
    try {
      const decision = await permissionService.evaluatePermission({
        actor: req.auth?.user ?? null,
        action: 'marks:read',
        resource: {
          type: 'student_marks',
          studentId: req.params.studentId,
        },
        requestId: req.requestId,
      });

      if (!decision.allowed) {
        res.status(decision.httpStatus).json({
          error: decision.message,
          code: decision.reasonCode,
          requestId: req.requestId,
        });
        return;
      }

      const marks = await portalService.getMarksForStudent(decision.resolvedStudentId!);
      res.status(200).json({
        marks,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:markId', requireSessionCsrf, async (req, res, next) => {
    try {
      const decision = await permissionService.evaluatePermission({
        actor: req.auth?.user ?? null,
        action: 'marks:update',
        resource: {
          type: 'mark_record',
          markId: req.params.markId,
        },
        requestId: req.requestId,
      });

      if (!decision.allowed) {
        res.status(decision.httpStatus).json({
          error: decision.message,
          code: decision.reasonCode,
          requestId: req.requestId,
        });
        return;
      }

      const rawScore = req.body?.score;
      const parsedScore =
        typeof rawScore === 'number'
          ? rawScore
          : typeof rawScore === 'string' && rawScore.trim() !== ''
            ? Number(rawScore)
            : Number.NaN;

      if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
        res.status(400).json({
          error: 'Score must be a valid number between 0 and 100.',
          code: 'INVALID_SCORE',
          requestId: req.requestId,
        });
        return;
      }

      const roundedScore = Math.round(parsedScore * 100) / 100;
      let remarks: string | undefined;
      if (req.body?.remarks !== undefined) {
        if (typeof req.body.remarks !== 'string' || req.body.remarks.length > 250) {
          res.status(400).json({
            error: 'Remarks must be a string up to 250 characters.',
            code: 'INVALID_REMARKS',
            requestId: req.requestId,
          });
          return;
        }
        remarks = req.body.remarks.trim();
      }

      const updated = await portalService.updateMark(
        req.params.markId,
        roundedScore,
        remarks,
        req.auth!.user.id
      );

      if (!updated) {
        res.status(404).json({
          error: 'Mark record not found.',
          code: 'MARK_NOT_FOUND',
          requestId: req.requestId,
        });
        return;
      }

      res.status(200).json({
        mark: updated,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
