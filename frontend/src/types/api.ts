/** dto/PageResponse.java */
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

/** dto/ErrorResponse.java - every error returned by the backend has this shape */
export interface ErrorResponse {
  timestamp: string;
  status: number;
  error: string;
  /** Business error code (Account Service only), e.g. INSUFFICIENT_FUNDS */
  code?: string;
  message: string;
  path: string;
  correlationId?: string;
  /** Transaction Service: id of the recorded transaction that failed */
  transactionId?: number;
  fieldErrors?: Record<string, string>;
}

export interface PageRequest {
  page: number;
  size: number;
  /** e.g. "createdAt,desc" */
  sort?: string;
}

/** Response of GET /actuator/health */
export interface HealthResponse {
  status: 'UP' | 'DOWN' | 'OUT_OF_SERVICE' | 'UNKNOWN' | string;
}
