/**
 * Backend API client.
 *
 * - Base URL from VITE_API_URL.
 * - Bearer token from the auth store (localStorage), attached to every call.
 * - Unwraps the backend `{ data, meta? }` envelope.
 * - Normalizes `{ error: { code, message } }` into a typed ApiError.
 * - On 401, clears the session and redirects to the login page.
 */

import type { ApiErrorBody, ApiEnvelope, ListMeta } from '../types/api';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(
  /\/$/,
  '',
) ?? 'http://localhost:3000';

const TOKEN_KEY = 'natch_admin_access_token';
const REFRESH_KEY = 'natch_admin_refresh_token';

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const tokenStore = {
  get access(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh?: string): void {
    localStorage.setItem(TOKEN_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

type QueryParams = Record<string, string | number | boolean | undefined>;

function buildUrl(path: string, query?: QueryParams): string {
  const url = `${API_URL}/api/v1${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

interface RefreshResponse {
  data?: { session?: AuthSession };
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) return null;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(buildUrl('/auth/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as RefreshResponse;
      const session = body.data?.session;
      if (!session?.accessToken) return null;
      tokenStore.set(session.accessToken, session.refreshToken);
      return session.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function request<T>(
  method: string,
  path: string,
  options: { body?: unknown; query?: QueryParams } = {},
): Promise<{ data: T; meta?: ListMeta }> {
  const doFetch = (token: string | null) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response: Response;
  try {
    response = await doFetch(tokenStore.access);
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Impossible de joindre le serveur. Vérifiez votre connexion.', 0);
  }

  // Access token expired: refresh once and replay the original request.
  if (
    response.status === 401 &&
    path !== '/auth/refresh' &&
    path !== '/auth/login' &&
    tokenStore.refresh
  ) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      try {
        response = await doFetch(newToken);
      } catch {
        throw new ApiError('NETWORK_ERROR', 'Impossible de joindre le serveur. Vérifiez votre connexion.', 0);
      }
    }
  }

  // 204 No Content
  if (response.status === 204) {
    return { data: undefined as T };
  }

  let body: unknown;
  const text = await response.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errBody = body as ApiErrorBody | null;
    if (response.status === 401) {
      tokenStore.clear();
      // Let the auth layer react (redirect to login).
      window.dispatchEvent(new CustomEvent('natch:unauthorized'));
    }
    throw new ApiError(
      errBody?.error?.code ?? 'UNKNOWN_ERROR',
      errBody?.error?.message ?? `Erreur ${response.status}`,
      response.status,
      errBody?.error?.details,
    );
  }

  const envelope = body as ApiEnvelope<T> | null;
  if (envelope && typeof envelope === 'object' && 'data' in envelope) {
    return { data: envelope.data, meta: envelope.meta };
  }
  return { data: body as T };
}

export const api = {
  get: <T>(path: string, query?: QueryParams) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, query?: QueryParams) =>
    request<T>('POST', path, { body, query }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  del: <T>(path: string) => request<T>('DELETE', path),
};

export { API_URL };