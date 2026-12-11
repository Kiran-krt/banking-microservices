import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonthlySummary } from '../../types/transaction';
import { DataSourceBadge } from '../common/DataSourceBadge';

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Completed transactions per month (GET /api/v1/transactions/summary). */
export function MonthlyTransactionsChart({ summary }: { summary: MonthlySummary[] }) {
  const data = summary.map((m) => ({ ...m, label: MONTH.format(new Date(`${m.month}-01T00:00:00Z`)) }));
  return (
    <div className="card h-100">
      <div className="card-header d-flex justify-content-between align-items-center">
        <h2 className="h6 mb-0 fw-semibold">Monthly Transactions</h2>
        <DataSourceBadge source="live" />
      </div>
      <div className="card-body">
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e9f2" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'rgba(11,37,69,0.05)' }} />
              <Legend />
              <Bar dataKey="deposits" name="Deposits" stackId="t" fill="#13315c" />
              <Bar dataKey="withdrawals" name="Withdrawals" stackId="t" fill="#f4c95d" />
              <Bar dataKey="transfers" name="Transfers" stackId="t" fill="#3a7ca5" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="small text-muted">Completed transactions only.</div>
      </div>
    </div>
  );
}
