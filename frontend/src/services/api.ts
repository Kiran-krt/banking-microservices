import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { appConfig } from '../config';
import type { ErrorResponse } from '../types/api';

/**
 * Axios clients for the backend services (Customer Service, Account Service).
 *
 * Authentication: every service uses HTTP Basic with the same users (Spring Security).
 * The credentials are held ONLY in this module's memory - never in localStorage, sessionStorage
 * or cookies - so a page refresh or closing the tab signs the user out.
 */

let authorizationHeader: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

function toBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

export function setCredentials(username: string, password: string): void {
  authorizationHeader = `Basic ${toBase64Utf8(`${username}:${password}`)}`;
}

export function clearCredentials(): void {
  authorizationHeader = null;
}

export function hasCredentials(): boolean {
  return authorizationHeader !== null;
}

/** Called when an authenticated request gets 401 (e.g. password changed) so the app can sign out. */
export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/** Normalised error used by every page. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;
  readonly correlationId?: string;
  /** Machine-readable business error code (Account / Transaction Service), e.g. INSUFFICIENT_FUNDS */
  readonly code?: string;
  /** Transaction Service: id of the recorded transaction that did not complete */
  readonly transactionId?: number;

  constructor(
    status: number,
    message: string,
    fieldErrors: Record<string, string> = {},
    correlationId?: string,
    code?: string,
    transactionId?: number,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.correlationId = correlationId;
    this.code = code;
    this.transactionId = transactionId;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

function newCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Converts any Axios error into an ApiError with a user-friendly message. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!axios.isAxiosError(error)) {
    return new ApiError(-1, error instanceof Error ? error.message : 'Unexpected error');
  }
  const axiosError = error as AxiosError<Partial<ErrorResponse>>;
  if (!axiosError.response) {
    const target = axiosError.config?.baseURL || 'the server';
    return new ApiError(
      0,
      axiosError.code === 'ECONNABORTED'
        ? 'The server took too long to respond. Please try again.'
        : `Cannot reach ${target}. Check that the backend service is running.`,
    );
  }

  const { status, data, headers } = axiosError.response;
  const body = data && typeof data === 'object' ? data : {};
  const correlationId = body.correlationId ?? (headers?.['x-correlation-id'] as string | undefined);
  const fieldErrors = body.fieldErrors ?? {};

  let message: string;
  switch (status) {
    case 400:
      message = body.message ?? 'The request is invalid.';
      break;
    case 401:
      message = 'Your session is not valid. Please sign in again.';
      break;
    case 403:
      message = 'You do not have permission to perform this action.';
      break;
    case 404:
      message = body.message ?? 'The requested item was not found.';
      break;
    case 409:
      message = body.message ?? 'The request conflicts with existing data.';
      break;
    case 422:
      message = body.message ?? 'The request breaks a business rule.';
      break;
    case 503:
      message = body.message ?? 'A required service is temporarily unavailable. Please try again later.';
      break;
    default:
      message =
        status >= 500
          ? 'The server had a problem processing the request. Please try again later.'
          : body.message ?? `Request failed with status ${status}.`;
  }
  return new ApiError(status, message, fieldErrors, correlationId, body.code, body.transactionId);
}

function createApiClient(baseURL: string): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 15000,
    headers: {
      Accept: 'application/json',
      // Tells Spring Security to answer 401 without "WWW-Authenticate", which prevents the
      // browser's native Basic-auth popup.
      'X-Requested-With': 'XMLHttpRequest',
    },
  });

  client.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    if (authorizationHeader) {
      config.headers.set('Authorization', authorizationHeader);
    }
    config.headers.set('X-Correlation-Id', newCorrelationId());
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    (error: unknown) => {
      const apiError = toApiError(error);
      const skipHandler =
        axios.isAxiosError(error) && (error.config as { skipAuthRedirect?: boolean } | undefined)?.skipAuthRedirect;
      if (apiError.status === 401 && authorizationHeader && !skipHandler && unauthorizedHandler) {
        unauthorizedHandler();
      }
      return Promise.reject(apiError);
    },
  );
  return client;
}

/** Customer Service client */
export const apiClient: AxiosInstance = createApiClient(appConfig.apiBaseUrl);

/** Account Service client */
export const accountApiClient: AxiosInstance = createApiClient(appConfig.accountApiBaseUrl);

/** Transaction Service client */
export const transactionApiClient: AxiosInstance = createApiClient(appConfig.transactionApiBaseUrl);

/** A new random key for the Idempotency-Key header (one per user action, reused on retry). */
export function newIdempotencyKey(): string {
  return newCorrelationId();
}

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Do not trigger the global sign-out on 401 (used by the login check). */
    skipAuthRedirect?: boolean;
  }
}
