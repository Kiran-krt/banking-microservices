import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  FiArrowDownLeft,
  FiArrowUpRight,
  FiList,
  FiLock,
  FiSend,
  FiUnlock,
  FiXCircle,
} from "react-icons/fi";
import { PageHeader } from "../components/common/PageHeader";
import { ErrorAlert } from "../components/common/ErrorAlert";
import { LoadingSpinner } from "../components/common/LoadingSpinner";
import { EmptyState } from "../components/common/EmptyState";
import { Pagination } from "../components/common/Pagination";
import { StatusBadge } from "../components/common/StatusBadge";
import { DataSourceBadge } from "../components/common/DataSourceBadge";
import {
  MoneyDialog,
  type MoneyOperation,
} from "../components/accounts/MoneyDialog";
import { StatusDialog } from "../components/accounts/StatusDialog";
import { useAccount } from "../hooks/useAccounts";
import { useAsyncData } from "../hooks/useAsyncData";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError } from "../services/api";
import { accountService } from "../services/accountService";
import { transactionService } from "../services/transactionService";
import { useIdempotencyKey } from "../hooks/useIdempotencyKey";
import { customerService } from "../services/customerService";
import {
  accountTypeLabel,
  canChangeStatus,
  type AccountStatus,
} from "../types/account";
import { formatCurrency, formatDateTime, fullName } from "../utils/format";
import { parseLedgerDescription } from "../utils/ledger";

const ENTRIES_PAGE_SIZE = 10;

