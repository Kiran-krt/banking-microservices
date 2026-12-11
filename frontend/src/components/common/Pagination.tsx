import { pageWindow } from '../../utils/pagination';

interface PaginationProps {
  /** zero-based page index (same as the backend) */
  page: number;
  totalPages: number;
  totalElements: number;
  size: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, totalPages, totalElements, size, onPageChange }: PaginationProps) {
  if (totalElements === 0) return null;
  const from = page * size + 1;
  const to = Math.min((page + 1) * size, totalElements);

  return (
    <div className="d-flex flex-column flex-md-row align-items-center justify-content-between gap-2 mt-3">
      <div className="small text-muted">
        Showing {from}-{to} of {totalElements}
      </div>
      {totalPages > 1 && (
        <nav aria-label="Pagination">
          <ul className="pagination pagination-sm mb-0">
            <li className={`page-item ${page === 0 ? 'disabled' : ''}`}>
              <button type="button" className="page-link" onClick={() => onPageChange(page - 1)} disabled={page === 0}>
                Previous
              </button>
            </li>
            {pageWindow(page, totalPages).map((p, i) =>
              p === -1 ? (
                <li key={`gap-${i}`} className="page-item disabled">
                  <span className="page-link">...</span>
                </li>
              ) : (
                <li key={p} className={`page-item ${p === page ? 'active' : ''}`}>
                  <button
                    type="button"
                    className="page-link"
                    aria-current={p === page ? 'page' : undefined}
                    onClick={() => onPageChange(p)}
                  >
                    {p + 1}
                  </button>
                </li>
              ),
            )}
            <li className={`page-item ${page >= totalPages - 1 ? 'disabled' : ''}`}>
              <button
                type="button"
                className="page-link"
                onClick={() => onPageChange(page + 1)}
                disabled={page >= totalPages - 1}
              >
                Next
              </button>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}
