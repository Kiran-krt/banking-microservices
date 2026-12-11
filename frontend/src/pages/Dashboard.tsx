import { FiCreditCard, FiDollarSign, FiRepeat, FiUsers } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatCard } from '../components/dashboard/StatCard';
import { RecentCustomers } from '../components/dashboard/RecentCustomers';
import { RecentTransactions } from '../components/dashboard/RecentTransactions';
import { MonthlyTransactionsChart } from '../components/dashboard/MonthlyTransactionsChart';
import { CustomerGrowthChart } from '../components/dashboard/CustomerGrowthChart';
import { useAsyncData } from '../hooks/useAsyncData';
import { customerService } from '../services/customerService';
import { accountService } from '../services/accountService';
import { transactionService } from '../services/transactionService';
import type { CustomerResponse } from '../types/customer';
import { formatCompactCurrency, formatNumber } from '../utils/format';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';

interface LiveData {
  totalCustomers: number;
  activeCustomers: number;
  customers: CustomerResponse[];
  truncated: boolean;
}

export default function Dashboard() {
  useDocumentTitle('Dashboard');
  const { username } = useAuth();
  const { data, error, loading, reload } = useAsyncData<LiveData>(async () => {
    const page = await customerService.listAll('createdAt,desc');
    return {
      totalCustomers: page.totalElements,
      activeCustomers: page.content.filter((c) => c.status === 'ACTIVE').length,
      customers: page.content,
      truncated: page.totalElements > page.content.length,
    };
  }, 'dashboard');

  const accounts = useAsyncData(async () => {
    const page = await accountService.listAll();
    const open = page.content.filter((a) => a.status !== 'CLOSED');
    return {
      total: page.totalElements,
      open: open.length,
      frozen: open.filter((a) => a.status === 'FROZEN').length,
      balance: open.reduce((sum, a) => sum + a.balance, 0),
      truncated: page.totalElements > page.content.length,
    };
  }, 'dashboard-accounts');
  const acc = accounts.data;

  const txns = useAsyncData(async () => {
    const [latest, summary] = await Promise.all([
      transactionService.list({ page: 0, size: 5, sort: 'id,desc' }),
      transactionService.summary(6),
    ]);
    return { total: latest.totalElements, recent: latest.content, summary };
  }, 'dashboard-transactions');
  const tx = txns.data;

  return (
    <>
      <PageHeader
        title={`Welcome back, ${username ?? ''}`}
        subtitle="Overview of the banking platform. All figures are live from Customer, Account and Transaction Service."
      />

      {error && <ErrorAlert error={error} title="Could not load customer data" onRetry={reload} />}
      {accounts.error && (
        <ErrorAlert error={accounts.error} title="Could not load account data" onRetry={accounts.reload} />
      )}
      {txns.error && <ErrorAlert error={txns.error} title="Could not load transaction data" onRetry={txns.reload} />}

      <div className="row g-3 mb-4">
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Total Customers"
            source="live"
            accent="navy"
            icon={<FiUsers aria-hidden />}
            value={loading ? <LoadingSpinner inline size="sm" /> : data ? formatNumber(data.totalCustomers) : '-'}
            hint={data && !loading ? `${formatNumber(data.activeCustomers)} active` : undefined}
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Total Accounts"
            source="live"
            accent="teal"
            icon={<FiCreditCard aria-hidden />}
            value={accounts.loading ? <LoadingSpinner inline size="sm" /> : acc ? formatNumber(acc.open) : '-'}
            hint={acc && !accounts.loading ? `${formatNumber(acc.frozen)} frozen · ${formatNumber(acc.total - acc.open)} closed` : undefined}
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Total Transactions"
            source="live"
            accent="indigo"
            icon={<FiRepeat aria-hidden />}
            value={txns.loading ? <LoadingSpinner inline size="sm" /> : tx ? formatNumber(tx.total) : '-'}
            hint={tx && !txns.loading ? `${formatNumber(tx.summary.at(-1)?.count ?? 0)} completed this month` : undefined}
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Total Balance"
            source="live"
            accent="gold"
            icon={<FiDollarSign aria-hidden />}
            value={accounts.loading ? <LoadingSpinner inline size="sm" /> : acc ? formatCompactCurrency(acc.balance) : '-'}
            hint={acc && !accounts.loading ? (acc.truncated ? 'First 1,000 accounts' : 'Across open accounts') : undefined}
          />
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-xl-6">
          {loading ? (
            <div className="card h-100">
              <LoadingSpinner label="Loading customer growth..." />
            </div>
          ) : (
            <CustomerGrowthChart customers={data?.customers ?? []} truncated={data?.truncated ?? false} />
          )}
        </div>
        <div className="col-xl-6">
          {txns.loading ? (
            <div className="card h-100">
              <LoadingSpinner label="Loading monthly transactions..." />
            </div>
          ) : (
            <MonthlyTransactionsChart summary={tx?.summary ?? []} />
          )}
        </div>
      </div>

      <div className="row g-3">
        <div className="col-xl-6">
          {loading ? (
            <div className="card h-100">
              <LoadingSpinner label="Loading recent customers..." />
            </div>
          ) : (
            <RecentCustomers customers={(data?.customers ?? []).slice(0, 5)} />
          )}
        </div>
        <div className="col-xl-6">
          {txns.loading ? (
            <div className="card h-100">
              <LoadingSpinner label="Loading recent transactions..." />
            </div>
          ) : (
            <RecentTransactions transactions={tx?.recent ?? []} />
          )}
        </div>
      </div>
    </>
  );
}
