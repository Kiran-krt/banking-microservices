import { useState } from 'react';
import { FiChevronDown, FiLock, FiLogOut, FiMenu, FiUser } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import { appConfig } from '../../config';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface TopbarProps {
  onToggleSidebar: () => void;
}

export function Topbar({ onToggleSidebar }: TopbarProps) {
  const { username, canWrite, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  return (
    <header className="app-topbar">
      <button
        type="button"
        className="btn btn-link text-navy d-lg-none p-1"
        aria-label="Toggle navigation"
        onClick={onToggleSidebar}
      >
        <FiMenu size={22} />
      </button>

      <span className="badge env-badge text-uppercase">{appConfig.environment}</span>

      <div className="ms-auto d-flex align-items-center gap-3">
        {!canWrite && (
          <span className="badge badge-soft-warning d-none d-md-inline-flex align-items-center gap-1">
            <FiLock aria-hidden /> Read-only access
          </span>
        )}
        <div className="position-relative">
          <button
            type="button"
            className="btn user-menu-btn d-flex align-items-center gap-2"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className="avatar-circle avatar-sm">
              <FiUser aria-hidden />
            </span>
            <span className="d-none d-sm-inline fw-semibold">{username}</span>
            <FiChevronDown aria-hidden />
          </button>
          {menuOpen && (
            <div className="dropdown-menu dropdown-menu-end show shadow-sm" role="menu" style={{ right: 0, left: 'auto' }}>
              <div className="dropdown-header">Signed in as {username}</div>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item d-flex align-items-center gap-2"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmLogout(true);
                }}
              >
                <FiLogOut aria-hidden /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        show={confirmLogout}
        title="Sign out"
        message="Are you sure you want to sign out?"
        confirmLabel="Sign out"
        onConfirm={() => {
          setConfirmLogout(false);
          logout('manual');
        }}
        onCancel={() => setConfirmLogout(false)}
      />
    </header>
  );
}
