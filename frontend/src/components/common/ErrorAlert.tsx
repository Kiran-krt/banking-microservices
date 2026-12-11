import { FiAlertTriangle, FiRefreshCw } from 'react-icons/fi';
import type { ApiError } from '../../services/api';

interface ErrorAlertProps {
  error: ApiError | Error | string;
  title?: string;
  onRetry?: () => void;
}

export function ErrorAlert({ error, title = 'Something went wrong', onRetry }: ErrorAlertProps) {
  const message = typeof error === 'string' ? error : error.message;
  const correlationId = typeof error === 'object' && 'correlationId' in error ? error.correlationId : undefined;

  return (
    <div className="alert alert-danger d-flex align-items-start gap-3" role="alert">
      <FiAlertTriangle className="flex-shrink-0 mt-1" size={20} aria-hidden />
      <div className="flex-grow-1">
        <div className="fw-semibold">{title}</div>
        <div>{message}</div>
        {correlationId && <div className="small text-muted mt-1">Reference ID: {correlationId}</div>}
      </div>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-outline-danger d-flex align-items-center gap-1" onClick={onRetry}>
          <FiRefreshCw aria-hidden /> Retry
        </button>
      )}
    </div>
  );
}
