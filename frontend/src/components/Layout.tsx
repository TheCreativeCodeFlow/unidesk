import type { ReactNode } from 'react';
import type { User } from '../api/client';

interface LayoutProps {
  user: User | null;
  onLogout: () => void;
  loggingOut: boolean;
  children: ReactNode;
}

export function Layout({ user, onLogout, loggingOut, children }: LayoutProps) {
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <div className="brand">
            <span className="brand-badge" aria-hidden="true">
              UD
            </span>
            <div>
              <p className="brand-title">UniDesk Academic Portal</p>
              <p className="brand-subtitle">Departmental Assessment &amp; Records System</p>
            </div>
          </div>

          {user && (
            <nav aria-label="Account" className="account-nav">
              <div className="user-pill">
                <span className="role-tag" data-role={user.role}>
                  {user.role.toUpperCase()}
                </span>
                <span className="user-name">{user.displayName}</span>
                <span className="user-code">({user.rollOrCode})</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onLogout}
                disabled={loggingOut}
              >
                {loggingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </nav>
          )}
        </div>
      </header>

      <main id="main-content" className="container main-content" tabIndex={-1}>
        {children}
      </main>

      <footer className="site-footer">
        <div className="container">
          <p>UniDesk Academic Portal · Fictional Demo Data · Server-Enforced Session &amp; Policy Decisions</p>
        </div>
      </footer>
    </div>
  );
}
