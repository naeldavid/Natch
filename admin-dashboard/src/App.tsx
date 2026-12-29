/**
 * App router. All routes except /login require an authenticated admin.
 * The Layout (sidebar + top bar) wraps every authenticated page.
 */

import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { LoadingState } from './components/StateViews';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { UsersPage } from './pages/Users';
import { UserDetailPage } from './pages/UserDetail';
import { ProvidersPage } from './pages/Providers';
import { ProviderVerificationPage } from './pages/ProviderVerification';
import { ServicesPage } from './pages/Services';
import { BookingsPage } from './pages/Bookings';
import { FinancialPage } from './pages/Financial';
import { DisputesPage } from './pages/Disputes';
import { AnalyticsPage } from './pages/Analytics';
import { SettingsPage } from './pages/Settings';
import { AuditLogsPage } from './pages/AuditLogs';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState label="Vérification de la session…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Layout>{children}</Layout>;
}

export function App() {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          isLoading ? (
            <div className="flex min-h-screen items-center justify-center">
              <LoadingState />
            </div>
          ) : isAuthenticated ? (
            <Navigate to="/" replace />
          ) : (
            <LoginPage />
          )
        }
      />

      <Route
        path="/"
        element={
          <RequireAuth>
            <DashboardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/users"
        element={
          <RequireAuth>
            <UsersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/users/:id"
        element={
          <RequireAuth>
            <UserDetailPage />
          </RequireAuth>
        }
      />
      <Route
        path="/providers"
        element={
          <RequireAuth>
            <ProvidersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/providers/:id"
        element={
          <RequireAuth>
            <ProviderVerificationPage />
          </RequireAuth>
        }
      />
      <Route
        path="/services"
        element={
          <RequireAuth>
            <ServicesPage />
          </RequireAuth>
        }
      />
      <Route
        path="/bookings"
        element={
          <RequireAuth>
            <BookingsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/financial"
        element={
          <RequireAuth>
            <FinancialPage />
          </RequireAuth>
        }
      />
      <Route
        path="/disputes"
        element={
          <RequireAuth>
            <DisputesPage />
          </RequireAuth>
        }
      />
      <Route
        path="/analytics"
        element={
          <RequireAuth>
            <AnalyticsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireAuth>
            <SettingsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/audit-logs"
        element={
          <RequireAuth>
            <AuditLogsPage />
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}