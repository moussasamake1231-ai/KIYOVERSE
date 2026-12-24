import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, post } from './api';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  bio: string;
  avatar: string;
  accent: string;
  role: 'player' | 'creator' | 'admin';
  status: string;
  createdAt: number;
}

export interface Wallet {
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  createdAt: number;
}

export interface StorageStatus {
  configured: boolean;
  provider: string;
  connected?: boolean;
  error?: string;
}

interface AuthState {
  user: AuthUser | null;
  wallet: Wallet | null;
  storage: StorageStatus | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setSession: (user: AuthUser, wallet?: Wallet | null) => void;
  setWallet: (wallet: Wallet) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [wallet, setWalletState] = useState<Wallet | null>(null);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await get('/auth/me');
      setUser(data.user || null);
      setWalletState(data.wallet || null);
      setStorage(data.storage || null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setSession = useCallback((nextUser: AuthUser, nextWallet?: Wallet | null) => {
    setUser(nextUser);
    if (nextWallet !== undefined) setWalletState(nextWallet);
  }, []);

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout');
    } catch {
      /* session already gone */
    }
    setUser(null);
    setWalletState(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, wallet, storage, loading, refresh, setSession, setWallet: setWalletState, logout }),
    [user, wallet, storage, loading, refresh, setSession, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
