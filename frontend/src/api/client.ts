export type UserRole = 'student' | 'faculty' | 'admin';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  rollOrCode: string;
}

export interface MarkRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  courseCode: string;
  courseTitle: string;
  semester: string;
  score: number;
  maxScore: number;
  remarks: string;
  updatedAt: string;
}

export interface AssignedStudent {
  studentId: string;
  displayName: string;
  rollOrCode: string;
  email: string;
  assignedAt: string;
}

export interface AssignmentRecord {
  id: string;
  facultyId: string;
  facultyName: string;
  facultyCode: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  grantedAt: string;
  revokedAt: string | null;
  active: boolean;
}

export interface DirectoryUser {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  rollOrCode: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;

  constructor(message: string, status: number, code: string, requestId: string | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

let csrfTokenMemory: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfTokenMemory = token;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && csrfTokenMemory) {
    headers.set('X-CSRF-Token', csrfTokenMemory);
  }

  const response = await fetch(url, {
    ...init,
    method,
    headers,
    credentials: 'same-origin',
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      typeof payload.error === 'string' ? payload.error : `Request failed (${response.status})`,
      response.status,
      typeof payload.code === 'string' ? payload.code : 'REQUEST_FAILED',
      typeof payload.requestId === 'string' ? payload.requestId : response.headers.get('X-Request-Id')
    );
  }

  return payload as T;
}

export const SEEDED_STUDENT_IDS = {
  studentA: '10000000-0000-4000-8000-000000000001',
  studentB: '10000000-0000-4000-8000-000000000002',
} as const;

export async function getSession(): Promise<{ user: User; csrfToken: string; requestId: string }> {
  const data = await apiFetch<{ user: User; csrfToken: string; requestId: string }>('/api/auth/me');
  setCsrfToken(data.csrfToken);
  return data;
}

export async function login(
  email: string,
  password: string
): Promise<{ user: User; csrfToken: string; requestId: string }> {
  const data = await apiFetch<{ user: User; csrfToken: string; requestId: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setCsrfToken(data.csrfToken);
  return data;
}

export async function logout(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } finally {
    setCsrfToken(null);
  }
}

export async function fetchStudentMarks(
  studentId: string
): Promise<{ marks: MarkRecord[]; requestId: string }> {
  return apiFetch<{ marks: MarkRecord[]; requestId: string }>(
    `/api/marks/student/${encodeURIComponent(studentId)}`
  );
}

export async function updateMark(
  markId: string,
  score: number,
  remarks?: string
): Promise<{ mark: MarkRecord; requestId: string }> {
  return apiFetch<{ mark: MarkRecord; requestId: string }>(
    `/api/marks/${encodeURIComponent(markId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ score, remarks }),
    }
  );
}

export async function fetchAssignedStudents(): Promise<{
  students: AssignedStudent[];
  requestId: string;
}> {
  return apiFetch<{ students: AssignedStudent[]; requestId: string }>('/api/faculty/students');
}

export async function fetchAdminAssignments(): Promise<{
  assignments: AssignmentRecord[];
  faculty: DirectoryUser[];
  students: DirectoryUser[];
  requestId: string;
}> {
  return apiFetch('/api/admin/assignments');
}

export async function grantAssignment(
  facultyId: string,
  studentId: string
): Promise<{ assignmentId: string; alreadyActive: boolean; requestId: string }> {
  return apiFetch('/api/admin/assignments', {
    method: 'POST',
    body: JSON.stringify({ facultyId, studentId }),
  });
}

export async function revokeAssignment(
  assignmentId: string
): Promise<{ revoked: boolean; requestId: string }> {
  return apiFetch(`/api/admin/assignments/${encodeURIComponent(assignmentId)}`, {
    method: 'DELETE',
  });
}
