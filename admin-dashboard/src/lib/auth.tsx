/**
 * Authentication context for the admin dashboard.
 *
 * Login goes through the backend (/auth/login). The returned user must have
 * the `admin` role — non-admin accounts are rejected. The access token is
 * stored via tokenStore and attached to every API call by the api client.
 *
 * A global `natch:unauthorized` event (fired by the api client on 401) logs
 * the user out and returns them to the login screen.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, tokenStore, ApiError } from './api';
import type { AdminUser, AuthResult } from '../types/api';

interface AuthContextValue {
  user: AdminUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore session on mount: if a token exists, fetch the current user.
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      if (!tokenStore.access) {
        setIsLoading(false);
        return;
      }
      try {
        const { data } = await api.get<{ user: AdminUser }>('/auth/me');
        if (cancelled) return;
        if (data.user?.role === 'admin') {
          setUser(data.user);
        } else {
          // Authenticated but not an admin — not allowed.
          tokenStore.clear();
        }
      } catch (err) {
        // Only clear the session on an actual auth failure; a transient
        // network/server error must not log the administrator out.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          tokenStore.clear();
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  // Global 401 handler.
  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener('natch:unauthorized', handler);
    return () => window.removeEventListener('natch:unauthorized', handler);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    // Backend returns { data: { session: { accessToken, refreshToken, expiresIn }, user } }
    const { data } = await api.post<AuthResult>('/auth/login', { email, password });
    if (data.user.role !== 'admin') {
      throw new ApiError(
        'FORBIDDEN',
        'Ce compte n\'a pas les droits d\'administration.',
        403,
      );
    }
    tokenStore.set(data.session.accessToken, data.session.refreshToken);
    setUser(data.user);
  }, []);

  const logout = useCallback(() => {
    // Best-effort server-side logout; always clear locally.
    api.post('/auth/logout').catch(() => undefined);
    tokenStore.clear();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      login,
      logout,
    }),
    [user, isLoading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}