import { useId, useState, type FormEvent } from 'react';
import { ApiError, login, type User } from '../api/client';

interface LoginViewProps {
  onSuccess: (user: User) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const emailId = useId();
  const passwordId = useId();
  const passwordHintId = useId();
  const errorId = useId();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; requestId: string | null } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const result = await login(email.trim(), password);
      onSuccess(result.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, requestId: err.requestId });
      } else {
        setError({ message: 'Unable to reach the authentication service.', requestId: null });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-wrapper" aria-labelledby="login-heading">
      <div className="card auth-card">
        <h1 id="login-heading">Sign in to UniDesk</h1>
        <p className="lead">
          Use your assigned institutional account credentials. All academic marks and assignments
          are enforced by server-side session policy.
        </p>

        {error && (
          <div id={errorId} role="alert" className="alert alert-error">
            <strong>Authentication failed:</strong> {error.message}
            {error.requestId && (
              <div className="meta-line">
                Request ID: <code>{error.requestId}</code>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-form">
          <div className="field">
            <label htmlFor={emailId}>Institutional Email</label>
            <input
              id={emailId}
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? errorId : undefined}
              placeholder="student.a@unidesk.edu"
            />
          </div>

          <div className="field">
            <div className="label-row">
              <label htmlFor={passwordId}>Password</label>
              <button
                type="button"
                className="btn-link"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? 'Hide password' : 'Show password'}
              </button>
            </div>
            <span id={passwordHintId} className="hint">
              Passwords are verified with per-user salted scrypt hashes and HttpOnly session cookies.
            </span>
            <input
              id={passwordId}
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? `${passwordHintId} ${errorId}` : passwordHintId}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </section>
  );
}
