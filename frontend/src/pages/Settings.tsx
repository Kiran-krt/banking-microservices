import { useState } from 'react';
import { FiActivity, FiCheckCircle, FiServer, FiShield, FiXCircle } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { useAuth } from '../context/AuthContext';
import { appConfig } from '../config';
import { ApiError } from '../services/api';
import { customerService } from '../services/customerService';
import { accountService } from '../services/accountService';
import { transactionService } from '../services/transactionService';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type HealthState = { status: 'idle' | 'checking' } | { status: 'done'; up: boolean; detail: string };

const SERVICES = [
  { key: 'customer', name: 'Customer Service', check: () => customerService.health() },
  { key: 'account', name: 'Account Service', check: () => accountService.health() },
  { key: 'transaction', name: 'Transaction Service', check: () => transactionService.health() },
] as const;
type ServiceKey = (typeof SERVICES)[number]['key'];

export default function Settings() {
  useDocumentTitle('Settings');
  const { username, canWrite } = useAuth();
  const [health, setHealth] = useState<Record<ServiceKey, HealthState>>({
    customer: { status: 'idle' },
    account: { status: 'idle' },
    transaction: { status: 'idle' },
  });

  const checkHealth = async (key: ServiceKey, check: () => Promise<{ status: string }>) => {
    setHealth((h) => ({ ...h, [key]: { status: 'checking' } }));
    let next: HealthState;
    try {
      const result = await check();
      next = { status: 'done', up: result.status === 'UP', detail: `Status: ${result.status}` };
    } catch (e) {
      next = { status: 'done', up: false, detail: e instanceof ApiError ? e.message : 'Health check failed' };
    }
    setHealth((h) => ({ ...h, [key]: next }));
  };

  const items = [
    { label: 'Signed in as', value: username ?? '-' },
    {
      label: 'Access level',
      value: canWrite ? 'Full access (until the server refuses an action)' : 'Read-only (reader role)',
    },
    { label: 'Environment', value: appConfig.environment },
    { label: 'Customer Service URL', value: appConfig.apiBaseUrl || 'Same origin (proxied /api)' },
    { label: 'Account Service URL', value: appConfig.accountApiBaseUrl || 'Same origin (proxied /api/v1/accounts)' },
    {
      label: 'Transaction Service URL',
      value: appConfig.transactionApiBaseUrl || 'Same origin (proxied /api/v1/transactions)',
    },
    { label: 'Auto sign-out', value: `${appConfig.sessionTimeoutMinutes} minutes of inactivity` },
  ];

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Session and connection information."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Settings' }]}
      />
      <div className="row g-3">
        <div className="col-lg-7">
          <div className="card h-100">
            <div className="card-header">
              <h2 className="h6 mb-0 fw-semibold d-flex align-items-center gap-2">
                <FiServer aria-hidden /> Session &amp; connection
              </h2>
            </div>
            <ul className="list-group list-group-flush">
              {items.map((item) => (
                <li key={item.label} className="list-group-item d-flex justify-content-between gap-3">
                  <span className="text-muted">{item.label}</span>
                  <span className="fw-semibold text-end text-break">{item.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="card mb-3">
            <div className="card-header">
              <h2 className="h6 mb-0 fw-semibold d-flex align-items-center gap-2">
                <FiActivity aria-hidden /> Backend health
              </h2>
            </div>
            <div className="card-body">
              <p className="small text-muted">Calls the public Spring Boot Actuator endpoint /actuator/health.</p>
              {SERVICES.map((svc) => {
                const state = health[svc.key];
                return (
                  <div key={svc.key} className="mb-3">
                    <button
                      type="button"
                      className="btn btn-outline-navy btn-sm"
                      onClick={() => checkHealth(svc.key, svc.check)}
                      disabled={state.status === 'checking'}
                    >
                      {state.status === 'checking' && <span className="spinner-border spinner-border-sm me-2" aria-hidden />}
                      Check {svc.name}
                    </button>
                    {state.status === 'done' && (
                      <div
                        className={`mt-2 d-flex align-items-center gap-2 ${state.up ? 'text-success' : 'text-danger'}`}
                        role="status"
                      >
                        {state.up ? <FiCheckCircle aria-hidden /> : <FiXCircle aria-hidden />}
                        <span>{state.up ? `${svc.name} is healthy. ${state.detail}` : `${svc.name}: ${state.detail}`}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="card">
            <div className="card-header">
              <h2 className="h6 mb-0 fw-semibold d-flex align-items-center gap-2">
                <FiShield aria-hidden /> Security
              </h2>
            </div>
            <div className="card-body small text-muted">
              Your credentials are held in memory only and are never written to browser storage. Refreshing or closing
              the tab signs you out. Passwords can only be changed by an administrator on the server.
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
