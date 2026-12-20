import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getAuthPrincipal } from '../api';
import type { AuthPrincipal } from '../types';

type AuthState = {
  principal: AuthPrincipal | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  principal: null,
  loading: false,
  error: '',
  refresh: async () => undefined
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [principal, setPrincipal] = useState<AuthPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const identity = await getAuthPrincipal();
      setPrincipal(identity);
    } catch {
      setPrincipal(null);
      setError('Sesi belum dapat diverifikasi. Masuk kembali atau coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    getAuthPrincipal()
      .then((identity) => {
        if (active) setPrincipal(identity);
      })
      .catch(() => {
        if (active) {
          setPrincipal(null);
          setError('Sesi belum dapat diverifikasi. Masuk kembali atau coba lagi.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <AuthContext.Provider value={{ principal, loading, error, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
