'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, clearTokens, ensureAccessToken, getRefreshToken, setTokens } from './api';
import type { Agent, AiStatus, Organization, Role } from './types';

interface Session {
  user: Agent;
  organization: Organization;
  provider: 'openai' | 'fallback';
}

interface AuthValue extends Partial<Session> {
  /** True until the initial session restore settles — the shell waits on this. */
  loading: boolean;
  signedIn: boolean;
  signIn(email: string, password: string, workspace?: string): Promise<void>;
  register(input: { organizationName: string; name: string; email: string; password: string }): Promise<void>;
  signOut(everywhere?: boolean): Promise<void>;
  refresh(): Promise<void>;
  /** Merges a partial update into the cached user, e.g. after a presence change. */
  patchUser(patch: Partial<Agent>): void;
  patchOrganization(patch: Partial<Organization>): void;
  can(minimum: Role): boolean;
  aiStatus: AiStatus | null;
}

const ROLE_RANK: Record<Role, number> = { owner: 4, admin: 3, supervisor: 2, agent: 1 };

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const me = await api.get<{
      user: Agent;
      organization: Organization;
      provider: 'openai' | 'fallback';
    }>('/api/auth/me');
    setSession({ user: me.user, organization: me.organization, provider: me.provider });
    return me;
  }, []);

  // Restore the session on first mount by trading the stored refresh token for a
  // fresh access token. Without a refresh token there is nothing to restore.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!getRefreshToken()) {
        setLoading(false);
        return;
      }
      try {
        const token = await ensureAccessToken();
        if (!token) throw new Error('no token');
        if (!cancelled) await load();
      } catch {
        clearTokens();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [load]);

  // AI status drives the provider badge and the spend readout. Fetched once the
  // session exists, and refreshed on a slow interval — it changes rarely.
  useEffect(() => {
    if (!session) {
      setAiStatus(null);
      return;
    }
    let cancelled = false;
    const fetchStatus = () =>
      api
        .get<AiStatus>('/api/ai/status')
        .then((status) => {
          if (!cancelled) setAiStatus(status);
        })
        .catch(() => undefined);

    void fetchStatus();
    const timer = setInterval(fetchStatus, 120_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [session]);

  const signIn = useCallback(
    async (email: string, password: string, workspace?: string) => {
      const result = await api.post<{
        accessToken: string;
        refreshToken: string;
        user: Agent;
        organization: Organization;
      }>('/api/auth/login', { email, password, workspace: workspace || undefined }, { anonymous: true });

      setTokens(result.accessToken, result.refreshToken);
      const me = await load();
      setSession({ user: me.user, organization: me.organization, provider: me.provider });
    },
    [load],
  );

  const register = useCallback(
    async (input: { organizationName: string; name: string; email: string; password: string }) => {
      const result = await api.post<{
        accessToken: string;
        refreshToken: string;
        user: Agent;
        organization: Organization;
      }>('/api/auth/register', input, { anonymous: true });

      setTokens(result.accessToken, result.refreshToken);
      const me = await load();
      setSession({ user: me.user, organization: me.organization, provider: me.provider });
    },
    [load],
  );

  const signOut = useCallback(
    async (everywhere = false) => {
      try {
        await api.post('/api/auth/logout', { refreshToken: getRefreshToken(), everywhere });
      } catch {
        // Signing out locally has to work even if the call fails.
      }
      clearTokens();
      setSession(null);
      router.replace('/login');
    },
    [router],
  );

  const value = useMemo<AuthValue>(
    () => ({
      ...session,
      loading,
      signedIn: Boolean(session),
      aiStatus,
      signIn,
      register,
      signOut,
      refresh: async () => {
        await load();
      },
      patchUser: (patch) =>
        setSession((prev) => (prev ? { ...prev, user: { ...prev.user, ...patch } } : prev)),
      patchOrganization: (patch) =>
        setSession((prev) => (prev ? { ...prev, organization: { ...prev.organization, ...patch } } : prev)),
      can: (minimum) => (session ? ROLE_RANK[session.user.role] >= ROLE_RANK[minimum] : false),
    }),
    [session, loading, aiStatus, signIn, register, signOut, load],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
