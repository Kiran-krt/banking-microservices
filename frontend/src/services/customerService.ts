import { apiClient } from './api';
import type { HealthResponse, PageRequest, PageResponse } from '../types/api';
import type { CustomerRequest, CustomerResponse } from '../types/customer';

/**
 * Customer Service REST API (customer-service/.../controller/CustomerController.java)
 *
 *   POST   /api/v1/customers          register      (role ADMIN)  -> 201 CustomerResponse
 *   GET    /api/v1/customers/{id}     get by id     (READER/ADMIN)-> 200 CustomerResponse
 *   GET    /api/v1/customers          list (paged)  (READER/ADMIN)-> 200 PageResponse<CustomerResponse>
 *   PUT    /api/v1/customers/{id}     full update   (role ADMIN)  -> 200 CustomerResponse
 *   DELETE /api/v1/customers/{id}     delete        (role ADMIN)  -> 204
 */
const BASE = '/api/v1/customers';

/** The backend caps page size (Spring Data default max 2000); we stay well below it. */
export const MAX_FETCH_SIZE = 1000;

/** Trims text fields and turns an empty address into null before sending. */
export function normalizeCustomerRequest(request: CustomerRequest): CustomerRequest {
  const address = request.address?.trim();
  return {
    firstName: request.firstName.trim(),
    lastName: request.lastName.trim(),
    email: request.email.trim(),
    phoneNumber: request.phoneNumber.trim(),
    dateOfBirth: request.dateOfBirth,
    address: address ? address : null,
    status: request.status ?? null,
  };
}

export const customerService = {
  async list({ page, size, sort }: PageRequest): Promise<PageResponse<CustomerResponse>> {
    const params: Record<string, string | number> = { page, size };
    if (sort) params.sort = sort;
    const { data } = await apiClient.get<PageResponse<CustomerResponse>>(BASE, { params });
    return data;
  },

  /** Loads up to MAX_FETCH_SIZE customers in one request (used for search/filter and charts). */
  async listAll(sort = 'createdAt,desc'): Promise<PageResponse<CustomerResponse>> {
    return customerService.list({ page: 0, size: MAX_FETCH_SIZE, sort });
  },

  async getById(id: number): Promise<CustomerResponse> {
    const { data } = await apiClient.get<CustomerResponse>(`${BASE}/${id}`);
    return data;
  },

  async create(request: CustomerRequest): Promise<CustomerResponse> {
    const { data } = await apiClient.post<CustomerResponse>(BASE, normalizeCustomerRequest(request));
    return data;
  },

  async update(id: number, request: CustomerRequest): Promise<CustomerResponse> {
    const { data } = await apiClient.put<CustomerResponse>(`${BASE}/${id}`, normalizeCustomerRequest(request));
    return data;
  },

  async remove(id: number): Promise<void> {
    await apiClient.delete(`${BASE}/${id}`);
  },

  /**
   * Checks credentials with the cheapest authenticated call (the backend has no login endpoint;
   * HTTP Basic credentials are verified on every request).
   */
  async verifyCredentials(): Promise<void> {
    await apiClient.get(BASE, { params: { page: 0, size: 1 }, skipAuthRedirect: true });
  },

  /** Public health endpoint (Spring Boot Actuator). */
  async health(): Promise<HealthResponse> {
    const { data } = await apiClient.get<HealthResponse>('/actuator/health', { skipAuthRedirect: true });
    return data;
  },
};
