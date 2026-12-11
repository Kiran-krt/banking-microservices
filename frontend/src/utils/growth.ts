import type { CustomerResponse } from '../types/customer';

export interface GrowthPoint {
  month: string;
  newCustomers: number;
  totalCustomers: number;
}

/**
 * Builds a month-by-month growth series from the customers' real createdAt timestamps.
 * `baseline` = customers registered before the first month shown.
 */
export function buildGrowthSeries(customers: CustomerResponse[], months = 6, now: Date = new Date()): GrowthPoint[] {
  const buckets: { key: string; label: string; count: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      count: 0,
    });
  }
  const firstBucketStart = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1).getTime();
  let baseline = 0;
  customers.forEach((c) => {
    const created = new Date(c.createdAt);
    if (Number.isNaN(created.getTime())) return;
    if (created.getTime() < firstBucketStart) {
      baseline++;
      return;
    }
    const bucket = buckets.find((b) => b.key === `${created.getFullYear()}-${created.getMonth()}`);
    if (bucket) bucket.count++;
  });
  let running = baseline;
  return buckets.map((b) => {
    running += b.count;
    return { month: b.label, newCustomers: b.count, totalCustomers: running };
  });
}
