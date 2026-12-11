import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AppRoutes } from '../routes/AppRoutes';
import { TEST_USERS } from './server';

/** Renders the whole app (real routes, providers and API layer) starting at `path`. */
export function renderApp(path = '/') {
  const user = userEvent.setup();
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
  return { user, ...utils };
}

/**
 * Opens `path` as a signed-in user: the protected route redirects to /login,
 * the test signs in through the real login form, and the app returns to `path`.
 */
export async function renderAppSignedIn(path = '/', role: keyof typeof TEST_USERS = 'admin') {
  const result = renderApp(path);
  const { username, password } = TEST_USERS[role];
  await result.user.type(await screen.findByLabelText('Username'), username);
  await result.user.type(screen.getByLabelText('Password'), password);
  await result.user.click(screen.getByRole('button', { name: 'Sign in' }));
  return result;
}
