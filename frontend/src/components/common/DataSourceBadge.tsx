import { FiActivity, FiDatabase } from 'react-icons/fi';

/** Makes it obvious whether a widget shows real backend data or illustrative sample data. */
export function DataSourceBadge({ source }: { source: 'live' | 'sample' }) {
  return source === 'live' ? (
    <span className="badge badge-live" title="Loaded from Customer Service API">
      <FiActivity className="me-1" aria-hidden />
      Live data
    </span>
  ) : (
    <span className="badge badge-sample" title="Illustrative only - this backend service does not exist yet">
      <FiDatabase className="me-1" aria-hidden />
      Sample data
    </span>
  );
}
