import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { FiAlertTriangle, FiEye, FiEyeOff, FiInfo, FiLock, FiShield, FiUser } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { appConfig } from '../config';
import logo from '../assets/logo.svg';
import { LoadingSpinner } from '../components/common/LoadingSpinner';

const REASON_MESSAGES: Record<string, string> = {
  idle: `You were signed out after ${appConfig.sessionTimeoutMinutes} minutes of inactivity.`,
  expired: 'Your credentials are no longer accepted by the server. Please sign in again.',
};

export default function Login() {
  useDocumentTitle('Sign in');
  const { isAuthenticated, login, signOutReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  if (isAuthenticated) {
    // Shown briefly while the next page's code is downloaded
    return (
      <>
        <Navigate to={from} replace />
        <LoadingSpinner label="Signing in..." />
      </>
    );
  }

  const usernameError = touched && !username.trim() ? 'Username is required' : null;
  const passwordError = touched && !password ? 'Password is required' : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setError(null);
    if (!username.trim() || !password) return;
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      setPassword('');
      navigate(from, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sign-in failed. Please try again.');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-hero d-none d-lg-flex">
        <div>
          <div className="d-flex align-items-center gap-3 mb-4">
            <img src={logo} alt="" width={48} height={48} />
            <div>
              <div className="h4 mb-0 fw-bold">NavyBank</div>
              <div className="opacity-75">Operations Console</div>
            </div>
          </div>
          <h1 className="display-6 fw-bold mb-3">Secure banking operations, in one place.</h1>
          <p className="opacity-75 mb-4">Manage customers today. Accounts and transactions are coming next.</p>
          <ul className="list-unstyled opacity-75 small">
            <li className="mb-2">
              <FiShield className="me-2" aria-hidden /> Credentials are kept in memory only and cleared on refresh
            </li>
            <li>
              <FiLock className="me-2" aria-hidden /> Automatic sign-out after {appConfig.sessionTimeoutMinutes} minutes
              of inactivity
            </li>
          </ul>
        </div>
      </div>

      <div className="login-panel">
        <div className="login-card card border-0 shadow-sm">
          <div className="card-body p-4 p-md-5">
            <h2 className="h4 fw-bold text-navy mb-1">Sign in</h2>
            <p className="text-muted small mb-4">Use your Customer Service API account.</p>

            {signOutReason && REASON_MESSAGES[signOutReason] && (
              <div className="alert alert-info small d-flex gap-2" role="status">
                <FiInfo className="mt-1 flex-shrink-0" aria-hidden /> {REASON_MESSAGES[signOutReason]}
              </div>
            )}
            {error && (
              <div className="alert alert-danger small d-flex gap-2" role="alert">
                <FiAlertTriangle className="mt-1 flex-shrink-0" aria-hidden /> {error}
              </div>
            )}

            <form noValidate onSubmit={handleSubmit} aria-label="Sign in form">
              <div className="mb-3">
                <label htmlFor="username" className="form-label">
                  Username
                </label>
                <div className="input-group has-validation">
                  <span className="input-group-text">
                    <FiUser aria-hidden />
                  </span>
                  <input
                    id="username"
                    type="text"
                    className={`form-control ${usernameError ? 'is-invalid' : ''}`}
                    autoComplete="username"
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={submitting}
                  />
                  {usernameError && <div className="invalid-feedback">{usernameError}</div>}
                </div>
              </div>
              <div className="mb-4">
                <label htmlFor="password" className="form-label">
                  Password
                </label>
                <div className="input-group has-validation">
                  <span className="input-group-text">
                    <FiLock aria-hidden />
                  </span>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    className={`form-control ${passwordError ? 'is-invalid' : ''}`}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? <FiEyeOff aria-hidden /> : <FiEye aria-hidden />}
                  </button>
                  {passwordError && <div className="invalid-feedback">{passwordError}</div>}
                </div>
              </div>
              <button type="submit" className="btn btn-navy w-100 py-2" disabled={submitting}>
                {submitting && <span className="spinner-border spinner-border-sm me-2" aria-hidden />}
                {submitting ? 'Signing in...' : 'Sign in'}
              </button>
            </form>

            <div className="small text-muted mt-4 border-top pt-3">
              Authentication uses the Customer Service&apos;s Spring Security (HTTP Basic) accounts: an{' '}
              <strong>admin</strong> user can create, edit and delete; a <strong>reader</strong> user can only view.
              A dedicated authentication service (OAuth2 / JWT) is planned.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
