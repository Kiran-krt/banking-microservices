import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { makeCustomer, seedCustomers, getDb, server } from '../test/server';
import { getAccounts, makeAccount, seedAccounts } from '../test/accountMock';
import { renderAppSignedIn } from '../test/utils';

const asha = makeCustomer({ id: 1, firstName: 'Asha', lastName: 'Patil' });
const vikram = makeCustomer({ id: 2, firstName: 'Vikram', lastName: 'Singh', status: 'BLOCKED' });

describe('Accounts list', () => {
  it('shows live accounts with owner names, balances and status, and filters by status', async () => {
    seedCustomers([asha, vikram]);
    seedAccounts([
      makeAccount({ id: 1, customerId: 1, balance: 42000 }),
      makeAccount({ id: 2, customerId: 1, accountType: 'FIXED_DEPOSIT', balance: 100000, status: 'FROZEN' }),
    ]);
    const { user } = await renderAppSignedIn('/accounts');
    expect(await screen.findByRole('heading', { level: 1, name: 'Accounts' })).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('100000000001')).toBeInTheDocument();
    expect(within(table).getAllByText('Asha Patil')).toHaveLength(2);
    expect(within(table).getByText('Fixed deposit')).toBeInTheDocument();
    expect(within(table).getByText('FROZEN')).toBeInTheDocument();
    expect(screen.getByText('Live data')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by status'), 'FROZEN');
    await waitFor(() => expect(screen.queryByText('100000000001')).not.toBeInTheDocument());
    expect(screen.getByText('100000000002')).toBeInTheDocument();
  });

  it('shows an empty state when there are no accounts', async () => {
    await renderAppSignedIn('/accounts');
    expect(await screen.findByText('No accounts yet')).toBeInTheDocument();
  });

  it('shows an error with retry when Account Service is down', async () => {
    server.use(http.get('*/api/v1/accounts', () => HttpResponse.error()));
    await renderAppSignedIn('/accounts');
    expect(await screen.findByText('Could not load accounts')).toBeInTheDocument();
    expect(screen.getByText(/Check that the backend service is running/)).toBeInTheDocument();
  });
});

