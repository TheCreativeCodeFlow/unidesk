import { Router } from 'express';
import type { PermissionService } from '../services/permissionService.js';
import type { PortalService } from '../services/portalService.js';

export function createFacultyRouter(
  permissionService: PermissionService,
  portalService: PortalService
): Router {
  const router = Router();

  router.get('/students', async (req, res, next) => {
    try {
      const decision = await permissionService.evaluatePermission({
        actor: req.auth?.user ?? null,
        action: 'students:list_assigned',
        resource: {
          type: 'assigned_students',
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

      const students = await portalService.getAssignedStudents(req.auth!.user.id);
      res.status(200).json({
        students,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
