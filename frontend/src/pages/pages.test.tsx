import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { makeCustomer, seedCustomers, getDb } from '../test/server';
import { makeAccount, seedAccounts } from '../test/accountMock';
import { renderApp, renderAppSignedIn } from '../test/utils';

describe('Login and route protection', () => {
  it('redirects unauthenticated users to the login page', async () => {
    renderApp('/customers');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('validates required fields', async () => {
    const { user } = renderApp('/login');
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Username is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
  });

  it('shows an error for wrong credentials and stays on the login page', async () => {
    const { user } = renderApp('/login');
    await user.type(await screen.findByLabelText('Username'), 'admin');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Invalid username or password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('signs in with valid credentials, returns to the requested page, and never uses browser storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    seedCustomers([makeCustomer({ id: 1, firstName: 'Asha', lastName: 'Patil' })]);
    await renderAppSignedIn('/customers');
    expect(await screen.findByRole('heading', { name: 'Customers' })).toBeInTheDocument();
    expect(await screen.findByText('Asha Patil')).toBeInTheDocument();
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe('');
  });

  it('signs out after confirmation', async () => {
    const { user } = await renderAppSignedIn('/settings');
    await user.click(await screen.findByRole('button', { name: /admin/ }));
    await user.click(screen.getByRole('menuitem', { name: /Sign out/ }));
    const dialog = screen.getByRole('dialog', { name: 'Sign out' });
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('Dashboard', () => {
  it('shows live customer totals and no sample data anywhere', async () => {
    seedCustomers([
      makeCustomer({ id: 1, firstName: 'Asha', lastName: 'Patil' }),
      makeCustomer({ id: 2, status: 'BLOCKED' }),
      makeCustomer({ id: 3 }),
    ]);
    await renderAppSignedIn('/');
    // first load of the dashboard chunk (Recharts) can be slow in the test environment
    expect(await screen.findByText('2 active', {}, { timeout: 10000 })).toBeInTheDocument();
    const totalCard = screen.getByText('Total Customers').closest('.card') as HTMLElement;
    expect(within(totalCard).getByText('3')).toBeInTheDocument();
    expect(within(totalCard).getByText('Live data')).toBeInTheDocument();
    const accountsCard = screen.getByText('Total Accounts').closest('.card') as HTMLElement;
    expect(within(accountsCard).getByText('Live data')).toBeInTheDocument();
    const transactionsCard = screen.getByText('Total Transactions').closest('.card') as HTMLElement;
    expect(within(transactionsCard).getByText('Live data')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Sample data')).not.toBeInTheDocument());
    expect(screen.getByText('Asha Patil')).toBeInTheDocument();
  });

  it('shows live account totals (open accounts only) from Account Service', async () => {
    seedAccounts([
      makeAccount({ id: 1, balance: 1000 }),
      makeAccount({ id: 2, balance: 500.5, status: 'FROZEN' }),
      makeAccount({ id: 3, balance: 0, status: 'CLOSED' }),
    ]);
    await renderAppSignedIn('/');
    expect(await screen.findByText('1 frozen · 1 closed', {}, { timeout: 10000 })).toBeInTheDocument();
    const accountsCard = screen.getByText('Total Accounts').closest('.card') as HTMLElement;
    expect(within(accountsCard).getByText('2')).toBeInTheDocument();
    const balanceCard = screen.getByText('Total Balance').closest('.card') as HTMLElement;
    expect(within(balanceCard).getByText('Live data')).toBeInTheDocument();
    expect(within(balanceCard).getByText(/1[.,]5\s?K|1,500\.50/)).toBeInTheDocument();
  });
});

describe('Customer management (against the mocked backend contract)', () => {
  it('shows an empty state when there are no customers', async () => {
    await renderAppSignedIn('/customers');
    expect(await screen.findByText('No customers yet')).toBeInTheDocument();
  });

  it('paginates using the backend page data', async () => {
    seedCustomers(Array.from({ length: 12 }, (_, i) => makeCustomer({ id: i + 1 })));
    const { user } = await renderAppSignedIn('/customers');
    expect(await screen.findByText('Showing 1-10 of 12')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 11-12 of 12')).toBeInTheDocument();
  });

  it('searches and filters customers', async () => {
    seedCustomers([
      makeCustomer({ id: 1, firstName: 'Asha', lastName: 'Patil', email: 'asha@example.com' }),
      makeCustomer({ id: 2, firstName: 'Rahul', lastName: 'Deshmukh', email: 'rahul@example.com', status: 'BLOCKED' }),
    ]);
    const { user } = await renderAppSignedIn('/customers');
    await screen.findByText('Asha Patil');

    await user.type(screen.getByLabelText('Search customers'), 'rahul');
    expect(await screen.findByText(/Search and status filter run in the browser/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Asha Patil')).not.toBeInTheDocument());
    expect(screen.getByText('Rahul Deshmukh')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Search customers'));
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'ACTIVE');
    expect(await screen.findByText('Asha Patil')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Rahul Deshmukh')).not.toBeInTheDocument());
  });

  it('deletes a customer after confirmation and shows a success message', async () => {
    seedCustomers([makeCustomer({ id: 7, firstName: 'Asha', lastName: 'Patil' })]);
    const { user } = await renderAppSignedIn('/customers');
    await user.click(await screen.findByRole('button', { name: 'Delete Asha Patil' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete customer' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Customer Asha Patil was deleted.')).toBeInTheDocument();
    expect(getDb()).toHaveLength(0);
    expect(await screen.findByText('No customers yet')).toBeInTheDocument();
  });

  it('switches to read-only mode when the backend returns 403 for a READER', async () => {
    seedCustomers([makeCustomer({ id: 3, firstName: 'Asha', lastName: 'Patil' })]);
    const { user } = await renderAppSignedIn('/customers', 'reader');
    await user.click(await screen.findByRole('button', { name: 'Delete Asha Patil' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('You do not have permission to perform this action.')).toBeInTheDocument();
    expect(screen.getAllByText('Read-only access').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Delete Asha Patil' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Add customer/ })).not.toBeInTheDocument();
    expect(getDb()).toHaveLength(1);
  });

  it('registers a new customer and opens the details page', async () => {
    const { user } = await renderAppSignedIn('/customers/new');
    await user.type(await screen.findByLabelText(/First name/), 'Kiran');
    await user.type(screen.getByLabelText(/Last name/), 'Thorat');
    await user.type(screen.getByLabelText(/Email/), 'Kiran@Example.com');
    await user.type(screen.getByLabelText(/Phone number/), '+919876543210');
    await user.type(screen.getByLabelText(/Date of birth/), '1995-05-20');
    await user.click(screen.getByRole('button', { name: 'Register customer' }));

    expect(await screen.findByText('Customer Kiran Thorat was registered.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Kiran Thorat' })).toBeInTheDocument();
    expect(screen.getByText('kiran@example.com', { selector: '.fw-semibold' })).toBeInTheDocument();
    expect(getDb()).toHaveLength(1);
  });

  it('shows the backend 409 message when the email already exists', async () => {
    seedCustomers([makeCustomer({ id: 1, email: 'kiran@example.com' })]);
    const { user } = await renderAppSignedIn('/customers/new');
    await user.type(await screen.findByLabelText(/First name/), 'Kiran');
    await user.type(screen.getByLabelText(/Last name/), 'Thorat');
    await user.type(screen.getByLabelText(/Email/), 'kiran@example.com');
    await user.type(screen.getByLabelText(/Phone number/), '9876543210');
    await user.type(screen.getByLabelText(/Date of birth/), '1995-05-20');
    await user.click(screen.getByRole('button', { name: 'Register customer' }));

    expect(await screen.findByText('A customer with this email already exists')).toBeInTheDocument();
    expect(screen.getByText('Customer was not saved')).toBeInTheDocument();
  });

  it('loads a customer into the edit form and saves changes with PUT', async () => {
    seedCustomers([makeCustomer({ id: 5, firstName: 'Asha', lastName: 'Patil', status: 'ACTIVE' })]);
    const { user } = await renderAppSignedIn('/customers/5/edit');
    const firstName = await screen.findByLabelText(/First name/);
    expect(firstName).toHaveValue('Asha');
    await user.clear(firstName);
    await user.type(firstName, 'Ashwini');
    await user.selectOptions(screen.getByLabelText('Status'), 'INACTIVE');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Customer Ashwini Patil was updated.')).toBeInTheDocument();
    expect(getDb()[0]).toMatchObject({ firstName: 'Ashwini', status: 'INACTIVE' });
  });

  it('shows details and a not-found message', async () => {
    seedCustomers([makeCustomer({ id: 9, firstName: 'Asha', lastName: 'Patil', address: undefined })]);
    await renderAppSignedIn('/customers/9');
    expect(await screen.findByRole('heading', { level: 1, name: 'Asha Patil' })).toBeInTheDocument();
    expect(screen.getByText('Not provided')).toBeInTheDocument();
  });

  it('shows a not-found error for an unknown customer', async () => {
    await renderAppSignedIn('/customers/404');
    expect(await screen.findByText('Customer not found with id: 404')).toBeInTheDocument();
  });
});

describe('Navigation', () => {
  it('connects every page through the router', async () => {
    const { user } = await renderAppSignedIn('/');
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' }, { timeout: 10000 });
    for (const [link, heading] of [
      ['Customers', 'Customers'],
      ['Accounts', 'Accounts'],
      ['Transactions', 'Transactions'],
      ['Settings', 'Settings'],
    ]) {
      await user.click(within(nav).getByRole('link', { name: new RegExp(link) }));
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    }
  });

  it('checks backend health from Settings', async () => {
    const { user } = await renderAppSignedIn('/settings');
    await user.click(await screen.findByRole('button', { name: 'Check Customer Service' }));
    expect(await screen.findByText(/Customer Service is healthy/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check Account Service' }));
    expect(await screen.findByText(/Account Service is healthy/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check Transaction Service' }));
    expect(await screen.findByText(/Transaction Service is healthy/)).toBeInTheDocument();
  });

  it('shows a 404 page for unknown routes', async () => {
    await renderAppSignedIn('/does-not-exist');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
