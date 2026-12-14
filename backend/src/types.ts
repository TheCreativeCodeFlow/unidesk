export type UserRole = 'student' | 'faculty' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  rollOrCode: string;
}

export interface SessionRecord {
  idHash: string;
  userId: string;
  csrfToken: string;
  expiresAt: Date;
}

export type Action =
  | 'marks:read'
  | 'marks:update'
  | 'students:list_assigned'
  | 'assignments:list'
  | 'assignments:grant'
  | 'assignments:revoke';

export type ResourceType =
  | 'student_marks'
  | 'mark_record'
  | 'assigned_students'
  | 'faculty_assignment';

export interface ResourceRef {
  type: ResourceType;
  studentId?: string;
  markId?: string;
  facultyId?: string;
  assignmentId?: string;
}

export type PermissionReasonCode =
  | 'UNAUTHENTICATED'
  | 'STUDENT_OWN_MARKS_READ'
  | 'STUDENT_CROSS_ACCESS_DENIED'
  | 'ROLE_CANNOT_EDIT_MARKS'
  | 'FACULTY_ASSIGNED_READ'
  | 'FACULTY_ASSIGNED_UPDATE'
  | 'FACULTY_NOT_ASSIGNED'
  | 'FACULTY_LIST_ASSIGNED'
  | 'ROLE_NOT_FACULTY'
  | 'ADMIN_ASSIGNMENT_MANAGEMENT'
  | 'ROLE_NOT_ADMIN'
  | 'MARK_NOT_FOUND'
  | 'INVALID_RESOURCE'
  | 'NO_GRANTING_RULE';

export interface PermissionDecision {
  allowed: boolean;
  decision: 'ALLOW' | 'DENY';
  reasonCode: PermissionReasonCode;
  httpStatus: 200 | 401 | 403 | 404;
  message: string;
  resolvedStudentId?: string;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        user: AuthenticatedUser;
        sessionIdHash: string;
        csrfToken: string;
      };
    }
  }
}
