import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError } from '../lib/api';
import type { MeResponse, OwnedPlayer, PublicUser } from '../../shared/types';

interface AuthContextValue {
  user: PublicUser | null;
  owned: OwnedPlayer[];
  loading: boolean;
  signup: (username: string, email: string, password: string) => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  purchase: (playerId: string) => Promise<void>;
  selectPlayer: (playerId: string) => Promise<void>;
  updateUser: (user: PublicUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [owned, setOwned] = useState<OwnedPlayer[]>([]);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((data: MeResponse) => {
    setUser(data.user);
    setOwned(data.owned);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<MeResponse>('/auth/me');
      apply(data);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        // Network problems keep the last known state.
        console.warn('Session refresh failed', error);
      }
      setUser(null);
      setOwned([]);
    }
  }, [apply]);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const signup = useCallback(
    async (username: string, email: string, password: string) => {
      const data = await api.post<MeResponse>('/auth/signup', { username, email, password });
      apply(data);
    },
    [apply],
  );

  const login = useCallback(
    async (identifier: string, password: string) => {
      const data = await api.post<MeResponse>('/auth/login', { identifier, password });
      apply(data);
    },
    [apply],
  );

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setUser(null);
    setOwned([]);
  }, []);

  const purchase = useCallback(
    async (playerId: string) => {
      const data = await api.post<MeResponse>('/shop/purchase', { playerId });
      apply(data);
    },
    [apply],
  );

  const selectPlayer = useCallback(
    async (playerId: string) => {
      const data = await api.post<MeResponse>('/shop/select', { playerId });
      apply(data);
    },
    [apply],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      owned,
      loading,
      signup,
      login,
      logout,
      refresh,
      purchase,
      selectPlayer,
      updateUser: (next: PublicUser) => setUser(next),
    }),
    [user, owned, loading, signup, login, logout, refresh, purchase, selectPlayer],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
