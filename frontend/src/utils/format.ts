const currencyFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const compactCurrencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const numberFormatter = new Intl.NumberFormat('en-IN');

export const formatCurrency = (value: number): string => currencyFormatter.format(value);
export const formatCompactCurrency = (value: number): string => compactCurrencyFormatter.format(value);
export const formatNumber = (value: number): string => numberFormatter.format(value);

/** yyyy-MM-dd -> "20 May 1995" (parsed as a calendar date, no time-zone shift) */
export function formatDate(isoDate: string | undefined | null): string {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** ISO instant -> local date and time */
export function formatDateTime(isoInstant: string | undefined | null): string {
  if (!isoInstant) return '-';
  const date = new Date(isoInstant);
  if (Number.isNaN(date.getTime())) return isoInstant;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const fullName = (c: { firstName: string; lastName: string }): string => `${c.firstName} ${c.lastName}`;

export const initials = (c: { firstName: string; lastName: string }): string =>
  `${c.firstName.charAt(0)}${c.lastName.charAt(0)}`.toUpperCase();
