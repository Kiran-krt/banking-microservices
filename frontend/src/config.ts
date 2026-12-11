/**
 * Application configuration.
 * Order of precedence: runtime /config.js (Kubernetes ConfigMap) -> build-time VITE_* variable -> default.
 */
const runtime = typeof window !== 'undefined' ? window.__APP_CONFIG__ ?? {} : {};

function pick(runtimeValue: string | undefined, buildValue: string | undefined, fallback: string): string {
  if (runtimeValue && runtimeValue.trim() !== '') return runtimeValue.trim();
  if (buildValue && buildValue.trim() !== '') return buildValue.trim();
  return fallback;
}

const trimSlash = (url: string) => url.replace(/\/+$/, '');
const timeout = Number.parseInt(import.meta.env.VITE_SESSION_TIMEOUT_MINUTES ?? '', 10);

export const appConfig = {
  /** Customer Service. Empty string = same origin (nginx or the Vite dev proxy forwards /api). */
  apiBaseUrl: trimSlash(pick(runtime.apiBaseUrl, import.meta.env.VITE_API_BASE_URL, '')),
  /** Account Service. Empty string = same origin (nginx / Vite proxy route /api/v1/accounts). */
  accountApiBaseUrl: trimSlash(pick(runtime.accountApiBaseUrl, import.meta.env.VITE_ACCOUNT_API_BASE_URL, '')),
  /** Transaction Service. Empty string = same origin (nginx / Vite proxy route /api/v1/transactions). */
  transactionApiBaseUrl: trimSlash(
    pick(runtime.transactionApiBaseUrl, import.meta.env.VITE_TRANSACTION_API_BASE_URL, ''),
  ),
  environment: pick(runtime.environment, import.meta.env.VITE_APP_ENV, 'local'),
  sessionTimeoutMinutes: Number.isFinite(timeout) && timeout > 0 ? timeout : 15,
} as const;
