import type { ReactNode } from 'react';
import { FiInbox } from 'react-icons/fi';

interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, message, icon, action }: EmptyStateProps) {
  return (
    <div className="empty-state text-center py-5 px-3">
      <div className="empty-state-icon mb-3">{icon ?? <FiInbox size={36} aria-hidden />}</div>
      <h3 className="h6 fw-semibold mb-1">{title}</h3>
      {message && <p className="text-muted small mb-3">{message}</p>}
      {action}
    </div>
  );
}