describe('Open account', () => {
  it('validates the form, blocks non-ACTIVE customers and opens a fixed deposit', async () => {
    seedCustomers([asha, vikram]);
    const { user } = await renderAppSignedIn('/accounts/new');
    const customer = await screen.findByLabelText(/Customer/);
    const blocked = within(customer).getByRole('option', { name: /Vikram Singh.*BLOCKED/ }) as HTMLOptionElement;
    expect(blocked.disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Open account' }));
    expect(screen.getByText('Select a customer')).toBeInTheDocument();

    await user.selectOptions(customer, '1');
    await user.click(screen.getByLabelText(/Fixed deposit/));
    await user.type(screen.getByLabelText(/Initial deposit/), '500');
    await user.click(screen.getByRole('button', { name: 'Open account' }));
    expect(screen.getByText(/needs an initial deposit of at least 1,000/)).toBeInTheDocument();
    expect(getAccounts()).toHaveLength(0);

    await user.clear(screen.getByLabelText(/Initial deposit/));
    await user.type(screen.getByLabelText(/Initial deposit/), '25,000.50');
    await user.click(screen.getByRole('button', { name: 'Open account' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Account 100000000001' })).toBeInTheDocument();
    expect(screen.getByText(/Account 100000000001 was opened/)).toBeInTheDocument();
    expect(await screen.findByTestId('account-balance')).toHaveTextContent('25,000.50');
    expect(getAccounts()[0]).toMatchObject({ customerId: 1, accountType: 'FIXED_DEPOSIT', balance: 25000.5 });
    // fixed deposits have no withdraw button
    expect(screen.queryByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument();
  });

  it('shows the server business error when the customer is not eligible', async () => {
    seedCustomers([asha]);
    const { user } = await renderAppSignedIn('/accounts/new?customerId=1');
    await screen.findByRole('option', { name: /Asha Patil/ });
    // customer was blocked by someone else after the page loaded
    getDb()[0] = { ...getDb()[0], status: 'BLOCKED' };
    await user.click(screen.getByRole('button', { name: 'Open account' }));
    expect(await screen.findByText('Account was not opened')).toBeInTheDocument();
    expect(screen.getByText(/is BLOCKED and cannot open an account/)).toBeInTheDocument();
  });
});

describe('Account details', () => {
  it('deposits and withdraws money and shows the history', async () => {
    seedCustomers([asha]);
    seedAccounts([makeAccount({ id: 1, customerId: 1, balance: 1000 })]);
    const { user } = await renderAppSignedIn('/accounts/1');
    expect(await screen.findByTestId('account-balance')).toHaveTextContent('1,000.00');
    expect(await screen.findByRole('link', { name: 'Asha Patil' })).toBeInTheDocument();
    expect(screen.getByText('No transactions yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Deposit/ }));
    let dialog = screen.getByRole('dialog', { name: /Deposit money/ });
    await user.type(within(dialog).getByLabelText(/Amount/), '250.5');
    await user.type(within(dialog).getByLabelText('Description'), 'Cash deposit');
    await user.click(within(dialog).getByRole('button', { name: 'Deposit' }));
    await waitFor(() => expect(screen.getByTestId('account-balance')).toHaveTextContent('1,250.50'));
    expect(await screen.findByText('Cash deposit')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Withdraw/ }));
    dialog = screen.getByRole('dialog', { name: /Withdraw money/ });
    await user.type(within(dialog).getByLabelText(/Amount/), '5000');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    expect(within(dialog).getByText(/more than the available balance/)).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/Amount/));
    await user.type(within(dialog).getByLabelText(/Amount/), '250.50');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(screen.getByTestId('account-balance')).toHaveTextContent('1,000.00'));
    expect(getAccounts()[0].balance).toBe(1000);
    const history = screen.getAllByRole('table').at(-1) as HTMLElement;
    expect(within(history).getAllByRole('row')).toHaveLength(3); // header + 2 entries
  });

  it('shows the server error inside the dialog (e.g. insufficient funds after a parallel withdrawal)', async () => {
    seedAccounts([makeAccount({ id: 1, customerId: 1, balance: 100 })]);
    const { user } = await renderAppSignedIn('/accounts/1');
    await screen.findByTestId('account-balance');
    getAccounts()[0] = { ...getAccounts()[0], balance: 10 }; // someone else withdrew in the meantime
    await user.click(screen.getByRole('button', { name: /Withdraw/ }));
    const dialog = screen.getByRole('dialog', { name: /Withdraw money/ });
    await user.type(within(dialog).getByLabelText(/Amount/), '50');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    expect(await within(dialog).findByText(/Insufficient funds/)).toBeInTheDocument();
  });

  it('freezes, unfreezes and closes an account (close only at zero balance)', async () => {
    seedAccounts([makeAccount({ id: 1, customerId: 1, balance: 0 })]);
    const { user } = await renderAppSignedIn('/accounts/1');
    await screen.findByTestId('account-balance');
    await user.click(screen.getByRole('button', { name: /Freeze/ }));
    let dialog = screen.getByRole('dialog', { name: 'Freeze account' });
    await user.type(within(dialog).getByLabelText('Reason'), 'KYC review');
    await user.click(within(dialog).getByRole('button', { name: 'Freeze account' }));
    expect(await screen.findByText(/is now FROZEN/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Deposit/ })).toBeDisabled());

    await user.click(screen.getByRole('button', { name: /Unfreeze/ }));
    dialog = screen.getByRole('dialog', { name: 'Unfreeze account' });
    await user.click(within(dialog).getByRole('button', { name: 'Unfreeze account' }));
    expect(await screen.findByText(/is now ACTIVE/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Close/ }));
    dialog = screen.getByRole('dialog', { name: 'Close account' });
    await user.click(within(dialog).getByRole('button', { name: 'Close account' }));
    expect(await screen.findByText(/is now CLOSED/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /Deposit/ })).not.toBeInTheDocument());
    expect(await screen.findByText('Closed')).toBeInTheDocument();
    expect(getAccounts()[0].closedAt).toBeTruthy();
  });

  it('disables Close while the balance is not zero', async () => {
    seedAccounts([makeAccount({ id: 1, balance: 5 })]);
    await renderAppSignedIn('/accounts/1');
    await screen.findByTestId('account-balance');
    expect(screen.getByRole('button', { name: /Close/ })).toBeDisabled();
  });

  it('switches to read-only when a reader tries to move money (403)', async () => {
    seedAccounts([makeAccount({ id: 1, balance: 5 })]);
    const { user } = await renderAppSignedIn('/accounts/1', 'reader');
    await screen.findByTestId('account-balance');
    await user.click(screen.getByRole('button', { name: /Deposit/ }));
    const dialog = screen.getByRole('dialog', { name: /Deposit money/ });
    await user.type(within(dialog).getByLabelText(/Amount/), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Deposit' }));
    expect(await screen.findByText('You do not have permission to perform this action.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /Deposit/ })).not.toBeInTheDocument());
    expect(getAccounts()[0].balance).toBe(5);
  });

  it('shows not found for an unknown account', async () => {
    await renderAppSignedIn('/accounts/999');
    expect(await screen.findByText('Account not found with id: 999')).toBeInTheDocument();
  });
});

describe('Customer details - accounts', () => {
  it("lists the customer's accounts and blocks deleting a customer with open accounts", async () => {
    seedCustomers([asha]);
    seedAccounts([makeAccount({ id: 1, customerId: 1, balance: 1500 })]);
    const { user } = await renderAppSignedIn('/customers/1');
    expect(await screen.findByRole('link', { name: '100000000001' })).toBeInTheDocument();
    expect(screen.getByText(/Total balance/)).toHaveTextContent('1,500.00');
    expect(screen.getByRole('link', { name: /Open account/ })).toHaveAttribute('href', '/accounts/new?customerId=1');

    await user.click(screen.getByRole('button', { name: /Delete/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/still has 1 open account/)).toBeInTheDocument();
    expect(getDb()).toHaveLength(1);
  });
});
