import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { MainLayout } from '../components/layout/MainLayout';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { ProtectedRoute } from './ProtectedRoute';
import Login from '../pages/Login';

// Pages are loaded on demand to keep the first download small
const Dashboard = lazy(() => import('../pages/Dashboard'));
const Customers = lazy(() => import('../pages/Customers'));
const AddCustomer = lazy(() => import('../pages/AddCustomer'));
const EditCustomer = lazy(() => import('../pages/EditCustomer'));
const CustomerDetails = lazy(() => import('../pages/CustomerDetails'));
const Accounts = lazy(() => import('../pages/Accounts'));
const NewTransfer = lazy(() => import('../pages/NewTransfer'));
const TransactionDetails = lazy(() => import('../pages/TransactionDetails'));
const OpenAccount = lazy(() => import('../pages/OpenAccount'));
const AccountDetails = lazy(() => import('../pages/AccountDetails'));
const Transactions = lazy(() => import('../pages/Transactions'));
const Settings = lazy(() => import('../pages/Settings'));
const NotFound = lazy(() => import('../pages/NotFound'));

export function AppRoutes() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading page..." />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/new" element={<AddCustomer />} />
          <Route path="customers/:id" element={<CustomerDetails />} />
          <Route path="customers/:id/edit" element={<EditCustomer />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="accounts/new" element={<OpenAccount />} />
          <Route path="accounts/:id" element={<AccountDetails />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="transactions/transfer" element={<NewTransfer />} />
          <Route path="transactions/:id" element={<TransactionDetails />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
