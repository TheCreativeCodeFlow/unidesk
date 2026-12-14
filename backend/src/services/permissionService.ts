import type { Pool } from 'pg';
import type {
  Action,
  AuthenticatedUser,
  PermissionDecision,
  ResourceRef,
} from '../types.js';
import { isValidUuid } from '../utils/validation.js';
import type { AuditLogger } from './auditLogger.js';

export interface EvaluatePermissionInput {
  actor: AuthenticatedUser | null;
  action: Action;
  resource: ResourceRef;
  requestId: string;
}

/**
 * Single reusable authorization service for the portal.
 *
 * Evaluates the server-verified acting user, requested action, and target resource
 * against current PostgreSQL state. Defaults to DENY unless an explicit rule grants access.
 * Emits a structured permission_decision event for every evaluation (with intent left unknown).
 *
 * Future gateway integration: a trusted reverse-proxy / deception gateway can call this
 * service (over an internal-only mTLS/Unix-socket channel or shared module boundary)
 * without exposing a public permission-inspection endpoint in this milestone.
 */
export class PermissionService {
  private readonly pool: Pool;
  private readonly auditLogger: AuditLogger;

  constructor(pool: Pool, auditLogger: AuditLogger) {
    this.pool = pool;
    this.auditLogger = auditLogger;
  }

  async evaluatePermission(input: EvaluatePermissionInput): Promise<PermissionDecision> {
    const decision = await this.evaluateRules(input);

    this.auditLogger.emit({
      eventType: 'permission_decision',
      requestId: input.requestId,
      timestamp: new Date().toISOString(),
      action: input.action,
      decision: decision.decision,
      reasonCode: decision.reasonCode,
      actorRef: this.auditLogger.pseudonymizeActor(input.actor?.id),
      resourceType: input.resource.type,
    });

    return decision;
  }

  private async evaluateRules(input: EvaluatePermissionInput): Promise<PermissionDecision> {
    const { actor, action, resource } = input;

    if (!actor) {
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'UNAUTHENTICATED',
        httpStatus: 401,
        message: 'Authentication required. Please sign in to access this resource.',
      };
    }

    switch (action) {
      case 'marks:read':
        return this.evaluateMarksRead(actor, resource);
      case 'marks:update':
        return this.evaluateMarksUpdate(actor, resource);
      case 'students:list_assigned':
        return actor.role === 'faculty'
          ? {
              allowed: true,
              decision: 'ALLOW',
              reasonCode: 'FACULTY_LIST_ASSIGNED',
              httpStatus: 200,
              message: 'Allowed.',
            }
          : {
              allowed: false,
              decision: 'DENY',
              reasonCode: 'ROLE_NOT_FACULTY',
              httpStatus: 403,
              message: 'Access denied: faculty role required.',
            };
      case 'assignments:list':
      case 'assignments:grant':
      case 'assignments:revoke':
        return actor.role === 'admin'
          ? {
              allowed: true,
              decision: 'ALLOW',
              reasonCode: 'ADMIN_ASSIGNMENT_MANAGEMENT',
              httpStatus: 200,
              message: 'Allowed.',
            }
          : {
              allowed: false,
              decision: 'DENY',
              reasonCode: 'ROLE_NOT_ADMIN',
              httpStatus: 403,
              message: 'Access denied: administrator role required.',
            };
      default:
        return {
          allowed: false,
          decision: 'DENY',
          reasonCode: 'NO_GRANTING_RULE',
          httpStatus: 403,
          message: 'Access denied: no policy rule grants this action.',
        };
    }
  }

  private async evaluateMarksRead(
    actor: AuthenticatedUser,
    resource: ResourceRef
  ): Promise<PermissionDecision> {
    if (!isValidUuid(resource.studentId)) {
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'INVALID_RESOURCE',
        httpStatus: 403,
        message: 'Access denied: valid target student identifier is required.',
      };
    }

    if (actor.role === 'student') {
      if (resource.studentId === actor.id) {
        return {
          allowed: true,
          decision: 'ALLOW',
          reasonCode: 'STUDENT_OWN_MARKS_READ',
          httpStatus: 200,
          message: 'Allowed.',
          resolvedStudentId: actor.id,
        };
      }
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'STUDENT_CROSS_ACCESS_DENIED',
        httpStatus: 403,
        message: 'Access denied: students may only view their own marks records.',
      };
    }

    if (actor.role === 'faculty') {
      const assigned = await this.isFacultyAssigned(actor.id, resource.studentId);
      if (assigned) {
        return {
          allowed: true,
          decision: 'ALLOW',
          reasonCode: 'FACULTY_ASSIGNED_READ',
          httpStatus: 200,
          message: 'Allowed.',
          resolvedStudentId: resource.studentId,
        };
      }
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'FACULTY_NOT_ASSIGNED',
        httpStatus: 403,
        message: 'Access denied: you are not currently assigned to this student.',
      };
    }

    return {
      allowed: false,
      decision: 'DENY',
      reasonCode: 'NO_GRANTING_RULE',
      httpStatus: 403,
      message: 'Access denied: no rule grants permission to read student marks.',
    };
  }

  private async evaluateMarksUpdate(
    actor: AuthenticatedUser,
    resource: ResourceRef
  ): Promise<PermissionDecision> {
    if (actor.role === 'student') {
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'ROLE_CANNOT_EDIT_MARKS',
        httpStatus: 403,
        message: 'Access denied: students cannot modify marks.',
      };
    }

    if (actor.role !== 'faculty') {
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'NO_GRANTING_RULE',
        httpStatus: 403,
        message: 'Access denied: only assigned faculty may update marks.',
      };
    }

    if (!isValidUuid(resource.markId)) {
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'INVALID_RESOURCE',
        httpStatus: 403,
        message: 'Access denied: valid mark identifier is required.',
      };
    }

    const markOwnerResult = await this.pool.query<{ student_id: string }>(
      `SELECT student_id FROM marks WHERE id = $1`,
      [resource.markId]
    );
    const markRow = markOwnerResult.rows[0];
    if (!markRow) {
      return {
        allowed: false,
        decision: 'DENY',
        reasonCode: 'MARK_NOT_FOUND',
        httpStatus: 404,
        message: 'Mark record not found.',
      };
    }

    const assigned = await this.isFacultyAssigned(actor.id, markRow.student_id);
    if (assigned) {
      return {
        allowed: true,
        decision: 'ALLOW',
        reasonCode: 'FACULTY_ASSIGNED_UPDATE',
        httpStatus: 200,
        message: 'Allowed.',
        resolvedStudentId: markRow.student_id,
      };
    }

    return {
      allowed: false,
      decision: 'DENY',
      reasonCode: 'FACULTY_NOT_ASSIGNED',
      httpStatus: 403,
      message: 'Access denied: you are not currently assigned to this student.',
    };
  }

  private async isFacultyAssigned(facultyId: string, studentId: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1
       FROM faculty_assignments
       WHERE faculty_id = $1
         AND student_id = $2
         AND revoked_at IS NULL
       LIMIT 1`,
      [facultyId, studentId]
    );
    return (result.rowCount ?? 0) > 0;
  }
}
