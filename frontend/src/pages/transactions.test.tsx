import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { makeCustomer, seedCustomers, server } from '../test/server';
import { getAccounts, makeAccount, seedAccounts } from '../test/accountMock';
import { getTransactions, makeTransaction, receivedKeys, seedTransactions } from '../test/transactionMock';
import { renderAppSignedIn } from '../test/utils';

const customers = () =>
  seedCustomers([
    makeCustomer({ id: 1, firstName: 'Asha', lastName: 'Patil' }),
    makeCustomer({ id: 2, firstName: 'Rahul', lastName: 'Deshmukh' }),
  ]);
const accounts = (targetStatus: 'ACTIVE' | 'FROZEN' = 'ACTIVE') =>
  seedAccounts([
    makeAccount({ id: 1, customerId: 1, balance: 5000 }),
    makeAccount({ id: 2, customerId: 2, balance: 100, status: targetStatus }),
    makeAccount({ id: 3, customerId: 1, accountType: 'FIXED_DEPOSIT', balance: 20000 }),
  ]);

describe('Transactions list', () => {
  it('shows live transactions and filters by type and status', async () => {
    seedTransactions([
      makeTransaction({ id: 1, type: 'DEPOSIT', amount: 500, description: 'Salary' }),
      makeTransaction({
        id: 2,
        type: 'TRANSFER',
        status: 'REVERSED',
        amount: 300,
        sourceAccountId: 1,
        sourceAccountNumber: '100000000001',
        targetAccountId: 2,
        targetAccountNumber: '100000000002',
      }),
    ]);
    const { user } = await renderAppSignedIn('/transactions');
    expect(await screen.findByRole('heading', { level: 1, name: 'Transactions' })).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Salary')).toBeInTheDocument();
    expect(within(table).getByText('REVERSED')).toBeInTheDocument();
    expect(within(table).getAllByText('Cash')).toHaveLength(1);
    expect(screen.queryByText('Sample data')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by status'), 'REVERSED');
    await waitFor(() => expect(screen.queryByText('Salary')).not.toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Filter by status'), '');
    await user.selectOptions(screen.getByLabelText('Filter by type'), 'DEPOSIT');
    await waitFor(() => expect(screen.queryByText('REVERSED')).not.toBeInTheDocument());
    expect(screen.getByText('Salary')).toBeInTheDocument();
  });

  it('shows an empty state and an error state', async () => {
    await renderAppSignedIn('/transactions');
    expect(await screen.findByText('No transactions yet')).toBeInTheDocument();
  });

  it('shows an error with retry when Transaction Service is down', async () => {
    server.use(http.get('*/api/v1/transactions', () => HttpResponse.error()));
    await renderAppSignedIn('/transactions');
    expect(await screen.findByText('Could not load transactions')).toBeInTheDocument();
  });
});

describe('New transfer', () => {
  it('validates, then transfers and opens the transaction', async () => {
    customers();
    accounts();
    const { user } = await renderAppSignedIn('/transactions/transfer');
    const from = await screen.findByLabelText(/From account/);
    // fixed deposits cannot be a source
    expect(within(from).queryByRole('option', { name: /Fixed deposit/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(screen.getByText('Select the account to send from')).toBeInTheDocument();
    expect(screen.getByText('Amount is required')).toBeInTheDocument();

    await user.selectOptions(from, '1');
    expect(screen.getByText(/Available: .*5,000\.00/)).toBeInTheDocument();
    const to = screen.getByLabelText(/To account/);
    expect(within(to).queryByRole('option', { name: /^100000000001/ })).not.toBeInTheDocument();
    await user.selectOptions(to, '2');
    await user.type(screen.getByLabelText(/Amount/), '6000');
    expect(screen.getByText(/more than the available balance/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Amount/));
    await user.type(screen.getByLabelText(/Amount/), '1,250.75');
    await user.type(screen.getByLabelText('Description'), 'Rent December');
    await user.click(screen.getByRole('button', { name: 'Transfer' }));

    expect(await screen.findByTestId('transaction-amount')).toHaveTextContent('1,250.75');
    expect(screen.getByText(/Transferred .*1,250\.75 to 100000000002/)).toBeInTheDocument();
    expect(screen.getByText('COMPLETED')).toBeInTheDocument();
    expect(getAccounts()[0].balance).toBe(3749.25);
    expect(getAccounts()[1].balance).toBe(1350.75);
  });

  it('shows a reversed transfer with a link to its record', async () => {
    customers();
    accounts('ACTIVE');
    const { user } = await renderAppSignedIn('/transactions/transfer?sourceAccountId=1');
    await user.selectOptions(await screen.findByLabelText(/To account/), '2');
    getAccounts()[1] = { ...getAccounts()[1], status: 'FROZEN' }; // frozen after the page loaded
    await user.type(screen.getByLabelText(/Amount/), '300');
    await user.click(screen.getByRole('button', { name: 'Transfer' }));

    expect(await screen.findByText('Transfer not completed')).toBeInTheDocument();
    expect(screen.getByText(/The amount was returned to account 100000000001/)).toBeInTheDocument();
    expect(getAccounts()[0].balance).toBe(5000);
    await user.click(screen.getByRole('link', { name: 'View transaction record' }));
    expect(await screen.findByText(/could not be credited, so it was returned/)).toBeInTheDocument();
    expect(screen.getByText('REVERSED')).toBeInTheDocument();
    expect(screen.getByText('ACCOUNT_NOT_ACTIVE')).toBeInTheDocument();
  });

  it('reuses the Idempotency-Key when retrying after a network error, and uses a new one after an edit', async () => {
    customers();
    accounts();
    let failNext = true;
    server.use(
      http.post('*/api/v1/transactions/transfers', ({ request }) => {
        if (!failNext) return undefined; // fall through to the normal mock
        failNext = false;
        receivedKeys.push(request.headers.get('Idempotency-Key') ?? '');
        return HttpResponse.error();
      }),
    );
    const { user } = await renderAppSignedIn('/transactions/transfer?sourceAccountId=1');
    await user.selectOptions(await screen.findByLabelText(/To account/), '2');
    await user.type(screen.getByLabelText(/Amount/), '10');
    await user.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByText('Transfer not completed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByTestId('transaction-amount')).toBeInTheDocument();
    expect(receivedKeys).toHaveLength(2);
    expect(receivedKeys[1]).toBe(receivedKeys[0]);
    expect(getTransactions()).toHaveLength(1);
  });

  it('shows a business error and starts a new key when the user corrects the form', async () => {
    customers();
    accounts();
    const { user } = await renderAppSignedIn('/transactions/transfer?sourceAccountId=1');
    await user.selectOptions(await screen.findByLabelText(/To account/), '2');
    await user.type(screen.getByLabelText(/Amount/), '100');
    getAccounts()[0] = { ...getAccounts()[0], balance: 50 }; // spent elsewhere meanwhile
    await user.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByText(/Insufficient funds/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Amount/));
    await user.type(screen.getByLabelText(/Amount/), '40');
    await user.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByTestId('transaction-amount')).toHaveTextContent('40.00');
    expect(new Set(receivedKeys).size).toBe(2);
  });

  it('is read-only for a reader (403)', async () => {
    customers();
    accounts();
    const { user } = await renderAppSignedIn('/transactions/transfer?sourceAccountId=1', 'reader');
    await user.selectOptions(await screen.findByLabelText(/To account/), '2');
    await user.type(screen.getByLabelText(/Amount/), '10');
    await user.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByText('You do not have permission to perform this action.')).toBeInTheDocument();
    expect(screen.getAllByText('Read-only access').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Transfer' })).toBeDisabled();
    expect(getAccounts()[0].balance).toBe(5000);
  });
});

describe('Transaction details', () => {
  it('explains a transaction that needs review', async () => {
    seedTransactions([
      makeTransaction({ id: 4, status: 'NEEDS_REVIEW', failureCode: 'TRANSACTION_NEEDS_REVIEW', failureReason: 'The refund also failed.' }),
    ]);
    await renderAppSignedIn('/transactions/4');
    expect(await screen.findByText(/An operator must check both accounts/)).toBeInTheDocument();
    expect(screen.getByText('The refund also failed.')).toBeInTheDocument();
    expect(screen.getByText('NEEDS REVIEW')).toBeInTheDocument();
  });

  it('shows not found', async () => {
    await renderAppSignedIn('/transactions/77');
    expect(await screen.findByText('Transaction not found with id: 77')).toBeInTheDocument();
  });
});

describe('Account details - money moves through Transaction Service', () => {
  it('records the deposit as a transaction and shows clean history text', async () => {
    customers();
    accounts();
    const { user } = await renderAppSignedIn('/accounts/1');
    await screen.findByTestId('account-balance');
    expect(screen.getByRole('link', { name: /Transfer/ })).toHaveAttribute('href', '/transactions/transfer?sourceAccountId=1');
    await user.click(screen.getByRole('button', { name: /Deposit/ }));
    const dialog = screen.getByRole('dialog', { name: /Deposit money/ });
    await user.type(within(dialog).getByLabelText(/Amount/), '99');
    await user.type(within(dialog).getByLabelText('Description'), 'Branch cash');
    await user.click(within(dialog).getByRole('button', { name: 'Deposit' }));
    await waitFor(() => expect(screen.getByTestId('account-balance')).toHaveTextContent('5,099.00'));
    expect(await screen.findByText('Branch cash')).toBeInTheDocument();
    const t = getTransactions()[0];
    expect(t).toMatchObject({ type: 'DEPOSIT', status: 'COMPLETED', targetAccountId: 1 });
    expect(screen.getByText(`TXN ${t.reference.slice(0, 8)}`)).toBeInTheDocument();
  });
});

describe('Dashboard - live transactions', () => {
  it('shows total, recent transactions and the monthly chart from Transaction Service', async () => {
    seedTransactions([
      makeTransaction({ id: 1, type: 'DEPOSIT', amount: 10 }),
      makeTransaction({ id: 2, type: 'TRANSFER', amount: 20, sourceAccountNumber: '100000000001', targetAccountNumber: '100000000002' }),
      makeTransaction({ id: 3, type: 'WITHDRAWAL', status: 'FAILED', amount: 30 }),
    ]);
    await renderAppSignedIn('/');
    expect(await screen.findByText('2 completed this month', {}, { timeout: 10000 })).toBeInTheDocument();
    const card = screen.getByText('Total Transactions').closest('.card') as HTMLElement;
    expect(within(card).getByText('3')).toBeInTheDocument();
    const recent = screen.getByText('Recent Transactions').closest('.card') as HTMLElement;
    expect(within(recent).getByText('100000000001 → 100000000002', { exact: false })).toBeInTheDocument();
    expect(within(recent).getByText('FAILED')).toBeInTheDocument();
    expect(screen.getByText('Monthly Transactions')).toBeInTheDocument();
  });
});