export default function AccountDetails() {
  useDocumentTitle("Account details");
  const { id } = useParams();
  const accountId = Number(id);
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();
  const { account, loading, error, reload } = useAccount(
    Number.isFinite(accountId) ? accountId : null,
  );

  const [entriesPage, setEntriesPage] = useState(0);
  const entries = useAsyncData(
    () => accountService.entries(accountId, entriesPage, ENTRIES_PAGE_SIZE),
    `entries:${accountId}:${entriesPage}`,
  );
  const owner = useAsyncData(
    () =>
      account
        ? customerService.getById(account.customerId)
        : Promise.resolve(null),
    `owner:${account?.customerId ?? "none"}`,
  );

  const [moneyOp, setMoneyOp] = useState<MoneyOperation | null>(null);
  const [statusTarget, setStatusTarget] = useState<AccountStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<ApiError | null>(null);

  const idem = useIdempotencyKey();

  const closeDialogs = useCallback(() => {
    idem.reset();
    setMoneyOp(null);
    setStatusTarget(null);
    setActionError(null);
  }, [idem]);

  const refreshAll = () => {
    reload();
    setEntriesPage(0);
    entries.reload();
  };

  const handleError = (e: unknown, fallback: string) => {
    const err = e instanceof ApiError ? e : new ApiError(-1, fallback);
    if (err.status === 403) {
      markReadOnly();
      toast.error(err.message);
      closeDialogs();
      return;
    }
    setActionError(err);
  };

  const submitMoney = async (amount: number, description: string) => {
    if (!account || !moneyOp) return;
    setBusy(true);
    setActionError(null);
    try {
      // Recorded by Transaction Service (audit trail + idempotency), which moves the money in Account Service
      const request = { accountId: account.id, amount, description };
      const txn =
        moneyOp === "deposit"
          ? await transactionService.deposit(request, idem.key())
          : await transactionService.withdraw(request, idem.key());
      idem.settle();
      toast.success(
        `${moneyOp === "deposit" ? "Deposited" : "Withdrew"} ${formatCurrency(txn.amount)}.`,
      );
      closeDialogs();
      refreshAll();
    } catch (e) {
      idem.settle(e);
      handleError(e, "The transaction failed");
    } finally {
      setBusy(false);
    }
  };

  const submitStatus = async (reason: string) => {
    if (!account || !statusTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await accountService.changeStatus(account.id, {
        status: statusTarget,
        reason,
      });
      toast.success(
        `Account ${updated.accountNumber} is now ${updated.status}.`,
      );
      closeDialogs();
      reload();
    } catch (e) {
      handleError(e, "The status change failed");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !account) return <LoadingSpinner label="Loading account..." />;

  if (error || !account) {
    return (
      <>
        <PageHeader
          title="Account details"
          breadcrumbs={[
            { label: "Dashboard", to: "/" },
            { label: "Accounts", to: "/accounts" },
            { label: "Details" },
          ]}
        />
        <ErrorAlert
          error={error ?? "Account not found"}
          title="Could not load account"
          onRetry={error?.status === 404 ? undefined : reload}
        />
        <Link to="/accounts" className="btn btn-outline-secondary">
          Back to accounts
        </Link>
      </>
    );
  }

  const active = account.status === "ACTIVE";
  const isFd = account.accountType === "FIXED_DEPOSIT";
  const zeroBalance = account.balance === 0;
  const ownerName = owner.data
    ? fullName(owner.data)
    : `Customer #${account.customerId}`;

  return (
    <>
      <PageHeader
        title={`Account ${account.accountNumber}`}
        subtitle={`${accountTypeLabel(account.accountType)} account`}
        breadcrumbs={[
          { label: "Dashboard", to: "/" },
          { label: "Accounts", to: "/accounts" },
          { label: account.accountNumber },
        ]}
        actions={
          canWrite &&
          account.status !== "CLOSED" && (
            <>
              <button
                type="button"
                className="btn btn-success d-flex align-items-center gap-2"
                disabled={!active}
                title={
                  active ? undefined : "Only ACTIVE accounts accept deposits"
                }
                onClick={() => setMoneyOp("deposit")}
              >
                <FiArrowDownLeft aria-hidden /> Deposit
              </button>
              {!isFd && (
                <button
                  type="button"
                  className="btn btn-outline-danger d-flex align-items-center gap-2"
                  disabled={!active || zeroBalance}
                  title={
                    !active
                      ? "Only ACTIVE accounts allow withdrawals"
                      : zeroBalance
                        ? "The balance is zero"
                        : undefined
                  }
                  onClick={() => setMoneyOp("withdraw")}
                >
                  <FiArrowUpRight aria-hidden /> Withdraw
                </button>
              )}
              {!isFd && (
                <Link
                  to={`/transactions/transfer?sourceAccountId=${account.id}`}
                  className={`btn btn-outline-navy d-flex align-items-center gap-2 ${!active || zeroBalance ? "disabled" : ""}`}
                  aria-disabled={!active || zeroBalance}
                >
                  <FiSend aria-hidden /> Transfer
                </Link>
              )}
              {canChangeStatus(account.status, "FROZEN") && (
                <button
                  type="button"
                  className="btn btn-outline-warning d-flex align-items-center gap-2"
                  onClick={() => setStatusTarget("FROZEN")}
                >
                  <FiLock aria-hidden /> Freeze
                </button>
              )}
              {account.status === "FROZEN" && (
                <button
                  type="button"
                  className="btn btn-outline-navy d-flex align-items-center gap-2"
                  onClick={() => setStatusTarget("ACTIVE")}
                >
                  <FiUnlock aria-hidden /> Unfreeze
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline-secondary d-flex align-items-center gap-2"
                disabled={!zeroBalance}
                title={
                  zeroBalance
                    ? undefined
                    : "Withdraw the full balance before closing"
                }
                onClick={() => setStatusTarget("CLOSED")}
              >
                <FiXCircle aria-hidden /> Close
              </button>
            </>
          )
        }
      />

      <div className="row g-3">
        <div className="col-lg-5">
          <div className="card balance-hero h-100">
            <div className="card-body p-4 d-flex flex-column">
              <div className="d-flex justify-content-between align-items-start">
                <div className="small opacity-75">Available balance</div>
                <StatusBadge status={account.status} />
              </div>
              <div
                className="balance-amount my-2"
                data-testid="account-balance"
              >
                {formatCurrency(account.balance)}
              </div>
              <div className="font-monospace opacity-75">
                {account.accountNumber}
              </div>
              <div className="mt-auto pt-3 small opacity-75">
                {accountTypeLabel(account.accountType)} · {account.currency}
              </div>
            </div>
          </div>
        </div>
        <div className="col-lg-7">
          <div className="card h-100">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h2 className="h6 mb-0 fw-semibold">Account information</h2>
              <DataSourceBadge source="live" />
            </div>
            <ul className="list-group list-group-flush">
              <li className="list-group-item d-flex justify-content-between">
                <span className="text-muted">Owner</span>
                <Link
                  to={`/customers/${account.customerId}`}
                  className="fw-semibold"
                >
                  {ownerName}
                </Link>
              </li>
              <li className="list-group-item d-flex justify-content-between">
                <span className="text-muted">Opened</span>
                <span className="fw-semibold">
                  {formatDateTime(account.createdAt)}
                </span>
              </li>
              <li className="list-group-item d-flex justify-content-between">
                <span className="text-muted">Last updated</span>
                <span className="fw-semibold">
                  {formatDateTime(account.updatedAt)}
                </span>
              </li>
              {account.closedAt && (
                <li className="list-group-item d-flex justify-content-between">
                  <span className="text-muted">Closed</span>
                  <span className="fw-semibold">
                    {formatDateTime(account.closedAt)}
                  </span>
                </li>
              )}
              {isFd && (
                <li className="list-group-item small text-muted">
                  Fixed deposit: withdrawals are not allowed.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="card mt-3">
        <div className="card-header d-flex justify-content-between align-items-center">
          <h2 className="h6 mb-0 fw-semibold">Account history</h2>
          <div className="d-flex align-items-center gap-2">
            <Link
              to={`/transactions?accountId=${account.id}`}
              className="small d-flex align-items-center gap-1"
            >
              <FiList aria-hidden /> Transactions
            </Link>
            <DataSourceBadge source="live" />
          </div>
        </div>
        {entries.error ? (
          <div className="p-3">
            <ErrorAlert
              error={entries.error}
              title="Could not load history"
              onRetry={entries.reload}
            />
          </div>
        ) : entries.loading && !entries.data ? (
          <LoadingSpinner label="Loading history..." />
        ) : !entries.data || entries.data.content.length === 0 ? (
          <EmptyState
            title="No transactions yet"
            message="Deposits and withdrawals will appear here."
          />
        ) : (
          <>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 data-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Description</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="text-end">
                      Amount
                    </th>
                    <th scope="col" className="text-end">
                      Balance after
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.data.content.map((e) => {
                    const d = parseLedgerDescription(e.description);
                    const fallback =
                      d.step === "R"
                        ? "Refund of failed transfer"
                        : e.entryType === "CREDIT"
                          ? "Credit"
                          : "Debit";
                    return (
                      <tr key={e.id}>
                        <td className="text-nowrap">
                          {formatDateTime(e.createdAt)}
                        </td>
                        <td>
                          {d.step === "R" && d.text
                            ? `Refund: ${d.text}`
                            : d.text || fallback}
                          <div className="small text-muted font-monospace">
                            {d.transactionReference
                              ? `TXN ${d.transactionReference.slice(0, 8)}`
                              : e.reference.slice(0, 8)}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={e.entryType} />
                        </td>
                        <td
                          className={`text-end fw-semibold ${e.entryType === "CREDIT" ? "text-success" : "text-danger"}`}
                        >
                          {e.entryType === "CREDIT" ? "+" : "-"}
                          {formatCurrency(e.amount)}
                        </td>
                        <td className="text-end">
                          {formatCurrency(e.balanceAfter)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="card-footer bg-white">
              <Pagination
                page={entriesPage}
                totalPages={entries.data.totalPages}
                totalElements={entries.data.totalElements}
                size={ENTRIES_PAGE_SIZE}
                onPageChange={setEntriesPage}
              />
            </div>
          </>
        )}
      </div>

      {moneyOp && (
        <MoneyDialog
          operation={moneyOp}
          accountNumber={account.accountNumber}
          balance={account.balance}
          busy={busy}
          serverError={actionError}
          onSubmit={submitMoney}
          onCancel={closeDialogs}
        />
      )}
      {statusTarget && (
        <StatusDialog
          target={statusTarget}
          accountNumber={account.accountNumber}
          busy={busy}
          serverError={actionError}
          onSubmit={submitStatus}
          onCancel={closeDialogs}
        />
      )}
    </>
  );
}
