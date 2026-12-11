import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { CustomerRequest, CustomerResponse } from '../types/customer';
import type { ErrorResponse } from '../types/api';
import { accountHandlers, resetAccounts } from './accountMock';
import { resetTransactions, transactionHandlers } from './transactionMock';

/**
 * Mock of the REAL Customer Service contract (CustomerController + SecurityConfig + GlobalExceptionHandler)
 * used by the API integration tests: same paths, JSON fields, status codes, roles and error body.
 */
export const TEST_USERS = {
  admin: { username: 'admin', password: 'admin-password-123', role: 'ADMIN' },
  reader: { username: 'reader', password: 'reader-password-123', role: 'READER' },
} as const;

let db: CustomerResponse[] = [];
let nextId = 1;

export function makeCustomer(overrides: Partial<CustomerResponse> = {}): CustomerResponse {
  const id = overrides.id ?? nextId++;
  const now = new Date().toISOString();
  return {
    id,
    firstName: 'Kiran',
    lastName: `Customer${id}`,
    email: `customer${id}@example.com`,
    phoneNumber: '+919876543210',
    dateOfBirth: '1995-05-20',
    address: 'Pune',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function seedCustomers(customers: CustomerResponse[]): void {
  db = [...customers];
  nextId = Math.max(0, ...customers.map((c) => c.id)) + 1;
}

export function resetDb(): void {
  db = [];
  nextId = 1;
  resetAccounts();
  resetTransactions();
}

export function getDb(): CustomerResponse[] {
  return db;
}

function error(status: number, message: string, path: string, fieldErrors?: Record<string, string>) {
  const body: ErrorResponse = {
    timestamp: new Date().toISOString(),
    status,
    error: { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict' }[status] ?? 'Error',
    message,
    path,
    correlationId: 'test-correlation-id',
    ...(fieldErrors ? { fieldErrors } : {}),
  };
  return HttpResponse.json(body, { status });
}

function roleOf(request: Request): 'ADMIN' | 'READER' | null {
  const header = request.headers.get('Authorization');
  if (!header?.startsWith('Basic ')) return null;
  const [username, password] = atob(header.slice(6)).split(':');
  const user = Object.values(TEST_USERS).find((u) => u.username === username && u.password === password);
  return user ? user.role : null;
}

function validate(body: CustomerRequest): Record<string, string> | null {
  const errors: Record<string, string> = {};
  if (!body.firstName) errors.firstName = 'First name is required';
  if (!body.lastName) errors.lastName = 'Last name is required';
  if (!body.email) errors.email = 'Email is required';
  if (!body.phoneNumber) errors.phoneNumber = 'Phone number is required';
  if (!body.dateOfBirth) errors.dateOfBirth = 'Date of birth is required';
  return Object.keys(errors).length ? errors : null;
}

const BASE = '*/api/v1/customers';

export const handlers = [
  http.get('*/actuator/health', () => HttpResponse.json({ status: 'UP' })),

  http.get(BASE, ({ request }) => {
    if (!roleOf(request)) return new HttpResponse(null, { status: 401 });
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 20);
    const [field, dir] = (url.searchParams.get('sort') ?? 'id,asc').split(',');
    const sorted = [...db].sort((a, b) => {
      const l = String(a[field as keyof CustomerResponse]);
      const r = String(b[field as keyof CustomerResponse]);
      const res = field === 'id' ? a.id - b.id : l.localeCompare(r);
      return dir === 'desc' ? -res : res;
    });
    const content = sorted.slice(page * size, page * size + size);
    const totalPages = Math.ceil(db.length / size);
    return HttpResponse.json({
      content,
      page,
      size,
      totalElements: db.length,
      totalPages,
      last: page >= totalPages - 1,
    });
  }),

  http.get(`${BASE}/:id`, ({ request, params }) => {
    if (!roleOf(request)) return new HttpResponse(null, { status: 401 });
    const id = Number(params.id);
    const found = db.find((c) => c.id === id);
    return found ? HttpResponse.json(found) : error(404, `Customer not found with id: ${id}`, `/api/v1/customers/${id}`);
  }),

  http.post(BASE, async ({ request }) => {
    const role = roleOf(request);
    if (!role) return new HttpResponse(null, { status: 401 });
    if (role !== 'ADMIN') return new HttpResponse(null, { status: 403 });
    const body = (await request.json()) as CustomerRequest;
    const fieldErrors = validate(body);
    if (fieldErrors) return error(400, 'Validation failed', '/api/v1/customers', fieldErrors);
    const email = body.email.toLowerCase();
    if (db.some((c) => c.email === email)) {
      return error(409, 'A customer with this email already exists', '/api/v1/customers');
    }
    const created = makeCustomer({
      firstName: body.firstName,
      lastName: body.lastName,
      email,
      phoneNumber: body.phoneNumber,
      dateOfBirth: body.dateOfBirth,
      address: body.address ?? undefined,
      status: body.status ?? 'ACTIVE',
    });
    db.push(created);
    return HttpResponse.json(created, { status: 201, headers: { Location: `/api/v1/customers/${created.id}` } });
  }),

  http.put(`${BASE}/:id`, async ({ request, params }) => {
    const role = roleOf(request);
    if (!role) return new HttpResponse(null, { status: 401 });
    if (role !== 'ADMIN') return new HttpResponse(null, { status: 403 });
    const id = Number(params.id);
    const index = db.findIndex((c) => c.id === id);
    if (index < 0) return error(404, `Customer not found with id: ${id}`, `/api/v1/customers/${id}`);
    const body = (await request.json()) as CustomerRequest;
    const updated: CustomerResponse = {
      ...db[index],
      ...body,
      email: body.email.toLowerCase(),
      address: body.address ?? undefined,
      status: body.status ?? db[index].status,
      updatedAt: new Date().toISOString(),
    };
    db[index] = updated;
    return HttpResponse.json(updated);
  }),

  http.delete(`${BASE}/:id`, ({ request, params }) => {
    const role = roleOf(request);
    if (!role) return new HttpResponse(null, { status: 401 });
    if (role !== 'ADMIN') return new HttpResponse(null, { status: 403 });
    const id = Number(params.id);
    if (!db.some((c) => c.id === id)) return error(404, `Customer not found with id: ${id}`, `/api/v1/customers/${id}`);
    db = db.filter((c) => c.id !== id);
    return new HttpResponse(null, { status: 204 });
  }),
  ...accountHandlers(roleOf, () => db),
  ...transactionHandlers(roleOf),
];

export const server = setupServer(...handlers);
