import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CustomerResponse } from '../../types/customer';
import { buildGrowthSeries } from '../../utils/growth';
import { DataSourceBadge } from '../common/DataSourceBadge';
import { EmptyState } from '../common/EmptyState';

interface CustomerGrowthChartProps {
  customers: CustomerResponse[];
  truncated: boolean;
}

export function CustomerGrowthChart({ customers, truncated }: CustomerGrowthChartProps) {
  const data = buildGrowthSeries(customers);

  return (
    <div className="card h-100">
      <div className="card-header d-flex justify-content-between align-items-center">
        <h2 className="h6 mb-0 fw-semibold">Customer Growth</h2>
        <DataSourceBadge source="live" />
      </div>
      <div className="card-body">
        {customers.length === 0 ? (
          <EmptyState title="No customers yet" message="Growth appears here once customers are registered." />
        ) : (
          <>
            <div style={{ width: '100%', height: 280 }}>
              <ResponsiveContainer>
                <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#13315c" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#13315c" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e9f2" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="totalCustomers"
                    name="Total customers"
                    stroke="#13315c"
                    strokeWidth={2}
                    fill="url(#growthFill)"
                  />
                  <Area type="monotone" dataKey="newCustomers" name="New customers" stroke="#d4a017" fill="none" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="small text-muted mt-2">
              Based on registration dates from Customer Service
              {truncated && ' (latest 1,000 customers only)'}.
            </div>
          </>
        )}
      </div>
    </div>
  );
}
