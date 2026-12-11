const STYLES: Record<string, string> = {
  ACTIVE: 'badge-soft-success',
  SUCCESS: 'badge-soft-success',
  INACTIVE: 'badge-soft-secondary',
  DORMANT: 'badge-soft-secondary',
  PENDING: 'badge-soft-warning',
  FROZEN: 'badge-soft-info',
  COMPLETED: 'badge-soft-success',
  REVERSED: 'badge-soft-warning',
  NEEDS_REVIEW: 'badge-soft-danger',
  CREDIT: 'badge-soft-success',
  DEBIT: 'badge-soft-danger',
  BLOCKED: 'badge-soft-danger',
  CLOSED: 'badge-soft-danger',
  FAILED: 'badge-soft-danger',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge rounded-pill ${STYLES[status] ?? 'badge-soft-secondary'}`}>{status.replace(/_/g, ' ')}</span>
  );
}
