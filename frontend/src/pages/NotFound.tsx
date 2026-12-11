import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <div className="text-center py-5">
      <div className="display-4 fw-bold text-navy">404</div>
      <h1 className="h4 mb-2">Page not found</h1>
      <p className="text-muted mb-4">The page you are looking for does not exist.</p>
      <Link to="/" className="btn btn-navy">
        Go to dashboard
      </Link>
    </div>
  );
}
