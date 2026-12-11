import type { ReactNode } from 'react';
import { DataSourceBadge } from '../common/DataSourceBadge';

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  source: 'live' | 'sample';
  hint?: string;
  accent?: 'navy' | 'gold' | 'teal' | 'indigo';
}

export function StatCard({ label, value, icon, source, hint, accent = 'navy' }: StatCardProps) {
  return (
    <div className="card stat-card h-100">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-start mb-3">
          <span className={`stat-icon stat-icon-${accent}`}>{icon}</span>
          <DataSourceBadge source={source} />
        </div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="small text-muted mt-1">{hint}</div>}
      </div>
    </div>
  );
}
