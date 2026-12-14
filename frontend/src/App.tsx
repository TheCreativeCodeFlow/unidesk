import { useEffect, useState } from 'react';
import { getSession, logout, type User } from './api/client';
import { AdminDashboard } from './components/AdminDashboard';
import { FacultyDashboard } from './components/FacultyDashboard';
import { Layout } from './components/Layout';
import { LoginView } from './components/LoginView';
import { StudentDashboard } from './components/StudentDashboard';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    getSession()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (checkingSession) {
      document.title = 'Loading | UniDesk Academic Portal';
      return;
    }
    if (!user) {
      document.title = 'Sign In | UniDesk Academic Portal';
      return;
    }
    const roleTitles: Record<User['role'], string> = {
      student: 'Student Marks Dashboard | UniDesk Academic Portal',
      faculty: 'Faculty Assessment Dashboard | UniDesk Academic Portal',
      admin: 'Admin Assignment Dashboard | UniDesk Academic Portal',
    };
    document.title = roleTitles[user.role];
  }, [user, checkingSession]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setUser(null);
      setLoggingOut(false);
    }
  }

  return (
    <Layout user={user} onLogout={() => void handleLogout()} loggingOut={loggingOut}>
      {checkingSession ? (
        <div className="card state-box" aria-busy="true">
          <progress aria-label="Checking active session" />
          <p>Verifying session...</p>
        </div>
      ) : !user ? (
        <LoginView onSuccess={(signedInUser) => setUser(signedInUser)} />
      ) : user.role === 'student' ? (
        <StudentDashboard user={user} />
      ) : user.role === 'faculty' ? (
        <FacultyDashboard user={user} />
      ) : (
        <AdminDashboard user={user} />
      )}
    </Layout>
  );
}
