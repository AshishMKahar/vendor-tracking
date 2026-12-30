import { useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { dataService, User } from '@/data';
import { clearKeptState, keepOverviewParams } from '@/utils/keptState';

/** Same prefix as src/hooks/queries.ts (kept here to avoid an import cycle hooks ↔ session). */
const DATA_KEY = 'data';

type SessionState = {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  // A different user (or log out) must never see data cached for the previous one. Done BEFORE the new user is set, not in
  // an effect: an effect runs after the new page has started loading and removed those queries again (page loaded forever).
  const lastUserId = useRef<string | null>(null);
  const applyUser = useCallback((u: User | null) => {
    if (lastUserId.current && lastUserId.current !== u?.id) {
      queryClient.removeQueries({ queryKey: [DATA_KEY] });
      clearKeptState();
      keepOverviewParams({});
    }
    lastUserId.current = u?.id ?? null;
    setUser(u);
  }, [queryClient]);

  useEffect(() => {
    let active = true;
    dataService.getCurrentUser()
      .then((u) => { if (active) applyUser(u); })
      .catch(() => {}) // a failed restore means: show the login page
      .finally(() => { if (active) setLoading(false); });
    const unsubscribe = dataService.onAuthChange((u) => { if (active) applyUser(u); });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [applyUser]);

  const value: SessionState = {
    user,
    loading,
    signIn: async (email, password) => {
      const u = await dataService.signIn(email, password);
      applyUser(u);
      return u;
    },
    signOut: async () => {
      await dataService.signOut();
      applyUser(null);
    },
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
