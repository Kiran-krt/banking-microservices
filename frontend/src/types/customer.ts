/**
 * Types that mirror the Customer Service Java DTOs exactly
 * (customer-service/src/main/java/com/banking/customer/dto and entity/CustomerStatus.java).
 */

/** entity/CustomerStatus.java */
export type CustomerStatus = 'ACTIVE' | 'INACTIVE' | 'BLOCKED';

export const CUSTOMER_STATUSES: readonly CustomerStatus[] = ['ACTIVE', 'INACTIVE', 'BLOCKED'];

/** dto/CustomerRequest.java - body for POST /api/v1/customers and PUT /api/v1/customers/{id} */
export interface CustomerRequest {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  /** ISO date yyyy-MM-dd (java.time.LocalDate) */
  dateOfBirth: string;
  address?: string | null;
  /** Optional; backend defaults new customers to ACTIVE */
  status?: CustomerStatus | null;
}

/** dto/CustomerResponse.java (null fields are omitted by the backend: default-property-inclusion non_null) */
export interface CustomerResponse {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth: string;
  address?: string;
  status: CustomerStatus;
  /** ISO-8601 instant (java.time.Instant) */
  createdAt: string;
  updatedAt: string;
}

/** Sortable fields accepted by GET /api/v1/customers?sort=<field>,<dir> (entity property names) */
export type CustomerSortField = 'id' | 'firstName' | 'lastName' | 'email' | 'status' | 'createdAt' | 'updatedAt';

/** Initial values for the "Add customer" form */
export const EMPTY_CUSTOMER: CustomerRequest = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  dateOfBirth: '',
  address: '',
  status: 'ACTIVE',
};
