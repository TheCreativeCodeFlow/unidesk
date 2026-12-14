import { Router } from 'express';
import { requireSessionCsrf } from '../middleware/csrf.js';
import type { PermissionService } from '../services/permissionService.js';
import type { PortalService } from '../services/portalService.js';
import { isValidUuid } from '../utils/validation.js';

export function createAdminRouter(
  permissionService: PermissionService,
  portalService: PortalService
): Router {
  const router = Router();

  router.get('/assignments', async (req, res, next) => {
    try {
      const decision = await permissionService.evaluatePermission({
        actor: req.auth?.user ?? null,
        action: 'assignments:list',
        resource: {
          type: 'faculty_assignment',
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

      const data = await portalService.listAssignmentsAndDirectory();
      res.status(200).json({
        ...data,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assignments', requireSessionCsrf, async (req, res, next) => {
    try {
      const facultyId = typeof req.body?.facultyId === 'string' ? req.body.facultyId : undefined;
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId : undefined;

      const decision = await permissionService.evaluatePermission({
        actor: req.auth?.user ?? null,
        action: 'assignments:grant',
        resource: {
          type: 'faculty_assignment',
          facultyId,
          studentId,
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

      if (!isValidUuid(facultyId) || !isValidUuid(studentId)) {
        res.status(400).json({
          error: 'Valid facultyId and studentId UUIDs are required.',
          code: 'INVALID_ASSIGNMENT_INPUT',
          requestId: req.requestId,
        });
        return;
      }

      const result = await portalService.grantAssignment(
        facultyId,
        studentId,
        req.auth!.user.id
      );

      if ('error' in result) {
        res.status(404).json({
          error: result.error,
          code: 'ASSIGNMENT_TARGET_NOT_FOUND',
          requestId: req.requestId,
        });
        return;
      }

      res.status(result.alreadyActive ? 200 : 201).json({
        assignmentId: result.assignmentId,
        alreadyActive: result.alreadyActive,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/assignments/:assignmentId', requireSessionCsrf, async (req, res, next) => {
    try {
      const assignmentId = req.params.assignmentId;

      const decision = await permissionService.evaluatePermission({
        actor: req.auth?.user ?? null,
        action: 'assignments:revoke',
        resource: {
          type: 'faculty_assignment',
          assignmentId,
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

      if (!isValidUuid(assignmentId)) {
        res.status(400).json({
          error: 'Valid assignmentId UUID is required.',
          code: 'INVALID_ASSIGNMENT_ID',
          requestId: req.requestId,
        });
        return;
      }

      const revoked = await portalService.revokeAssignment(assignmentId, req.auth!.user.id);
      if (!revoked) {
        res.status(404).json({
          error: 'Active assignment not found.',
          code: 'ASSIGNMENT_NOT_FOUND',
          requestId: req.requestId,
        });
        return;
      }

      res.status(200).json({
        revoked: true,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
