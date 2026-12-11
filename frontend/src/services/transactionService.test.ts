import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server, TEST_USERS } from '../test/server';
import { getAccounts, getEntries, makeAccount, seedAccounts } from '../test/accountMock';
import { getTransactions, makeTransaction, receivedKeys, seedTransactions } from '../test/transactionMock';
import { ApiError, setCredentials } from './api';
import { keepKeyForRetry, transactionService } from './transactionService';

const signInAs = (role: keyof typeof TEST_USERS) => setCredentials(TEST_USERS[role].username, TEST_USERS[role].password);
const two = () =>
  seedAccounts([makeAccount({ id: 1, customerId: 1, balance: 1000 }), makeAccount({ id: 2, customerId: 2, balance: 0 })]);

describe('transactionService - API integration with the Transaction Service contract', () => {
  it('transfers money with the exact body and an Idempotency-Key header', async () => {
    two();
    let body: unknown;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/transfers')) void request.clone().json().then((b) => (body = b));
    });
    signInAs('admin');
    const t = await transactionService.transfer({ sourceAccountId: 1, targetAccountId: 2, amount: 250.5, description: '  Rent ' }, 'key-00000001');
    server.events.removeAllListeners();
    expect(body).toEqual({ sourceAccountId: 1, targetAccountId: 2, amount: 250.5, description: 'Rent' });
    expect(receivedKeys).toEqual(['key-00000001']);
    expect(t).toMatchObject({ type: 'TRANSFER', status: 'COMPLETED', sourceAccountNumber: '100000000001', targetAccountNumber: '100000000002' });
    expect(getAccounts().map((a) => a.balance)).toEqual([749.5, 250.5]);
    expect(getEntries().map((e) => e.description)).toEqual([`[TXN ${t.reference} D] Rent`, `[TXN ${t.reference} C] Rent`]);
  });

  it('creates a new Idempotency-Key per call when none is given', async () => {
    two();
    signInAs('admin');
    await transactionService.deposit({ accountId: 1, amount: 1 });
    await transactionService.deposit({ accountId: 1, amount: 1 });
    expect(new Set(receivedKeys).size).toBe(2);
  });

  it('replays the same key without moving money twice', async () => {
    two();
    signInAs('admin');
    const first = await transactionService.withdraw({ accountId: 1, amount: 100 }, 'same-key-0001');
    const second = await transactionService.withdraw({ accountId: 1, amount: 100 }, 'same-key-0001');
    expect(second.id).toBe(first.id);
    expect(getAccounts()[0].balance).toBe(900);
    await expect(transactionService.withdraw({ accountId: 1, amount: 5 }, 'same-key-0001')).rejects.toMatchObject({
      status: 422,
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
  });

  it('reports a failed transfer with code and the id of the recorded transaction', async () => {
    two();
    signInAs('admin');
    const err = (await transactionService
      .transfer({ sourceAccountId: 1, targetAccountId: 2, amount: 5000 })
      .catch((e: unknown) => e)) as ApiError;
    expect(err).toMatchObject({ status: 422, code: 'INSUFFICIENT_FUNDS', transactionId: 1 });
    expect(getTransactions()[0].status).toBe('FAILED');
  });

  it('reverses a transfer when the target cannot be credited', async () => {
    seedAccounts([makeAccount({ id: 1, balance: 1000 }), makeAccount({ id: 2, status: 'FROZEN' })]);
    signInAs('admin');
    await expect(transactionService.transfer({ sourceAccountId: 1, targetAccountId: 2, amount: 300 })).rejects.toMatchObject({
      code: 'TRANSFER_REVERSED',
    });
    expect(getAccounts()[0].balance).toBe(1000);
    expect(getTransactions()[0]).toMatchObject({ status: 'REVERSED', failureCode: 'ACCOUNT_NOT_ACTIVE' });
  });

  it('treats a replayed result that is not COMPLETED as an error', async () => {
    server.use(
      http.post('*/api/v1/transactions/deposits', () =>
        HttpResponse.json(makeTransaction({ id: 9, status: 'NEEDS_REVIEW', failureCode: 'TRANSACTION_NEEDS_REVIEW', failureReason: 'refund failed' }), { status: 200 }),
      ),
    );
    signInAs('admin');
    await expect(transactionService.deposit({ accountId: 1, amount: 1 }, 'replayed-key-1')).rejects.toMatchObject({
      status: 503,
      code: 'TRANSACTION_NEEDS_REVIEW',
      transactionId: 9,
      message: 'refund failed',
    });
  });

  it('lists with filters and reads the monthly summary', async () => {
    const now = new Date().toISOString();
    seedTransactions([
      makeTransaction({ id: 1, type: 'DEPOSIT', amount: 10, createdAt: now }),
      makeTransaction({ id: 2, type: 'TRANSFER', amount: 5, sourceAccountId: 3, targetAccountId: 1, createdAt: now }),
      makeTransaction({ id: 3, type: 'WITHDRAWAL', status: 'FAILED', targetAccountId: undefined, sourceAccountId: 2, createdAt: now }),
    ]);
    signInAs('reader');
    expect((await transactionService.list({ page: 0, size: 10, accountId: 3 })).content.map((t) => t.id)).toEqual([2]);
    expect((await transactionService.list({ page: 0, size: 10, status: 'FAILED' })).totalElements).toBe(1);
    expect((await transactionService.list({ page: 0, size: 10, type: 'DEPOSIT' })).content[0].id).toBe(1);
    const summary = await transactionService.summary(3);
    expect(summary).toHaveLength(3);
    expect(summary[2]).toMatchObject({ count: 2, totalAmount: 15, deposits: 1, transfers: 1, withdrawals: 0 });
  });

  it('keeps the key for retry only when the outcome is unknown', () => {
    expect(keepKeyForRetry(new ApiError(0, 'network'))).toBe(true);
    expect(keepKeyForRetry(new ApiError(503, 'down'))).toBe(true);
    expect(keepKeyForRetry(new ApiError(422, 'refused'))).toBe(false);
    expect(keepKeyForRetry(new ApiError(400, 'invalid'))).toBe(false);
    expect(keepKeyForRetry(new Error('x'))).toBe(false);
  });

  it('checks health on the Transaction Service health route', async () => {
    expect((await transactionService.health()).status).toBe('UP');
  });
});
