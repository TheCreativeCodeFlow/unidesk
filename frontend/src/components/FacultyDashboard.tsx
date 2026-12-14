import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import {
  ApiError,
  fetchAssignedStudents,
  fetchStudentMarks,
  updateMark,
  type AssignedStudent,
  type MarkRecord,
  type User,
} from '../api/client';

interface FacultyDashboardProps {
  user: User;
}

interface StatusBanner {
  kind: 'success' | 'error';
  message: string;
  code?: string;
  requestId: string | null;
}

export function FacultyDashboard({ user }: FacultyDashboardProps) {
  const tableCaptionId = useId();
  const scoreInputId = useId();
  const remarksInputId = useId();

  const [students, setStudents] = useState<AssignedStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [marks, setMarks] = useState<MarkRecord[]>([]);

  const [loadingStudents, setLoadingStudents] = useState(true);
  const [loadingMarks, setLoadingMarks] = useState(false);
  const [editingMarkId, setEditingMarkId] = useState<string>('');
  const [scoreValue, setScoreValue] = useState<string>('');
  const [remarksValue, setRemarksValue] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<StatusBanner | null>(null);

  const loadAssigned = useCallback(async () => {
    setLoadingStudents(true);
    setBanner(null);
    try {
      const data = await fetchAssignedStudents();
      setStudents(data.students);
      if (data.students.length > 0) {
        setSelectedStudentId((prev) =>
          data.students.some((s) => s.studentId === prev) ? prev : data.students[0].studentId
        );
      } else {
        setSelectedStudentId('');
        setMarks([]);
      }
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
          message: 'Failed to load assigned students.',
          requestId: null,
        });
      }
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  const loadMarks = useCallback(async (studentId: string) => {
    if (!studentId) {
      setMarks([]);
      return;
    }
    setLoadingMarks(true);
    try {
      const data = await fetchStudentMarks(studentId);
      setMarks(data.marks);
      setEditingMarkId((prev) => {
        const matched = data.marks.find((m) => m.id === prev) ?? data.marks[0];
        if (matched) {
          setScoreValue(String(matched.score));
          setRemarksValue(matched.remarks);
          return matched.id;
        }
        return '';
      });
    } catch (err) {
      setMarks([]);
      if (err instanceof ApiError) {
        setBanner({
          kind: 'error',
          message: err.message,
          code: err.code,
          requestId: err.requestId,
        });
      }
    } finally {
      setLoadingMarks(false);
    }
  }, []);

  useEffect(() => {
    void loadAssigned();
  }, [loadAssigned]);

  useEffect(() => {
    if (selectedStudentId) {
      void loadMarks(selectedStudentId);
    }
  }, [selectedStudentId, loadMarks]);

  function selectMarkForEdit(mark: MarkRecord) {
    setEditingMarkId(mark.id);
    setScoreValue(String(mark.score));
    setRemarksValue(mark.remarks);
    setBanner(null);
  }

  async function handleSaveMark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMarkId || saving) return;

    const numericScore = Number(scoreValue);
    if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100) {
      setBanner({
        kind: 'error',
        message: 'Score must be a valid number between 0 and 100.',
        code: 'INVALID_SCORE',
        requestId: null,
      });
      return;
    }

    setSaving(true);
    setBanner(null);

    try {
      const result = await updateMark(editingMarkId, numericScore, remarksValue);
      setMarks((prev) => prev.map((m) => (m.id === result.mark.id ? result.mark : m)));
      setBanner({
        kind: 'success',
        message: `Updated ${result.mark.courseCode} mark for ${result.mark.studentName} to ${result.mark.score}.`,
        requestId: result.requestId,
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
          message: 'Failed to update mark.',
          requestId: null,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  const editingMark = marks.find((m) => m.id === editingMarkId) ?? null;

  return (
    <div className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>Faculty Assessment Dashboard</h1>
          <p className="lead">
            Signed in as <strong>{user.displayName}</strong>. View and update marks only for
            students currently assigned to you.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void loadAssigned()}
          disabled={loadingStudents}
        >
          {loadingStudents ? 'Refreshing...' : 'Refresh Assignments'}
        </button>
      </div>

      {banner && (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          className={`alert ${banner.kind === 'error' ? 'alert-error' : 'alert-success'}`}
        >
          <p>
            <strong>{banner.kind === 'error' ? banner.code ?? 'Error' : 'Saved'}:</strong>{' '}
            {banner.message}
          </p>
          {banner.requestId && (
            <div className="meta-line">
              Request ID: <code>{banner.requestId}</code>
            </div>
          )}
        </div>
      )}

      {loadingStudents && (
        <div className="card state-box" aria-busy="true">
          <progress aria-label="Loading assigned students" />
          <p>Loading your assigned students...</p>
        </div>
      )}

      {!loadingStudents && students.length === 0 && (
        <div className="card state-box">
          <h2>No Assigned Students</h2>
          <p>
            You do not currently have any active student assignments. Ask an administrator to grant
            an assignment before viewing or editing student marks.
          </p>
        </div>
      )}

      {!loadingStudents && students.length > 0 && (
        <div className="faculty-grid">
          <section className="card" aria-labelledby="assigned-students-heading">
            <h2 id="assigned-students-heading">Assigned Students ({students.length})</h2>
            <ul className="student-picker">
              {students.map((student) => {
                const isSelected = student.studentId === selectedStudentId;
                return (
                  <li key={student.studentId}>
                    <button
                      type="button"
                      className={`student-choice ${isSelected ? 'is-selected' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedStudentId(student.studentId);
                        setBanner(null);
                      }}
                    >
                      <span className="choice-name">{student.displayName}</span>
                      <span className="choice-meta">{student.rollOrCode}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card" aria-labelledby="student-marks-heading">
            <h2 id="student-marks-heading">Course Marks</h2>

            {loadingMarks && (
              <div className="state-box" aria-busy="true">
                <progress aria-label="Loading student marks" />
                <p>Loading marks...</p>
              </div>
            )}

            {!loadingMarks && marks.length === 0 && (
              <div className="state-box">
                <p>No marks available for this student.</p>
              </div>
            )}

            {!loadingMarks && marks.length > 0 && (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby={tableCaptionId}
                className="table-wrapper"
              >
                <table className="marks-table" data-columns="faculty-marks">
                  <caption id={tableCaptionId} className="visually-hidden">
                    Course marks for selected assigned student
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">Score</th>
                      <th scope="col">Remarks</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {marks.map((mark) => (
                      <tr key={mark.id} className={mark.id === editingMarkId ? 'row-active' : ''}>
                        <th scope="row">
                          {mark.courseCode} — {mark.courseTitle}
                        </th>
                        <td className="numeric-cell">
                          {mark.score} / {mark.maxScore}
                        </td>
                        <td>{mark.remarks || '—'}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => selectMarkForEdit(mark)}
                          >
                            Edit <span className="visually-hidden">{mark.courseCode}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {editingMark && (
              <form
                onSubmit={handleSaveMark}
                className="edit-mark-form"
                aria-labelledby="edit-mark-heading"
              >
                <h3 id="edit-mark-heading">
                  Update {editingMark.courseCode} ({editingMark.studentName})
                </h3>

                <div className="form-row">
                  <div className="field">
                    <label htmlFor={scoreInputId}>Score (0–100)</label>
                    <input
                      id={scoreInputId}
                      name="score"
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      required
                      value={scoreValue}
                      onChange={(e) => setScoreValue(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor={remarksInputId}>Assessment Remarks</label>
                    <input
                      id={remarksInputId}
                      name="remarks"
                      type="text"
                      maxLength={250}
                      value={remarksValue}
                      onChange={(e) => setRemarksValue(e.target.value)}
                    />
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving Mark...' : 'Save Mark'}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
