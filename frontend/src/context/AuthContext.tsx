import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearCredentials, onUnauthorized, setCredentials, ApiError } from '../services/api';
import { customerService } from '../services/customerService';
import { appConfig } from '../config';

/**
 * Real authentication against Customer Service (Spring Security HTTP Basic).
 * - There is no login endpoint in the backend, so sign-in verifies the credentials with an
 *   authenticated GET /api/v1/customers?size=1.
 * - Only the username is kept in React state; the encoded credentials live in memory inside
 *   services/api.ts. Nothing is written to localStorage / sessionStorage / cookies.
 * - The backend has no "who am I" endpoint, so the user's role is unknown at sign-in. If the
 *   backend answers 403 to a write operation, the UI switches to read-only mode.
 */

export type SignOutReason = 'manual' | 'expired' | 'idle';

interface AuthState {
  username: string | null;
  isAuthenticated: boolean;
  /** false once the backend has refused a write (READER role) */
  canWrite: boolean;
  signOutReason: SignOutReason | null;
  login: (username: string, password: string) => Promise<void>;
  logout: (reason?: SignOutReason) => void;
  markReadOnly: () => void;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [username, setUsername] = useState<string | null>(null);
  const [canWrite, setCanWrite] = useState(true);
  const [signOutReason, setSignOutReason] = useState<SignOutReason | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const logout = useCallback((reason: SignOutReason = 'manual') => {
    clearCredentials();
    setUsername(null);
    setCanWrite(true);
    setSignOutReason(reason);
  }, []);

  const login = useCallback(async (user: string, password: string) => {
    setCredentials(user, password);
    try {
      await customerService.verifyCredentials();
      setUsername(user);
      setCanWrite(true);
      setSignOutReason(null);
    } catch (error) {
      clearCredentials();
      if (error instanceof ApiError && error.status === 401) {
        throw new ApiError(401, 'Invalid username or password.');
      }
      throw error;
    }
  }, []);

  const markReadOnly = useCallback(() => setCanWrite(false), []);

  // Sign out automatically if the backend starts rejecting the stored credentials
  useEffect(() => {
    onUnauthorized(() => logout('expired'));
    return () => onUnauthorized(null);
  }, [logout]);

  // Idle timeout: sign out after N minutes without user activity
  useEffect(() => {
    if (!username) return undefined;
    const timeoutMs = appConfig.sessionTimeoutMinutes * 60 * 1000;
    const reset = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => logout('idle'), timeoutMs);
    };
    reset();
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, reset, { passive: true }));
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, reset));
    };
  }, [username, logout]);

  const value = useMemo<AuthState>(
    () => ({
      username,
      isAuthenticated: username !== null,
      canWrite,
      signOutReason,
      login,
      logout,
      markReadOnly,
    }),
    [username, canWrite, signOutReason, login, logout, markReadOnly],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
