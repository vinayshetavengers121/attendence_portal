'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { TodayResponse } from '@/lib/types';

interface TodayCtx {
  today: TodayResponse | null;
  /** serverNow - clientNow at fetch time; add to Date.now() to get server-accurate time */
  skew: number;
  refresh: () => Promise<void>;
}

const Ctx = createContext<TodayCtx | null>(null);

export function TodayProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [skew, setSkew] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const r = await api<TodayResponse>('/attendance/today');
      setSkew(Date.parse(r.serverTime) - Date.now());
      setToday(r);
    } catch {
      /* header pill is non-critical */
    }
  }, []);

  useEffect(() => {
    refresh();
    // Re-sync when the tab regains focus so multi-device state stays fresh.
    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);

  return <Ctx.Provider value={{ today, skew, refresh }}>{children}</Ctx.Provider>;
}

export function useToday() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToday must be used inside TodayProvider');
  return c;
}
