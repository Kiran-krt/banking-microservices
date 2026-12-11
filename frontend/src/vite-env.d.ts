/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_ACCOUNT_API_BASE_URL?: string;
  readonly VITE_TRANSACTION_API_BASE_URL?: string;
  readonly VITE_APP_ENV?: string;
  readonly VITE_SESSION_TIMEOUT_MINUTES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  __APP_CONFIG__?: {
    apiBaseUrl?: string;
    accountApiBaseUrl?: string;
    transactionApiBaseUrl?: string;
    environment?: string;
  };
}
