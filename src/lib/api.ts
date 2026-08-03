/**
 * API client.
 *
 * One place that knows about tokens, so no component ever handles a 401. The
 * access token lives in memory and the refresh token in localStorage: an access
 * token that is never written to storage cannot be read back out of it, and the
 * refresh token is single-use and revocable server-side, which is the trade this
 * design accepts to survive a page reload.
 *
 * A 401 triggers exactly one refresh, and every request that arrives during it
 * waits on the same promise rather than starting its own.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * The refresh token is stored per *principal kind*, not globally.
 *
 * The console and the widget are two different principals — staff and customer —
 * and in production they live on different origins so they never meet. But the
 * widget preview in Admin opens on the console's own origin, and a single shared
 * key meant previewing it signed the admin out of their own session. Namespacing
 * the key costs nothing and removes the whole class of collision.
 */
type TokenScope = 'staff' | 'widget';
let scope: TokenScope = 'staff';
const refreshKey = () => (scope === 'staff' ? 'helix.refresh' : 'helix.refresh.widget');

/** Called once by a surface that is not the staff console. */
export function useTokenScope(next: TokenScope): void {
  scope = next;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: { fields?: Record<string, string> } & Record<string, unknown>;
  requestId?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly requestId?: string;

  constructor(status: number, payload: ApiErrorShape) {
    super(payload.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = payload.code;
    this.fields = (payload.details?.fields as Record<string, string>) ?? {};
    this.requestId = payload.requestId;
  }

  /** True when the failure is the network or the server, not the request. */
  get isTransient(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

// ─── Token store ────────────────────────────────────────────────────────────

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
const listeners = new Set<(signedIn: boolean) => void>();

export function setTokens(access: string | null, refresh?: string | null): void {
  accessToken = access;
  if (typeof window !== 'undefined' && refresh !== undefined) {
    if (refresh) localStorage.setItem(refreshKey(), refresh);
    else localStorage.removeItem(refreshKey());
  }
  for (const listener of listeners) listener(Boolean(access));
}

export const getAccessToken = (): string | null => accessToken;

export const getRefreshToken = (): string | null =>
  typeof window === 'undefined' ? null : localStorage.getItem(refreshKey());

export function onAuthChange(listener: (signedIn: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearTokens(): void {
  setTokens(null, null);
}

// ─── Refresh ────────────────────────────────────────────────────────────────

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      // The refresh token is spent or revoked; there is no recovering from here.
      clearTokens();
      return null;
    }
    const payload = (await res.json()) as { data: { accessToken: string; refreshToken?: string } };
    setTokens(payload.data.accessToken, payload.data.refreshToken ?? refreshToken);
    return payload.data.accessToken;
  } catch {
    return null;
  }
}

/** Collapses concurrent refreshes into one in-flight request. */
function refreshOnce(): Promise<string | null> {
  refreshPromise ??= refreshAccessToken().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/** Called by the socket layer, which needs a token that is definitely current. */
export async function ensureAccessToken(): Promise<string | null> {
  if (accessToken) return accessToken;
  return refreshOnce();
}

// ─── Request ────────────────────────────────────────────────────────────────

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  /** Skips auth entirely. For the widget's session exchange. */
  anonymous?: boolean;
  /** Set internally to stop a refresh loop. */
  retried?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(path.startsWith('http') ? path : `${API_URL}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, signal, anonymous, retried } = options;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  if (!anonymous && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      signal,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, {
      code: 'network_error',
      message: 'Could not reach the server. Check your connection and that the API is running.',
    });
  }

  // Refresh once, then replay the original request.
  if (res.status === 401 && !anonymous && !retried) {
    const fresh = await refreshOnce();
    if (fresh) return request<T>(path, { ...options, retried: true });
  }

  if (res.status === 204) return undefined as T;

  type Envelope = { ok?: boolean; data?: T; error?: ApiErrorShape };
  let payload: Envelope | null = null;
  try {
    payload = (await res.json()) as Envelope;
  } catch {
    /* an empty or non-JSON body is handled below */
  }

  if (!res.ok || payload?.ok === false) {
    throw new ApiError(
      res.status,
      payload?.error ?? { code: 'unknown_error', message: `Request failed with status ${res.status}` },
    );
  }

  return payload?.data as T;
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query'], signal?: AbortSignal) =>
    request<T>(path, { method: 'GET', query, signal }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  del: <T>(path: string, query?: RequestOptions['query']) => request<T>(path, { method: 'DELETE', query }),

  /** Multipart upload. The browser sets the boundary, so no Content-Type here. */
  upload: async <T>(path: string, files: File[]) => {
    const form = new FormData();
    for (const file of files) form.append('files', file);
    return request<T>(path, { method: 'POST', body: form });
  },
};

export const apiUrl = API_URL;

/** Attachment URLs come back host-relative so they survive a host change. */
export const assetUrl = (path: string): string => (path.startsWith('http') ? path : `${API_URL}${path}`);
