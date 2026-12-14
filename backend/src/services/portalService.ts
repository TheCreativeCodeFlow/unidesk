import type { Pool } from 'pg';

export interface MarkDTO {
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

export interface AssignedStudentDTO {
  studentId: string;
  displayName: string;
  rollOrCode: string;
  email: string;
  assignedAt: string;
}

export interface AssignmentDTO {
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

export interface DirectoryUserDTO {
  id: string;
  displayName: string;
  email: string;
  role: 'student' | 'faculty' | 'admin';
  rollOrCode: string;
}

export class PortalService {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async getMarksForStudent(studentId: string): Promise<MarkDTO[]> {
    const result = await this.pool.query<{
      id: string;
      student_id: string;
      display_name: string;
      roll_or_code: string;
      course_code: string;
      course_title: string;
      semester: string;
      score: string;
      max_score: string;
      remarks: string;
      updated_at: Date;
    }>(
      `SELECT m.id, m.student_id, u.display_name, u.roll_or_code,
              m.course_code, m.course_title, m.semester,
              m.score, m.max_score, m.remarks, m.updated_at
       FROM marks m
       JOIN users u ON u.id = m.student_id
       WHERE m.student_id = $1
       ORDER BY m.course_code ASC`,
      [studentId]
    );

    return result.rows.map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentName: r.display_name,
      studentCode: r.roll_or_code,
      courseCode: r.course_code,
      courseTitle: r.course_title,
      semester: r.semester,
      score: Number(r.score),
      maxScore: Number(r.max_score),
      remarks: r.remarks,
      updatedAt: r.updated_at.toISOString(),
    }));
  }

  async updateMark(
    markId: string,
    score: number,
    remarks: string | undefined,
    updatedByFacultyId: string
  ): Promise<MarkDTO | null> {
    const result = await this.pool.query<{ id: string; student_id: string }>(
      `UPDATE marks
       SET score = $1,
           remarks = COALESCE($2, remarks),
           updated_by = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, student_id`,
      [score, remarks ?? null, updatedByFacultyId, markId]
    );

    const updated = result.rows[0];
    if (!updated) {
      return null;
    }

    const marks = await this.getMarksForStudent(updated.student_id);
    return marks.find((m) => m.id === markId) ?? null;
  }

  async getAssignedStudents(facultyId: string): Promise<AssignedStudentDTO[]> {
    const result = await this.pool.query<{
      student_id: string;
      display_name: string;
      roll_or_code: string;
      email: string;
      granted_at: Date;
    }>(
      `SELECT u.id AS student_id, u.display_name, u.roll_or_code, u.email, fa.granted_at
       FROM faculty_assignments fa
       JOIN users u ON u.id = fa.student_id
       WHERE fa.faculty_id = $1
         AND fa.revoked_at IS NULL
         AND u.is_active = TRUE
       ORDER BY u.roll_or_code ASC`,
      [facultyId]
    );

    return result.rows.map((r) => ({
      studentId: r.student_id,
      displayName: r.display_name,
      rollOrCode: r.roll_or_code,
      email: r.email,
      assignedAt: r.granted_at.toISOString(),
    }));
  }

  async listAssignmentsAndDirectory(): Promise<{
    assignments: AssignmentDTO[];
    faculty: DirectoryUserDTO[];
    students: DirectoryUserDTO[];
  }> {
    const assignmentsRes = await this.pool.query<{
      id: string;
      faculty_id: string;
      faculty_name: string;
      faculty_code: string;
      student_id: string;
      student_name: string;
      student_code: string;
      granted_at: Date;
      revoked_at: Date | null;
    }>(
      `SELECT fa.id,
              fa.faculty_id, f.display_name AS faculty_name, f.roll_or_code AS faculty_code,
              fa.student_id, s.display_name AS student_name, s.roll_or_code AS student_code,
              fa.granted_at, fa.revoked_at
       FROM faculty_assignments fa
       JOIN users f ON f.id = fa.faculty_id
       JOIN users s ON s.id = fa.student_id
       ORDER BY (fa.revoked_at IS NOT NULL) ASC, fa.granted_at DESC`
    );

    const usersRes = await this.pool.query<{
      id: string;
      display_name: string;
      email: string;
      role: 'student' | 'faculty' | 'admin';
      roll_or_code: string;
    }>(
      `SELECT id, display_name, email, role, roll_or_code
       FROM users
       WHERE is_active = TRUE AND role IN ('faculty', 'student')
       ORDER BY role ASC, roll_or_code ASC`
    );

    const faculty: DirectoryUserDTO[] = [];
    const students: DirectoryUserDTO[] = [];
    for (const u of usersRes.rows) {
      const dto: DirectoryUserDTO = {
        id: u.id,
        displayName: u.display_name,
        email: u.email,
        role: u.role,
        rollOrCode: u.roll_or_code,
      };
      if (u.role === 'faculty') faculty.push(dto);
      if (u.role === 'student') students.push(dto);
    }

    return {
      assignments: assignmentsRes.rows.map((r) => ({
        id: r.id,
        facultyId: r.faculty_id,
        facultyName: r.faculty_name,
        facultyCode: r.faculty_code,
        studentId: r.student_id,
        studentName: r.student_name,
        studentCode: r.student_code,
        grantedAt: r.granted_at.toISOString(),
        revokedAt: r.revoked_at ? r.revoked_at.toISOString() : null,
        active: r.revoked_at === null,
      })),
      faculty,
      students,
    };
  }

  async grantAssignment(
    facultyId: string,
    studentId: string,
    grantedByAdminId: string
  ): Promise<{ assignmentId: string; alreadyActive: boolean } | { error: string }> {
    const usersCheck = await this.pool.query<{ id: string; role: string }>(
      `SELECT id, role FROM users WHERE id = ANY($1::uuid[]) AND is_active = TRUE`,
      [[facultyId, studentId]]
    );
    const facultyRow = usersCheck.rows.find((u) => u.id === facultyId);
    const studentRow = usersCheck.rows.find((u) => u.id === studentId);
    if (!facultyRow || facultyRow.role !== 'faculty') {
      return { error: 'Target faculty user not found.' };
    }
    if (!studentRow || studentRow.role !== 'student') {
      return { error: 'Target student user not found.' };
    }

    const existing = await this.pool.query<{ id: string }>(
      `SELECT id FROM faculty_assignments
       WHERE faculty_id = $1 AND student_id = $2 AND revoked_at IS NULL
       LIMIT 1`,
      [facultyId, studentId]
    );
    if (existing.rows[0]) {
      return { assignmentId: existing.rows[0].id, alreadyActive: true };
    }

    const inserted = await this.pool.query<{ id: string }>(
      `INSERT INTO faculty_assignments (faculty_id, student_id, granted_by)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [facultyId, studentId, grantedByAdminId]
    );
    return { assignmentId: inserted.rows[0].id, alreadyActive: false };
  }

  async revokeAssignment(assignmentId: string, revokedByAdminId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE faculty_assignments
       SET revoked_at = NOW(), revoked_by = $2
       WHERE id = $1 AND revoked_at IS NULL`,
      [assignmentId, revokedByAdminId]
    );
    return (res.rowCount ?? 0) > 0;
  }
}
