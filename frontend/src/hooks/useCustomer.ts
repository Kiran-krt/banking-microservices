import { ApiError } from '../services/api';
import { customerService } from '../services/customerService';
import type { CustomerResponse } from '../types/customer';
import { useAsyncData } from './useAsyncData';

/** Loads one customer by id (GET /api/v1/customers/{id}). */
export function useCustomer(id: number | null) {
  const valid = id !== null && Number.isInteger(id) && id > 0;
  const { data, error, loading, reload } = useAsyncData<CustomerResponse>(
    () => (valid ? customerService.getById(id) : Promise.reject(new ApiError(400, 'Invalid customer ID.'))),
    `customer:${String(id)}`,
  );
  return { customer: data, error, loading, reload };
}
