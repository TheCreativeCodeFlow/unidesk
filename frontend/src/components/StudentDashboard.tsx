import { useCallback, useEffect, useId, useState } from 'react';
import {
  ApiError,
  SEEDED_STUDENT_IDS,
  fetchStudentMarks,
  type MarkRecord,
  type User,
} from '../api/client';

interface StudentDashboardProps {
  user: User;
}

interface DeniedInfo {
  message: string;
  code: string;
  requestId: string | null;
}

export function StudentDashboard({ user }: StudentDashboardProps) {
  const tableCaptionId = useId();

  const [marks, setMarks] = useState<MarkRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<DeniedInfo | null>(null);
  const [lastRequestId, setLastRequestId] = useState<string | null>(null);

  const [demoLoading, setDemoLoading] = useState(false);
  const [demoDenied, setDemoDenied] = useState<DeniedInfo | null>(null);
  const [demoUnexpectedSuccess, setDemoUnexpectedSuccess] = useState(false);

  const loadOwnMarks = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchStudentMarks(user.id);
      setMarks(data.marks);
      setLastRequestId(data.requestId);
    } catch (err) {
      if (err instanceof ApiError) {
        setLoadError({ message: err.message, code: err.code, requestId: err.requestId });
      } else {
        setLoadError({
          message: 'Failed to load academic marks.',
          code: 'NETWORK_ERROR',
          requestId: null,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    void loadOwnMarks();
  }, [loadOwnMarks]);

  const peerTargetId =
    user.id === SEEDED_STUDENT_IDS.studentB
      ? SEEDED_STUDENT_IDS.studentA
      : SEEDED_STUDENT_IDS.studentB;
  const peerLabel =
    user.id === SEEDED_STUDENT_IDS.studentB ? 'Student A' : 'Student B';

  async function handleCrossStudentDemo() {
    setDemoLoading(true);
    setDemoDenied(null);
    setDemoUnexpectedSuccess(false);
    try {
      // Calls the exact same protected /api/marks/student/:studentId endpoint used by the normal UI.
      await fetchStudentMarks(peerTargetId);
      setDemoUnexpectedSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setDemoDenied({
          message: err.message,
          code: err.code,
          requestId: err.requestId,
        });
      } else {
        setDemoDenied({
          message: 'Request failed before reaching permission service.',
          code: 'NETWORK_ERROR',
          requestId: null,
        });
      }
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="dashboard-stack">
      <div className="page-header">
        <div>
          <h1>Student Marks Dashboard</h1>
          <p className="lead">
            Viewing private assessment records for <strong>{user.displayName}</strong>.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void loadOwnMarks()}
          disabled={loading}
        >
          {loading ? 'Refreshing...' : 'Refresh Marks'}
        </button>
      </div>

      <section className="card" aria-labelledby="own-marks-heading">
        <div className="section-header">
          <h2 id="own-marks-heading">My Course Marks</h2>
          {lastRequestId && (
            <span className="request-pill">
              Request ID: <code>{lastRequestId}</code>
            </span>
          )}
        </div>

        {loading && (
          <div className="state-box" aria-busy="true">
            <progress aria-label="Loading student marks" />
            <p>Loading your marks from the server...</p>
          </div>
        )}

        {!loading && loadError && (
          <div role="alert" className="alert alert-error">
            <strong>{loadError.code}:</strong> {loadError.message}
            {loadError.requestId && (
              <div className="meta-line">
                Request ID: <code>{loadError.requestId}</code>
              </div>
            )}
          </div>
        )}

        {!loading && !loadError && marks.length === 0 && (
          <div className="state-box">
            <p>No marks records are currently posted for your account.</p>
          </div>
        )}

        {!loading && !loadError && marks.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="table-wrapper"
          >
            <table className="marks-table" data-columns="student-marks">
              <caption id={tableCaptionId} className="visually-hidden">
                Private assessment marks for {user.displayName}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Title</th>
                  <th scope="col">Semester</th>
                  <th scope="col">Score</th>
                  <th scope="col">Remarks</th>
                  <th scope="col">Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {marks.map((mark) => (
                  <tr key={mark.id}>
                    <th scope="row">{mark.courseCode}</th>
                    <td>{mark.courseTitle}</td>
                    <td>{mark.semester}</td>
                    <td className="numeric-cell">
                      <strong>{mark.score}</strong> / {mark.maxScore}
                    </td>
                    <td>{mark.remarks || '—'}</td>
                    <td>{new Date(mark.updatedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card demo-card" aria-labelledby="boundary-demo-heading">
        <h2 id="boundary-demo-heading">Access Boundary Check (Non-Destructive Demo)</h2>
        <p className="hint">
          This action calls the exact same protected endpoint (<code>/api/marks/student/:id</code>)
          to request {peerLabel}&apos;s private marks record. The server denies cross-student reads,
          returns no private marks, and logs a permission decision with unknown intent.
        </p>

        <div className="actions-row">
          <button
            type="button"
            className="btn btn-warning"
            onClick={() => void handleCrossStudentDemo()}
            disabled={demoLoading}
          >
            {demoLoading
              ? `Requesting ${peerLabel}'s marks...`
              : `Request ${peerLabel}'s Private Marks`}
          </button>
        </div>

        {demoDenied && (
          <div role="alert" className="alert alert-denied">
            <p>
              <strong>Access Denied:</strong> {demoDenied.message}
            </p>
            <dl className="kv-list">
              <div>
                <dt>Reason Code</dt>
                <dd>
                  <code>{demoDenied.code}</code>
                </dd>
              </div>
              <div>
                <dt>Server Request ID</dt>
                <dd>
                  <code>{demoDenied.requestId ?? 'Unavailable'}</code>
                </dd>
              </div>
              <div>
                <dt>Private Records Returned</dt>
                <dd>None (0 records)</dd>
              </div>
            </dl>
            {demoDenied.requestId && (
              <p className="hint">
                Trace in backend log: <code>./scripts/find-event.sh {demoDenied.requestId}</code>
              </p>
            )}
          </div>
        )}

        {demoUnexpectedSuccess && (
          <div role="alert" className="alert alert-error">
            Unexpected response: cross-student read succeeded when it should have been denied.
          </div>
        )}
      </section>
    </div>
  );
}
