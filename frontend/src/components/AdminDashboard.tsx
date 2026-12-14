import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import {
  ApiError,
  fetchAdminAssignments,
  grantAssignment,
  revokeAssignment,
  type AssignmentRecord,
  type DirectoryUser,
  type User,
} from '../api/client';

interface AdminDashboardProps {
  user: User;
}

interface StatusBanner {
  kind: 'success' | 'error';
  message: string;
  code?: string;
  requestId: string | null;
}

export function AdminDashboard({ user }: AdminDashboardProps) {
  const facultySelectId = useId();
  const studentSelectId = useId();
  const tableCaptionId = useId();

  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [facultyList, setFacultyList] = useState<DirectoryUser[]>([]);
  const [studentList, setStudentList] = useState<DirectoryUser[]>([]);
  const [selectedFacultyId, setSelectedFacultyId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<StatusBanner | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminAssignments();
      setAssignments(data.assignments);
      setFacultyList(data.faculty);
      setStudentList(data.students);
      setSelectedFacultyId((prev) => prev || data.faculty[0]?.id || '');
      setSelectedStudentId((prev) => prev || data.students[0]?.id || '');
    } catch (err) {
      if (err instanceof ApiError) {
        setBanner({
          kind: 'error',
          message: err.message,
          code: err.code,
          requestId: err.requestId,
        });
      } else {
        setBanner({
          kind: 'error',
          message: 'Failed to load assignments.',
          requestId: null,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFacultyId || !selectedStudentId || submitting) return;

    setSubmitting(true);
    setBanner(null);
    try {
      const res = await grantAssignment(selectedFacultyId, selectedStudentId);
      await loadData();
      setBanner({
        kind: 'success',
        message: res.alreadyActive
          ? 'Assignment is already active.'
          : 'Faculty assignment granted.',
        requestId: res.requestId,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setBanner({
          kind: 'error',
          message: err.message,
          code: err.code,
          requestId: err.requestId,
        });
      } else {
        setBanner({
          kind: 'error',
          message: 'Failed to grant assignment.',
          requestId: null,
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(assignment: AssignmentRecord) {
    if (revokingId) return;
    setRevokingId(assignment.id);
    setBanner(null);

    try {
      const res = await revokeAssignment(assignment.id);
      await loadData();
      setBanner({
        kind: 'success',
        message: `Revoked ${assignment.facultyName} assignment to ${assignment.studentName}.`,
        requestId: res.requestId,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setBanner({
          kind: 'error',
          message: err.message,
          code: err.code,
          requestId: err.requestId,
        });
      } else {
        setBanner({
          kind: 'error',
          message: 'Failed to revoke assignment.',
          requestId: null,
        });
      }
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>Admin Assignment Dashboard</h1>
          <p className="lead">
            Signed in as <strong>{user.displayName}</strong>. Grant or revoke faculty-student
            assessment access. Administrators do not inspect student marks here.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void loadData()}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {banner && (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          className={`alert ${banner.kind === 'error' ? 'alert-error' : 'alert-success'}`}
        >
          <p>
            <strong>{banner.kind === 'error' ? banner.code ?? 'Error' : 'Success'}:</strong>{' '}
            {banner.message}
          </p>
          {banner.requestId && (
            <div className="meta-line">
              Request ID: <code>{banner.requestId}</code>
            </div>
          )}
        </div>
      )}

      <section className="card" aria-labelledby="grant-assignment-heading">
        <h2 id="grant-assignment-heading">Grant Faculty Assignment</h2>
        <form onSubmit={handleGrant} className="grant-form">
          <div className="field">
            <label htmlFor={facultySelectId}>Faculty Member</label>
            <select
              id={facultySelectId}
              name="facultyId"
              value={selectedFacultyId}
              onChange={(e) => setSelectedFacultyId(e.target.value)}
              required
            >
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.displayName} ({f.rollOrCode})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor={studentSelectId}>Student</label>
            <select
              id={studentSelectId}
              name="studentId"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              required
            >
              {studentList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName} ({s.rollOrCode})
                </option>
              ))}
            </select>
          </div>

          <div className="grant-submit-wrap">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !selectedFacultyId || !selectedStudentId}
            >
              {submitting ? 'Granting...' : 'Grant Assignment'}
            </button>
          </div>
        </form>
      </section>

      <section className="card" aria-labelledby="assignments-list-heading">
        <h2 id="assignments-list-heading">Assignment Records</h2>

        {loading && (
          <div className="state-box" aria-busy="true">
            <progress aria-label="Loading assignment records" />
            <p>Loading faculty assignments...</p>
          </div>
        )}

        {!loading && assignments.length === 0 && (
          <div className="state-box">
            <p>No faculty assignments have been created yet.</p>
          </div>
        )}

        {!loading && assignments.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="table-wrapper"
          >
            <table className="marks-table" data-columns="admin-assignments">
              <caption id={tableCaptionId} className="visually-hidden">
                Faculty to student assignment permissions
              </caption>
              <thead>
                <tr>
                  <th scope="col">Faculty</th>
                  <th scope="col">Student</th>
                  <th scope="col">Status</th>
                  <th scope="col">Granted At</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <th scope="row">
                      {a.facultyName} ({a.facultyCode})
                    </th>
                    <td>
                      {a.studentName} ({a.studentCode})
                    </td>
                    <td>
                      <span className={`status-badge ${a.active ? 'is-active' : 'is-revoked'}`}>
                        {a.active ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td>{new Date(a.grantedAt).toLocaleString()}</td>
                    <td>
                      {a.active ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={revokingId === a.id}
                          onClick={() => void handleRevoke(a)}
                        >
                          {revokingId === a.id ? 'Revoking...' : 'Revoke'}
                          <span className="visually-hidden">
                            {' '}
                            {a.facultyCode} assignment to {a.studentCode}
                          </span>
                        </button>
                      ) : (
                        <span className="muted-text">
                          Revoked {a.revokedAt ? new Date(a.revokedAt).toLocaleString() : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
