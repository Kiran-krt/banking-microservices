import { describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server, seedCustomers, makeCustomer, getDb, TEST_USERS } from '../test/server';
import { ApiError, apiClient, clearCredentials, onUnauthorized, setCredentials } from './api';
import { customerService, normalizeCustomerRequest } from './customerService';
import type { CustomerRequest } from '../types/customer';

const request: CustomerRequest = {
  firstName: '  Kiran ',
  lastName: 'Thorat',
  email: ' Kiran@Example.com ',
  phoneNumber: '+919876543210',
  dateOfBirth: '1995-05-20',
  address: '   ',
  status: 'ACTIVE',
};

const signInAs = (role: keyof typeof TEST_USERS) => setCredentials(TEST_USERS[role].username, TEST_USERS[role].password);

describe('customerService - API integration with the Customer Service contract', () => {
  it('sends HTTP Basic credentials, X-Requested-With and a correlation ID', async () => {
    let headers: Headers | undefined;
    server.use(
      http.get('*/api/v1/customers', ({ request: req }) => {
        headers = req.headers;
        return HttpResponse.json({ content: [], page: 0, size: 1, totalElements: 0, totalPages: 0, last: true });
      }),
    );
    signInAs('admin');
    await customerService.verifyCredentials();
    expect(headers?.get('Authorization')).toBe(`Basic ${btoa('admin:admin-password-123')}`);
    expect(headers?.get('X-Requested-With')).toBe('XMLHttpRequest');
    expect(headers?.get('X-Correlation-Id')).toMatch(/^[A-Za-z0-9-]{1,64}$/);
  });

  it('lists customers with page, size and sort query parameters (GET /api/v1/customers)', async () => {
    seedCustomers([makeCustomer({ id: 1, lastName: 'B' }), makeCustomer({ id: 2, lastName: 'A' })]);
    signInAs('reader');
    const page = await customerService.list({ page: 0, size: 10, sort: 'lastName,asc' });
    expect(page.totalElements).toBe(2);
    expect(page.content.map((c) => c.lastName)).toEqual(['A', 'B']);
  });

  it('creates a customer with a trimmed body and null empty address (POST)', () => {
    expect(normalizeCustomerRequest(request)).toEqual({
      firstName: 'Kiran',
      lastName: 'Thorat',
      email: 'Kiran@Example.com',
      phoneNumber: '+919876543210',
      dateOfBirth: '1995-05-20',
      address: null,
      status: 'ACTIVE',
    });
  });

  it('creates, reads, updates and deletes a customer', async () => {
    signInAs('admin');
    const created = await customerService.create(request);
    expect(created.id).toBeGreaterThan(0);
    expect(created.email).toBe('kiran@example.com');

    const loaded = await customerService.getById(created.id);
    expect(loaded.firstName).toBe('Kiran');

    const updated = await customerService.update(created.id, { ...request, firstName: 'Updated', status: 'BLOCKED' });
    expect(updated.firstName).toBe('Updated');
    expect(updated.status).toBe('BLOCKED');

    await customerService.remove(created.id);
    expect(getDb()).toHaveLength(0);
  });

  it('maps 409 duplicate email to an ApiError with the backend message', async () => {
    seedCustomers([makeCustomer({ id: 1, email: 'kiran@example.com' })]);
    signInAs('admin');
    await expect(customerService.create(request)).rejects.toMatchObject({
      status: 409,
      message: 'A customer with this email already exists',
      correlationId: 'test-correlation-id',
    });
  });

  it('maps 400 validation errors including fieldErrors', async () => {
    signInAs('admin');
    const error = await customerService.create({ ...request, firstName: '' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).fieldErrors).toEqual({ firstName: 'First name is required' });
  });

  it('maps 404 not found', async () => {
    signInAs('reader');
    await expect(customerService.getById(999)).rejects.toMatchObject({
      status: 404,
      message: 'Customer not found with id: 999',
    });
  });

  it('maps 403 when a READER tries to write', async () => {
    signInAs('reader');
    await expect(customerService.remove(1)).rejects.toMatchObject({
      status: 403,
      message: 'You do not have permission to perform this action.',
    });
  });

  it('maps 5xx without leaking server details', async () => {
    server.use(
      http.get('*/api/v1/customers/:id', () =>
        HttpResponse.json({ message: 'SQL error: password=secret' }, { status: 500 }),
      ),
    );
    signInAs('admin');
    const error = (await customerService.getById(1).catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(500);
    expect(error.message).not.toContain('secret');
  });

  it('maps network failures to status 0 with a helpful message', async () => {
    server.use(http.get('*/api/v1/customers/:id', () => HttpResponse.error()));
    signInAs('admin');
    const error = (await customerService.getById(1).catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(0);
    expect(error.isNetworkError).toBe(true);
    expect(error.message).toMatch(/Cannot reach/);
  });

  it('calls the unauthorized handler on 401 for normal requests but not for the login check', async () => {
    const handler = vi.fn();
    onUnauthorized(handler);
    setCredentials('admin', 'wrong-password');
    await expect(customerService.verifyCredentials()).rejects.toMatchObject({ status: 401 });
    expect(handler).not.toHaveBeenCalled();

    await expect(customerService.getById(1)).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledTimes(1);
    onUnauthorized(null);
  });

  it('sends no Authorization header after clearCredentials', async () => {
    let auth: string | null = 'unset';
    server.use(
      http.get('*/actuator/health', ({ request: req }) => {
        auth = req.headers.get('Authorization');
        return HttpResponse.json({ status: 'UP' });
      }),
    );
    setCredentials('admin', 'x');
    clearCredentials();
    await apiClient.get('/actuator/health');
    expect(auth).toBeNull();
  });

  it('reads public health status', async () => {
    await expect(customerService.health()).resolves.toEqual({ status: 'UP' });
  });
});
