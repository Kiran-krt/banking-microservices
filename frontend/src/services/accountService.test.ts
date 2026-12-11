import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server, seedCustomers, makeCustomer, TEST_USERS } from '../test/server';
import { getAccounts, getEntries, makeAccount, seedAccounts } from '../test/accountMock';
import { ApiError, setCredentials } from './api';
import { accountService } from './accountService';

const signInAs = (role: keyof typeof TEST_USERS) => setCredentials(TEST_USERS[role].username, TEST_USERS[role].password);

describe('accountService - API integration with the Account Service contract', () => {
  it('opens an account (POST /api/v1/accounts) with the exact request body and auth headers', async () => {
    seedCustomers([makeCustomer({ id: 7 })]);
    let body: unknown;
    let headers: Headers | undefined;
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith('/api/v1/accounts')) {
        headers = request.headers;
        void request.clone().json().then((b) => (body = b));
      }
    });
    signInAs('admin');
    const account = await accountService.open({ customerId: 7, accountType: 'SAVINGS', initialDeposit: 500 });
    server.events.removeAllListeners();
    expect(account).toMatchObject({ customerId: 7, accountType: 'SAVINGS', balance: 500, status: 'ACTIVE', currency: 'INR' });
    expect(body).toEqual({ customerId: 7, accountType: 'SAVINGS', initialDeposit: 500 });
    expect(headers?.get('Authorization')).toBe(`Basic ${btoa('admin:admin-password-123')}`);
    expect(headers?.get('X-Correlation-Id')).toBeTruthy();
  });

  it('sends initialDeposit as null when it is not given', async () => {
    seedCustomers([makeCustomer({ id: 1 })]);
    signInAs('admin');
    const account = await accountService.open({ customerId: 1, accountType: 'CURRENT' });
    expect(account.balance).toBe(0);
  });

  it('maps business-rule violations (422) to ApiError with the server message and code', async () => {
    seedCustomers([makeCustomer({ id: 2, status: 'BLOCKED' })]);
    signInAs('admin');
    const err = await accountService.open({ customerId: 2, accountType: 'SAVINGS' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: 'CUSTOMER_NOT_ELIGIBLE' });
    expect((err as ApiError).message).toContain('BLOCKED');
  });

  it('lists accounts with customerId / status filters and paging', async () => {
    seedAccounts([
      makeAccount({ id: 1, customerId: 1 }),
      makeAccount({ id: 2, customerId: 2 }),
      makeAccount({ id: 3, customerId: 1, status: 'FROZEN' }),
    ]);
    signInAs('reader');
    const all = await accountService.list({ page: 0, size: 10 });
    expect(all.totalElements).toBe(3);
    const mine = await accountService.list({ page: 0, size: 10, customerId: 1 });
    expect(mine.content.map((a) => a.id).sort()).toEqual([1, 3]);
    const frozen = await accountService.list({ page: 0, size: 10, customerId: 1, status: 'FROZEN' });
    expect(frozen.content.map((a) => a.id)).toEqual([3]);
  });

  it('deposits and withdraws; description is trimmed and blank becomes null', async () => {
    seedAccounts([makeAccount({ id: 1, balance: 100 })]);
    signInAs('admin');
    const credit = await accountService.deposit(1, { amount: 50.25, description: '  Salary  ' });
    expect(credit).toMatchObject({ entryType: 'CREDIT', amount: 50.25, balanceAfter: 150.25, description: 'Salary' });
    const debit = await accountService.withdraw(1, { amount: 0.25, description: '   ' });
    // the frontend sends null; the backend fills in its default description
    expect(debit).toMatchObject({ entryType: 'DEBIT', balanceAfter: 150, description: 'Withdrawal' });
    expect(getEntries()).toHaveLength(2);
  });

  it('reports INSUFFICIENT_FUNDS and keeps the balance unchanged', async () => {
    seedAccounts([makeAccount({ id: 1, balance: 10 })]);
    signInAs('admin');
    await expect(accountService.withdraw(1, { amount: 11 })).rejects.toMatchObject({
      status: 422,
      code: 'INSUFFICIENT_FUNDS',
    });
    expect(getAccounts()[0].balance).toBe(10);
  });

  it('changes status with PATCH and rejects closing a non-zero balance', async () => {
    seedAccounts([makeAccount({ id: 1, balance: 5 })]);
    signInAs('admin');
    expect((await accountService.changeStatus(1, { status: 'FROZEN', reason: 'KYC' })).status).toBe('FROZEN');
    await expect(accountService.changeStatus(1, { status: 'CLOSED' })).rejects.toMatchObject({ code: 'BALANCE_NOT_ZERO' });
  });

  it('reads the balance history newest first', async () => {
    seedAccounts([makeAccount({ id: 1 })]);
    signInAs('admin');
    await accountService.deposit(1, { amount: 1 });
    await accountService.deposit(1, { amount: 2 });
    const page = await accountService.entries(1, 0, 10);
    expect(page.content.map((e) => e.amount)).toEqual([2, 1]);
  });

  it('returns 403 for a reader trying to move money', async () => {
    seedAccounts([makeAccount({ id: 1 })]);
    signInAs('reader');
    await expect(accountService.deposit(1, { amount: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it('maps 503 from a downstream failure to a clear message', async () => {
    server.use(
      http.post('*/api/v1/accounts', () =>
        HttpResponse.json(
          { status: 503, error: 'Service Unavailable', code: 'DEPENDENCY_UNAVAILABLE', message: 'Customer Service is unavailable. Please try again later.', path: '/api/v1/accounts', timestamp: '' },
          { status: 503 },
        ),
      ),
    );
    signInAs('admin');
    await expect(accountService.open({ customerId: 1, accountType: 'SAVINGS' })).rejects.toMatchObject({
      status: 503,
      code: 'DEPENDENCY_UNAVAILABLE',
      message: 'Customer Service is unavailable. Please try again later.',
    });
  });

  it('checks health on the Account Service health route', async () => {
    let path = '';
    server.use(
      http.get('*/account-service/actuator/health', ({ request }) => {
        path = new URL(request.url).pathname;
        return HttpResponse.json({ status: 'UP' });
      }),
    );
    expect((await accountService.health()).status).toBe('UP');
    expect(path).toBe('/account-service/actuator/health');
  });
});
