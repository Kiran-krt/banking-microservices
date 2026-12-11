interface LoadingSpinnerProps {
  label?: string;
  size?: 'sm' | 'md';
  inline?: boolean;
}

export function LoadingSpinner({ label = 'Loading...', size = 'md', inline = false }: LoadingSpinnerProps) {
  const spinner = (
    <span
      className={`spinner-border text-navy ${size === 'sm' ? 'spinner-border-sm' : ''}`}
      role="status"
      aria-label={label}
    />
  );
  if (inline) return spinner;
  return (
    <div className="d-flex flex-column align-items-center justify-content-center py-5 gap-2 text-muted">
      {spinner}
      <span className="small">{label}</span>
    </div>
  );
}
