/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Used only when VITE_API_BASE_URL is empty: the dev server proxies /api and /actuator
  // to the backend, so the browser sees one origin and no CORS is needed.
  const proxyTarget = env.VITE_DEV_PROXY_TARGET || 'http://localhost:8080';
  const accountProxyTarget = env.VITE_DEV_ACCOUNT_PROXY_TARGET || 'http://localhost:8081';
  const transactionProxyTarget = env.VITE_DEV_TRANSACTION_PROXY_TARGET || 'http://localhost:8082';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        // Order matters: the more specific Account Service routes come first
        '/api/v1/accounts': { target: accountProxyTarget, changeOrigin: true },
        '/account-service/actuator': {
          target: accountProxyTarget,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/account-service/, ''),
        },
        '/api/v1/transactions': { target: transactionProxyTarget, changeOrigin: true },
        '/transaction-service/actuator': {
          target: transactionProxyTarget,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/transaction-service/, ''),
        },
        '/api': { target: proxyTarget, changeOrigin: true },
        '/actuator': { target: proxyTarget, changeOrigin: true },
      },
    },
    preview: {
      port: 4173,
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      // Recharts (dashboard only) is lazy-loaded with the Dashboard page chunk
      chunkSizeWarningLimit: 700,
    },
    test: {
      environment: 'jsdom',
      // Tests must not depend on a developer's .env.local: always use same-origin API calls
      env: { VITE_API_BASE_URL: '', VITE_ACCOUNT_API_BASE_URL: '', VITE_TRANSACTION_API_BASE_URL: '', VITE_APP_ENV: 'test', VITE_SESSION_TIMEOUT_MINUTES: '15' },
      setupFiles: ['./src/test/setup.ts'],
      // Full-app flow tests type into real forms; allow headroom on slow / busy CI agents
      testTimeout: 20000,
      css: false,
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        reporter: ['text-summary', 'html', 'lcov'],
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/test/**', 'src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/vite-env.d.ts'],
      },
    },
  };
});
